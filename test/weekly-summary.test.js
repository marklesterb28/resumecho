import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weeklySummary, adTextUsage, pruneAdText, STALE_DAYS } from '../extension/lib/weekly-summary.js';

const NOW = Date.parse('2026-12-01T10:00:00Z');
const DAY = 86400000;
const mk = (id, o = {}) => ({ id, title: id, company: 'Acme', status: 'saved', appliedAt: null, followUpAt: null, adText: '', updatedAt: NOW, ...o });

test('empty or missing state gives zeros', () => {
  const s = weeklySummary({ items: [] }, NOW);
  assert.equal(s.total, 0);
  assert.equal(s.applied[7], 0);
  assert.deepEqual(s.followUpsDue, []);
  assert.equal(weeklySummary(undefined, NOW).total, 0);
});

test('counts by status', () => {
  const s = weeklySummary({ items: [mk('a'), mk('b', { status: 'applied' }), mk('c', { status: 'applied' })] }, NOW);
  assert.deepEqual(s.byStatus, { saved: 1, applied: 2 });
});

test('applied counts use the applied date, 7 and 30 day windows', () => {
  const items = [mk('a', { status: 'applied', appliedAt: NOW - 2 * DAY }), mk('b', { status: 'applied', appliedAt: NOW - 20 * DAY }), mk('c', { status: 'applied', appliedAt: NOW - 40 * DAY }), mk('d')];
  const s = weeklySummary({ items }, NOW);
  assert.equal(s.applied[7], 1);
  assert.equal(s.applied[30], 2);
});

test('interviews, offers and replies use recent change', () => {
  const items = [
    mk('a', { status: 'interview', updatedAt: NOW - DAY }),
    mk('b', { status: 'offer', updatedAt: NOW - 10 * DAY }),
    mk('c', { status: 'rejected', updatedAt: NOW - 3 * DAY }),
    mk('d', { status: 'interview', updatedAt: NOW - 60 * DAY }),
  ];
  const s = weeklySummary({ items }, NOW);
  assert.deepEqual(s.moved[7], { interviews: 1, offers: 0, replies: 2 });
  assert.deepEqual(s.moved[30], { interviews: 1, offers: 1, replies: 3 });
});

test('follow-ups due: open only, today or earlier, oldest first', () => {
  const items = [
    mk('late', { status: 'applied', followUpAt: NOW - 2 * DAY }),
    mk('later', { status: 'saved', followUpAt: NOW - DAY }),
    mk('future', { status: 'applied', followUpAt: NOW + DAY }),
    mk('closed', { status: 'rejected', followUpAt: NOW - DAY }),
    mk('none', { status: 'applied' }),
  ];
  assert.deepEqual(weeklySummary({ items }, NOW).followUpsDue.map((i) => i.id), ['late', 'later']);
});

test('stale: applied or interview untouched for the threshold, oldest first', () => {
  const items = [
    mk('old', { status: 'applied', updatedAt: NOW - (STALE_DAYS + 5) * DAY }),
    mk('edge', { status: 'interview', updatedAt: NOW - STALE_DAYS * DAY }),
    mk('fresh', { status: 'applied', updatedAt: NOW - DAY }),
    mk('savedOld', { status: 'saved', updatedAt: NOW - 90 * DAY }),
    mk('closed', { status: 'rejected', updatedAt: NOW - 90 * DAY }),
  ];
  assert.deepEqual(weeklySummary({ items }, NOW).stale.map((i) => i.id), ['old', 'edge']);
});

test('adTextUsage counts saved ads and characters', () => {
  assert.deepEqual(adTextUsage({ items: [mk('a', { adText: 'abcd' }), mk('b'), mk('c', { adText: 'xy' })] }), { count: 2, chars: 6 });
});

test('pruneAdText clears only finished applications by default and does not mutate', () => {
  const state = { version: 1, items: [mk('a', { status: 'rejected', adText: 'ad' }), mk('b', { status: 'applied', adText: 'ad' }), mk('c', { status: 'withdrawn', adText: '' })] };
  const { state: next, removed } = pruneAdText(state, undefined, NOW + 5);
  assert.equal(removed, 1);
  assert.equal(next.items[0].adText, '');
  assert.equal(next.items[0].updatedAt, NOW + 5);
  assert.equal(next.items[1].adText, 'ad');
  assert.equal(state.items[0].adText, 'ad');
});

test('pruneAdText can target every status', () => {
  const state = { version: 1, items: [mk('a', { status: 'applied', adText: 'ad' }), mk('b', { status: 'saved', adText: 'ad' })] };
  assert.equal(pruneAdText(state, ['saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn'], NOW).removed, 2);
});
