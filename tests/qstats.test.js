// Unit tests for the building blocks of qstats.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const QS = require('../qstats.js');

const near = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);

// A small forced-distribution study: 6 Q-sorts, 9 statements, grid -2..2 with 1-2-3-2-1 slots.
const GRID = [2, 1, 1, 0, 0, 0, -1, -1, -2];
const X = [
  [2, 1, 1, 0, 0, 0, -1, -1, -2],
  [1, 2, 0, 1, 0, -1, 0, -2, -1],
  [2, 0, 1, 1, -1, 0, 0, -1, -2],
  [-2, -1, -1, 0, 0, 0, 1, 1, 2],
  [-1, -2, 0, -1, 0, 1, 0, 2, 1],
  [0, 1, -1, 2, -2, 1, 0, -1, 0],
];

test('Pearson correlation', () => {
  near(QS.corr([1, 2, 3], [2, 4, 6]), 1);
  near(QS.corr([1, 2, 3], [3, 2, 1]), -1);
  near(QS.corr([1, 2, 3, 4], [1, 3, 2, 4]), 0.8);
  assert.equal(QS.corr([1, 1, 1], [1, 2, 3]), 0, 'a constant sort has no correlation');
});

test('correlation matrix is symmetric with a unit diagonal', () => {
  const R = QS.corrMat(X);
  R.forEach((row, i) => { near(row[i], 1); row.forEach((v, j) => near(v, R[j][i])); });
});

test('varimax keeps communalities (it is an orthogonal rotation)', () => {
  const R = QS.corrMat(X), { L } = QS.pca(R, 2), V = QS.varimax(L);
  L.forEach((row, i) => near(row[0] ** 2 + row[1] ** 2, V[i][0] ** 2 + V[i][1] ** 2, 1e-9));
});

test('manual rotation by +θ and then −θ returns the original loadings', () => {
  const R = QS.corrMat(X), { L } = QS.pca(R, 2);
  const back = QS.rotatePair(QS.rotatePair(L, 0, 1, 23), 0, 1, -23);
  L.forEach((row, i) => row.forEach((v, j) => near(v, back[i][j], 1e-12)));
});

test('automatic flags follow qmethod::qflag', () => {
  // flagged when a² > h² − a² and |a| > 1.96/√N
  const N = 25, crit = 1.96 / Math.sqrt(N);
  const L = [[0.7, 0.2], [0.3, 0.35], [0.1, -0.6], [crit - 0.01, 0]];
  const F = QS.autoFlags(L, N);
  assert.deepEqual(F.map(r => r.map(Boolean)), [[true, false], [false, false], [false, true], [false, false]]);
});

test('factor scores: z-scores have mean 0 and SD 1; the array uses the grid values', () => {
  const qAsc = GRID.slice().reverse();
  const s = QS.scoreArray(X, [{ i: 0, w: 1 }, { i: 1, w: 0.5 }], qAsc);
  near(QS.mean(s.z), 0, 1e-12);
  near(QS.sdS(s.z), 1, 1e-12);
  assert.deepEqual(s.arr.slice().sort((a, b) => a - b), qAsc);
});

test('tied z-scores get the value qmethod 1.8.4 gives them (floor of the average rank)', () => {
  // One flagged sort: z-scores tie exactly where the sort ties.
  const qAsc = GRID.slice().reverse();
  const s = QS.scoreArray([X[0]], [{ i: 0, w: 1 }], qAsc);
  // statements 4–6 are tied at 0 in the sort; ranks 4,5,6 → average 5 → qAsc[5-1] = 0
  assert.deepEqual(s.arr.slice(3, 6), [0, 0, 0]);
  // statements 2–3 are tied at +1: ranks 7,8 → average 7.5 → floor 7 → qAsc[6] = 1
  assert.deepEqual(s.arr.slice(1, 3), [1, 1]);
});

test('run(): a complete analysis returns consistent structures', () => {
  const r = QS.run(X, { method: 'pca', k: 2, rot: 'varimax', bipolar: 'merge', gridDesc: GRID });
  assert.equal(r.L.length, X.length);
  assert.equal(r.L[0].length, 2);
  assert.equal(r.R.length, X.length);
  for (const a of r.A) { assert.equal(a.z.length, GRID.length); assert.equal(a.arr.length, GRID.length); }
  // the opposite sorts (1 and 4) load on the same factor with opposite signs
  const j = r.L[0].map(Math.abs).indexOf(Math.max(...r.L[0].map(Math.abs)));
  assert.ok(Math.sign(r.L[0][j]) === -Math.sign(r.L[3][j]));
});

test('run(): bipolar split gives a separate array for the negative pole', () => {
  const flags = X.map((_, i) => [i === 0 || i === 3, false]);
  const r = QS.run(X, { method: 'pca', k: 2, rot: 'none', bipolar: 'split', flags, gridDesc: GRID });
  const keys = r.A.map(a => a.key);
  assert.ok(keys.includes('F1') && keys.includes('F1−'), `got ${keys.join(', ')}`);
});

test('run(): free distribution sorts are analysed with the study grid', () => {
  const free = [[2, 2, 1, 1, 0, -1, -1, -2, -2], [2, 1, 2, 0, 0, -1, -2, -1, -2], [1, 2, 1, 1, -1, 0, -2, -2, -1], [-2, -1, -2, 0, 1, 1, 2, 2, 1]];
  const r = QS.run(free, { method: 'pca', k: 1, rot: 'none', bipolar: 'merge', gridDesc: GRID });
  assert.deepEqual(r.A[0].arr.slice().sort((a, b) => a - b), GRID.slice().reverse());
});

test('run(): clear errors for invalid input', () => {
  const ok = { method: 'pca', k: 2, rot: 'varimax', gridDesc: GRID };
  assert.throws(() => QS.run([X[0]], ok), /at least 2 Q-sorts/);
  assert.throws(() => QS.run([X[0], X[1].slice(1)], ok), /has 8 values, expected 9/);
  assert.throws(() => QS.run([X[0], X[1].map((v, i) => (i ? v : NaN))], ok), /not a finite number/);
  assert.throws(() => QS.run(X, { ...ok, k: 0 }), /k must be an integer/);
  assert.throws(() => QS.run(X, { ...ok, method: 'ml' }), /method must be/);
  assert.throws(() => QS.run(X, { ...ok, gridDesc: GRID.slice(1) }), /gridDesc must list the 9/);
  assert.throws(() => QS.run(X, { ...ok, gridDesc: GRID.slice().reverse() }), /sorted from highest/);
});
