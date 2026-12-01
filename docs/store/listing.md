# Store listing draft (Chrome Web Store and Edge Add-ons)

Status: DRAFT for Lester to review. Nothing has been submitted.
The same text works for both stores. Limits: name 75 characters, short description 132.

## Name

**Resumecho: One Resume for Job Profiles** (38 characters, set in `extension/manifest.json`).

Why: "Resumecho" is the brand; the second part says what it does. It contains no job-site name,
which stores reject as implying endorsement. If Lester prefers it plain: just "Resumecho".

## Short description (the manifest `description`)

> One master resume, synced to your job-site profiles and tailored per job. Local-only: nothing leaves your computer.

## Category

- Chrome Web Store: **Workflow & Planning** (alternative: Productivity)
- Edge Add-ons: **Productivity**

## Long description

Keep one master resume on your own computer and fill it into your job-site profiles, one
field at a time, instead of retyping it on every site.

WHAT IT DOES
- One master profile (the open JSON Resume format). Import from a PDF, Word file, LinkedIn data export or plain text, or start from a sample.
- Fills your own profile edit forms on supported job sites when you click: field by field, or a whole form. Every fill can be undone. The site's own Save button stays yours to press.
- Shows what changed since you last synced a site, so next time only the differences need attention.
- Tailors your resume to a job ad you paste in: finds the skills it asks for, checks your profile for evidence, and suggests what to move, show or hide. It never adds a skill you have not claimed.
- Advice tab: a plain-rules check of your resume (weak wording, missing numbers, length, gaps).
- Applications tab: save jobs you apply for, track their status, import a CSV, and turn on optional follow-up reminders.
- A "copy prompt" you can paste into any chatbot you already use, if you want AI help. Contact details are left out by default, and the answer is checked for invented numbers or employers.

LOCAL-ONLY, NO ACCOUNT
Everything stays in your browser's own storage on your computer. There is no Resumecho account, no server, no analytics, no tracking and no AI subscription. Nothing is sent anywhere. See the privacy policy.

YOU STAY IN CONTROL
Resumecho acts only when you click, on one form at a time, at human pace. It reads only the edit form you have open. It never signs in for you and never stores or types passwords. It asks for access to a job site only when you choose to use it there, and you can take that access back in your browser at any time.

WORKS WITH (once you grant each site)
LinkedIn, Indeed, Upwork, SEEK, Jobstreet, Jobsdb and OnlineJobs.ph. On OnlineJobs.ph it shows where each answer goes and copies it for you to paste, instead of filling.

OPEN SOURCE
The free core is licensed AGPL-3.0-or-later.

NOT AFFILIATED, USE AT YOUR OWN RISK
Resumecho is an independent project. It is not affiliated with, endorsed by or sponsored by LinkedIn, Indeed, Upwork, SEEK, Jobstreet, Jobsdb, OnlineJobs.ph or any other job site. All names belong to their owners and are used only to say which sites it can fill. Job sites have their own terms of use, and some limit automated tools. You use Resumecho at your own risk and are responsible for following each site's terms. Resumecho helps you type less; you review and save every change yourself.

Skill lists are derived from ESCO (European Commission) and O*NET (U.S. Department of Labor), used under their licences. See the About tab for credits.

(Chrome allows 16,000 characters for this field; this is about 2,500.)

## Single purpose statement (Chrome asks for this)

> Resumecho keeps one master resume on the user's computer, fills it into the user's own job-site profile forms when they click, and helps tailor the resume to a job ad.

## Permission justifications (paste into the Chrome boxes)

| Permission | One-line reason |
|---|---|
| `storage` | Saves the user's master profile, settings and saved applications on their own computer. Nothing is sent anywhere. |
| `activeTab` | Lets the toolbar button act on the tab the user is looking at, only after they click it. |
| `scripting` | Runs the fill code in the current job-site tab when the user clicks Fill, and adds the small in-field fill button on sites the user enabled. |
| Optional site access: `*.linkedin.com`, `*.indeed.com`, `*.upwork.com`, `*.seek.com.au`, `*.seek.co.nz`, `*.seek.com`, `*.jobstreet.com`, `*.jobsdb.com`, `*.onlinejobs.ph` | Asked one site at a time, only when the user chooses to use Resumecho on that site, so it can read the open edit form and fill it. Not granted at install; the user can revoke it in the browser. |
| Optional `alarms` | Optional follow-up reminders: a timer that checks which saved applications are due. Asked only when the user turns reminders on. |
| Optional `notifications` | Shows a reminder as a desktop notification. Asked together with alarms, at first use, only when the user turns reminders on. |

Remote code: **No.** All code ships inside the extension (the PDF reader is a local copy in `extension/vendor/pdfjs`).

Note for reviewers: the manifest declares no required host permissions and no content scripts.
All site access is optional and requested at runtime from a user click.

## Privacy questionnaire answers (Chrome "Privacy practices" tab)

| Question | Answer |
|---|---|
| Does the extension collect or use user data? | It handles the user's resume and job-application notes, but only on their own computer. Nothing is transmitted to the developer or any third party. |
| Data types | The developer collects none. If the form forces a choice, the data handled locally is "Personally identifiable information" and "Website content" (the open edit form); state that it is never transmitted. Tick nothing else. |
| Sold to third parties? | No |
| Used or transferred for purposes unrelated to the single purpose? | No |
| Used or transferred to determine creditworthiness or for lending? | No |
| Uses remote code? | No |
| Privacy policy URL | https://marklesterb28.github.io/resumecho/site/privacy.html |

Tick the three Limited Use certifications (not sold, not used for unrelated purposes, not used
for credit). All true. Edge asks the same in plain words: the developer collects no personal
information; all data stays on the device.

## Screenshots and tile (`docs/store/screenshots/`)

All 1280x800, made from the fictional sample profile (Alex Rivera). No real names, no third-party logos.

1. `1-sync.png`: Sync tab, per-site status and modes
2. `2-tailor.png`: Tailor to a job ad, match score and skills
3. `3-advice.png`: Advice tab
4. `4-profile.png`: Profile editor
- `promo-tile-440x280.png`: Chrome "small promo tile" (source: `promo-tile.html`).

Regenerate: `node tools/serve.mjs 8792`, then `node tools/screenshots.mjs --store`.

Made: the 1400x560 marquee tile (`docs/store/screenshots/marquee-tile-1400x560.png`, Chrome; Edge's large tile can use the same image).
Screenshot 1 shows a "Profile saved." toast at the bottom, harmless. Site names appear as plain
text in the Sync table, which is fine for saying what is supported.
