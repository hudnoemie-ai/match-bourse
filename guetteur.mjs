// Pendant la séance américaine : une notification quand une entreprise de la liste monte fort
import { readFile, writeFile } from 'node:fs/promises';
import { liste } from './denicheuse.mjs';
export const SEUIL = 5;

// Vrai si le cours est frais (marché ouvert), en forte hausse, et pas déjà signalé aujourd'hui
export const aSignaler = (cours, dejaVu, maintenant) =>
  !dejaVu && cours?.dp >= SEUIL && cours.c > 0 && maintenant / 1000 - cours.t < 1800;

async function main() {
  const { FINNHUB_KEY: cle, NTFY_TOPIC: sujet } = process.env;
  if (!cle || !sujet) return console.log('Pas encore réglé : il manque FINNHUB_KEY ou NTFY_TOPIC dans les secrets GitHub.');
  const notifier = async (title, message, click) => {
    const r = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: sujet, title, message, click }) });
    if (!r.ok) throw new Error('ntfy répond ' + r.status);
  };
  if (process.env.ESSAI === 'true') return notifier('Essai du guetteur', 'Les notifications arrivent bien.');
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
