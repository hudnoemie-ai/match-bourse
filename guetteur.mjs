// Pendant la séance américaine : une notification quand une entreprise de la liste monte fort
import { readFile, writeFile } from 'node:fs/promises';
import { liste } from './denicheuse.mjs';
export const SEUIL = 5;
// Un titre d'actu ne doit pouvoir notifier personne d'autre
export const sansMention = t => t.replaceAll('@', '(at)');

// Vrai si le cours est frais (marché ouvert), en forte hausse, et pas déjà signalé aujourd'hui
export const aSignaler = (cours, dejaVu, maintenant) =>
  !dejaVu && cours?.dp >= SEUIL && cours.c > 0 && maintenant / 1000 - cours.t < 1800;

async function main() {
  const { FINNHUB_KEY: cle, GITHUB_TOKEN: jeton, GITHUB_REPOSITORY: depot, GITHUB_REPOSITORY_OWNER: moi } = process.env;
  // La notification est une « issue » GitHub qui te mentionne : l'appli GitHub du téléphone sonne
  const notifier = async (title, message, lien) => {
    const r = await fetch(`https://api.github.com/repos/${depot}/issues`, { method: 'POST',
      headers: { Authorization: `Bearer ${jeton}`, Accept: 'application/vnd.github+json' },
      body: JSON.stringify({ title, body: `@${moi}\n\n${sansMention(message)}${lien?.startsWith('https://') ? '\n\n' + lien : ''}` }) });
    if (!r.ok) throw new Error('GitHub répond ' + r.status);
  };
  if (process.env.ESSAI === 'true') return notifier('Essai du guetteur', 'Les notifications arrivent bien.');
  if (!cle) return console.log('Pas encore réglé : il manque FINNHUB_KEY dans les secrets GitHub.');
  const maintenant = Date.now(), jour = new Date(maintenant).toISOString().slice(0, 10);
  let etat = {};
  try { etat = JSON.parse(await readFile('etat.json', 'utf8')); } catch {}
  if (etat.jour !== jour) etat = { jour, liste: await liste(), vus: [] };
  const api = async chemin => {
    await new Promise(r => setTimeout(r, 1100)); // limite gratuite : 60 appels par minute
    const r = await fetch('https://finnhub.io/api/v1/' + chemin, { headers: { 'X-Finnhub-Token': cle } });
    if (!r.ok) throw new Error('Finnhub répond ' + r.status);
    return r.json();
  };
  for (const e of etat.liste) {
    try {
      const cours = await api(`quote?symbol=${e.ticker}`);
      if (!aSignaler(cours, etat.vus.includes(e.ticker), maintenant)) continue;
      const depuis = new Date(maintenant - 2 * 864e5).toISOString().slice(0, 10);
      const actu = (await api(`company-news?symbol=${e.ticker}&from=${depuis}&to=${jour}`))[0];
      await notifier(`${e.ticker} +${cours.dp.toFixed(1)} %`, `${e.nom}\n${actu ? actu.headline : 'Aucune actu trouvée : méfiance.'}\nCe n’est pas un signal d’achat.`, actu?.url);
      etat.vus.push(e.ticker);
    } catch (x) { console.log('ECHEC', e.ticker, x.message); }
  }
  await writeFile('etat.json', JSON.stringify(etat));
}
if (process.argv[1]?.endsWith('guetteur.mjs')) await main();
