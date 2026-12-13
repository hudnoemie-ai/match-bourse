import { LISTE, AUTRES, lireCSV, positions, tendance, idees, sortie, noter } from './logic.js';
import { synchroniser } from './sync.js';
import { classer } from './avis.js';
let onglet = 'argent', veille = null;
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let gardable = true;
const garder = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { gardable = false; } };
let cle = lire('mb-cle', ''), port = lire('mb-port', null), manuel = lire('mb-prix', {}),
  cours = lire('mb-cours', { jour: '', series: {} }), journal = lire('mb-journal', []), sync = lire('mb-sync', null), maj = lire('mb-maj', 0), msgSync = '', enSync = false, comptes = {}, etat = '', occupe = false;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const eur = x => x.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const pct = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + ' %';
const change = () => { maj = Date.now(); garder('mb-maj', maj); };
async function syncer() {
  if (!sync || enSync) return;
  enSync = true; msgSync = 'Synchro en cours…'; dessiner();
  try {
    const avant = maj;
    const x = await synchroniser(sync, { maj, cle, port, manuel, journal });
    if (maj === avant) {
      ({ maj, cle = '', port = null, manuel = {}, journal = [] } = x);
      garder('mb-maj', maj); garder('mb-cle', cle); garder('mb-port', port); garder('mb-prix', manuel); garder('mb-journal', journal);
    }
    msgSync = 'Synchronisé à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '.';
  } catch (e) { msgSync = 'Synchro impossible : ' + e.message; }
  enSync = false; dessiner();
  if (Object.keys(comptes).length) actualiser();
}
const jour = () => new Date().toLocaleDateString('sv');
const SYMBOLES = [...LISTE.map(x => x[1]), 'SPY', 'EUR/USD'];
const symDe = isin => LISTE.find(x => x[2] === isin)?.[1] ?? AUTRES[isin];
const detenus = () => (port?.lignes || []).map(l => AUTRES[l.isin]).filter(Boolean);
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
  const voulus = [...SYMBOLES, ...detenus()];
  const reste = voulus.filter(s => !cours.series[s]);
  const nouveaux = reste.length > 0; // sans ça, synchro et cours se relanceraient sans fin
  let fait = voulus.length - reste.length, essais = 0;
  while (reste.length) {
    etat = `Je relève les cours : ${fait} sur ${voulus.length}. Environ 2 minutes la première fois du jour.`; dessiner();
    try {
      cours.series[reste[0]] = await chercher(reste[0]); reste.shift(); fait++; essais = 0; garder('mb-cours', cours);
    } catch (e) {
      if (e.code === 429 && essais++ < 3) { await attendre(62000); continue; } // limite de 8 par minute
      // Action non couverte par la clé : on la laisse à la main, sans bloquer les autres
      if ([400, 403, 404].includes(e.code) && !SYMBOLES.includes(reste[0])) { cours.series[reste.shift()] = []; fait++; garder('mb-cours', cours); continue; }
      etat = 'Cours indisponibles : ' + e.message; occupe = false; dessiner(); return;
    }
  }
  journal = noter(journal, idees(cours.series, comptes, cours.series.SPY), cours.series); garder('mb-journal', journal);
  etat = ''; occupe = false; dessiner(); if (nouveaux) syncer();
}

function lignes() {
  return (port?.lignes || []).map(l => {
    const sym = symDe(l.isin), serie = sym && cours.series[sym];
    const auto = serie?.length ? enEUR(serie.at(-1).c) : null;
    const prix = auto ?? manuel[l.isin] ?? null;
    return { ...l, auto: auto != null, prix, ...sortie(l, prix, serie) };
  });
}

