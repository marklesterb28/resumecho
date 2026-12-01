# Resumecho: product brief

Status: revision 5, 2026-11-25. Revision 2 approved; revision 3 adds directly verified data
licences, per-site automation levels (A/B/C) and the contact-info toggle; revision 4 adds the
free / Pro tiers (section 11) and the guided run; revision 5 adds site-adaptive tailoring
(section 9). Name decided 2026-11-24: Resumecho
(resumecho.com to be bought at the end of November).

## 1. The problem

A job seeker keeps the same career story in many places: a CV, LinkedIn, Indeed, Upwork,
SEEK/Jobstreet/Jobsdb, OnlineJobs.ph and more. Every change (a new role, a certification, a
reworded summary) has to be typed into each site by hand, and each site has its own form,
limits and quirks:

- Upwork rejects links in the overview and caps the title at 70 characters.
- LinkedIn's long text fields drop typed characters, and every form has a "Notify network" switch.
- Indeed has no projects section; projects go in an "Additional Info" rich-text list.
- SEEK and OnlineJobs.ph want the resume PDF uploaded again after each change.
- OnlineJobs.ph hides URLs from non-Pro viewers.
- Certifications have no URL field on Indeed or SEEK, so the link goes into the description.

The result is profiles that drift apart, hours lost per update, and a CV that says one thing
while LinkedIn says another. On top of that, each application wants a resume tailored to the
job ad, and the tools that do this well charge a monthly AI subscription.

**The idea:** keep one master profile on your own computer. Push it to every site, each in the
shape and limits that site accepts, with a clear "what changed since last sync" view. Tailor it
to each job ad and check it for common resume mistakes. Free, open source, local-only. No
account, no server, and **no AI subscription needed**: every feature works on rules and data
shipped inside the app.

## 2. Competitors

Prices were read from each vendor's own pages on 2026-11-24 unless marked otherwise.

| Product | Price (USD unless noted) | What it covers | Syncs existing job-site profiles? |
|---|---|---|---|
| Teal | Free plan; Teal+ $13/week, $29/month, $79/quarter, $179/year (Teal help center, "Teal vs. Teal+") | Resume builder, job tracker, JD keyword match, LinkedIn review, Chrome extension that saves jobs | No |
| Jobscan | Premium $49.95/month or $89.95/quarter (app.jobscan.co/plan, via search index; the page did not render for us) | ATS resume scanner, resume builder, LinkedIn optimization (scores a pasted profile URL and gives tips), tracker, auto-apply | No: LinkedIn tool reviews, it does not write |
| Huntr | Free; Pro $40/month, $90/3 months, $160/6 months (huntr.co/pricing) | Tracker, resume builder, tailored resumes, keyword scanner, cover letters, Chrome extension that autofills job applications | No: autofill is per application |
| LoopCV | Free forever; paid from €9.99/month (loopcv.pro/pricing) | Auto-apply on 30+ boards, tracker, CV builder and checker, cover letters, LinkedIn apply extension | No |
| FastApply | 7-day free trial; $14, $29, $49, $89/month by application volume (fastapply.co) | Auto-apply on 20+ boards and ATSs (incl. Jobstreet), tracker, optional AI tailoring | No: applies with the resume you uploaded |
| Kickresume | $8.17/month, $11.61/quarter, $23.22/year at a 57% discount (kickresume.com/en/pricing) | Resume and cover letter builder, ATS checker, website builder, tracker; imports LinkedIn or a PDF into a resume | No: import runs site → resume, not back |
| Resume Worded (LinkedIn review) | Free review (resumeworded.com/linkedin-review) | Scores a LinkedIn profile, suggests headlines and summaries | No: advice only |

What the market does: build resumes, score them against job ads, track applications, and
mass-apply. Several tools read *from* LinkedIn into a resume. None of the pages we read
describes writing one master profile *back* into the user's existing profiles on LinkedIn,
Indeed, Upwork, SEEK/Jobstreet or OnlineJobs.ph. That direction is the gap. The tailoring and
scoring features exist elsewhere, but behind subscriptions; here they are free and local.

