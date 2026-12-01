# Onboarding for first-time users: spec

Status: approved by Lester 2026-12-01 (direction: store strangers); not built.
Free core, AGPL. Local only: nothing leaves the machine.

## Goal
A stranger from the Chrome or Edge store has never seen Resumecho and does not trust a job-site
extension yet. In the first minute they must understand what it does, why it is safe, and what to
click next. Today a new user sees one "Start with your master profile" card (`drawNoProfile` in
`extension/app.js`) with two buttons and no explanation.

## Rules
- Plain English, no jargon. The promise is stated up front: everything stays on this computer, no
  account, the user presses Save on every site, never the app.
- Nothing runs on a real site during onboarding. The sample profile is made-up data.
- No new permissions. No network calls. Copy only, plus local storage of "seen" flags.
- Every screen can be skipped, and can be reopened later from the About or Help area.
- The privacy-policy link points at the GitHub Pages policy (now public).

## Tickets (each fits one fresh session; order matters)
1. **Welcome and trust screen.** Shown on first open (no profile and no "seen" flag). Three plain
   lines (stays on this computer; no account; you press Save, never us), then three buttons:
   "Try the sample profile", "Import my resume", "Skip". Stores a `welcomeSeen` flag in settings.
   Reopenable from About. Tests for the show/hide rule.
2. **Sample walkthrough.** After "Try the sample profile": a short guided tour (tailor to the
   sample job ad, see the fill preview, see the Sync tab). Dismissible, replayable. Depends on 1.
3. **First-run checklist and empty states.** A dismissible checklist at the top: add your profile,
   review it, pick up to 3 preferred roles, sync one site. Ticks itself from real state. Each tab
   (Sync, Tailor, Applications) gets an empty state that says what it is for and the one next click.
   Depends on 1.
4. **Site setup help.** On each site's card, a short note on what "allow this site" means, that
   the browser asks, and that it can be removed any time. Depends on 1.

5. **Open once on install.** The background script opens the app on `onInstalled` with reason
   "install" only (never on update). No new permissions. Depends on 1.

## Decisions (Lester, 2026-12-01)
- The welcome screen opens once automatically after install, because strangers may never find
  the toolbar icon. Built as ticket 5.
- Privacy-policy link: the GitHub Pages policy address.