function dessiner() {
  if (document.activeElement?.matches('input[data-prix], #cle, #jeton, #mdp')) return;
  const L = lignes(), connues = L.filter(l => l.prix != null);
  const valeur = connues.reduce((s, l) => s + l.prix * l.n, 0), cout = connues.reduce((s, l) => s + l.cout, 0);
  const pret = cle && SYMBOLES.every(s => cours.series[s]);
  const I = pret ? idees(cours.series, comptes, cours.series.SPY) : [];
  const marche = pret ? tendance(cours.series.SPY) : null;
  const ventes = L.filter(l => l.vendre);
  const clos = journal.filter(x => x.res), g = clos.filter(x => x.res === 'gagné').length;

  const haut = `<h1>Match Bourse</h1><nav class="onglets">${[['argent', 'Mon argent'], ['veille', 'À surveiller']].map(([k, t]) => `<button data-o="${k}" aria-pressed="${onglet === k}">${t}</button>`).join('')}</nav>`;
  if (onglet === 'veille') { $('#app').innerHTML = haut + surveillance(); return; }

  $('#app').innerHTML = `${haut}
  ${gardable ? '' : '<p class="c">Ce navigateur ne garde pas les données.</p>'}
  <div class="c argent"><span class="m">Mon argent placé</span>
   <span class="big">${connues.length ? eur(valeur) : '—'}</span>
   <span>${connues.length ? `${valeur >= cout ? '+' : ''}${eur(valeur - cout)} depuis l’achat (${pct((valeur / cout - 1) * 100)})` : port ? (L.length ? 'Indique les cours plus bas.' : 'Aucune action détenue dans ton fichier.') : 'Importe ton fichier Trade Republic.'}</span>
   ${connues.length < L.length ? `<span class="m">${L.length - connues.length} ligne(s) sans cours, non comptée(s).</span>` : ''}</div>

  <h2>Aujourd’hui</h2>
  ${etat ? `<p class="c" role="status">${esc(etat)}</p>` : ''}
  ${!cle ? `<div class="c"><b>Une seule fois : les cours</b><p class="m">Crée un compte gratuit sur <a href="https://twelvedata.com" target="_blank" rel="noopener">twelvedata.com</a>, copie ta « API key » et colle-la ici. Elle reste sur cet appareil.</p><input id="cle" autocomplete="off" aria-label="Clé Twelve Data" placeholder="Ma clé"><button data-a="cle">Enregistrer</button></div>`
    : !pret ? '' : I.length ? I.map(i => { const p = enEUR(i.prix); return `<div class="c achat"><span class="tag">ACHETER</span><b style="font-size:20px">${esc(i.nom)} · ≈ ${eur(p)}</b><span>Bénéfice du trimestre ${pct(i.benef)} et cours en hausse, proche de son record de l’année.</span><b>Stop à poser : ${eur(p * 0.92)} (-8 %)</b><span class="m">Prix converti depuis le dollar : vérifie celui de Trade Republic.</span></div>`; }).join('')
    : `<div class="c"><b>Acheter : rien aujourd’hui</b><span class="m">${marche && marche.prix < marche.m200 ? 'Le marché américain baisse : on attend.' : 'Aucune action suivie ne coche toutes les règles.'}</span></div>`}
  ${ventes.map(l => `<div class="c vente"><span class="tag">VENDRE</span><b style="font-size:20px">${esc(l.nom)}</b><span>Cours ${eur(l.prix)}, sous le seuil de ${eur(l.stop)}.</span></div>`).join('') || (port ? '<div class="c"><span>Vendre : <b>rien aujourd’hui</b></span></div>' : '')}

  ${L.length ? `<h2>Mes sorties</h2><div class="c">${L.map(l => `<div class="r"><div><b>${esc(l.nom)}</b><div class="m">${l.prix == null ? 'cours inconnu' : `${eur(l.prix * l.n)} · ${pct((l.prix * l.n / l.cout - 1) * 100)}`}</div></div><div class="d"><b>${l.stop == null ? '—' : eur(l.stop)}</b><div class="m">${l.stop == null ? 'ETF : gardé, sans stop' : l.suit ? 'stop qui suit la hausse' : 'stop fixe'}</div></div></div>${l.auto ? '' : `<input data-prix="${esc(l.isin)}" inputmode="decimal" value="${esc(manuel[l.isin] ?? '')}" placeholder="Cours actuel en € (à recopier)" aria-label="Cours de ${esc(l.nom)}">`}`).join('')}</div>` : ''}
  ${port?.aVerifier?.length ? `<p class="m">Mouvement spécial à vérifier (division, transfert) : ${esc(port.aVerifier.join(', '))}.</p>` : ''}

  <p class="m" style="text-align:center">Mes anciens conseils : ${g} gagné(s), ${clos.length - g} perdu(s), ${journal.length - clos.length} en cours</p>
  <input type="file" id="csv" class="fichier" accept=".csv,text/csv"><label for="csv" class="btn">Importer mon fichier CSV</label>
  <p class="m" style="text-align:center">Le fichier reste sur ton appareil. Les ordres se passent dans Trade Republic.${port ? ` Dernier import : ${esc(port.date)}.` : ''}</p>
  <details ${!sync && msgSync ? 'open' : ''}><summary>Synchro entre mes appareils</summary><div class="c">
   ${sync ? `<p class="m" role="status">${esc(msgSync)}</p><button data-a="sync">Synchroniser maintenant</button><button data-a="desync">Arrêter la synchro sur cet appareil</button>`
    : `<p class="m">Même jeton et même mot de passe sur chaque appareil. <a href="https://github.com/settings/tokens/new?scopes=gist&amp;description=match-bourse" target="_blank" rel="noopener">Créer mon jeton GitHub</a> (case « gist » seulement).</p>
    <input id="jeton" type="password" autocomplete="off" aria-label="Jeton GitHub" placeholder="Jeton GitHub">
    <input id="mdp" type="password" autocomplete="off" aria-label="Mot de passe de synchro" placeholder="Mot de passe (12 caractères ou plus)">
    ${msgSync ? `<p role="alert">${esc(msgSync)}</p>` : ''}<button data-a="relier">Activer la synchro</button>`}
  </div></details>
  <details><summary>Comment je décide</summary><div class="c m"><p>ACHETER : bénéfice par action du trimestre en hausse d’au moins 18 %, ROE d’au moins 17 %, cours au-dessus de ses moyennes, à moins de 10 % de son record annuel, et marché américain pas en baisse. 3 idées maximum.</p><p>VENDRE : le cours passe 8 % sous ton achat, ou 8 % sous son plus haut depuis le 13/12/2026. Les ETF n’ont pas de règle de vente.</p><p>Actions suivies : ${LISTE.map(x => x[0]).join(', ')}.</p><p>Ce sont des règles automatiques, pas un conseil d’investissement.</p></div></details>
  ${cle ? '<button data-a="oubli">Changer ma clé</button>' : ''}${port ? '<button data-a="efface">Effacer mon portefeuille</button>' : ''}`;
}

