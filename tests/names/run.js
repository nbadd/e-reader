// node run.js book.txt [heard.json]: what the character finder makes of a plain-text book.
const fs = require('fs'), N = require('../../web/names.js');
const raw = fs.readFileSync(process.argv[2], 'utf8').replace(/\r/g, '').split(/\*\*\* ?START[^\n]*\n/).pop().split(/\*\*\* ?END/)[0].replace(/_/g, '');
const heard = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : {};
let c = 0; const all = raw.split(/\n\s*\n/).map((x, g) => { x = x.replace(/\s*\n\s*/g, ' ').trim(); const h = /^(chapter|letter|book|[IVXL]+\.)/i.test(x) && x.length < 80; if (h) c++; return { g, c, x, k: h ? 'h' : 'p' }; });
for (const part of [0.1, 1]) {
  const t = Date.now(), r = N.find(all.slice(0, all.length * part), heard);
  console.log(`\n## ${process.argv[2]} first ${part * 100}% ${process.argv[3] ? 'with Apple' : 'text only'} ${Date.now() - t}ms, ${r.people.length} people`);
  console.log(r.people.sort((a, b) => b.n - a.n).slice(0, 34).map((p) => `${p.name} ${p.n}${p.also.length ? ' (' + p.also.join(', ') + ')' : ''}`).join(' | '));
  console.log('LINKS ' + r.links.sort((a, b) => b.n - a.n).slice(0, 14).map((l) => `${l.a}-${l.b} ${l.n}`).join(' | '));
}
