// Site notes: what is different about each job site, kept as data (BRIEF §9, site-adaptive
// tailoring). Testing and real use add to these; a site change is a change here, not in code.
//
// One entry per site the user sees. `site` names the renderer and the entry in sites.js that
// does the work; Jobstreet and Jobsdb share SEEK's profile, so they take SEEK's notes (`extends`)
// and add only what differs.
//
// fields[key]:
//   max       character limit (absent = no known limit; nothing is trimmed)
//   maxItems  item limit for a list field
//   verified  true when the limit was checked on the live site
//   noLinks   the site rejects links in this field
//   format    how the field takes text:
//               'line'            one line; flagged when too long, never cut
//               'paragraph'       free text; trimmed by whole sentences from the end
//               'bullets'         a lead line, then one bullet per achievement; trimmed by whole bullets
//               'with-experience' the profile description also carries the roles (OnlineJobs.ph)
//               'place-only'      a city or region only, no "Remote"
//               'list'            one item per line
//   mark      the bullet mark for 'bullets'
//   swap      characters the site rejects, mapped to what it accepts instead (applied to the general headline)
//
// job      where a job ad is on the page, for the Save this job button (tracker ticket 4). Read only when the
//          user clicks it, and only these places:
//            pages    URL patterns (regex source, matched on path + query) that are a job page
//            title, company, ad   CSS selectors, tried in order; the first with text wins
//            link     selectors for the job's own link, used as its address when a side panel keeps the list page's URL
//            paste    true: the site's terms bar automated means, so nothing is read; the user pastes the ad in
//          Selectors were checked on the live sites on 2026-12-01 (ticket 8); "@title" and "@title[n]" read the page title.
//
// quirks   things to know when filling (shown to the user, used by the fill adapter later)
// noField  what the site has no field for, and where that information goes instead
// nuances  prompts the site shows that are not plain fields (ticket 06), told to the user, never clicked
//            where, what, advice  plain words for the user
//            safeToAct            true: Resumecho may handle it itself; false: only the user decides
//            appears              a regex source, tested against the open form's text to pick when to show it
// entryList  where the user's own list of entries is (pages: path regexes); read only on the user's click

