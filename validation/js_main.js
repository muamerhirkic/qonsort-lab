const QS = require('../qstats.js'), fs = require('fs');
const sets = JSON.parse(fs.readFileSync('sets.json')), R = JSON.parse(fs.readFileSync('r_out.json'));
const by = Object.fromEntries(sets.map(s => [s.name, s.X]));
const out = R.map(r => { const X = by[r.set], desc = X[0].slice().sort((a, b) => b - a);
  const res = QS.run(X, { method: r.ext === 'PCA' ? 'pca' : 'centroid', k: r.k, rot: r.rot, bipolar: 'merge', gridDesc: desc, orient: process.argv[2] || 'qmethod' });
  return { L: res.L, flags: res.flags.map(f => f.map(Boolean)), A: res.A.map(a => ({ j: a.j, z: a.z, arr: a.arr })), lev: res.D.rows.map(x => x.cmp.map(c => c.lev)), label: res.D.rows.map(x => x.label), pairs: res.D.pairs }; });
fs.writeFileSync('js_out.json', JSON.stringify(out));
