#!/usr/bin/env node
/* Checks every language pack against English (the master): same keys, same {placeholders}, same HTML tags.
   Usage:  node scripts/check-lang.js          (exit code 1 on any problem) */
const fs = require('fs'), path = require('path');
global.window = { Bimba: {} };
const dir = path.join(__dirname, '..', 'js', 'lang');
fs.readdirSync(dir).filter(f => f.endsWith('.js')).forEach(f => { (0, eval)(fs.readFileSync(path.join(dir, f), 'utf8')); });
const L = window.Bimba.lang, en = L.en.s;
const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
const tags = s => (String(s).match(/<\/?[a-z][^>]*>/gi) || []).map(t => t.toLowerCase().replace(/\s.*?>/, '>')).sort().join(',');
let bad = 0;
for (const code of Object.keys(L)) {
  if (code === 'en') continue;
  const s = L[code].s, miss = Object.keys(en).filter(k => !(k in s)), extra = Object.keys(s).filter(k => !(k in en));
  const probs = [];
  Object.keys(en).forEach(k => {
    if (!(k in s)) return;
    if (!String(s[k]).trim()) probs.push(k + ' is empty');
    if (ph(en[k]) !== ph(s[k])) probs.push(k + ' placeholders differ: ' + ph(en[k]) + ' vs ' + ph(s[k]));
    if (tags(en[k]) !== tags(s[k])) probs.push(k + ' HTML tags differ');
  });
  const n = miss.length + extra.length + probs.length; bad += n;
  console.log((n ? 'FAIL ' : 'ok   ') + code + '  (' + Object.keys(s).length + '/' + Object.keys(en).length + ' keys)');
  if (n) { miss.forEach(k => console.log('   missing ' + k)); extra.forEach(k => console.log('   extra   ' + k)); probs.forEach(p => console.log('   ' + p)); }
}
console.log(bad ? '\n' + bad + ' problem(s)' : '\nALL PACKS VALID — ' + Object.keys(L).length + ' languages, ' + Object.keys(en).length + ' keys');
process.exit(bad ? 1 : 0);
