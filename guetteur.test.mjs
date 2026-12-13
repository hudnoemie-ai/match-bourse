import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aSignaler } from './guetteur.mjs';
test('signale une hausse fraîche une seule fois', () => {
  const now = 1e12, q = { c: 10, dp: 6, t: now / 1000 - 60 };
  assert.equal(aSignaler(q, false, now), true);
  assert.equal(aSignaler(q, true, now), false);
  assert.equal(aSignaler({ ...q, dp: 4 }, false, now), false);
  assert.equal(aSignaler({ ...q, t: now / 1000 - 4000 }, false, now), false);
});
