// Stamps every local import with a new version, so a phone never mixes cached old files with new ones.
// Run `npm run bump` before pushing a change to src/ or styles.css.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const v = process.argv[2] || Date.now().toString(36);
const stamp = (file, re) => writeFileSync(file, readFileSync(file, 'utf8').replace(re, (_, a, path, z) => `${a}${path}?v=${v}${z}`));
stamp('index.html', /((?:src|href)=")((?:src\/main\.js|styles\.css))(?:\?v=\w+)?(")/g);
for (const f of readdirSync('src')) stamp(`src/${f}`, /((?:from |URL\()')(\.\/[\w.]+\.js)(?:\?v=\w+)?(')/g);
console.log('version', v);
