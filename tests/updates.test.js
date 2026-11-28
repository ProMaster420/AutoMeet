import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeChrome } from './fake-chrome.js';

const fake = installFakeChrome();
const { checkForUpdate, syncUpdateAlarm, readUpdateInfo } = await import('../src/background/updates.js');

let calls;
const remote = (version, ok = true) => {
  globalThis.fetch = async () => {
    calls += 1;
    if (!ok) throw new Error('offline');
    return { ok: true, json: async () => ({ version }) };
  };
};

beforeEach(() => {
  fake.reset();
  calls = 0;
});

test('reports a newer version on GitHub', async () => {
  remote('1.2.0');
  const info = await checkForUpdate();
  assert.equal(info.available, true);
  assert.equal(info.latest, '1.2.0');
  assert.deepEqual(await readUpdateInfo(), info);
});

test('same or older remote version is not an update', async () => {
  remote('1.0.0');
  assert.equal((await checkForUpdate()).available, false);
  remote('0.9.0');
  assert.equal((await checkForUpdate()).available, false);
});

test('a network failure is reported and keeps the last known result', async () => {
  remote('1.5.0');
  await checkForUpdate();
  remote('x', false);
  const info = await checkForUpdate();
  assert.ok(info.error);
  assert.equal(info.latest, '1.5.0');
});

test('the scheduled check does nothing when disabled; a manual check still works', async () => {
  fake.state.sync.updateCheck = false;
  remote('2.0.0');
  await checkForUpdate();
  assert.equal(calls, 0);
  const info = await checkForUpdate({ manual: true });
  assert.equal(calls, 1);
  assert.equal(info.available, true);
});

test('the daily alarm follows the setting', async () => {
  await syncUpdateAlarm();
  assert.ok(fake.state.alarms.has('update-check'));
  assert.equal(fake.state.alarms.get('update-check').periodInMinutes, 1440);
  fake.state.sync.updateCheck = false;
  await syncUpdateAlarm();
  assert.equal(fake.state.alarms.has('update-check'), false);
});
