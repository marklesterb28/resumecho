# Resumecho

A local-first browser extension (Manifest V3, Chrome/Edge/Firefox) plus a small CLI. It keeps
one **master profile** (JSON Resume plus an `x-resumecho` block) on the user's computer and
fills it into their own job-site profiles: LinkedIn, Indeed, Upwork, SEEK/Jobstreet/Jobsdb,
OnlineJobs.ph. It also tailors the resume to a pasted job ad and lints it. No account, no
server, no AI subscription.

The product decisions live in `BRIEF.md`. Read the matching section before changing behaviour
a section covers (site terms §3, sync §4, rules engine §5, tailoring §6, linter §7, tiers §11).

## Layout

- `extension/`: the app pages (`app.html`, `popup.html`), content script `inline.js`,
  `background.js`. Shared logic is in `extension/lib/` (renderers, fill-core, run, match,
  tailor, lint, prompt, import).
- `bin/resumecho.mjs`: the CLI.
- `tools/`: build and dev scripts (data builds, screenshots, the preview server).
- `test/`: `node --test` suites plus HTML fixtures for fill and the inline button.
- `docs/`: brand, screenshots, the local showcase page, agent docs and ADRs.

## Build, run, test

- `npm test` runs every suite. Keep it green before handing work back.
- Preview the app pages: the launch config **resumecho** (`node tools/serve.mjs 8792`), then
  open `http://localhost:8792/extension/app.html`. The showcase page is at `/docs/site/`.
- Real extension: load `extension/` unpacked in Chrome or Edge, then reload the extension
  and the site tab after each change. A stale app tab fails silently.
- App screenshots: `node tools/serve.mjs`, then `node tools/screenshots.mjs`.

## Product rules

- **No AI needed.** Every feature works on rules and data shipped in the app (ESCO, O\*NET,
  project-written lists). AI is optional: a copy prompt the user pastes into any chatbot, or
  the user's own model in the Pro tier.
- **Copy prompt:** contact details are left out by default; the user can switch them in. The
  prompt tells the chatbot to invent no numbers or employers, and the app checks the answer.
- **The user is the actor.** Fill only on the user's click, one form at a time, at human pace.
  The site's Save, Submit and Apply stay the user's. Read only the user's own open edit form.
  Credentials stay with the browser and the user.
- **Per-site levels** (BRIEF §3) are data, the `mode` field in `extension/lib/sites.js`:
  A does it (no site qualifies yet), B is `fill` (fills, the user saves), C is `copy` (shows
  where, copies). OnlineJobs.ph defaults to `copy`.
- **Every fill comes from the master profile**, shaped by that site's renderer
  (`render(profile) → { fields, warnings }`).
- **Free core is AGPL-3.0-or-later.** Pro is a separate add-on: the user's own AI, reminders,
  reports. Full-auto Save on sites whose terms restrict automation is never a paid feature.
- **Data licences:** ESCO and O\*NET subsets ship under their own licences with the credit
  blocks in About and README. Keep those credits when the data changes.

## Testing on live sites

- Use a sample profile (`profile.sample.json` style data), never a real person's data.
- On live sites: fill, undo and copy only. Leave each form with Cancel or Discard.

## Privacy and repo

- `profile/` and `*.snapshots.json` are gitignored and hold real user data. Commits carry
  sample data only. Take any new screenshots with the sample profile only.
- Third-party site logos are not shipped. The showcase page uses text names; adding logos
  publicly needs each site's permission.
- Handoff briefs go in `.scratch/handoffs/` (gitignored).
## Agent skills

### Issue tracker

Issues live in the GitHub repo marklesterb28/resumecho. See
`docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, each named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, ADRs in `docs/adr/`. See `docs/agents/domain.md`.
