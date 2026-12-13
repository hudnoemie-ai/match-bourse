import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireCSV, positions, tendance, idees, sortie, noter } from './public/logic.js';
const head = '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency"';
const row = (d, cat, type, n, amount, fee = '') => `"${d}T10:00:00Z","${d}","DEFAULT","${cat}","${type}","STOCK","Apple","US0378331005","${n}","","${amount}","${fee}","","EUR"`;
const serie = (n, f) => Array.from({ length: n }, (_, i) => ({ d: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), c: f(i) }));

test('positions : prix moyen, vente partielle, dividende ignoré', () => {
  const csv = [head, row('2026-01-02', 'TRADING', 'BUY', '2', '-200', '-1'), row('2026-02-02', 'TRADING', 'BUY', '2', '-300', '-1'),
    row('2026-03-02', 'CASH', 'DIVIDEND', '4', '3'), row('2026-04-02', 'TRADING', 'SELL', '-1', '150', '-1')].join('\r\n');
  const { lignes, aVerifier } = positions(lireCSV(csv));
  assert.equal(lignes[0].n, 3);
  assert.equal(lignes[0].cout, 376.5);
  assert.deepEqual(aVerifier, []);
});
test('positions : tout vendu, et mauvais fichier', () => {
  const csv = [head, row('2026-01-02', 'TRADING', 'BUY', '1', '-100'), row('2026-01-03', 'TRADING', 'SELL', '-1', '110')].join('\n');
  assert.equal(positions(lireCSV(csv)).lignes.length, 0);
  assert.throws(() => positions(lireCSV('a,b\n1,2')), /Trade Republic/);
});
test('stop : fixe puis suiveur, et alerte de vente', () => {
  const l = { n: 2, cout: 200, depuis: '2026-01-01' };
  assert.equal(sortie(l, 100).stop, 92);
  assert.equal(sortie(l, 91).vendre, true);
  const s = sortie(l, 120, [{ d: '2027-01-05', c: 150 }, { d: '2027-01-06', c: 120 }]);
  assert.equal(s.stop, 138);
  assert.equal(s.vendre, true);
});
test('idées : règles, marché en baisse, 3 maximum', () => {
  const up = serie(260, i => 100 + i), down = serie(260, i => 400 - i);
  const comptes = Object.fromEntries(['Apple', 'Visa', 'Nvidia', 'Costco'].map((n, i) => [n, { v: { 'o.c': 20 + i, 'o.roe': 30 } }]));
  const series = { AAPL: up, V: up, NVDA: up, COST: up };
  assert.deepEqual(idees(series, comptes, up).map(x => x.nom), ['Costco', 'Nvidia', 'Visa']);
  assert.equal(idees(series, comptes, down).length, 0);
  assert.equal(idees({ AAPL: down }, comptes, up).length, 0);
  assert.equal(tendance(serie(100, i => i)), null);
});
test('journal : perdu, gagné, pas de doublon', () => {
  const j = [{ sym: 'A', prix: 100, date: '2026-01-01' }, { sym: 'B', prix: 100, date: '2026-01-01' }];
  const r = noter(j, [{ sym: 'C', prix: 1, date: '2026-01-02' }], { A: [{ d: '2026-01-02', c: 91 }], B: [{ d: '2026-01-02', c: 121 }] });
  assert.deepEqual(r.map(x => x.res), ['perdu', 'gagné', undefined]);
  assert.equal(noter(r, [{ sym: 'C', prix: 2, date: '2026-01-03' }], {}).length, 3);
});
test('stop : les sommets d’avant le suivi ne comptent pas, aucun stop sur un ETF', () => {
  const l = { nom: 'Apple', n: 2, cout: 200, depuis: '2026-01-01' };
  const s = sortie(l, 95, [{ d: '2026-05-01', c: 200 }, { d: '2026-12-11', c: 95 }]);
  assert.equal(s.stop, 92);
  assert.equal(s.vendre, false);
  assert.equal(sortie({ ...l, fonds: true }, 10).vendre, false);
  assert.equal(sortie({ ...l, nom: 'FTSE All-World USD (Acc)' }, 10).stop, null);
});
