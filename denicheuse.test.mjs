import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choisir } from './denicheuse.mjs';
test('garde la petite entreprise rentable qui grandit, écarte les autres', () => {
  const m = (...v) => new Map(v.map((x, i) => [i + 1, x]));
  const r = choisir({ cotees: [1, 2, 3, 4].map(cik => ({ cik, nom: 'E' + cik, ticker: 'T' + cik })),
    flottant: m(5e8, 5e9, 5e8, 5e8), ventes: m(30e6, 30e6, 30e6, 90e6), ventesAvant: m(20e6, 20e6, 20e6, 20e6),
    ventesT2: m(26e6, 26e6, 26e6, 26e6), ventesT2Avant: m(20e6, 20e6, 20e6, 20e6), profits: m(3e6, 3e6, -1, 3e6) });
  assert.deepEqual(r.map(x => [x.ticker, x.croissance, x.avant, x.marge]), [['T1', 50, 30, 10]]);
});
test('écarte une croissance achetée par rachat', () => {
  const m = v => new Map([[1, v]]);
  const base = { cotees: [{ cik: 1, nom: 'E', ticker: 'T' }], flottant: m(5e8), ventes: m(40e6), ventesAvant: m(20e6), ventesT2: m(30e6), ventesT2Avant: m(20e6), profits: m(3e6) };
  assert.equal(choisir(base).length, 1);
  assert.equal(choisir({ ...base, survaleur: m(30e6), survaleurAvant: m(1e6) }).length, 0);
});
