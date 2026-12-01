# Application tracker: spec

Status: approved by Lester 2026-12-01 (design); not built. Roadmap row: BRIEF §9, v2 "Application tracker".
Free core, AGPL. Local only: no account, no server, nothing leaves the machine.

## Goal
Job hunters live in "where did I apply, what did I send, when do I follow up". Resumecho covers the
profile side only. The tracker is what brings people back daily, and it ties each application to the
tailored resume that went with it.

## In v1
- **Applications tab** in `app.html`: board (columns by status) and list (filter, search, sort).
- **Application record**: id, title, company, site, url, status, savedAt, appliedAt, followUpAt,
  tailoredVersionId (link to a tailored resume, optional), adText (saved copy of the ad), notes,
  contacts[{name, role, email}], updatedAt.
- **Status** (fixed set): saved, applied, interview, offer, rejected, withdrawn.
- **Capture**
  1. "Save this job" button on job pages of the supported sites. It only reads the open page
     (title, company, ad text, url) on the user's click. It never applies, fills or clicks on the site.
  2. Manual add.
  3. Paste a job ad: reuse the existing ad parser in `lib/match.js` to prefill title and skills.
  4. CSV import with a column-mapping review screen before anything is saved (same pattern as resume import).
- **Reminders**: a follow-up date per application; a browser notification on the day (alarms API,
  fires locally). Default suggestion: 7 days after "applied". Off per application and globally.
- **Weekly summary** in the tab: applied, interviews, replies, offers for the last 7 and 30 days.
- **Export**: CSV of all applications (and JSON for backup).
- **Tailoring link**: choosing "Use this resume" for an application stores which tailored version was
  sent; the record shows it and opens it.

## Out of v1
Email or calendar sync, detecting that the user applied, any server or account, shared boards,
AI-written follow-ups (Pro, later).

## Rules
- The user is the actor: capture reads on click only; status changes are the user's.
- Storage: `lib/store.js` (chrome.storage.local / localStorage), one key `applications`, schema version field.
  No site data beyond what the user saves; adText is stored only because the user saved it.
- Site pages are read through the existing per-site opt-in (`site-access.js`); no new broad permissions.
  Notifications need the `notifications` and `alarms` permissions: ask at first use, not at install
  (manifest stays "asks for no site at install").
- Privacy: tracker data is in `.gitignore`d profile data only at runtime; fixtures in tests are sample data.
- OnlineJobs.ph terms ask for no automated means: its "Save this job" is a copy-in (user pastes), not a page read, until BRIEF §3 says otherwise.

## Tickets (each fits one fresh session; order matters)
1. **Data model and storage** (`lib/applications.js`): schema, add/update/delete, status set, migration
   version, CSV and JSON export, unit tests. No UI.
2. **Applications tab**: list and board, add and edit form, filters and search, tailored-version link.
   Depends on 1.
3. **Paste-ad and manual add polish**: prefill from pasted ad via `match.js`. Depends on 2.
4. **"Save this job" button** in `inline.js`: per-site selectors for title, company, ad text (in
   `site-notes.js` data), button only on job pages, test fixtures per site. Depends on 1.
5. **Reminders**: alarms and notifications, per-application and global switch, permission asked at first
   use. Depends on 1, 2.
6. **CSV import** with mapping review screen. Depends on 1, 2.
7. **Weekly summary** panel. Depends on 1, 2.
8. **Live check on each site**: save a job on each supported site, never press Apply. Depends on 4.

Tickets 3, 4, 6 can run in parallel after 1 and 2 (different files).

## Open questions
Both settled 2026-12-01 (Lester's recommendations accepted):
- **Board: status dropdown only, no drag-and-drop in v1.** The board already works this way (each card has a status dropdown).
- **Saved ad text: the user can prune.** The weekly summary panel shows how many ads are saved and roughly how many KB, with a button that deletes the ad text of rejected and withdrawn applications (after a confirm). Everything else on those records stays.
