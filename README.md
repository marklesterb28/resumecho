# Resumecho

![resumecho: one resume, every job site, local-only, no AI needed](docs/brand/banner.png)

**One resume, every job site.** Keep a single master resume on your own computer and push it to
your profiles on LinkedIn, Indeed, Upwork, SEEK / Jobstreet / Jobsdb and OnlineJobs.ph, each in
the shape and limits that site accepts. Tailor it to a job ad and get plain advice on common
resume mistakes.

Local-only · free · no AI needed · never presses Save for you

> **Status:** v0.2.0 ([changelog](CHANGELOG.md)), free and open source. Live on [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/resumecho-one-resume-for/fnhfemaalmkecfpkaigbcdfjplnofpdb) and [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/resumecho-one-resume/). The Chrome Web Store listing is still in the works (the one-time developer fee is not paid yet); Chrome users can load it unpacked in about two minutes.
> Website: https://marklesterb28.github.io/resumecho/ · [Privacy policy](https://marklesterb28.github.io/resumecho/site/privacy.html) · Bugs and ideas: [Issues](https://github.com/marklesterb28/resumecho/issues) · Support: [Ko-fi](https://ko-fi.com/marklesterb28) · [GitHub Sponsors](https://github.com/sponsors/marklesterb28).
> The product plan is in [BRIEF.md](BRIEF.md).

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Supported sites](#supported-sites)
- [Install](#install)
- [Sync your profiles](#sync-your-profiles)
- [Privacy and permissions](#privacy-and-permissions)
- [Command line](#command-line)
- [Profile format](#profile-format)
- [Development](#development)
- [Tested on live sites](#tested-on-live-sites)
- [Known gaps](#known-gaps)
- [Credits and licence](#credits-and-licence)
- [Support](#support)

---

## What it does

### Your profile
- **One master profile** in [JSON Resume](https://jsonresume.org/schema) format, with per-site
  wording where a site needs it.
- **Import** a resume (PDF, Word, text or pasted), a LinkedIn data export (.zip) or a JSON Resume
  file. It is read by rules on your computer, and a review screen shows the original beside what
  was read, with unsure fields marked, before anything is saved.
- **Edit** as a form or as one big text box; edits carry over when you switch.

### Syncing to job sites
- **Each site's version**, built to its limits: Upwork's 70-character title, LinkedIn's
  2,600-character About, certificate links as "Verify: url" where there is no URL field, and so on.
- **What changed** since your last sync, per site and per field, down to the word.
- **Fill on your click:** a small ⇄ button inside the site's own fields (like a password
  manager's) or the toolbar popup. Fill one field or the **whole form** at once; Resumecho works
  out which role the form is for. Every fill can be undone, and **you** press Save.
- **Guided run:** walks you through every site with changes, one edit form at a time. The page
  dims and the button to click lights up with "Click here". Fill, check, press Save on the site,
  then **Saved**, and it moves on.

### Tailoring and advice
- **Job-ad match without AI:** finds the skills an ad asks for and checks your profile for
  evidence (shown in a role, only listed, or missing).
- **Tailored version per job,** stored as differences from your master, printed to a plain
  ATS-safe PDF.
- **Resume advice:** 12 rules, each with why it matters and what to do instead.
- **Copy prompt:** a ready prompt for any free chatbot to rewrite a role or tailor wording. Your
  contact details are left out, and the answer is checked for made-up numbers, tools and names
  before you use it.

---

## Screenshots

**In the app** (fictional sample profile, Terminal theme)

| | |
|---|---|
| ![The Sync tab: each site's status, what changed, and the guided run](docs/shots/app-sync.png) | ![The Advice tab: resume rules with why and what to do instead](docs/shots/app-advice.png) |
| **Sync:** each site's status and what changed since the last sync. | **Advice:** each rule says why it matters and what to do instead. |
| ![A guided run: the page dims and the role's Edit button is lit with "Click here"](docs/shots/guided-run.png) | ![The ⇄ menu on the test page, with Whole form and one role's fields](docs/shots/inline-menu.png) |
| **Guided run:** the page dims and the button to click lights up. | **The ⇄ menu** on the test page used for development. |

**Light theme** (the Plain theme in light mode; switch themes with the button at the top right of the app)

| | |
|---|---|
| ![The Sync tab in the light Plain theme](docs/shots/app-sync-light.png) | ![The Advice tab in the light Plain theme](docs/shots/app-advice-light.png) |

To retake the app shots: `node tools/serve.mjs`, then `node tools/screenshots.mjs`.

---

## Supported sites

| Site | Mode | Notes |
|---|---|---|
| LinkedIn | Fill | Headline, About, roles (bullets kept one per line), projects |
| Indeed | Fill | Descriptions are bullet lists: each line becomes its own bullet. Projects go in "Additional Info" |
| Upwork | Fill | No links in the overview; City takes a place only, never "Remote" |
| SEEK / Jobstreet / Jobsdb | Fill | One profile across all three; same-named roles are told apart by company |
| OnlineJobs.ph | Copy | Its terms ask for no automated means, so it starts copy-only. One profile description that carries your experience |

Any site can be switched between fill and copy on the Sync tab.

---

## Install

### Store status

| Browser | Status (December 2026) |
|---|---|
| **Microsoft Edge** | **Live.** [Install from Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/resumecho-one-resume-for/fnhfemaalmkecfpkaigbcdfjplnofpdb). |
| **Mozilla Firefox** | **Live.** [Install from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/resumecho-one-resume/). |
| **Google Chrome** | **Still in the works.** The Chrome Web Store needs a one-time developer fee that is not paid yet. Load it unpacked for now (below). |

On Chrome, or if you want the source version, you can load Resumecho unpacked. It is the
same extension, and your data stays on your computer either way.

### Try it now: load it unpacked (about two minutes)

**Step 1. Get the files**
1. Open <https://github.com/marklesterb28/resumecho>.
2. Click the green **Code** button, then **Download ZIP**.
3. Open your Downloads folder, right-click the ZIP, and choose **Extract All** (Mac: double-click it).
   Put the result somewhere you will keep it, such as Documents. **Do not delete this folder
   afterwards:** the browser reads the extension from it.

Inside you will find a folder named `extension`. That is the one the browser needs.

**Step 2. Load it in your browser**

*Chrome*
1. Type `chrome://extensions` in the address bar and press Enter.
2. Turn on **Developer mode** (switch at the top right).
3. Click **Load unpacked**, pick the `extension` folder, and click **Select Folder**.

*Edge*
1. Type `edge://extensions` in the address bar and press Enter.
2. Turn on **Developer mode** (switch at the left or bottom).
3. Click **Load unpacked**, pick the `extension` folder, and click **Select Folder**.

*Firefox 142 or newer*
1. Type `about:debugging#/runtime/this-firefox` in the address bar and press Enter.
2. Click **Load Temporary Add-on...**
3. Open the `extension` folder and pick the file `manifest.json`.
4. Firefox removes temporary add-ons when it closes, so repeat these steps next time. (The
   store version, once approved, stays installed.)

**Step 3. Start using it**
1. Click the puzzle-piece (Extensions) icon in the toolbar and pin **Resumecho**.
2. Click the Resumecho button, then **Open app**.
3. On the **Profile** tab, import your resume, check what was read, and save. Or try the
   sample profile first.

**Updating:** download the new ZIP, replace the old folder, then on the extensions page click
the reload arrow on Resumecho (Firefox: load it again).

**Turn on the ⇄ button per site (optional):** on the **Sync** tab, tick **Fill button: on the
page** for a site and allow it when the browser asks. Reload any tab of that site that is
already open.

> After reloading the extension, also reload (F5) an open app tab. An app tab left open across
> a reload loses its connection, and its switches then do nothing.

---

## Sync your profiles

**Guided run (recommended)**
1. On the **Sync** tab, tick **signed in** for each site you use.
2. Press **Start guided run**. It opens the first edit page and lights up the button to click.
3. Open the form, press **Fill this form** in the bar (or use the toolbar popup), check the text.
4. Press **Save on the site**, then **Saved**. **Skip** leaves a form for next time.

**One field at a time**
1. **Sync** tab → **Open edit page** for a site, open an edit form, click into a field.
2. Press the ⇄ button in the field (or the toolbar button) and **Fill** or **Copy**.
3. Check it, press Save on the site, then **Mark as synced** in the app. Next time only changed
   fields are highlighted.

---

## Privacy and permissions

- **No server, no account, no telemetry.** Your data stays in the extension's local storage and
  in files you export.
- **Three permissions at install:** `storage` (your data), `activeTab` and `scripting` (to fill
  the tab you are on, only when you click). No site access until you click or turn a site on.
- **Per-site access is yours to give and take back.** On a site you allowed, a small script waits
  until you click into a field it recognises, reads only that field's labels, and never presses
  Save. Its button and menu live in a sealed-off shadow root the page cannot read.
- **Plays nicely with password managers** (KeePassXC-Browser, Bitwarden, 1Password, LastPass,
  Proton Pass, Dashlane): the ⇄ button steps aside from their icons and the site's own clear
  button, never shows on password or card fields, and never blocks their clicks or keys.

---

## Command line

Node 20 or newer, no dependencies.

```powershell
node bin/resumecho.mjs render profile/me.json linkedin   # or upwork, indeed, seek, onlinejobs, all
node bin/resumecho.mjs diff profile/me.json linkedin
node bin/resumecho.mjs mark-synced profile/me.json all
node bin/resumecho.mjs lint profile/me.json
node bin/resumecho.mjs match profile/me.json extension/data/sample-job-ad.txt
node bin/resumecho.mjs checklist profile/me.json
```

Put real profiles in `profile/`, which is gitignored along with `*.snapshots.json`.

---

## Profile format

Standard JSON Resume, plus two optional extension points:

```jsonc
"work": [{
  "name": "Wellington Management (contracted through Cognizant)",
  "position": "Senior Systems Engineer, Service Desk",
  "startDate": "2021-10", "endDate": "2023-07",
  "highlights": ["..."],
  // per-item, per-site overrides; { "skip": true } leaves the item off that site
  "x-sites": { "linkedin": { "name": "Cognizant", "firstLine": "Client: Wellington Management." } }
}],
"x-resumecho": { "sites": {
  "upwork": { "headline": "...", "summary": "...", "skills": ["..."], "languageNames": { "Filipino": "Tagalog" },
              "editUrl": "https://www.upwork.com/freelancers/~...", "otherExperiences": [{ "subject": "...", "description": "..." }] },
  "indeed": { "location": "Manila" }
}}
```

A fictional example is in `extension/data/sample-profile.json`.

---

## Development

```powershell
npm test
```

93 unit tests cover the renderers and limits, diff, job-ad matching and the skills data, the
guided run, the manifest, tailoring, the copy prompt, every advice rule (a bad and a good example
each) and import (dates, headings, PDF line building including two columns, DOCX, ZIP, CSV and
the LinkedIn export).

**Browser fixtures:** serve the repo with `node tools/serve.mjs`, then open

| Page | Checks |
|---|---|
| `test/fill-fixture.html` | The fill adapter: import `/extension/lib/fill.js` from the console |
| `test/inline-fixture.html` | The ⇄ button and menu, Fill whole form, modal dialogs. Add `?mode=copy` (copy-only), `?fillers=1` (fake Bitwarden and KeePassXC icons) or `?run=1` (a guided run at a role step) |

`tools/probe-fields.js` lists a live edit page's fields and labels, read-only.

---

## Tested on live sites

All in Chrome on 2026-11-25, filled and undone, **nothing saved**.

| Site | Checked |
|---|---|
| LinkedIn | ⇄ Fill and Undo in the About editor; whole form on Edit role (right role picked, bullets one per line); guided run bar with Fill, Undo, Skip, Stop; spotlight on the intro, About and each role |
| Indeed | Summary; whole form on Edit work experience, with bullets as a real list and an exact Undo |
| Upwork | Title, overview, whole form on Edit employment (Company and Title boxes included); City filled as "Miami, FL" from "Miami, FL (Remote)", then an exact Undo |
| Jobstreet | Whole form on Edit role, exact Undo; the toolbar popup's whole-form box with Fill → Undo |
| OnlineJobs.ph | Copy in the profile-description dialog (it stays open) |

**Not yet tried live:** pressing **Saved** in a guided run (it means a real save).

---

## Known gaps

- **Text fields only.** Dates, dropdowns and checkboxes ("I currently work here") stay for you.
- **Fields are found by their labels.** A field Resumecho does not recognise gets no ⇄ button;
  use the toolbar popup there. The spotlight needs the site's buttons to be named "Edit …" or
  "Show all …".
- **Copy-only steps** (skills, languages, certifications) still mean copying from the popup.
- **Copy prompt:** two templates so far (rewrite a role, tailor to an ad). Its made-up check
  catches numbers, known tools and capitalised names, not a claim in plain lowercase words, so read
  every line.
- **Import:** no scanned PDFs (no text layer) or old .doc files. Two roles on one line with two
  date ranges keep only the first (the review screen says so).
- **Profile form** shows the common fields only; per-site settings are in the Text box view.
- **Not built yet:** the self-check reports (BRIEF section 8), cover letters and interview prep.
- **Skills list:** 94 hand-written entries, 2,592 software names from O\*NET and 2,515 knowledge
  skills from ESCO (rebuilt with the scripts in `tools/` from inputs in gitignored `data-src/`).
  The Philippine PSF and PSOC are not added: PSF states no reuse licence.

---

## Credits and licence

**Data**
- O\*NET 31.0 Database, CC BY 4.0. The credit is in `extension/data/skills-onet.js` and on the
  app's About tab.
- ESCO classification, European Commission, reused under Commission Decision 2011/833/EU. This
  service uses the ESCO classification of the European Commission; Resumecho uses a modified
  version (see `extension/data/skills-esco.js`).

**Font**
- `extension/fonts/DepartureMono-Regular.otf`: [Departure Mono](https://departuremono.com) by Helena Zhang,
  SIL Open Font License 1.1 (licence alongside, `OFL.txt`). Used for the brand, headings and tabs; body text stays in the system font.

**Code**
- `extension/vendor/pdfjs/`: Mozilla pdf.js (pdfjs-dist 6.5.438), Apache License 2.0, licence
  file alongside. Only the two built files are included.

**Licence:** GNU Affero General Public License v3.0 or later. See [LICENSE](LICENSE).


## Support

Resumecho is free and open source, made by one person. Bug reports, ideas and donations all help it move forward.

- [Report a bug or idea](https://github.com/marklesterb28/resumecho/issues)
- [Support on Ko-fi](https://ko-fi.com/marklesterb28)
- [Sponsor on GitHub](https://github.com/sponsors/marklesterb28)
