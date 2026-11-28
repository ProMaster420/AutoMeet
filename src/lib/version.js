// Version helpers for the update check. Pure functions.

/** '1.2.3' -> [1,2,3]; null if it isn't a plain dotted number. */
export function parseVersion(v) {
  const s = String(v ?? '').trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+){0,3}$/.test(s)) return null;
  return s.split('.').map(Number);
}

/** -1, 0 or 1. Returns null if either side isn't a valid version. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
