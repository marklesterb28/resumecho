// The skills list used for job-ad matching: the hand-written list first (it wins on any
// clash), then products generated from the O*NET 31.0 Database (skills-onet.js,
// tools/build-skills.mjs), then knowledge skills from ESCO (skills-esco.js, tools/pull-esco.mjs
// and tools/build-esco.mjs). Each generated file carries its credit and list of changes.
import { PROJECT_SKILLS } from './skills-project.js';
import { ONET_SKILLS } from './skills-onet.js';
import { ESCO_SKILLS } from './skills-esco.js';

export const SKILLS = [...PROJECT_SKILLS, ...ONET_SKILLS, ...ESCO_SKILLS];

export const SKILLS_CREDITS = [
  'This app includes information from the O*NET 31.0 Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license. O*NET® is a trademark of USDOL/ETA. Resumecho has modified all or some of this information. USDOL/ETA has not approved, endorsed, or tested these modifications.',
  'This service uses the ESCO classification of the European Commission. Resumecho uses a modified version: English knowledge skills only, filtered and with added short names.',
];