Caveats: Teal's pages refused our fetcher, so Teal's price comes from its help center via a
search index; Jobscan's plan page did not render and its price is from the search index too.
Huntr's "LinkedIn Resume Builder" page was not checked (its name suggests profile → resume).

## 3. What each site's terms say

Read from each site's own pages on 2026-11-24. This is a reading, not legal advice.

| Site | Source | What it says | Our stance |
|---|---|---|---|
| LinkedIn | User Agreement §8.2 "Don'ts"; Help "Prohibited software and extensions" (a1341387) | Bans bots and "unauthorized automated methods"; bans extensions that "scrape, modify the appearance of, or automate activity" | Highest risk. Fill only on user click; the user reviews and presses Save. A copy-only mode is one switch away. |
| Indeed | Terms of Service (updated 29 Sep 2026), Job Seeker §3 item 5; §21 | Bans automating Indeed Apply; general ban on bots and automated submission of content. Profile section (§2) has no extension rule. | Grey. Fill on click, user saves. Never touch Indeed Apply. |
| Upwork | Legal Center Terms of Use; Help "Use bots and other automation properly"; Help "Guidelines for using Google Chrome extensions" | Bans robots, spiders, scrapers without permission; defines a bot as anything that sends requests or acts "faster or more frequently than a human could"; extensions must not tamper with the site. Has an approved API route. | Grey. Fill on click at human pace, user saves, no background requests. Look at the Upwork API for profile updates later. |
| SEEK / Jobstreet / Jobsdb | Website Terms (updated 20 Jul 2026) §7(d), §8(u), §9(b)-(d), same text on au.seek.com and ph.jobstreet.com | Bans robots, scraping and automated tools to access or collect data; the site is "designed for individual human use"; may fingerprint devices to detect automation | Grey: the rules target access and collection, not a user filling their own form. Fill on click, user saves, never read other people's data. |
| OnlineJobs.ph | Terms of Use §7.4, §7.3(ii) | Use the service "personally" and "without the use of any automated means" | Grey, leaning strict. Default to copy mode; fill is opt-in per site. |

**The goal on every site is the least friction the site's terms allow.** Where a site allows
automation, the software makes the change for the user. Where it does not, the software still
does everything short of that: it takes the user straight to the right place on the site and
shows exactly what to change, one click away.

| Level | When | What the user does |
|---|---|---|
| **A. Does it for you** | The site allows it: an official API that covers profile edits, or terms that permit automated edits | Reviews the list of changes once and presses Apply in the app |
| **B. Fills, you save** | Terms are silent or grey on a user filling their own form | Opens the page from the app, clicks Fill, checks, presses Save on the site. The text comes from the master profile (section 4), shaped for that site. |
| **C. Shows you where** | Terms forbid automated means, or the user picks this level | Presses "Take me there" (opens the exact edit form or section), sees the old text and the new text side by side with one Copy button, pastes, saves, then "Next change" |

Today none of the five sites clearly allows level A: none of the terms read permits automated
profile edits, and no profile-edit API has been confirmed yet. Upwork has an approved-API route
worth checking first. So v1 starts at level B for LinkedIn, Indeed, Upwork and SEEK, and level C
for OnlineJobs.ph. The level is data per site, so a site moves up as soon as its terms or an
API allow it, and the user can always pick a lower level.

Design rules that follow from this, for every site:

1. **The user is the actor.** Nothing runs in the background. The extension acts only on the
   tab the user has open, only when they click, and only on that form.
2. **No Save, Submit or Apply on the site below level A.** The user reviews the filled form and saves it.
3. **No scraping.** The tool reads only the user's own open edit form, to fill it and to check
   what is already there. It never reads other people's profiles, search results or job ads
   from the site. Job ads for tailoring are pasted in by the user.
4. **Human pace.** One form per click; no loops over many entries.
5. **Level C everywhere as a fallback.** Every change has a "Take me there" link to the exact
   edit page or section and a Copy button with paste-ready text, so a site can be set to zero
   automation and the tool is still quick to use.
6. **No passwords.** The user signs in to each site in their own browser. The tool never sees,
   stores or types credentials.

The README and the store listing will state these rules and say plainly that use is at the
user's own risk under each site's terms.

## 4. How sync works

