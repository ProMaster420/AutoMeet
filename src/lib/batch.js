// "Add Multiple": turn pasted text (one link per line) into meetings to import.
// Used by the popup for the live preview and by the service worker for the real import.

import { parseMeetingUrl } from './platform.js';

const keyOf = (platform, id) => `${platform}:${String(id).toLowerCase()}`;

/**
 * @param text      pasted text, one link per line
 * @param existing  meetings already in the list (their links are not imported again)
 * @returns {{valid: {platform, url, id}[], skipped: {line, lineNo, reason}[]}}
 *          Nothing is dropped silently: every non-empty line is either valid or listed in `skipped`.
 */
export function parseBatch(text, existing = []) {
  const inList = new Set();
  for (const m of existing) {
    if (m.platform && m.urlId) inList.add(keyOf(m.platform, m.urlId));
  }
  const seen = new Set();
  const valid = [];
  const skipped = [];

  String(text ?? '')
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (!line) return; // empty lines are ignored
      const lineNo = index + 1;
      const parsed = parseMeetingUrl(line);
      if (!parsed.ok) {
        skipped.push({ line, lineNo, reason: parsed.error });
        return;
      }
      const key = keyOf(parsed.platform, parsed.id);
      if (inList.has(key)) skipped.push({ line, lineNo, reason: 'Already in your list.' });
      else if (seen.has(key)) skipped.push({ line, lineNo, reason: 'Repeated in this list.' });
      else {
        seen.add(key);
        valid.push({ platform: parsed.platform, url: parsed.url, id: parsed.id });
      }
    });

  return { valid, skipped };
}
