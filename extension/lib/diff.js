// "What changed since the last sync": compare rendered fields with the snapshot
// saved when the user last marked a site as synced.

/** Snapshot = { takenAt, fields: { key: value } } for one site. */
export function snapshot(rendered, takenAt = new Date().toISOString()) {
  return { takenAt, fields: Object.fromEntries(rendered.fields.map((f) => [f.key, f.value])) };
}

/**
 * Returns { status, changes } where status is 'never-synced' | 'up-to-date' | 'changed'
 * and changes lists { key, label, group, kind: 'added'|'changed'|'removed', before, after }.
 */
export function diff(rendered, snap) {
  if (!snap) {
    return {
      status: 'never-synced',
      changes: rendered.fields.map((f) => ({ key: f.key, label: f.label, group: f.group, kind: 'added', before: undefined, after: f.value })),
    };
  }
  const changes = [];
  const seen = new Set();
  for (const f of rendered.fields) {
    seen.add(f.key);
    const before = snap.fields[f.key];
    if (before === undefined) changes.push({ key: f.key, label: f.label, group: f.group, kind: 'added', before, after: f.value });
    else if (before !== f.value) changes.push({ key: f.key, label: f.label, group: f.group, kind: 'changed', before, after: f.value });
  }
  for (const [key, before] of Object.entries(snap.fields)) {
    if (!seen.has(key)) changes.push({ key, label: key, group: '(removed)', kind: 'removed', before, after: undefined });
  }
  return { status: changes.length ? 'changed' : 'up-to-date', changes };
}

/** Word-level diff for showing a changed field inline: [{ op: ' '|'+'|'-', text }], runs merged. */
export function wordDiff(before = '', after = '') {
  const split = (s) => String(s).split(/(\s+)/).filter((x) => x !== '');
  const merged = [];
  for (const { op, line } of lcs(split(before), split(after))) {
    const last = merged[merged.length - 1];
    if (last && last.op === op) last.text += line; else merged.push({ op, text: line });
  }
  return merged;
}

/** Line-level diff */
export function lineDiff(before = '', after = '') {
  return lcs(String(before).split('\n'), String(after).split('\n'));
}

/** LCS diff of two token lists: [{ op: ' '|'+'|'-', line }]. Fine for resume-sized text. */
function lcs(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ op: ' ', line: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ op: '-', line: a[i++] });
    else out.push({ op: '+', line: b[j++] });
  }
  while (i < n) out.push({ op: '-', line: a[i++] });
  while (j < m) out.push({ op: '+', line: b[j++] });
  return out;
}
