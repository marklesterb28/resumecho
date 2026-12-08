#!/usr/bin/env node
// Command-line front end to the same modules the extension uses.
// Usage:
//   node bin/resumecho.mjs render <profile.json> [site|all]
//   node bin/resumecho.mjs diff <profile.json> <site>        what changed since the last "mark-synced"
//   node bin/resumecho.mjs mark-synced <profile.json> <site> save a snapshot (next to the profile)
//   node bin/resumecho.mjs lint <profile.json>
//   node bin/resumecho.mjs match <profile.json> <job-ad.txt>
//   node bin/resumecho.mjs checklist <profile.json>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { render } from '../extension/lib/renderers.js';
import { diff, lineDiff, snapshot } from '../extension/lib/diff.js';
import { lint } from '../extension/lib/lint.js';
import { matchAd } from '../extension/lib/match.js';
import { suggestTailoring } from '../extension/lib/tailor.js';
import { validate, siteSettings } from '../extension/lib/profile.js';
import { SITES, SITE_IDS } from '../extension/lib/sites.js';

const [cmd, file, arg] = process.argv.slice(2);
if (!cmd || !file) {
  console.log('Usage: resumecho <render|diff|mark-synced|lint|match|checklist> <profile.json> [site|job-ad.txt]');
  process.exit(1);
}
const profile = JSON.parse(readFileSync(file, 'utf8'));
const problems = validate(profile);
if (problems.length) { console.error('Profile problems:\n- ' + problems.join('\n- ')); process.exit(2); }

const snapFile = file.replace(/\.json$/, '') + '.snapshots.json';
const snaps = existsSync(snapFile) ? JSON.parse(readFileSync(snapFile, 'utf8')) : {};
const sitesArg = (s) => (s === 'all' || !s ? SITE_IDS : [s]);

switch (cmd) {
  case 'render':
    for (const id of sitesArg(arg)) {
      const r = render(profile, id);
      console.log(`\n=== ${SITES[id].name} (${SITES[id].mode} mode) ===`);
      let group = '';
      for (const f of r.fields) {
        if (f.group !== group) { group = f.group; console.log(`\n# ${group}`); }
        const lim = f.limit ? ` [${f.value.length}/${f.limit}${f.over ? ' OVER' : ''}]` : '';
        console.log(`-- ${f.label}${lim}${f.fill ? '' : ' (copy)'}\n${f.value}`);
      }
      for (const w of r.warnings) console.log(`! ${w.reason}`);
      for (const m of r.missing) console.log(`${m.required ? '!!' : '?'} ${m.reason}`);
      for (const m of r.reminders) console.log(`> ${m}`);
    }
    break;
  case 'diff': {
    const r = render(profile, arg);
    const d = diff(r, snaps[arg]);
    console.log(`${SITES[arg].name}: ${d.status}${snaps[arg] ? ` (last synced ${snaps[arg].takenAt})` : ''}, ${d.changes.length} change(s)`);
    if (d.status === 'changed') for (const c of d.changes) {
      console.log(`\n[${c.kind}] ${c.group} / ${c.label}`);
      if (c.kind === 'changed') for (const l of lineDiff(c.before, c.after)) if (l.op !== ' ') console.log(`${l.op} ${l.line}`);
    }
    break;
  }
  case 'mark-synced':
    for (const id of sitesArg(arg)) snaps[id] = snapshot(render(profile, id));
    writeFileSync(snapFile, JSON.stringify(snaps, null, 2));
    console.log(`Saved snapshot for ${sitesArg(arg).join(', ')} in ${snapFile}`);
    break;
  case 'lint': {
    const findings = lint(profile);
    for (const f of findings) console.log(`[${f.severity}] ${f.title} (${f.rule}): ${f.where}${f.detail ? ` — ${f.detail}` : ''}\n    "${f.text}"\n    Fix: ${f.fix}`);
    console.log(`\n${findings.length} finding(s).`);
    break;
  }
  case 'match': {
    const m = matchAd(profile, readFileSync(arg, 'utf8'));
    console.log(`${m.title}\nMatch: ${m.score}%\n`);
    for (const t of m.terms) console.log(`${t.status.padEnd(8)} ${String(t.weight).padStart(4)}  ${t.label}${t.where.length ? `  ← ${t.where[0]}` : ''}${t.suggestion ? `\n               ${t.suggestion}` : ''}`);
    if (m.unknown.length) console.log(`\nNot in the skills list yet (judge these yourself): ${m.unknown.map((u) => u.term).join(', ')}`);
    console.log('\nTailoring suggestions:');
    for (const n of suggestTailoring(profile, m).notes) console.log(`- ${n}`);
    break;
  }
  case 'checklist':
    for (const id of SITE_IDS) {
      const s = SITES[id];
      const synced = snaps[id] ? `synced ${snaps[id].takenAt.slice(0, 10)}` : 'never synced';
      console.log(`[ ] ${s.name.padEnd(26)} ${synced.padEnd(18)} ${siteSettings(profile, id).editUrl || s.editUrl}`);
    }
    break;
  default:
    console.error(`Unknown command ${cmd}`); process.exit(1);
}
