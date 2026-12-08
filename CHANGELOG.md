# Changelog

All notable changes to Resumecho. Newest first. Versions follow the store listings.

## 0.2.0 (2026-12-08)

### Automatic fill (level A)

- New per-site level **Automatic**: Resumecho fills the open form and saves it for you, step by step.
- Never silent. You accept a per-site risk notice first, you start every run, it works at human
  pace, shows a **Stop** button, and reads each field back after saving.
- Interruptions (captcha, sign-in, a site prompt) pause the run and tell you what to do. Press
  **Continue** and it resumes from the same step. It never solves a captcha.
- It never presses Apply, Submit application, Send or Connect, and never turns "Notify network" on.
- A step that cannot be automated falls back to Fill (you save) or Copy.
- Site access is **optional and asked per site** at the moment you need it (new optional
  `https://*/*` host permission). Nothing is granted at install.

### Match a job (was Tailor)

- Paste a job ad **or a link to it**; Resumecho reads the ad from the page (new ad-link reader).
- The tab is renamed **Match a job**.

### One place to edit your resume

- The Advice tab is merged into **Profile**: a collapsible Advice panel at the top (findings,
  **Mute rule**, per-role chatbot rewrite prompt). Old `#lint` links land on Profile.
- Each role now has **Advice** and **Tailor to a job** buttons beside it.

### Fixing gaps

- Missing-data screen: one-click gap fixes, clearer guidance on what each site needs, and a
  widget that explains the nuances of each field.

### Import

- Review screen after importing a PDF/DOCX/text resume: your original on the left, the read
  profile as an editable form on the right.
- Fields the importer was unsure of are marked **check** with **Fix this** and **This is right**.
- Clicking a field highlights where it came from in the original text.
- Saving over an existing profile warns you how many roles change and asks you to confirm.
- Parser fixes for dates, titles and company lines.

### Fill engine and sites

- Fillers for select, checkbox, switch, radio and month/year controls, with undo.
- LinkedIn renderers: typeahead, upload flows, language form, pause/resume, save-time notes.
- Indeed: field catalogue, preferences forms and nuances.
- Resume builder: themes, ATS check, Markdown and plain-text export.
- Welcome screen, first-run tour and README updated for the new flow.

### Under the hood

- Tests grew to 427 passing (new suites for automatic fill, ad links, gap fixes, review screen).
- Screenshot tool updated for the merged tabs.

## 0.1.0

First public release: one master profile (JSON Resume), fill and copy for LinkedIn, Indeed,
Upwork, SEEK/Jobstreet/Jobsdb and OnlineJobs.ph, tailoring to a pasted ad, resume linter, CLI.
Live on Microsoft Edge Add-ons and Firefox Add-ons.
