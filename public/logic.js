// Calculs purs : utilisés par la page et par les tests
export const STOP = 0.08;
// Le stop suiveur ne regarde pas les sommets d'avant cette date : aucun stop n'était posé
export const SUIVI = '2026-12-13';
// Actions suivies (offre gratuite Twelve Data : bourses américaines)
export const LISTE = [
  ['Microsoft', 'MSFT', 'US5949181045'], ['Apple', 'AAPL', 'US0378331005'], ['Alphabet', 'GOOGL', 'US02079K3059'],
  ['Nvidia', 'NVDA', 'US67066G1040'], ['Visa', 'V', 'US92826C8394'], ['Mastercard', 'MA', 'US57636Q1040'],
  ['Costco', 'COST', 'US22160K1051'], ['Coca-Cola', 'KO', 'US1912161007'], ['Johnson & Johnson', 'JNJ', 'US4781601046'],
  ['Texas Instruments', 'TXN', 'US8825081040'],
];

// Cours seulement (pas d'idées d'achat) : cotations de New York, une action pour une action
export const AUTRES = {
  US88160R1014: 'TSLA', NL0010273215: 'ASML', NL0000226223: 'STM', DK0062498333: 'NVO',
};

export function lireCSV(texte) {
  const lignes = [];
  let l = [], c = '', q = false;
  const t = texte.replace(/^﻿/, '');
  const sep = t.split('\n')[0].includes(';') ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; }
    else if (x === '"') q = true;
    else if (x === sep) { l.push(c); c = ''; }
    else if (x === '\n') { l.push(c.replace(/\r$/, '')); lignes.push(l); l = []; c = ''; }
    else c += x;
  }
  if (c || l.length) { l.push(c); lignes.push(l); }
  const [tete, ...reste] = lignes;
  return reste.filter(r => r.length > 1).map(r => Object.fromEntries(tete.map((n, i) => [n.trim(), r[i] ?? ''])));
}

// Positions encore détenues, au prix de revient moyen (frais compris)
export function positions(rows) {
  if (!rows.length || !['datetime', 'type', 'symbol', 'shares', 'amount', 'category'].every(k => k in rows[0]))
    throw new Error('Ce n’est pas l’export de transactions Trade Republic.');
  const p = new Map(), aVerifier = new Set();
  for (const r of [...rows].sort((a, b) => a.datetime.localeCompare(b.datetime))) {
    const n = Math.abs(Number(r.shares));
    if (!r.symbol || !n || r.category === 'CASH') continue;
    const x = p.get(r.symbol) || { isin: r.symbol, nom: r.name || r.symbol, n: 0, cout: 0, depuis: r.datetime.slice(0, 10) };
    if (r.asset_class === 'FUND') x.fonds = true;
    if (r.type === 'BUY') {
      if (x.n < 1e-9) x.depuis = r.datetime.slice(0, 10);
      x.n += n; x.cout += Math.abs(Number(r.amount)) + Math.abs(Number(r.fee) || 0);
    } else if (r.type === 'SELL') {
      const part = x.n ? Math.min(1, n / x.n) : 0;
      x.cout -= x.cout * part; x.n -= Math.min(n, x.n);
    } else { aVerifier.add(x.nom); }
    p.set(r.symbol, x);
  }
  return { lignes: [...p.values()].filter(x => x.n > 1e-6), aVerifier: [...aVerifier] };
}

const moyenne = a => a.reduce((s, x) => s + x, 0) / a.length;
// serie = [{d, c}] du plus ancien au plus récent
export function tendance(serie) {
  if (!serie || serie.length < 200) return null;
  const c = serie.map(x => x.c), prix = c.at(-1);
  const m50 = moyenne(c.slice(-50)), m200 = moyenne(c.slice(-200)), haut = Math.max(...c.slice(-252));
  return { prix, date: serie.at(-1).d, m50, m200, haut, monte: prix > m50 && m50 > m200, presDuHaut: prix >= haut * 0.9 };
}

// 3 idées maximum ; aucune si le marché baisse
export function idees(series, comptes, marche) {
  const m = tendance(marche);
  if (!m || m.prix < m.m200) return [];
  return LISTE.flatMap(([nom, sym]) => {
    const t = tendance(series[sym]), v = comptes?.[nom]?.v;
    if (!t || !v || !(v['o.c'] >= 18) || !(v['o.roe'] >= 17) || !t.monte || !t.presDuHaut) return [];
    return [{ nom, sym, prix: t.prix, date: t.date, benef: v['o.c'] }];
  }).sort((a, b) => b.benef - a.benef).slice(0, 3);
}

// Stop : 8 % sous le prix d'achat, puis il monte avec le cours (jamais l'inverse)
export function sortie(ligne, prixEUR, serie) {
  const achat = ligne.cout / ligne.n;
  // Fonds (ETF) : pas de règle de vente. Le nom sert pour les imports déjà enregistrés.
  if (ligne.fonds ?? /\((Acc|Dist)\)/.test(ligne.nom)) return { achat, stop: null, vendre: false, suit: false };
  let sommet = Math.max(achat, prixEUR ?? 0);
  if (serie?.length && prixEUR) {
    const apres = serie.filter(x => x.d >= ligne.depuis && x.d >= SUIVI).map(x => x.c);
    if (apres.length) sommet = Math.max(sommet, Math.max(...apres) / serie.at(-1).c * prixEUR);
  }
  const stop = sommet * (1 - STOP);
  return { achat, stop, vendre: prixEUR != null && prixEUR <= stop, suit: sommet > achat * 1.0001 };
}

// Journal des conseils : -8 % = perdu, +20 % = gagné
export function noter(journal, nouvelles, series) {
  const j = journal.map(x => {
    if (x.res) return x;
    for (const p of (series[x.sym] || []).filter(p => p.d > x.date)) {
      if (p.c <= x.prix * (1 - STOP)) return { ...x, res: 'perdu' };
      if (p.c >= x.prix * 1.2) return { ...x, res: 'gagné' };
    }
    return x;
  });
  for (const i of nouvelles) if (!j.some(x => x.sym === i.sym && !x.res)) j.push({ sym: i.sym, prix: i.prix, date: i.date });
  return j;
}