const BASE = {
  linkedin: {
    site: 'linkedin',
    name: 'LinkedIn',
    job: {
      pages: ['^/jobs/view/', '[?&]currentJobId='],
      // Live 2026-12-01: class names are now scrambled; the page title is "Job title | Company | LinkedIn".
      title: ['@title[0]', '.job-details-jobs-unified-top-card__job-title', '.jobs-unified-top-card__job-title', 'h1'],
      company: ['@title[1]', 'a[href*="/company/"]', '.job-details-jobs-unified-top-card__company-name'],
      ad: ['[data-testid="expandable-text-box"]', '.jobs-description__content', '#job-details', '.jobs-description'],
    },
    fields: {
      headline: { max: 220, verified: true, format: 'line' },
      about: { max: 2600, verified: true, format: 'paragraph' },
      'work.title': { max: 100, verified: true, format: 'line' },
      'work.description': { max: 2000, verified: true, format: 'bullets', mark: '• ' },
      'project.description': { max: 2000, verified: true, format: 'paragraph' },
      // Measured live 2026-12-07 (docs/research/linkedin-fields.md). The contact limit has no renderer
      // field yet; it is recorded here for when that form is filled.
      'course.name': { max: 255, verified: true, format: 'line' },
      'course.number': { max: 25, verified: true, format: 'line' },
      'award.title': { max: 255, verified: true, format: 'line' },
      'award.issuer': { max: 255, verified: true, format: 'line' },
      'award.description': { max: 2000, verified: true, format: 'paragraph' },
      'publication.title': { max: 255, verified: true, format: 'line' },
      'publication.publisher': { max: 255, verified: true, format: 'line' },
      'publication.description': { max: 2000, verified: true, format: 'paragraph' },
      'testScore.title': { max: 255, verified: true, format: 'line' },
      'testScore.score': { max: 20, verified: true, format: 'line' },
      'testScore.description': { max: 2000, verified: true, format: 'paragraph' },
      'volunteer.description': { max: 2000, verified: true, format: 'paragraph' },
      'project.name': { max: 255, verified: true, format: 'line' },
      'cert.credentialId': { max: 80, verified: true, format: 'line' },
      'education.grade': { max: 80, verified: true, format: 'line' },
      'education.activities': { max: 500, verified: true, format: 'paragraph' },
      'education.description': { max: 1000, verified: true, format: 'paragraph' },
      'contact.address': { max: 220, verified: true, format: 'line' },
      skills: { maxItems: 100, verified: true, format: 'list' },
    },
    quirks: [
      'Every edit form has "Notify network": it should be off before Save.',
      'The position description is a rich-text editor labelled "Highlights, maximum 2,000 characters".',
      'Long text typed in can lose letters, so the fill reads the field back.',
      'The top skills shown on the profile are the first ones listed.',
    ],
    noField: [
      'No separate client field: a contractor\'s client goes on the first line of the description.',
    ],
    entryList: { pages: ['/details/experience'] },
    nuances: [
      { where: 'Add language form', appears: 'Duolingo', safeToAct: false,
        what: 'Offers "Add Duolingo Score" (a link out of LinkedIn that shares data with a third party).',
        advice: 'Optional. Worth it only if you took the Duolingo English Test and want a verified badge. Resumecho never clicks it.' },
      { where: 'Language proficiency', appears: 'Native or bilingual proficiency|Professional working proficiency', safeToAct: true,
        what: 'LinkedIn has five levels, not your resume\'s wording.',
        advice: 'Resumecho maps your fluency onto the five. Check the level when it is not obvious.' },
      { where: 'Experience and education forms', appears: 'Notify network', safeToAct: false,
        what: 'A "Notify network" switch, off by default.',
        advice: 'Keep it off so a bulk update does not spam your connections. Resumecho never switches it on.' },
      { where: 'New role form', appears: 'End current position', safeToAct: false,
        what: 'An extra box "End current position as of now" appears while "I currently work here" is ticked.',
        advice: 'Never tick it: it ends your existing job on your profile. Resumecho never ticks it.' },
      { where: 'Role form, Highlights', appears: 'Upgrade to Premium', safeToAct: false,
        what: 'An inline "Upgrade to Premium" link beside Highlights.',
        advice: 'Skip unless you have Premium. It is a link, not a blocker.' },
      { where: 'Project form', appears: 'Associated with', safeToAct: true,
        what: '"Associated with" lists your own roles and schools.',
        advice: 'Pick the matching role.' },
      { where: 'Contact info', appears: 'Restart Premium|Premium trial|1-month free trial', safeToAct: false,
        what: 'A Premium offer banner.',
        advice: 'Ignore it. It is a banner, not a blocker.' },
      { where: 'Project form', appears: 'Add contributor', safeToAct: false,
        what: '"Add contributor" tags your connections and notifies them.',
        advice: 'Leave it alone.' },
      { where: 'Banner camera menu', appears: 'Create a slideshow', safeToAct: false,
        what: '"Create a slideshow" is a Premium feature.',
        advice: 'Skip unless you have Premium.' },
      { where: 'About', appears: 'Writing suggestions', safeToAct: false,
        what: '"Writing suggestions" is a Premium feature.',
        advice: 'Skip unless you have Premium.' },
      { where: 'Profile photo', appears: 'Open to work|Add frame|Frames', dialogOnly: true, safeToAct: false,
        what: 'Frames and filters in the photo editor.',
        advice: 'A plain photo is the safe professional default. A frame such as "Open to work" changes how recruiters read your profile, so you decide.' },
      { where: 'Skills', appears: 'Suggested based on your profile', safeToAct: true,
        what: 'Suggested skill chips under "Suggested based on your profile".',
        advice: 'Add only those your resume proves. The first three listed show on your profile.' },
    ],
  },
  indeed: {
    site: 'indeed',
    name: 'Indeed',
    job: {
      pages: ['^/viewjob', '[?&]vjk='],
      // Live 2026-12-01: new test ids first, the older ones kept as fallbacks.
      title: ['[data-testid="vj-job-title"]', '[data-testid="jobsearch-JobInfoHeader-title"]', '.jobsearch-JobInfoHeader-title'],
      company: ['[data-testid="company-info-metadata"] a[href*="/cmp/"]', '[data-testid="inlineHeader-companyName"]', '[data-company-name="true"]'],
      ad: ['.simple-job-description-html', '#jobDescriptionText', '.jobsearch-JobComponent-description'],
    },
    fields: {
      headline: { format: 'line' },
      about: { format: 'paragraph' },
      'work.description': { format: 'bullets', mark: '• ' },
      skills: { format: 'list' },
    },
    quirks: [
      'Work descriptions read best as bullet lists.',
      'Summary and Additional info are rich-text boxes with no length limit or counter (checked live 2026-11-30).',
      'The profile form lists no work-experience entries (live check 2026-11-30: "Missing work experience" and an Add button), so job title, company and description limits are unmeasured.',
      'Never touch Indeed Apply: only the profile form is filled.',
    ],
    noField: [
      'No projects section: projects go in "Additional Info" as "Project: ..." bullets.',
      'No URL field on certifications: the description ends with "Verify: <url>".',
    ],
  },
  upwork: {
    site: 'upwork',
    name: 'Upwork',
    job: {
      // Live 2026-12-01: job URLs look like /jobs/Some-Title_~0221.../ and the page has no h1; the page title is the job title.
      // The client's company name is not shown to freelancers, so the company usually stays empty.
      // The search page opens a job in a side panel and keeps its own address plus ?job-details-viewer=; the panel
      // is [data-test="job-details-viewer"] (its title is an h3, and the list tiles use the same data-test names).
      pages: ['^/jobs/.*~', '^/freelance-jobs/apply/', '[?&]job-details-viewer='],
      title: ['[data-test="job-details-viewer"] [data-test="job-title"]', '[data-test="job-title"]', 'h1', '@title'],
      company: ['[data-test="client-company-name"]', '[data-qa="client-company-name"]'],
      ad: ['[data-test="job-details-viewer"] [data-test="job-description-content"]', '[data-test="job-description-content"]', '[data-test="Description"]', '[data-test="job-description-text"]'],
      link: ['[data-test="job-details-viewer-open-in-new-window"]'], // an <a> beside the panel's header, not inside the viewer div
    },
    fields: {
      // Upwork's title box takes keyboard characters only (live 2026-12-01). Rejected: · • → – — ’ ™ é % @ <
      // ("unsupported special characters"). Accepted: & | / + ( ) : " # * _ ~. Only the first group is swapped;
      // % @ < and accented letters have no safe stand-in, so they are left for the user to fix.
      headline: { max: 70, verified: true, format: 'line', swap: { '·': '|', '•': '|', '→': '->', '–': '-', '—': '-', '’': "'", '™': '' } },
      about: { max: 5000, verified: true, noLinks: true, format: 'paragraph' },
      'work.description': { format: 'bullets', mark: '• ' },
      'work.location': { format: 'place-only' },
      'other.subject': { max: 70, verified: true, format: 'line' },
      skills: { format: 'list' },
    },
    quirks: [
      'The City box takes a place only: "(remote)" is dropped and "Remote" is left out.',
      'After a fill, Save may not register: type a space then Backspace in the field.',
      'The first skills listed are the ones clients see first.',
    ],
    noField: [
      'Portfolio items and their thumbnails have no text field to fill: edit them by hand.',
      'The overview takes no links: they are removed.',
    ],
  },
  seek: {
    site: 'seek',
    name: 'SEEK',
    job: {
      // The home page and search list show the open job in a side panel with no job id in the address.
      pages: ['/job/[0-9]+', '[?&]jobId=', '^/$', '^/jobs'],
      title: ['[data-automation="job-detail-title"]'],
      link: ['[data-automation="job-detail-title"] a', 'a[data-automation="job-detail-title"]'],
      company: ['[data-automation="advertiser-name"]'],
      ad: ['[data-automation="jobAdDetails"]'],
    },
    fields: {
      // 700 read live on Jobstreet PH 2026-11-30 (536 typed + 164 left) and confirmed on SEEK AU 2026-12-01 (counter 0 at 700, -1 at 701). No character was rejected while typing (· • → – — ’ ™ é % @ < & |).
      about: { max: 700, verified: true, format: 'paragraph' },
      'work.description': { format: 'bullets', mark: '• ' },
      skills: { format: 'list' },
    },
    quirks: [
      'The summary is a plain box with an unlabelled characters-left counter; the role description is a custom editor that takes "•" bullets as text. Job title and company are autocomplete boxes. No limits found on them (checked live on SEEK AU and Jobstreet PH, 2026-11-30).',
      'One profile is shared by SEEK AU/NZ, Jobstreet and Jobsdb: edit once, spot-check one other site.',
      'Upload the new resume PDF and delete the old copy.',
    ],
    noField: [
      'No headline field.',
      'No website field and no URL field on certifications: the description says "Verify: <url>".',
      'Languages have no proficiency field.',
    ],
  },
  onlinejobs: {
    site: 'onlinejobs',
    name: 'OnlineJobs.ph',
    job: {
      paste: true,
      pages: ['^/jobseekers/job/', '^/jobs/'],
    },
    fields: {
      headline: { format: 'line' },
      // 7,000 read live 2026-11-30 from the box's own counter ("3,309/7,000"); no maxlength attribute.
      about: { max: 7000, verified: true, format: 'with-experience' },
      'work.description': { format: 'bullets', mark: '- ' },
      skills: { format: 'list' },
    },
    quirks: [
      'www.onlinejobs.ph/jobseekers/info redirects to an error page; the working route is "Edit Profile" on v2.onlinejobs.ph/jobseekers.',
      'The Job title box is the only headline field; its helper text asks for skills. No limit or counter on it.',
      'Visitors read the profile description first and often nothing else, so the roles go in it too.',
      'URLs in the description show as "----------" to visitors without OnlineJobs Pro.',
      'Copy mode by default: the terms ask for use "without the use of any automated means".',
    ],
    noField: [
      'No per-role description shown on the public profile: the EXPERIENCE list in the description carries it.',
    ],
  },
};

