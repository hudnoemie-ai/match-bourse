// Lit les comptes publiés à la SEC et écrit public/data.json
import { writeFile } from 'node:fs/promises';

const CIK = { Microsoft: 789019, Apple: 320193, Alphabet: 1652044, Nvidia: 1045810, Visa: 1403161, Mastercard: 1141391,
  Costco: 909832, 'Coca-Cola': 21344, 'Johnson & Johnson': 200406, 'Texas Instruments': 97476,
  ASML: 937966, SAP: 1000184, 'Novo Nordisk': 353278 };
const TAGS = {
  rev: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet', 'Revenue'],
  op: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
  net: ['NetIncomeLoss', 'ProfitLossAttributableToOwnersOfParent', 'ProfitLoss'],
  eq: ['StockholdersEquity', 'EquityAttributableToOwnersOfParent', 'Equity'],
  eps: ['EarningsPerShareDiluted', 'DilutedEarningsLossPerShare'],
  debt: ['LongTermDebtNoncurrent', 'LongTermDebt', 'NoncurrentPortionOfNoncurrentBorrowings'],
};
const DAY = 864e5;
const days = f => (Date.parse(f.end) - Date.parse(f.start)) / DAY;

// Un seul chiffre par période : le premier nom comptable trouvé, dans sa version publiée la plus récente
function facts(json, names) {
  const out = new Map();
  names.forEach((name, rank) => {
    for (const ns of ['us-gaap', 'ifrs-full']) {
      const units = json.facts?.[ns]?.[name]?.units;
      if (!units) continue;
      for (const f of Object.values(units)[0]) {
        const k = (f.start || '') + '|' + f.end, old = out.get(k);
        if (!old || rank < old.rank || (rank === old.rank && f.filed > old.filed)) out.set(k, { ...f, rank });
      }
    }
  });
  return [...out.values()].sort((a, b) => a.end.localeCompare(b.end));
}
const annual = l => l.filter(f => f.start && days(f) > 340 && days(f) < 380);

// Trimestres publiés, plus le 4e déduit (année moins 9 premiers mois)
function quarters(list) {
  const q = list.filter(f => f.start && days(f) > 75 && days(f) < 105);
  for (const y of annual(list)) {
    if (q.some(x => x.end === y.end)) continue;
    const nine = list.find(f => f.start === y.start && days(f) > 250 && days(f) < 300);
    if (nine) q.push({ start: nine.end, end: y.end, val: y.val - nine.val });
  }
  return q.sort((a, b) => a.end.localeCompare(b.end));
}
// Même trimestre un an plus tôt
const yearBefore = (q, x) => q.find(y => Math.abs((Date.parse(x.end) - Date.parse(y.end)) / DAY - 365) < 20);
const growth = (a, b) => (b > 0 ? (a / b - 1) * 100 : null);
// Douze derniers mois = dernière année + cumul en cours - même cumul l'an passé
function ttm(list) {
  const last = annual(list).at(-1);
  if (!last) return null;
  const cur = list.filter(f => f.start && f.end > last.end && Math.abs(Date.parse(f.start) - Date.parse(last.end)) < 10 * DAY)
    .sort((a, b) => days(b) - days(a))[0];
  if (!cur) return last.val;
  const prev = list.find(f => f.start && Math.abs(days(f) - days(cur)) < 12 && Math.abs((Date.parse(cur.end) - Date.parse(f.end)) / DAY - 365) < 20);
  return prev ? last.val + cur.val - prev.val : null;
}
const r1 = x => Math.round(x * 10) / 10;

