import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOUR_STEPS, shouldStartTour, tourView, nextStep, prevStep } from '../extension/lib/tour.js';

test('starts for a new user, not once seen', () => {
  assert.equal(shouldStartTour({ settings: {} }), true);
  assert.equal(shouldStartTour({ settings: { tourSeen: true } }), false);
  assert.equal(shouldStartTour(), true);
});
test('replay always starts', () => {
  assert.equal(shouldStartTour({ settings: { tourSeen: true }, replay: true }), true);
});
test('has four steps, on the tailor then sync tabs', () => {
  assert.deepEqual(TOUR_STEPS.map((s) => s.tab), ['tailor', 'sync', 'sync', 'sync']);
});
test('view numbers steps and flags first and last', () => {
  const v = tourView(0);
  assert.equal(v.index, 0); assert.equal(v.total, 4); assert.equal(v.isFirst, true); assert.equal(v.isLast, false);
  assert.equal(tourView(3).isLast, true);
});
test('view is null when closed or out of range', () => {
  for (const s of [null, undefined, -1, 4, 1.5, 'x']) assert.equal(tourView(s), null);
});
test('next moves on and ends after the last step', () => {
  assert.equal(nextStep(0), 1);
  assert.equal(nextStep(2), 3); assert.equal(nextStep(3), null);
});
test('back never goes before the first step', () => {
  assert.equal(prevStep(2), 1);
  assert.equal(prevStep(0), 0);
});
