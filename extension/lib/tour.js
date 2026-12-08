// The sample walkthrough: which steps there are and when it shows. Pure, so it can be
// tested without a browser. `step` is a number (0-based) while the tour is open, else null.
export const TOUR_STEPS = [
  {
    tab: 'tailor',
    title: 'Tailor your resume to a job',
    text: 'Paste a job ad here and Resumecho shows which of its skills your profile already proves. For now, press "Try a sample ad" to see how it works.',
  },
  {
    tab: 'sync',
    title: 'See what would be filled in',
    text: 'Below the table, "Show fields" lists exactly what Resumecho would put into each job site. Nothing is sent anywhere. Pick a site to look.',
  },
  {
    tab: 'sync',
    title: 'Keep your sites up to date',
    text: 'Each site gets a status here. After you fill a site and press Save on it yourself, tick "Mark as synced". Next time only the changes show up.',
  },
  {
    tab: 'sync',
    title: 'Or let it run for you',
    text: 'The "Automatic mode" box at the top of this tab does the filling and the Save presses for you, at a human pace, with a Stop button. You turn it on for one site at a time, after reading that site\'s risk notice. It never presses Apply, Send or Connect.',
  },
];

// Start by itself only for someone who has not seen the tour; replay always starts it.
export function shouldStartTour({ settings, replay = false } = {}) {
  return replay || !(settings && settings.tourSeen);
}

export function tourView(step) {
  if (!Number.isInteger(step) || step < 0 || step >= TOUR_STEPS.length) return null;
  return { index: step, total: TOUR_STEPS.length, ...TOUR_STEPS[step], isFirst: step === 0, isLast: step === TOUR_STEPS.length - 1 };
}

// null means the tour is finished.
export const nextStep = (step) => (step + 1 < TOUR_STEPS.length ? step + 1 : null);
export const prevStep = (step) => Math.max(0, step - 1);