```
 master profile (JSON Resume + extensions)        stored locally in the extension
        │
        ├── renderers, one per site ──► site-shaped text within that site's limits
        │                                (lengths, link rules, field names, section mapping)
        ├── snapshot per site ──────────► "what changed since the last sync" diff
        │
        └── adapter, one per site ──────► fills the open edit form when the user clicks Fill
```

- **Master profile:** the one source of truth. Every site's text, every tailored resume and
  every fill comes from it. [JSON Resume](https://jsonresume.org/schema) as the base, with a
  small `x-resumecho` block for things the schema lacks (per-site overrides such as Upwork's
  "Tagalog" for Filipino, client-vs-employer naming, "notify network" reminders).
- **Getting the profile in:** the user either fills it in with a form, or imports what they
  already have and only checks the result:

  | Source | How it is read (all on the user's computer) |
  |---|---|
  | Resume PDF | Text and layout extracted with pdf.js (Mozilla, Apache-2.0) |
  | Resume DOCX | Converted to structured text with mammoth.js (BSD-2-Clause), keeping headings and bullets |
  | TXT, Markdown, pasted text | Read as is |
  | LinkedIn data export (the ZIP LinkedIn emails on request) | Its CSV files (Positions, Skills, Certifications, Education...) map field by field |
  | JSON Resume file | Loaded directly |

  The import is rules-based, no AI needed: it finds sections by their headings (Experience,
  Education, Skills, Certifications, and common variants in English), dates by pattern
  ("Oct 2021 – Present", "2021-10", "10/2021"), roles by the line pattern around those dates,
  bullets by their markers, and contact details by pattern (email, phone, URLs). Each field
  gets a confidence mark. The user then sees a **review screen**: the original resume on one
  side, the parsed profile on the other, low-confidence fields highlighted, every field
  editable. Nothing is saved until they accept it.

  What rules get wrong: two-column and heavily designed resumes, tables, text inside images
  (scanned PDFs need OCR, which is out of scope for v1), and role lines with unusual layouts.
  For those, the copy prompt (level 2) can turn the resume text into the profile format, and
  the optional local model or own key (level 3) can do it in one click; both answers go
  through the same review screen. Importing again later shows a diff against the current
  master profile instead of overwriting it.
- **Renderer:** a pure function `render(profile) → { fields, warnings }` per site. It applies
  that site's limits (Upwork title ≤ 70, overview ≤ 5,000, no links; certs without a URL field
  get "Verify: <url>"; Indeed projects become "Project: ..." bullets) and warns when text had to
  be cut or changed.
- **Diff:** after each sync the rendered fields are saved as a snapshot. Next time, the app
  shows per site which fields changed, so the user edits only those forms.
- **Sign-in checklist:** one row per site with a direct link to its edit page and a status
  (not checked, signed in, synced on date). The user signs in in their own browser.
- **Adapter:** knows the site's edit-page URLs, how to find each field (several selector
  strategies: label text, aria-label, name, position), and how to set a value so the site's
  own code notices (native value setter plus input events for React forms; insertText for
  rich-text editors; read back after filling).

### Where it runs

One browser extension (Manifest V3) for Chrome, Edge and Firefox. Its own pages are the app
(profile editor, sync view, checklist, tailoring, linter); content scripts are the adapters.
Data stays in the extension's local storage, with export and import to a JSON file the user
owns. No server.

Why an extension and not a desktop app: the user's sign-in already lives in the browser, the
stores give free auto-update, and there is nothing to install beyond one click. A desktop
wrapper (Tauri) can come later if needed.

## 5. Working without AI: the rules engine

Every feature must work fully with no AI at all. The app ships its own knowledge as data
files, and keeping those files current is maintenance, like keeping the adapters current.

### What ships inside the app

