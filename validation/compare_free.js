// Free distribution: Qonsort Lab vs qmethod(forced = FALSE, distribution = grid)
const QS = require('../qstats.js'), fs = require('fs');
const sets = Object.fromEntries(JSON.parse(fs.readFileSync('sets_free.json')).map(s => [s.name, s])), R = JSON.parse(fs.readFileSync('r_free.json'));
let ok = { loa: 0, flag: 0, z: 0, f: 0 }, zn = 0;
for (const r of R) { const s = sets[r.set], N = s.X[0].length;
  const res = QS.run(s.X, { method: r.ext === 'PCA' ? 'pca' : 'centroid', k: r.k, rot: r.rot, bipolar: 'merge', gridDesc: s.dist.slice().reverse() });
  ok.loa += res.L.every((row, i) => row.every((v, j) => Math.abs(v - r.loa[i][j]) < 1e-6));
  ok.flag += res.flags.every((row, i) => row.every((v, j) => !!v === !!r.flag[i][j]));
  for (let j = 0; j < r.k; j++) { const A = res.A.find(a => a.j === j); if (!A) continue; zn++;
    ok.z += A.z.every((v, i) => Math.abs(v - r.zsc[i][j]) < 1e-9); ok.f += A.arr.every((v, i) => v === r.fsc[i][j]); } }
console.log(`free distribution: ${R.length} analyses | loadings ${ok.loa}/${R.length} | flags ${ok.flag}/${R.length} | z-scores ${ok.z}/${zn} | factor arrays ${ok.f}/${zn}`);
if (ok.loa !== R.length || ok.flag !== R.length || ok.z !== zn || ok.f !== zn) process.exit(1);