const EXTRA = {
  jobstreet: {
    extends: 'seek',
    name: 'Jobstreet',
    quirks: [
      'The Edit buttons in Career history name only the job title, not the company: match roles by title and dates.',
    ],
    noField: [],
  },
  jobsdb: {
    extends: 'seek',
    name: 'Jobsdb',
    quirks: [
      'Runs on the same platform as Jobstreet: the Edit buttons name only the job title.',
    ],
    noField: [],
  },
};

function inherit(id, extra) {
  const base = BASE[extra.extends];
  return {
    site: base.site,
    name: extra.name,
    job: base.job,
    fields: base.fields,
    quirks: [...base.quirks, ...extra.quirks],
    noField: [...base.noField, ...extra.noField],
    nuances: base.nuances || [],
    entryList: base.entryList || null,
  };
}

export const SITE_NOTES = {
  ...BASE,
  ...Object.fromEntries(Object.entries(EXTRA).map(([id, x]) => [id, inherit(id, x)])),
};

/** The notes for one site id (a notes id such as "jobstreet", or a renderer id such as "seek"). */
export function notesFor(id) {
  return SITE_NOTES[id] || null;
}

/** The field rules for one field on one site, or {} when the notes say nothing. */
export function fieldNote(id, key) {
  return notesFor(id)?.fields?.[key] || {};
}

/** Where a job ad is on a site's pages (see "job" above), or null. Accepts a notes id or a renderer id. */
export function jobFor(id) {
  return notesFor(id)?.job || null;
}

/** The nuances (non-field prompts) for one site, or []. */
export function nuancesFor(id) {
  return notesFor(id)?.nuances || [];
}

/** Character and item limits only, in the shape sites.js has always used. */
export function limitsFor(id) {
  const out = {};
  for (const [key, f] of Object.entries(notesFor(id)?.fields || {})) {
    if (f.max || f.maxItems) {
      out[key] = { verified: Boolean(f.verified) };
      if (f.max) out[key].max = f.max;
      if (f.maxItems) out[key].maxItems = f.maxItems;
      if (f.noLinks) out[key].noLinks = true;
    }
  }
  return out;
}