| Data | Source | Licence |
|---|---|---|
| Skills taxonomy (skills, knowledge, alternative labels, 28 languages) | ESCO v1.2.1 (European Commission; page shows "Last update 10/12/2025") | Reuse for any purpose, free, under Commission Decision 2011/833/EU (in force). Conditions: credit the source, mark modified or adapted versions as such, do not distort the meaning; the Commission accepts no liability. The ESCO name and logo are not licensed (Art. 2(2)(a)). |
| Technology and tool names ("Software Skills" file, 31,821 rows), occupation-to-skill links | O\*NET 31.0 Database (U.S. Department of Labor, Employment and Training Administration) | CC BY 4.0 ("O\*NET 31.0 Database Content License"). Conditions: credit the O\*NET 31.0 Database and USDOL/ETA, link the licence, say where changes were made, and use the page's "modified" credit block (USDOL/ETA has not approved the changes). O\*NET is a USDOL/ETA trademark: use it only as an adjective ("includes information from the O\*NET database"). The Career Exploration Tools have a different licence and are not used. |
| Synonyms and spelling variants ("M365" = "Microsoft 365" = "Office 365"; "AD" = "Active Directory") | Written by the project, community contributions | AGPL with the app (data files also offered under CC BY 4.0 so others can reuse them) |
| Linter rules, weak-verb and buzzword lists, prompt templates | Written by the project | Same |

Both licences were read on the sources' own pages on 2026-11-24 (ESCO FAQ and download page,
EUR-Lex text of Decision 2011/833/EU, the Commission legal notice, O\*NET's database licence
and database pages). Both allow reuse, adaptation and redistribution with credit, so the data
can ship inside an AGPL app. The app ships a trimmed subset (skills and tools likely to appear
in resumes and ads), not the full datasets, to keep the extension small. Because a trimmed,
synonym-extended subset is a modified version, the About page and the data files say so and
carry:

- "This service uses the ESCO classification of the European Commission." with a link to
  ec.europa.eu/esco, plus a note that the subset is adapted.
