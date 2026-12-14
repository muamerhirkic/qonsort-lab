const QS = require('../qstats.js'), fs = require('fs');
const sets = JSON.parse(fs.readFileSync('sets.json')), R = JSON.parse(fs.readFileSync('r_man.json'));
const by = Object.fromEntries(sets.map(s => [s.name, s.X]));
const out = R.map(r => { const X = by[r.set], desc = X[0].slice().sort((a, b) => b - a), N = X[0].length;
  const base = { method: r.ext === 'PCA' ? 'pca' : 'centroid', k: r.k, rot: 'varimax', bipolar: 'merge', gridDesc: desc, manual: r.mode !== 'flags' ? [{ p: 0, q: 1, deg: 15 }, { p: 1, q: 2, deg: -25 }] : [] };
  let flags = null;
  if (r.mode !== 'rot') { const L = QS.run(X, base).L; flags = QS.autoFlags(L, N).map((f, i) => i % 5 === 0 ? f.map((v, j) => j === 0 ? !v : v) : f); }
  const res = QS.run(X, { ...base, flags });
  return { L: res.L, flags: res.flags.map(f => f.map(Boolean)), A: res.A.map(a => ({ j: a.j, z: a.z, arr: a.arr })), lev: res.D.rows.map(x => x.cmp.map(c => c.lev)), label: res.D.rows.map(x => x.label) }; });
fs.writeFileSync('js_man.json', JSON.stringify(out));
