# qstats.js API

`qstats.js` is the statistical core of Qonsort Lab. It has no dependencies and runs in the browser (as the global `QS`) and in Node.js 18+ (`require('./qstats.js')`). Every step follows the R package qmethod 1.8.4; the comparison with R is in `validation/` and `tests/`.

## Quick start

```js
const QS = require('./qstats.js');

// 6 Q-sorts (rows) × 9 statements (columns), grid −2..+2 with 1-2-3-2-1 slots
const X = [
  [ 2,  1,  1,  0,  0,  0, -1, -1, -2],
  [ 1,  2,  0,  1,  0, -1,  0, -2, -1],
  [ 2,  0,  1,  1, -1,  0,  0, -1, -2],
  [-2, -1, -1,  0,  0,  0,  1,  1,  2],
  [-1, -2,  0, -1,  0,  1,  0,  2,  1],
  [ 0,  1, -1,  2, -2,  1,  0, -1,  0],
];
const gridDesc = [2, 1, 1, 0, 0, 0, -1, -1, -2]; // all grid values, highest first

const res = QS.run(X, { method: 'pca', k: 2, rot: 'varimax', bipolar: 'merge', gridDesc });

res.L;          // rotated loadings, one row per Q-sort
res.flags;      // flagged Q-sorts, one row per Q-sort
res.A[0].z;     // z-scores of factor 1, one per statement
res.A[0].arr;   // factor array of factor 1 (grid values)
res.D.consensus // indices of consensus statements
```

Note the orientation: `X` has **Q-sorts as rows**. A qmethod data frame has Q-sorts as columns, so `X` corresponds to `t(dataset)` in R.

## `QS.run(X, options)`

Runs the whole analysis: correlations → extraction → rotation → flagging → factor scores → distinguishing and consensus statements.

| Option | Values | Default | qmethod equivalent |
|---|---|---|---|
| `k` | integer, 1 to number of Q-sorts | required | `nfactors` |
| `gridDesc` | array of the grid values, one per statement, highest first | required | `distribution` (sorted) |
| `method` | `'pca'`, `'centroid'` | `'pca'` | `extraction` |
| `rot` | `'varimax'`, `'none'` | none | `rotation` |
| `manual` | array of `{ p, q, deg }`: turn factors `p` and `q` (0-based) by `deg` degrees, applied in order after varimax | `[]` | rotate `loa` before `qzscores` |
| `flags` | boolean matrix (Q-sorts × factors) to set flags by hand | automatic (`qflag`) | `flagged` in `qzscores` |
| `bipolar` | `'merge'` (sorts with negative loadings enter the same array reversed), `'split'` (separate array `F1−`) | `'merge'` | `'merge'` only |
| `orient` | `'qmethod'` (centroid signs as extracted), `'positive'` (most loadings positive) | `'qmethod'` | `'qmethod'` only |

For forced distribution, `gridDesc` is the sorted values of any complete Q-sort. For free distribution, it is the study grid, as qmethod's `distribution` argument with `forced = FALSE`.

Invalid input throws a `TypeError` or `RangeError` with a readable message (see `QS.check`).

### Result

| Field | Content |
|---|---|
| `R` | correlation matrix of the Q-sorts |
| `U` | unrotated loadings; `unrot[j]` gives `{ ev, humphrey }` (eigenvalue, Humphrey's rule) |
| `L` | final loadings after rotation and manual rotations |
| `flags` | flag matrix used for the factor scores |
| `A` | factor arrays: `{ key, j, pole, z, arr, n, idx, rel, se }` — label, factor index, pole (1/−1), z-scores, array values, number and indices of flagged sorts, reliability, standard error |
| `D` | `qdc` result: `pairs`, `rows[s] = { cmp: [{ a, b, d, lev }], label, dist }`, `distOf`, `consensus`. `lev` is 0 (n.s.), 1 (p < .05), 2 (p < .01), 3 (p < .001), 4 (p < .000001); `label` is `'consensus'`, `'distinguishing'` (2 arrays), `'all'` or `'some'` |
| `eig`, `ss`, `expl`, `h2` | eigenvalues, sums of squared loadings, % explained variance, communalities |
| `acorr` | correlations between factor arrays (z-scores) |
| `crit`, `crit01` | 1.96/√N and 2.58/√N, the significance thresholds for loadings |
| `N`, `n`, `k` | statements, Q-sorts, factors |

## Building blocks

| Function | Does | qmethod / R equivalent |
|---|---|---|
| `corr(a, b)`, `corrMat(X)` | Pearson correlation | `cor()` |
| `pca(R, k)` | principal components of a correlation matrix, `{ L, eig }` | `psych::principal(rotate = "none")` |
| `centroid(R, k, spc = 1e-5)` | Brown's centroid method, `{ L, eig }` | `qmethod:::centroid` |
| `varimax(L, eps = 1e-5)` | varimax with Kaiser normalisation | `stats::varimax` |
| `rotatePair(L, p, q, deg)` | turns two factors by `deg` degrees | — |
| `autoFlags(L, N)` | `a² > h² − a²` and `|a| > 1.96/√N` | `qflag()` |
| `scoreArray(X, members, qAsc)` | weighted z-scores and array from `members = [{ i, w }]`, grid ascending | `qzscores()` |
| `qdc(A)` | distinguishing and consensus statements for any list of arrays | `qdc()` |
| `check(X, options)` | validates input for `run` | — |

The detailed description of each formula, with references, is on the [Methods and validation](https://qonsortlab.com/methods/) page.
