import { LISTE, lireCSV, positions, tendance, idees, sortie, noter } from './logic.js';
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let gardable = true;
const garder = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { gardable = false; } };
let cle = lire('mb-cle', ''), port = lire('mb-port', null), manuel = lire('mb-prix', {}),
  cours = lire('mb-cours', { jour: '', series: {} }), journal = lire('mb-journal', []), comptes = {}, etat = '', occupe = false;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const eur = x => x.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const pct = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + ' %';
const jour = () => new Date().toLocaleDateString('sv');
const SYMBOLES = [...LISTE.map(x => x[1]), 'SPY', 'EUR/USD'];
const symDe = isin => LISTE.find(x => x[2] === isin)?.[1];
const enEUR = usd => { const fx = cours.series['EUR/USD']?.at(-1)?.c; return fx ? usd / fx : null; };

async function chercher(sym) {
  const u = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=1day&outputsize=260&apikey=${encodeURIComponent(cle)}`;
  const j = await (await fetch(u, { cache: 'no-store' })).json();
  if (j.status !== 'ok') { const e = new Error(j.message || 'réponse illisible'); e.code = j.code; throw e; }
  return j.values.map(v => ({ d: v.datetime.slice(0, 10), c: Number(v.close) })).reverse();
}
const attendre = ms => new Promise(r => setTimeout(r, ms));

async function actualiser() {
  if (!cle || occupe) return;
  if (cours.jour !== jour()) cours = { jour: jour(), series: {} };
  occupe = true;
  const reste = SYMBOLES.filter(s => !cours.series[s]);
  let fait = SYMBOLES.length - reste.length, essais = 0;
  while (reste.length) {
    etat = `Je relève les cours : ${fait} sur ${SYMBOLES.length}. Environ 1 minute la première fois du jour.`; dessiner();
    try {
      cours.series[reste[0]] = await chercher(reste[0]); reste.shift(); fait++; essais = 0; garder('mb-cours', cours);
    } catch (e) {
      if (e.code === 429 && essais++ < 3) { await attendre(62000); continue; } // limite de 8 par minute
      etat = 'Cours indisponibles : ' + e.message; occupe = false; dessiner(); return;
    }
  }
  journal = noter(journal, idees(cours.series, comptes, cours.series.SPY), cours.series); garder('mb-journal', journal);
  etat = ''; occupe = false; dessiner();
}

function lignes() {
  return (port?.lignes || []).map(l => {
    const sym = symDe(l.isin), serie = sym && cours.series[sym];
    const auto = serie ? enEUR(serie.at(-1).c) : null;
    const prix = auto ?? manuel[l.isin] ?? null;
    return { ...l, auto: auto != null, prix, ...sortie(l, prix, serie) };
  });
}

function dessiner() {
  if (document.activeElement?.matches('input[data-prix], #cle')) return;
  const L = lignes(), connues = L.filter(l => l.prix != null);
  const valeur = connues.reduce((s, l) => s + l.prix * l.n, 0), cout = connues.reduce((s, l) => s + l.cout, 0);
  const pret = cle && SYMBOLES.every(s => cours.series[s]);
  const I = pret ? idees(cours.series, comptes, cours.series.SPY) : [];
  const marche = pret ? tendance(cours.series.SPY) : null;
  const ventes = L.filter(l => l.vendre);
  const clos = journal.filter(x => x.res), g = clos.filter(x => x.res === 'gagné').length;

  $('#app').innerHTML = `<h1>Match Bourse</h1>
  ${gardable ? '' : '<p class="c">Ce navigateur ne garde pas les données.</p>'}
  <div class="c argent"><span class="m">Mon argent placé</span>
   <span class="big">${connues.length ? eur(valeur) : '—'}</span>
   <span>${connues.length ? `${valeur >= cout ? '+' : ''}${eur(valeur - cout)} depuis l’achat (${pct((valeur / cout - 1) * 100)})` : port ? 'Indique les cours plus bas.' : 'Importe ton fichier Trade Republic.'}</span>
   ${connues.length < L.length ? `<span class="m">${L.length - connues.length} ligne(s) sans cours, non comptée(s).</span>` : ''}</div>

  <h2>Aujourd’hui</h2>
  ${etat ? `<p class="c" role="status">${esc(etat)}</p>` : ''}
  ${!cle ? `<div class="c"><b>Une seule fois : les cours</b><p class="m">Crée un compte gratuit sur <a href="https://twelvedata.com" target="_blank" rel="noopener">twelvedata.com</a>, copie ta « API key » et colle-la ici. Elle reste sur cet appareil.</p><input id="cle" autocomplete="off" aria-label="Clé Twelve Data" placeholder="Ma clé"><button data-a="cle">Enregistrer</button></div>`
    : !pret ? '' : I.length ? I.map(i => { const p = enEUR(i.prix); return `<div class="c achat"><span class="tag">ACHETER</span><b style="font-size:20px">${esc(i.nom)} · ≈ ${eur(p)}</b><span>Bénéfice du trimestre ${pct(i.benef)} et cours en hausse, proche de son record de l’année.</span><b>Stop à poser : ${eur(p * 0.92)} (-8 %)</b><span class="m">Prix converti depuis le dollar : vérifie celui de Trade Republic.</span></div>`; }).join('')
    : `<div class="c"><b>Acheter : rien aujourd’hui</b><span class="m">${marche && marche.prix < marche.m200 ? 'Le marché américain baisse : on attend.' : 'Aucune action suivie ne coche toutes les règles.'}</span></div>`}
  ${ventes.map(l => `<div class="c vente"><span class="tag">VENDRE</span><b style="font-size:20px">${esc(l.nom)}</b><span>Cours ${eur(l.prix)}, sous le seuil de ${eur(l.stop)}.</span></div>`).join('') || (port ? '<div class="c"><span>Vendre : <b>rien aujourd’hui</b></span></div>' : '')}

  ${L.length ? `<h2>Mes sorties</h2><div class="c">${L.map(l => `<div class="r"><div><b>${esc(l.nom)}</b><div class="m">${l.prix == null ? 'cours inconnu' : `${eur(l.prix * l.n)} · ${pct((l.prix * l.n / l.cout - 1) * 100)}`}</div></div><div class="d"><b>${eur(l.stop)}</b><div class="m">${l.suit ? 'stop qui suit la hausse' : 'stop fixe'}</div></div></div>${l.auto ? '' : `<input data-prix="${esc(l.isin)}" inputmode="decimal" value="${esc(manuel[l.isin] ?? '')}" placeholder="Cours actuel en € (à recopier)" aria-label="Cours de ${esc(l.nom)}">`}`).join('')}</div>` : ''}
  ${port?.aVerifier?.length ? `<p class="m">Mouvement spécial à vérifier (division, transfert) : ${esc(port.aVerifier.join(', '))}.</p>` : ''}

  <p class="m" style="text-align:center">Mes anciens conseils : ${g} gagné(s), ${clos.length - g} perdu(s), ${journal.length - clos.length} en cours</p>
  <input type="file" id="csv" class="fichier" accept=".csv,text/csv"><label for="csv" class="btn">Importer mon fichier CSV</label>
  <p class="m" style="text-align:center">Le fichier reste sur ton appareil. Les ordres se passent dans Trade Republic.${port ? ` Dernier import : ${esc(port.date)}.` : ''}</p>
  <details><summary>Comment je décide</summary><div class="c m"><p>ACHETER : bénéfice par action du trimestre en hausse d’au moins 18 %, ROE d’au moins 17 %, cours au-dessus de ses moyennes, à moins de 10 % de son record annuel, et marché américain pas en baisse. 3 idées maximum.</p><p>VENDRE : le cours passe 8 % sous ton achat, ou 8 % sous son plus haut depuis.</p><p>Actions suivies : ${LISTE.map(x => x[0]).join(', ')}.</p><p>Ce sont des règles automatiques, pas un conseil d’investissement.</p></div></details>
  ${cle ? '<button data-a="oubli">Changer ma clé</button>' : ''}${port ? '<button data-a="efface">Effacer mon portefeuille</button>' : ''}`;
}

addEventListener('click', e => {
  const a = e.target.closest('button')?.dataset.a;
  if (a === 'cle') { const v = $('#cle').value.trim(); if (!v) return; cle = v; garder('mb-cle', cle); e.target.blur(); dessiner(); actualiser(); }
  if (a === 'oubli') { cle = ''; garder('mb-cle', ''); etat = ''; dessiner(); }
  if (a === 'efface') { port = null; manuel = {}; garder('mb-port', null); garder('mb-prix', {}); dessiner(); }
});
addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'csv' && t.files[0]) {
    try { port = { ...positions(lireCSV(await t.files[0].text())), date: new Date().toLocaleDateString('fr-FR') }; garder('mb-port', port); etat = ''; }
    catch (x) { etat = x.message; }
    dessiner();
  }
  if (t.dataset.prix) { const n = Number(t.value.replace(',', '.').replace(/\s/g, '')); if (n > 0) manuel[t.dataset.prix] = n; else delete manuel[t.dataset.prix]; garder('mb-prix', manuel); t.blur(); dessiner(); }
});
dessiner();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
fetch('data.json', { cache: 'no-store' }).then(r => r.json()).then(d => { comptes = d.co; }).catch(() => { etat = 'Comptes des entreprises indisponibles : pas d’idée d’achat.'; })
  .finally(() => { dessiner(); if (Object.keys(comptes).length) actualiser(); });
