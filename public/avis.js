// Couleur de chaque entreprise surveillée. Avis écrits le 13/12/2026, sans étude détaillée.
const grouper = (noms, couleur, texte) => noms.split(' ').map(t => [t, [couleur, texte]]);
const AVIS = new Map([
  ['RYZ', ['rouge', 'Ventes gonflées par une fusion (Olympic Steel)']],
  ['ATLC', ['rouge', 'Ventes gonflées par un rachat (Mercury Financial)']],
  ['BKSY', ['rouge', 'Bénéfice aidé par des effets financiers']],
  ...grouper('CVI PARR DK CLMT NESR GNK', 'orange', 'Dépend du pétrole ou du fret'),
  ...grouper('FENC KNSA ARQT DCTH', 'orange', 'Pharma : très sensible aux annonces'),
  ...grouper('FTK TRC AII CRON VICR MXL HLIT INOD RUN SHLS PAYS', 'vert', 'Rien de suspect repéré dans les chiffres'),
]);
const ORDRE = ['vert', 'gris', 'orange', 'rouge'];

export function classer(liste) {
  return liste.map(e => {
    let [couleur, avis] = AVIS.get(e.ticker) ?? ['gris', 'Pas encore regardée'];
    if (couleur !== 'rouge' && e.marge <= 4) [couleur, avis] = ['orange', 'Gagne très peu sur ce qu’elle vend'];
    return { ...e, couleur, avis };
  }).sort((a, b) => ORDRE.indexOf(a.couleur) - ORDRE.indexOf(b.couleur));
}