export function analyse(json, today = Date.now()) {
  const d = Object.fromEntries(Object.entries(TAGS).map(([k, n]) => [k, facts(json, n)]));
  const v = {}, info = {};
  const fy = annual(d.rev).at(-1) || annual(d.net).at(-1);
  if (!fy) throw new Error('aucun compte annuel trouvé');
  if (today - Date.parse(fy.end) > 550 * DAY) throw new Error('dernier compte annuel trop ancien : ' + fy.end);
  info.exercice = fy.end;
  const at = (list, end) => list.find(f => f.end === end);
  const recent = list => list.at(-1) && Date.parse(list.at(-1).end) >= Date.parse(fy.end);

  // Années de bénéfice d'exploitation positif sur 7 (et 12 derniers mois)
  const op = annual(d.op).slice(-7), opT = ttm(d.op);
  if (recent(annual(d.op))) {
    const bad = op.filter(f => f.val <= 0).length + (opT !== null && opT <= 0 ? 1 : 0);
    if (op.length === 7) v['b.op'] = Math.max(0, 7 - bad);
    else if (bad) v['b.op'] = 0;
  }
  // ROE : le plus faible des 3 dernières années et des 12 derniers mois
  const roes = annual(d.net).slice(-3).map(n => { const e = at(d.eq, n.end); return e && e.val > 0 ? n.val / e.val * 100 : null; });
  if (recent(annual(d.net)) && roes.length === 3 && roes.every(x => x !== null)) {
    const e = d.eq.at(-1), t = ttm(d.net), now = t !== null && e.val > 0 ? t / e.val * 100 : null;
    v['b.roe'] = r1(Math.min(...roes, ...(now === null ? [] : [now])));
    v['o.roe'] = r1(now ?? roes.at(-1));
  }
  const rev = at(annual(d.rev), fy.end), debt = d.debt.at(-1), eq = d.eq.at(-1);
  if (rev?.val > 0) {
    const o = at(annual(d.op), fy.end), n = at(annual(d.net), fy.end);
    if (o) v['b.mop'] = r1(o.val / rev.val * 100);
    if (n) v['b.mn'] = r1(n.val / rev.val * 100);
  }
  if (debt && eq?.val > 0 && recent(d.debt)) v['b.dette'] = Math.round(debt.val / eq.val * 100) / 100;

  // Taille : la valeur des actions détenues par le public suffit à prouver « plus d'un milliard »
  const float = Object.values(json.facts?.dei?.EntityPublicFloat?.units || {})[0]?.sort((a, b) => a.end.localeCompare(b.end)).at(-1);
  if (float && float.val >= 1e9 && today - Date.parse(float.end) < 800 * DAY) v['b.cap'] = Math.round(float.val / 1e6);

  // O'Neil : bénéfice par action
  const eps = annual(d.eps).slice(-4);
  if (eps.length === 4 && recent(eps) && eps.every(f => f.val > 0)) {
    v['o.a'] = r1(((eps[3].val / eps[0].val) ** (1 / 3) - 1) * 100);
    v['o.a3'] = eps[1].val > eps[0].val && eps[2].val > eps[1].val && eps[3].val > eps[2].val ? 'oui' : 'non';
  }
  const fresh = x => x && today - Date.parse(x.end) < 200 * DAY;
  const qe = quarters(d.eps), le = qe.at(-1);
  if (fresh(le)) {
    const p = yearBefore(qe, le), g = p ? growth(le.val, p.val) : null;
    if (g !== null) { v['o.c'] = r1(g); info.trimestre = le.end; }
  }
  const qr = quarters(d.rev);
  if (fresh(qr.at(-1))) {
    const g = qr.slice(-3).map(x => { const p = yearBefore(qr, x); return p ? growth(x.val, p.val) : null; });
    if (g.length === 3 && g.every(x => x !== null)) v['o.ventes'] = g[2] >= 25 || (g[2] > g[1] && g[1] > g[0]) ? 'oui' : 'non';
  }
  return { v, info };
}

async function main() {
  const contact = process.env.SEC_CONTACT;
  const out = { maj: new Date().toISOString(), co: {}, erreurs: {} };
  if (!contact) out.erreurs.reglage = 'Il manque le secret SEC_CONTACT dans GitHub.';
  else for (const [name, cik] of Object.entries(CIK)) {
    try {
      const res = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`,
        { headers: { 'User-Agent': `match-bourse ${contact}` } });
      if (!res.ok) throw new Error('la SEC répond ' + res.status);
      out.co[name] = analyse(await res.json());
      console.log('OK', name, Object.keys(out.co[name].v).length, 'chiffres');
    } catch (e) { out.erreurs[name] = e.message; console.log('ECHEC', name, e.message); }
    await new Promise(r => setTimeout(r, 300));
  }
  await writeFile('public/data.json', JSON.stringify(out));
  if (contact && !Object.keys(out.co).length) process.exit(1); // garde l'ancienne version en ligne
}
if (process.argv[1]?.endsWith('robot.mjs')) await main();
