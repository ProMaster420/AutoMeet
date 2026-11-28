import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeDays, nextOccurrence, normalizeDays } from '../src/lib/recurrence.js';
import { parseBatch } from '../src/lib/batch.js';
import { compareVersions } from '../src/lib/version.js';

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const MIN = 60000;

test('next occurrence picks the following chosen weekday at the same time of day', () => {
  // 2026-11-30 is a Monday
  const rule = { joinAt: at(2026, 11, 30), days: [1, 3, 5], until: null, leaveOffsetMs: 30 * MIN };
  const a = nextOccurrence(rule, at(2026, 11, 30, 10, 0)); // right at Monday 10:00 -> Wednesday
  assert.equal(new Date(a.joinAt).getDay(), 3);
  assert.equal(new Date(a.joinAt).getHours(), 10);
  assert.equal(a.leaveAt - a.joinAt, 30 * MIN);
  const b = nextOccurrence(rule, at(2026, 11, 30, 9, 0)); // earlier the same day -> today
  assert.equal(b.joinAt, at(2026, 11, 30));
  const c = nextOccurrence(rule, at(2026, 12, 5, 12, 0)); // Saturday -> Monday
  assert.equal(new Date(c.joinAt).getDay(), 1);
});

test('no leave offset means no leave time; no days means no occurrence', () => {
  const rule = { joinAt: at(2026, 11, 30), days: [1], until: null, leaveOffsetMs: null };
  assert.equal(nextOccurrence(rule, at(2026, 11, 30, 11)).leaveAt, null);
  assert.equal(nextOccurrence({ ...rule, days: [] }, at(2026, 11, 30)), null);
});

test('the end date is inclusive and stops the series', () => {
  const until = new Date(2026, 11, 7, 23, 59, 59, 999).getTime(); // Mon 7 Dec, end of day
  const rule = { joinAt: at(2026, 11, 30), days: [1], until, leaveOffsetMs: null };
  assert.equal(nextOccurrence(rule, at(2026, 11, 30, 11)).joinAt, at(2026, 12, 7));
  assert.equal(nextOccurrence(rule, at(2026, 12, 7, 11)), null);
});

test('the wall-clock time survives a daylight-saving change', () => {
  const rule = { joinAt: at(2026, 3, 2, 10), days: [0, 1, 2, 3, 4, 5, 6], until: null, leaveOffsetMs: null };
  for (let d = 0; d < 400; d += 7) {
    const n = nextOccurrence(rule, at(2026, 3, 2, 10) + d * 86400000);
    assert.equal(new Date(n.joinAt).getHours(), 10);
  }
});

test('day helpers', () => {
  assert.deepEqual(normalizeDays([0, 3, 3, 9, 'x', 1]), [1, 3, 0]);
  assert.equal(describeDays([1, 2, 3, 4, 5]), 'Weekdays');
  assert.equal(describeDays([1, 3, 5]), 'Mon, Wed, Fri');
  assert.equal(describeDays([0, 1, 2, 3, 4, 5, 6]), 'Every day');
});

test('batch parsing: blank lines ignored, bad and duplicate links reported, not imported', () => {
  const text = [
    'https://meet.google.com/abc-defg-hij',
    '',
    '   ',
    'https://zoom.us/j/81234567890?pwd=abc',
    'https://meet.google.com/ABC-defg-hij', // duplicate of the first
    'https://example.com/room',
    'not a link',
    'https://zoom.us/j/12',
    'https://meet.google.com/zzz-yyyy-xxx',
  ].join('\n');
  const existing = [{ platform: 'zoom', urlId: '81234567890' }];
  const { valid, skipped } = parseBatch(text, existing);
  assert.deepEqual(valid.map((v) => v.id), ['abc-defg-hij', 'zzz-yyyy-xxx']);
  assert.equal(skipped.length, 5);
  assert.match(skipped.find((s) => s.line.includes('81234567890')).reason, /Already in your list/);
  assert.match(skipped.find((s) => s.line.includes('ABC')).reason, /Repeated/);
  assert.match(skipped.find((s) => s.line.includes('example.com')).reason, /Only Google Meet and Zoom/);
  assert.equal(skipped.find((s) => s.line === 'not a link').lineNo, 7);
});

test('version comparison', () => {
  assert.equal(compareVersions('1.2.0', '1.1.9'), 1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.equal(compareVersions('v1.0.0', '1.0.1'), -1);
  assert.equal(compareVersions('abc', '1.0.0'), null);
});
