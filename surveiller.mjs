// Écrit la liste du guetteur pour l'onglet « À surveiller » de l'appli
import { writeFile } from 'node:fs/promises';
import { liste } from './denicheuse.mjs';
await writeFile('public/surveille.json', JSON.stringify({ date: new Date().toISOString().slice(0, 10), liste: await liste() }));
