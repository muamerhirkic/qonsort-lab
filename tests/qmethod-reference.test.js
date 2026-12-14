// Compares qstats.js with stored results of the R package qmethod 1.8.4.
// The reference file holds 70 analyses of simulated studies (forced and free distribution,
// PCA and centroid, varimax and none, manual rotations and hand-set flags).
// The full comparison with R itself (213 analyses) is in validation/run_all.sh.
const test = require('node:test');
const assert = require('node:assert/strict');
const QS = require('../qstats.js');
const REF = require('./fixtures/qmethod-reference.json');

const SIG = { '': 0, '*': 1, '**': 2, '***': 3, '6*': 4 };
const close = (a, b, tol, what) => {
  const d = Math.abs(a - b);
  assert.ok(d < tol, `${what}: Qonsort ${a} vs qmethod ${b} (difference ${d})`);
};

for (const c of REF.cases) {
  test(`${c.group}: ${c.id}`, () => {
    const res = QS.run(c.X, { method: c.method, k: c.k, rot: c.rot, manual: c.manual, flags: c.flags || undefined, bipolar: 'merge', gridDesc: c.gridDesc });
    const e = c.expect;

    res.L.forEach((row, i) => row.forEach((v, j) => close(v, e.loadings[i][j], 1e-6, `loading [${i}][${j}]`)));
    res.flags.forEach((row, i) => row.forEach((v, j) => assert.equal(!!v, !!e.flags[i][j], `flag [${i}][${j}]`)));

    for (const a of res.A) {
      a.z.forEach((v, i) => close(v, e.zsc[i][a.j], 1e-9, `z-score F${a.j + 1} statement ${i + 1}`));
      a.arr.forEach((v, i) => assert.equal(v, e.fsc[i][a.j], `factor array F${a.j + 1} statement ${i + 1}`));
    }

    if (e.sig && res.A.length >= 2 && res.A.length === c.k) {
      const lev = res.D.rows.map(r => r.cmp.map(x => x.lev));
      e.sig.forEach((row, i) => row.forEach((s, j) => assert.equal(lev[i][j], SIG[s], `significance statement ${i + 1}, pair ${j + 1}`)));
      e.dist.forEach((d, i) => assert.equal(res.D.rows[i].label === 'consensus', d === 'Consensus', `consensus statement ${i + 1}`));
    }
  });
}
