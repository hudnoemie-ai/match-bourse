// Repère des petites entreprises américaines cotées dont les ventes grimpent (comptes SEC)
const REV = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues'];

export function choisir({ cotees, flottant, ventes, ventesAvant, ventesT2, ventesT2Avant, profits, survaleur = new Map(), survaleurAvant = new Map() }) {
  return cotees.flatMap(({ cik, nom, ticker }) => {
    const f = flottant.get(cik), a = ventes.get(cik), b = ventesAvant.get(cik), c = ventesT2.get(cik), d = ventesT2Avant.get(cik), p = profits.get(cik);
    if (!(f >= 1e8 && f <= 2e9) || !(a >= 15e6) || !(b >= 1e7) || !(d > 0) || !(p > 0)) return [];
    // Survaleur en forte hausse = entreprise rachetée : la croissance est achetée, on écarte
    if ((survaleur.get(cik) || 0) - (survaleurAvant.get(cik) || 0) > a * 0.1) return [];
    const g = (a / b - 1) * 100, g2 = (c / d - 1) * 100, marge = p / a * 100;
    // Au-delà : rachat d'entreprise ou gain exceptionnel plutôt que vraie croissance
    if (!(g >= 30 && g <= 200) || !(g2 >= 20) || marge > 50) return [];
    return [{ ticker, nom, croissance: Math.round(g), avant: Math.round(g2), marge: Math.round(marge), ventesM: Math.round(a / 1e6), flottantM: Math.round(f / 1e6) }];
  }).sort((x, y) => (y.croissance + y.avant) - (x.croissance + x.avant)).slice(0, 30);
}

export async function liste() {
  const contact = process.env.SEC_CONTACT;
  if (!contact) throw new Error('Il manque le secret SEC_CONTACT dans GitHub.');
  const get = async (url, vide) => {
    await new Promise(r => setTimeout(r, 200));
    const res = await fetch(url, { headers: { 'User-Agent': `match-bourse ${contact}` } });
    if (res.status === 404 && vide) return vide;
    if (!res.ok) throw new Error(`la SEC répond ${res.status} pour ${url}`);
    return res.json();
  };
  const frame = async (tag, periode, ns = 'us-gaap') =>
    (await get(`https://data.sec.gov/api/xbrl/frames/${ns}/${tag}/USD/${periode}.json`, { data: [] })).data;
  const carte = async (tags, periode) => {
    const m = new Map();
    for (const t of tags) for (const x of await frame(t, periode)) if (!m.has(x.cik)) m.set(x.cik, x.val);
    return m;
  };
  const t = await get('https://www.sec.gov/files/company_tickers_exchange.json');
  const col = n => t.fields.indexOf(n);
  const vus = new Set();
  const cotees = t.data.filter(r => ['Nasdaq', 'NYSE'].includes(r[col('exchange')]) && !vus.has(r[col('cik')]) && vus.add(r[col('cik')]))
    .map(r => ({ cik: r[col('cik')], nom: r[col('name')], ticker: r[col('ticker')] }));
  const flottant = new Map();
  for (const p of ['CY2025Q2I', 'CY2025Q3I', 'CY2025Q4I', 'CY2026Q1I', 'CY2026Q2I', 'CY2026Q3I'])
    for (const x of await frame('EntityPublicFloat', p, 'dei')) flottant.set(x.cik, x.val);
  const donnees = { cotees, flottant, ventes: await carte(REV, 'CY2026Q3'), ventesAvant: await carte(REV, 'CY2025Q3'),
    ventesT2: await carte(REV, 'CY2026Q2'), ventesT2Avant: await carte(REV, 'CY2025Q2'), profits: await carte(['NetIncomeLoss'], 'CY2026Q3') };
  donnees.survaleur = await carte(['Goodwill'], 'CY2026Q3I');
  donnees.survaleurAvant = await carte(['Goodwill'], 'CY2025Q3I');
  return choisir(donnees);
}
if (process.argv[1]?.endsWith('denicheuse.mjs')) console.log('LISTE ' + JSON.stringify(await liste()));
