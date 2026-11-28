// Optional update check. About once a day (and on demand) AutoMeet reads manifest.json from the
// GitHub repository and compares its version with the installed one. It only ever *tells* you:
// an unpacked extension can't update itself, so the popup links to the repository.
//
// This is the only network request AutoMeet makes, and it can be turned off in Settings.

import { REMOTE_MANIFEST_URL, UPDATE_ALARM, UPDATE_INFO_KEY, UPDATE_INTERVAL_MIN } from '../lib/constants.js';
import { readSettings } from '../lib/storage.js';
import { compareVersions, parseVersion } from '../lib/version.js';

export async function readUpdateInfo() {
  const data = await chrome.storage.local.get(UPDATE_INFO_KEY);
  return data[UPDATE_INFO_KEY] ?? null;
}

/** Create or remove the daily alarm to match the setting. Safe to call at any time. */
export async function syncUpdateAlarm() {
  const { updateCheck } = await readSettings();
  const existing = await chrome.alarms.get(UPDATE_ALARM);
  if (updateCheck && !existing) {
    await chrome.alarms.create(UPDATE_ALARM, { delayInMinutes: 1, periodInMinutes: UPDATE_INTERVAL_MIN });
  } else if (!updateCheck && existing) {
    await chrome.alarms.clear(UPDATE_ALARM);
  }
}

/** The scheduled check respects the setting; a manual "Check now" always runs. */
export async function checkForUpdate({ manual = false } = {}) {
  const settings = await readSettings();
  if (!manual && !settings.updateCheck) return readUpdateInfo();

  const current = chrome.runtime.getManifest().version;
  const previous = await readUpdateInfo();
  let info;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(REMOTE_MANIFEST_URL, { cache: 'no-store', signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    const latest = String(remote?.version ?? '');
    if (!parseVersion(latest)) throw new Error('No version found');
    info = { checkedAt: Date.now(), current, latest, available: compareVersions(latest, current) === 1, error: null };
  } catch {
    info = {
      checkedAt: Date.now(),
      current,
      latest: previous?.latest ?? null,
      available: previous?.available ?? false,
      error: 'Couldn’t reach GitHub.',
    };
  }
  await chrome.storage.local.set({ [UPDATE_INFO_KEY]: info });
  return info;
}
