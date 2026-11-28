// Meeting form validation. Used by the popup (instant feedback) and again by the
// service worker (the authoritative check before anything is stored).

import { ACTIVE, FINAL } from './constants.js';
import { PLATFORM, parseMeetingUrl, defaultMeetingName } from './platform.js';
import { nextOccurrence, normalizeDays } from './recurrence.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUPLICATE_WINDOW_MS = 60 * 1000;
const OVERLAP_PADDING_MS = 5 * 60 * 1000;

const hasValue = (v) => v !== null && v !== undefined && v !== '';

function windowOf(m) {
  return [m.joinAt, m.leaveAt ?? m.joinAt + OVERLAP_PADDING_MS];
}

/**
 * @param input  {name, url, joinAt:number|null, leaveAt:number|null, account:string,
 *                repeat:{on:boolean, days:number[], until:number|null}}
 *               A blank joinAt means the meeting is saved as Unscheduled (inactive).
 * @param opts   {now, others: Meeting[], existing: Meeting|null}
 * @returns {{ok:boolean, errors:Object, warnings:string[], value:Object|null}}
 */
export function validateMeetingInput(input, { now = Date.now(), others = [], existing = null } = {}) {
  const errors = {};
  const warnings = [];
  const editingActive = !!existing && ACTIVE.has(existing.status);

  // URL / platform
  let platform;
  let url;
  let id;
  if (editingActive) {
    ({ platform, url } = existing);
    id = existing.urlId ?? '';
  } else {
    const parsed = parseMeetingUrl(input.url);
    if (parsed.ok) ({ platform, url, id } = parsed);
    else errors.url = parsed.error;
  }

  // Repeat settings
  const repeat = input.repeat?.on === true;
  const repeatDays = normalizeDays(input.repeat?.days);
  let repeatUntil = null;
  if (hasValue(input.repeat?.until)) {
    repeatUntil = Number(input.repeat.until);
    if (Number.isNaN(repeatUntil)) errors.repeatUntil = 'Enter a valid end date.';
  }
  if (repeat && !repeatDays.length) errors.days = 'Choose at least one day.';

  // Join time. Blank = Unscheduled (also true when Repeat is on: no time, nothing to repeat).
  let pickedJoin = null; // what the user typed
  let joinAt = null; // the first/next occurrence that will actually run
  let unscheduled = false;
  if (editingActive) {
    joinAt = existing.joinAt;
    pickedJoin = existing.joinAt;
  } else if (!hasValue(input.joinAt)) {
    unscheduled = true;
  } else if (Number.isNaN(Number(input.joinAt))) {
    errors.joinAt = 'Enter a valid join time.';
  } else {
    pickedJoin = Number(input.joinAt);
    joinAt = pickedJoin;
    // A one-off meeting must be in the future. A repeating one just needs an occurrence ahead.
    if (!repeat && pickedJoin <= now) errors.joinAt = 'The join time must be in the future.';
  }

  // Leave time (optional)
  let leaveAt = null;
  if (hasValue(input.leaveAt)) {
    leaveAt = Number(input.leaveAt);
    if (Number.isNaN(leaveAt)) {
      errors.leaveAt = 'Enter a valid leave time.';
    } else if (unscheduled) {
      errors.leaveAt = 'Add a join time before a leave time.';
    } else if (Number.isFinite(pickedJoin) && leaveAt <= pickedJoin) {
      errors.leaveAt = 'The leave time must be after the join time.';
    } else if ((!repeat || editingActive) && leaveAt <= now) {
      errors.leaveAt = 'The leave time must be in the future.';
    }
  }
  const leaveOffsetMs =
    leaveAt !== null && Number.isFinite(leaveAt) && Number.isFinite(pickedJoin) ? leaveAt - pickedJoin : null;

  // Repeating: move to the first occurrence on a chosen day, at or after the typed date and time.
  if (repeat && !unscheduled && !editingActive && !errors.joinAt && !errors.days && !errors.repeatUntil && !errors.leaveAt) {
    const first = nextOccurrence(
      { joinAt: pickedJoin, days: repeatDays, until: repeatUntil, leaveOffsetMs },
      Math.max(now, pickedJoin - 1),
    );
    if (!first) errors.repeatUntil = 'The end date is before the first meeting.';
    else {
      joinAt = first.joinAt;
      leaveAt = first.leaveAt;
    }
  }

  // Google account (Meet only)
  let account = '';
  if (platform === PLATFORM.MEET && hasValue(input.account)) {
    account = String(input.account).trim();
    if (!EMAIL.test(account)) errors.account = 'Enter a valid email address.';
  }

  // Name
  let name = String(input.name ?? '').trim();
  if (name.length > 80) errors.name = 'Keep the name under 80 characters.';
  if (!name && platform) name = defaultMeetingName(platform, id);

  // Conflicts with other meetings (unscheduled ones have no time, so they can't conflict)
  const live = others.filter((o) => (!existing || o.id !== existing.id) && !FINAL.has(o.status) && Number.isFinite(o.joinAt));
  if (!errors.url && !errors.joinAt && !editingActive && Number.isFinite(joinAt)) {
    const dup = live.find((o) => o.url.toLowerCase() === url.toLowerCase() && Math.abs(o.joinAt - joinAt) < DUPLICATE_WINDOW_MS);
    if (dup) errors.url = 'This meeting is already scheduled for that time.';
  }
  if (!errors.joinAt && Number.isFinite(joinAt)) {
    const mine = [joinAt, leaveAt ?? joinAt + OVERLAP_PADDING_MS];
    for (const o of live) {
      const [s, e] = windowOf(o);
      if (mine[0] < e && s < mine[1]) {
        warnings.push(`Overlaps with “${o.name}”. AutoMeet will join both.`);
        if (warnings.length === 2) break;
      }
    }
  }

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    warnings,
    value: ok
      ? {
          name,
          url,
          platform,
          urlId: id,
          joinAt: unscheduled ? null : joinAt,
          leaveAt: unscheduled ? null : leaveAt,
          leaveOffsetMs: unscheduled ? null : leaveOffsetMs,
          account,
          repeat,
          repeatDays,
          repeatUntil,
        }
      : null,
  };
}