- O\*NET's own "modified use" credit block, copied word for word from its licence page, with
  the CC BY 4.0 link and a link to the list of changes (the build script's output).

Open point: neither source says anything about AGPL. The data files would be shipped under their
own licences next to the AGPL code, not relicensed. Worth a check before the first public
release.

### Job-ad match, step by step

1. **Extract** from the pasted job ad: split into sentences and sections ("requirements",
   "nice to have", "responsibilities" by heading words), then find taxonomy terms by
   longest-match over labels, alternative labels and synonyms, case- and plural-insensitive.
   Unknown capitalised terms and acronyms ("Intune", "SC-300") are kept as candidates.
2. **Weight** each term: required section > responsibilities > nice to have; repeated terms
   weigh more; terms in the job title weigh most.
3. **Match** against the master profile: exact or synonym match in a bullet counts fully, in
   the skills list only counts partly (recruiters and ATS filters both prefer evidence in
   experience), related terms through the taxonomy's broader/narrower links count a little.
4. **Score and explain:** a match percentage, plus three lists: covered (with where), covered
   only in the skills list, and missing. Every number on screen can be clicked to see why.

### What rules can and cannot do

Rules find words, not meaning. They can say "the ad asks for Intune five times and your
resume never mentions it", and "bullet 3 already mentions device management, the closest
place to add it". They cannot write a good new sentence, judge whether a claim is true, or
understand that "kept 300 laptops patched" is evidence of endpoint management unless the
synonym list says so.

So without AI the app does everything except the writing, and keeps that step small:

- **Exact place:** each suggestion has a "Go to bullet" button that opens the right role and
  bullet in the profile editor, with the cursor in it.
- **What to change:** the missing keyword, why it matters (how often and where the ad asks for
  it), and a sentence frame where one fits ("Enrolled [number] devices in Intune and Autopilot").
- **Re-check as you type:** the match score, the linter and the "possibly made up" check update
  live, so the user sees the gap close.
- **Moves the rules can make themselves:** reordering bullets, putting matching skills first,
  hiding roles that match nothing. These are one click each, because they never change wording.

When the change then goes out to the job sites, the per-site levels in section 3 apply: the app
makes the change where the site allows it, and otherwise takes the user to the spot with the
text ready to paste.

### Three levels of help

| Level | What the user needs | What it adds |
|---|---|---|
| 1. Rules only (default) | Nothing | Match, gaps, linter, suggestions of where to change |
| 2. Copy prompt | A free chatbot account of their choice | Ready-made prompt for rewriting, checked on the way back |
| 3. Built-in AI (optional, Pro) | A local model (Ollama, LM Studio) or their own API key | Same prompts, sent from the app at a click, answers checked the same way |

### Copy prompt (level 2)

Wherever AI would help (rewriting a bullet, tailoring to an ad, cover letter, interview prep),
the app builds a prompt the user can paste into any free chatbot (ChatGPT, Claude, Gemini,
Copilot).

- **Contents:** only what the task needs: the relevant resume section, the job ad (trimmed to
  requirements and responsibilities) and the rule checker's findings, e.g. "missing keywords:
  Intune, Autopilot; bullet 3 has no number; do not invent numbers or employers".
- **Short:** a size budget per template so it fits free-tier limits; the job ad is cut first.
- **Fixed output format:** the prompt asks for a numbered list or simple tagged blocks
  (`BULLET 1: ...`), so the answer pastes back cleanly.
- **One button copies it.** The user pastes the answer into the app.
- **Check on the way back:** the rule checker runs on the answer: did the target keywords
  land; did it add numbers, employers, dates or tools that are not in the master profile (a
  "possibly made up" flag on each); is it within length; did it break any linter rule. The user
  accepts, edits or rejects each line.
- **Privacy:** the app itself still sends nothing anywhere. Above the prompt, before any text is
  generated, sits one button: **"Contact info: left out"** / **"Contact info: included"**. It
  covers name, email, phone, address and profile URLs. It starts at "left out", one click flips
  it, and the prompt text is rebuilt on the spot so the user sees exactly what will be copied.
  When left out, the prompt uses placeholders such as `[NAME]` and `[EMAIL]`, and the app puts
  the real values back when the answer is pasted in. The copy screen says plainly that the user
  is choosing to share the rest with the chatbot they pick.
- **Maintained** like the rule set: templates are versioned data files with tests (fixed input
  → prompt within budget; sample answers → parsed correctly).

## 6. Resume tailoring (core feature)

Tailoring is part of version 1, alongside sync.

- **Tailored version per job:** the user pastes a job ad; the app creates a version of the
  master profile for that job. It records only the differences (bullets reordered, hidden or
  reworded; summary changed; skills reordered), so later master edits still flow into it.
- **Rule-driven suggestions:** move matching bullets up; put the ad's top skills first in the
  skills list; hide roles or bullets with no match when the resume runs long; flag missing
  keywords with the closest bullet to edit. The user writes or approves each wording change.
- **Never invent:** the app does not add skills or claims the master profile does not support.
  A missing keyword the user cannot honestly claim stays missing; the app says so.
- **Output:** a clean, ATS-safe PDF from one plain template (single column, real text,
  standard headings), through the browser's print engine. More templates come with the resume
  builder later.
- **Link to the tracker later:** each tailored version keeps the job ad text and date, ready for
  the application tracker.

## 7. Resume linter (advice)

A checker that flags bad practice. Each rule has an ID, a severity, an explanation of why it
matters, and a concrete fix. It runs on the master profile, on every tailored version, and on
anything pasted back from a chatbot.

| Rule | Flags | Fix it suggests |
|---|---|---|
| weak-verb | "Responsible for", "Helped with", "Worked on" at the start of a bullet | Start with what you did: "Migrated", "Cut", "Led" (list of strong verbs by category) |
| no-number | A bullet with no figure in a role where others have one | Add a count, %, time or size if true ("50 to 100 tickets a week") |
| pronoun | "I", "my", "we" in bullets | Drop the pronoun; bullets are implied first person |
| buzzword | "Results-driven", "synergy", "go-getter", "detail-oriented" | Replace with evidence of the trait |
| length | Resume over 2 pages (or 1 for under 5 years); bullets over ~2 lines; summary over ~4 lines | Cut oldest or least relevant first |
| date-gap / date-format | Overlapping or missing dates; "2021" in one entry and "Mar 2021" in another; end before start | Use one format; explain gaps in a line if needed |
| ats-break | Tables or columns in the PDF template, text in headers or images, unusual section headings, special bullets | Use standard headings and the plain template |
| contact | Missing email or phone; unprofessional email; full street address | Add or trim |
| tense | Past tense in a current role or present tense in a past one | Match tense to dates |
| duplicate | Same bullet in two roles | Keep it where it fits best |
| site-limit | Text over a site's limit or a link where the site rejects links | Shorter version for that site |

Rules are data (patterns, word lists, thresholds) plus small functions where needed, with
test cases for every rule (good and bad examples). Thresholds vary by region where advice
differs (e.g. photo and date of birth: expected in some countries, a problem in AU/NZ/US).

## 8. Maintenance (part of the product)

Four things go stale, and each has an owner, tests and a release path:

| What | How it goes stale | How we keep it current |
|---|---|---|
| Site adapters | Sites change edit pages | Self-check before every fill, privacy-safe reports, canary runs, selector packs |
| Skills data and synonyms | New tools and job titles appear (e.g. a renamed Microsoft product) | Rebuild the subset from each new ESCO and O\*NET release; synonym pull requests; a "unknown terms seen in pasted ads" list the user can choose to submit |
| Linter rules | Advice changes; false positives | Every rule has examples as tests; user can mute a rule and optionally report why |
| Prompt templates | Free-tier limits and chatbot behaviour change | Versioned templates with size budgets and paste-back parser tests |

Adapter details:

1. **Self-check on every fill.** Before filling, the adapter checks the expected fields are
   there. If not, it does not guess: it shows "this page changed", falls back to copy mode,
   and offers a one-click report.
2. **Privacy-safe reports.** The report opens a prefilled issue with the site, adapter version
   and a structural fingerprint of the form (field types and labels, never values). Nothing is
   sent without the user clicking.
3. **Canary runs.** A maintainer script (Playwright, run on the maintainer's own signed-in
   browser, weekly and before each release) opens each edit page, checks every selector and
   fills nothing. It runs locally, at human pace, on the maintainer's own accounts. No shared
   test accounts and no cloud crawler, which the sites' terms forbid.
4. **Data packs.** Selectors, rules, synonyms and prompt templates are JSON files separate from
   code. MV3 forbids remote code but allows remote data, so a fixed pack can be published as a
   signed JSON file and picked up in minutes, without waiting for store review. This is opt-in;
   by default the extension only updates through the store.
5. **Fast store releases.** Small data-only releases, automated publishing to the Chrome Web
   Store, Edge Add-ons and Firefox Add-ons from CI, plus a GitHub release with the unpacked
   build for people who sideload.
6. **Ownership.** Each adapter lists a maintainer. Sites with no maintainer are marked
   "community" and default to copy mode.

## 9. Feature roadmap

| Order | Feature | Notes |
|---|---|---|
| v1 | **Master profile and sync** | Sections 4 and 7 |
| v1 | **Tailoring per job, with job-ad match and linter (rules only)** | Sections 5 to 7, one plain PDF template |
| v1.x | **Copy prompt** | Between rules only and built-in AI; free AI help without a key (built 2026-11-25) |
| v1.x | **Fill button in the field, with Undo** | Per-site opt-in, like a password manager's button (built 2026-11-25). Free |
| v1.x | **Fill whole form** | One click fills every recognised field of the open form; the user still presses Save. Free (built 2026-11-25: text fields only, picks the profile entry from the form, Undo whole form) |
| v1.x | **Guided run** | The app goes through every site with changes: opens each edit form, fills it, the user checks and presses Save, the app marks it synced and moves on. Free (built 2026-11-25: one step per edit form, signed-in sites only, bar on the page) |
| v1.x | **Site-adaptive tailoring** | Each site gets a notes file of what is different there: character limits per field, how a field takes text (Indeed's descriptions are bullet lists, OnlineJobs.ph wants the experience inside its profile description), field quirks (Upwork's City, Jobstreet's job-title-only Edit buttons), what the site has no field for. Testing and real use add to it. The user picks **up to 3 preferred roles**. Each site's text is then built from the master profile, fitted to that site's notes and pointed at the preferred roles: free (rules) picks, orders and trims what is already in the profile (most relevant roles and skills first, bullets cut to fit a limit, never words the user did not write); Pro (built-in AI) can also reword. Asked by Lester 2026-11-25 (built 2026-11-30: notes in `extension/lib/site-notes.js`, rules in `fit.js`, roles picker on the Profile tab; rewording seam ready for Pro) |
| v2 | **Pro: built-in AI** | Local model (Ollama, LM Studio) or the user's own API key; rewrites, tailoring and cover letters inside the app; off by default, never required for the free features |
| v2 | Resume builder | More templates and layouts from the master profile |
| v2 | Application tracker | Applications, stages, contacts, follow-up reminders (browser notifications); import from a spreadsheet; linked to tailored versions |
| v3 | Cover letter and interview prep | Templates filled from the profile and the ad; rules-based question lists from the ad's skills (free); copy prompt (free) and built-in AI (Pro) on top |
| Later | Fully automatic sync (experimental) | Fills and presses Save on its own. Opt-in per site with the risk stated plainly, never on OnlineJobs.ph, not sold (section 11). Level A sites (an official API or terms that allow it) get it as a normal feature |

Later: more sites (candidates: Glassdoor, Kalibrr, Wellfound, Freelancer.com, Fiverr), and the
GitHub profile README as a target.

## 10. Version 1 scope

In:

- Master profile in JSON Resume format: edit in a plain form, export.
- Import from a resume PDF, DOCX or TXT, a LinkedIn data export, or a JSON Resume file, with the
  review screen before anything is saved.
- Renderers for LinkedIn, Indeed, Upwork, SEEK/Jobstreet/Jobsdb and OnlineJobs.ph covering:
  headline/title, summary/overview, work history, skills, certifications, education, languages,
  projects (where the site has no projects field, the documented workaround).
- Per-site warnings when limits force a change.
- "What changed since last sync" per site and per field.
- Sign-in checklist with a direct link to each edit page.
- Extension: "Fill" on the open edit form for summary, title and one work entry at a time; copy
  buttons for every field; never saves.
- Reminders for things it cannot do: "re-upload your resume PDF on SEEK", "turn off Notify
  network on LinkedIn".
- Tailoring: paste a job ad, see match score and gaps, reorder/hide/reword into a tailored
  version, export a plain PDF.
- Linter on the master profile and each tailored version.

Out (for now): copy prompt (v1.x), built-in AI, more templates, tracker, cover letters, mobile,
any server or account, file uploads, adding or deleting entries on the site.

Done when the author's own profile goes through it end to end: every site's form filled
correctly with a human pressing Save, and one real job ad turned into a tailored PDF.

## 11. Business model (decided)

| Option | How it pays | For | Against |
|---|---|---|---|
| Pure FOSS + donations | GitHub Sponsors, Ko-fi, Open Collective | Simple, matches the local-only promise, best portfolio story | Donations rarely cover maintenance |
| Open core + paid hosted tier | Free local app; paid cloud tier (sync across devices, hosted AI, scheduled breakage alerts) | Recurring revenue tied to real hosting costs | Needs a server, accounts, privacy policy, support |
| Open source + paid binaries | Source free; signed builds cost a small one-time fee | Pays for convenience, not features | Paid browser extensions are awkward; people build from source |

| Open core + Pro add-on | Free AGPL extension; a separate paid Pro add-on unlocked by an offline licence key | Pays for real extra value; no server or account needed; keeps the local-only promise | Pro code is not AGPL, so outside contributions need a contributor agreement |

**Decision, revision 4 (Lester, 2026-11-25): open core with a Pro tier built around the user's
own AI.** This replaces the 2026-11-24 decision (AGPL core with donations, optional hosted tier
later), which stays below for the record.

| Tier | What is in it |
|---|---|
| **Free (AGPL-3.0)** | Everything that keeps the user's accounts safe: master profile, import, renderers, diff, Fill per field and in the field (with Undo), fill whole form, guided run, job-ad match, tailoring, linter, copy prompt, plain PDF. Donations welcome. |
| **Pro (paid add-on)** | Built-in AI with the user's own model: a local one (Ollama, LM Studio) or their own API key. Rewrites, tailoring and cover letters inside the app instead of the copy-prompt round trip, with the same made-up checks. Also scheduled reminders and the self-check reports (section 8). |
| **Fully automatic (experimental, not sold)** | The app fills and presses Save on its own. Opt-in per site, with the risk stated in plain words, never on OnlineJobs.ph. |

Why full automation is not the paid feature: on sites whose terms ban automation (LinkedIn,
Upwork, OnlineJobs.ph; section 3) it can get users' accounts restricted, and charging for it
would make Resumecho a business selling a tool to get around those rules: a target for the
sites, a likely rejection in the Chrome and Edge stores, and refund trouble. Where a site allows
it (level A), full automation is a normal free feature. Not legal advice.

How Pro is built and sold:

- The free extension stays AGPL. Pro is a separate add-on that the free app loads when present.
  Lester owns the copyright, so he can license Pro differently; any outside contribution to the
  free code needs a contributor agreement (CLA) that keeps this possible.
- The licence key is checked offline (a signed key), so Pro needs no account, no server and no
  phone-home. Nothing leaves the computer, same as the free app.
- No feature of the free app depends on AI, Pro or a server.

Before taking any payment: choose a payment provider that issues signed keys, write the
Pro licence terms and a refund policy, check tax and business registration in the Philippines,
and check what the Chrome and Edge stores require for paid add-ons.

Previous decision (Lester, 2026-11-24): a free **AGPL-3.0** core with donations, plus an
optional paid hosted tier later. AGPL keeps any hosted copy open, which protects that tier from
a closed fork. The code keeps storage behind an interface, and no feature of the local app will
ever depend on the server or on AI.

## 12. Phase 2 prototype (after this brief is approved)

- `profile/` the author's master profile in JSON Resume format, built from the CV (kept out of
  git; a fictional sample profile ships in the repo).
- `src/renderers/` one renderer per site with its limits, plus unit tests.
- `src/diff` snapshot and field-level diff.
- `src/match` job-ad keyword extraction and scoring over a small starter taxonomy (IT support
  skills from ESCO and O\*NET plus a synonym list).
- `src/lint` the first linter rules (weak-verb, no-number, pronoun, buzzword, length, dates).
- `extension/` an MV3 extension: app page (checklist, diff, match, lint, copy buttons) and a
  fill action for at least LinkedIn's About and one other site's summary field.
- README with install (load unpacked), run and test steps.
- Plain JavaScript modules and Node's built-in test runner; no build step for the prototype.

## 13. Open questions for Lester

1. **Name (decided 2026-11-24).** Resumecho. resumecho.com was unregistered on 2026-11-24
   (Verisign RDAP); Lester buys it at the end of November. The code is public on GitHub.
2. **LinkedIn level.** Your decision is level B (fill, you save). LinkedIn's help page names
   extensions that "automate activity", and filling may count. Keep B, or start LinkedIn at
   level C with B as an opt-in?

## Sources (read 2026-11-24)

- Teal: help.tealhq.com/en/articles/9530153-teal-vs-teal
- Jobscan: app.jobscan.co/plan; jobscan.co/linkedin-optimization
- Huntr: huntr.co/pricing
- LoopCV: loopcv.pro/pricing
- FastApply: fastapply.co
- Kickresume: kickresume.com/en/pricing/
- Resume Worded: resumeworded.com/linkedin-review
- LinkedIn: linkedin.com/legal/user-agreement (§8.2); linkedin.com/help/linkedin/answer/a1341387
- Indeed: indeed.com/legal (Terms of Service, updated 29 Sep 2026)
- Upwork: upwork.com/legal; support.upwork.com articles 43342677368467 ("Use bots and other
  automation properly") and 17652357074451 ("Guidelines for using Google Chrome extensions")
- SEEK: au.seek.com/terms (updated 20 Jul 2026); Jobstreet: ph.jobstreet.com/terms
- OnlineJobs.ph: onlinejobs.ph/terms
- ESCO: esco.ec.europa.eu/en/about-esco/faq (licence answer and credit wording);
  esco.ec.europa.eu/en/use-esco/download (v1.2.1, last update 10/12/2025);
  eur-lex.europa.eu/eli/dec/2011/833/oj (Decision 2011/833/EU, Art. 2, 4, 6);
  commission.europa.eu/legal-notice_en
- O\*NET: onetcenter.org/license_db.html (O\*NET 31.0 Database Content License, CC BY 4.0,
  trademark rules); onetcenter.org/database.html (31.0 files, "Software Skills")
