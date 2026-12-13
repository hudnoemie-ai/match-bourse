// Synchro entre appareils : un « gist » GitHub secret, chiffré avant l'envoi
const NOM = 'match-bourse.enc';
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function clef(mdp, sel) {
  const base = await crypto.subtle.importKey('raw', enc.encode(mdp), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sel, iterations: 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function chiffrer(objet, mdp) {
  const sel = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await clef(mdp, sel), enc.encode(JSON.stringify(objet)));
  return JSON.stringify({ sel: b64(sel), iv: b64(iv), data: b64(data) });
}
export async function dechiffrer(texte, mdp) {
  try {
    const { sel, iv, data } = JSON.parse(texte);
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(iv) }, await clef(mdp, bin(sel)), bin(data))));
  } catch { throw new Error('mot de passe différent de celui de l’autre appareil.'); }
}
// Le plus récent gagne ; les conseils des deux appareils sont réunis
export function fusionner(local, distant) {
  if (!distant) return local;
  const j = new Map();
  for (const x of [...(local.journal || []), ...(distant.journal || [])]) {
    const k = x.sym + x.date; if (!j.get(k)?.res) j.set(k, x);
  }
  const base = distant.maj >= local.maj ? distant : local;
  return { ...base, cle: base.cle || local.cle || distant.cle, journal: [...j.values()] };
}

export async function synchroniser({ jeton, mdp }, local) {
  const api = async (chemin, options = {}) => {
    const r = await fetch('https://api.github.com' + chemin, { ...options, cache: 'no-store', headers: { Authorization: `Bearer ${jeton}`, Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(r.status === 401 ? 'jeton GitHub refusé.' : 'GitHub répond ' + r.status);
    return r.json();
  };
  const trouve = (await api('/gists?per_page=100')).find(g => g.files[NOM]);
  let distant = null;
  if (trouve) {
    const f = (await api('/gists/' + trouve.id)).files[NOM];
    distant = await dechiffrer(f.content, mdp);
  }
  const resultat = fusionner(local, distant);
  const vide = !resultat.cle && !resultat.port;
  if (!vide && JSON.stringify(resultat) !== JSON.stringify(distant)) {
    const body = JSON.stringify({ description: 'Match Bourse (chiffré)', public: false, files: { [NOM]: { content: await chiffrer(resultat, mdp) } } });
    await api(trouve ? '/gists/' + trouve.id : '/gists', { method: trouve ? 'PATCH' : 'POST', body });
  }
  return resultat;
}
