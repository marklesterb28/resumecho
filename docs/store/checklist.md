# What only Lester can do (store submission checklist)

Claude prepared the files; nothing has been submitted.

## Before anything

- [ ] **Approve the name.** Proposed (already in the manifest): "Resumecho: One Resume for Job Profiles". Or just "Resumecho".
- [x] Privacy policy is public on GitHub Pages: https://marklesterb28.github.io/resumecho/site/privacy.html (contact is GitHub Issues). Both stores need this URL. Needs Pages enabled on the repo (docs folder).
- [ ] Read `listing.md`: approve the "not affiliated, use at your own risk" wording and the privacy answers.

## Chrome Web Store

- [ ] Create a developer account in the Chrome Web Store developer dashboard with a Google account (a separate one for the project is tidier).
- [ ] Pay the **one-time US$5** registration fee (your card).
- [ ] Turn on 2-step verification on that Google account (required to publish) and verify the contact email.
- [ ] Build the zip: `node tools/build-store.mjs`, then upload `dist/resumecho-chrome-0.1.0.zip` (`dist/` is not committed).
- [ ] Paste the listing text, category, single purpose and permission reasons from `listing.md`.
- [ ] Upload the screenshots and promo tile from `docs/store/screenshots/`.
- [ ] Fill the Privacy practices tab and paste the privacy-policy URL.
- [ ] Choose visibility (Unlisted is good for a first trial), then press **Submit for review**. Review can take days.

## Edge Add-ons

- [ ] Register at Microsoft Partner Center for Edge Add-ons with a Microsoft account (free) and complete the identity form.
- [ ] Upload `dist/resumecho-edge-0.1.0.zip`, paste the same text, screenshots and policy URL.
- [ ] In the certification notes say that site access is optional and asked per site at runtime.
- [ ] Submit.

## Firefox (later)

- [ ] Free developer account at addons.mozilla.org. Needs its own zip: the build script only makes Chrome/Edge (it strips the Firefox `gecko` id and `background.scripts`).

## After approval

- [ ] Install from the store in a clean browser profile and test once with the sample profile.
- [ ] Add the store links to the README and showcase page.
- [ ] Raise `version` in `extension/manifest.json` for every update (stores reject a repeated version).
- [x] The live-site screenshots (real names) were removed from `docs/shots/` and the README. Retake any new ones with the sample profile only.

## Good to know

- This version has no paid tier: do not mention Pro in the listing.