function surveillance() {
  if (!veille) return '<p class="c">La liste n’est pas disponible pour l’instant. Réessaie plus tard.</p>';
  return `<p class="m">${veille.liste.length} entreprises en forte croissance. Le guetteur te prévient si l’une monte d’au moins 5 % dans la journée. Liste du ${new Date(veille.date).toLocaleDateString('fr-FR')}.</p>
  <p class="m">Ce n’est pas une liste d’achats.</p>
  ${classer(veille.liste).map(e => `<div class="c s ${e.couleur}"><div class="r"><b>${esc(e.nom)}</b><span class="m">${esc(e.ticker)}</span></div><span>${esc(e.avis)}</span><span class="m">Ventes +${Number(e.croissance)} % sur un an · bénéfice ${Number(e.marge)} % des ventes</span></div>`).join('')}`;
}

addEventListener('click', e => {
  const o = e.target.closest('button')?.dataset.o;
  if (o) { onglet = o; e.target.blur(); dessiner(); scrollTo(0, 0); return; }
  const a = e.target.closest('button')?.dataset.a;
  if (a === 'cle') { const v = $('#cle').value.trim(); if (!v) return; cle = v; garder('mb-cle', cle); change(); e.target.blur(); dessiner(); actualiser(); syncer(); }
  if (a === 'relier') {
    const jeton = $('#jeton').value.trim(), mdp = $('#mdp').value;
    e.target.blur();
    if (!jeton || mdp.length < 12) { msgSync = 'Il faut le jeton et un mot de passe de 12 caractères ou plus.'; dessiner(); return; }
    sync = { jeton, mdp }; garder('mb-sync', sync);
    if (!maj && (cle || port)) change();
    syncer();
  }
  if (a === 'sync') syncer();
  if (a === 'desync') { sync = null; msgSync = ''; garder('mb-sync', null); dessiner(); }
  if (a === 'oubli') { cle = ''; garder('mb-cle', ''); change(); etat = ''; dessiner(); }
  if (a === 'efface') { port = null; manuel = {}; garder('mb-port', null); garder('mb-prix', {}); change(); dessiner(); syncer(); }
});
addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'csv' && t.files[0]) {
    try { port = { ...positions(lireCSV(await t.files[0].text())), date: new Date().toLocaleDateString('fr-FR') }; garder('mb-port', port); change(); etat = ''; syncer(); actualiser(); }
    catch (x) { etat = x.message; }
    dessiner();
  }
  if (t.dataset.prix) { const n = Number(t.value.replace(',', '.').replace(/\s/g, '')); if (n > 0) manuel[t.dataset.prix] = n; else delete manuel[t.dataset.prix]; garder('mb-prix', manuel); change(); t.blur(); dessiner(); syncer(); }
});
dessiner();
syncer();
addEventListener('visibilitychange', () => { if (!document.hidden) syncer(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
fetch('surveille.json', { cache: 'no-store' }).then(r => r.json()).then(d => { veille = d; dessiner(); }).catch(() => {});
fetch('data.json', { cache: 'no-store' }).then(r => r.json()).then(d => { comptes = d.co; }).catch(() => { etat = 'Comptes des entreprises indisponibles : pas d’idée d’achat.'; })
  .finally(() => { dessiner(); if (Object.keys(comptes).length) actualiser(); });
