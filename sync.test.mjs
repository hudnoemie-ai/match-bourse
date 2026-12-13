import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chiffrer, dechiffrer, fusionner } from './public/sync.js';
test('chiffrement : illisible sans le bon mot de passe', async () => {
  const t = await chiffrer({ cle: 'SECRET123' }, 'un-mot-de-passe');
  assert.ok(!t.includes('SECRET123'));
  assert.equal((await dechiffrer(t, 'un-mot-de-passe')).cle, 'SECRET123');
  await assert.rejects(dechiffrer(t, 'mauvais-mot-de-passe'), /mot de passe/);
});
test('fusion : le plus récent gagne, un appareil vide n’efface rien', () => {
  const d = { maj: 5, cle: 'k', port: { lignes: [] }, manuel: {}, journal: [{ sym: 'A', date: 'd', res: 'gagné' }] };
  assert.equal(fusionner({ maj: 0, cle: '', port: null, manuel: {}, journal: [] }, d).cle, 'k');
  const r = fusionner({ maj: 9, cle: '', port: null, manuel: {}, journal: [{ sym: 'A', date: 'd' }] }, d);
  assert.equal(r.port, null);
  assert.equal(r.cle, 'k');
  assert.equal(r.journal[0].res, 'gagné');
});
