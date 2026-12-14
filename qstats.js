/* Qonsort Lab statistics (qstats.js). Dependency-free; runs in the browser and in Node.js.
   Follows the R package qmethod 1.8.4 (Zabala 2014) step by step:
   cor (Pearson) → PCA as psych::principal, or centroid (Brown 1980) as qmethod's centroid →
   stats::varimax (Kaiser normalisation, eps 1e-5) → optional manual pairwise rotations →
   qflag → qzscores (weights a/(1-a²), z with sample SD, qmethod 1.8.4 tie rule) → qfcharact → qdc.
   API: see docs/qstats-api.md. Validated against qmethod: see validation/ and tests/. */
const QS = (() => {
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const sdS = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  function corr(a, b) {
    const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
    return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
  }
  function corrMat(X) {
    const n = X.length, R = [];
    for (let i = 0; i < n; i++) { R[i] = []; for (let j = 0; j < n; j++) R[i][j] = i === j ? 1 : (j < i ? R[j][i] : corr(X[i], X[j])); }
    return R;
  }
  /* symmetric eigen-decomposition (cyclic Jacobi), values descending */
  function jacobi(M) {
    const n = M.length, a = M.map(r => r.slice()), v = a.map((_, i) => a.map((_, j) => (i === j ? 1 : 0)));
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
      if (off < 1e-26) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
        for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
        for (let k = 0; k < n; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
      }
    }
    const vals = a.map((r, i) => r[i]), idx = vals.map((_, i) => i).sort((x, y) => vals[y] - vals[x]);
    return { values: idx.map(i => vals[i]), vectors: idx.map(i => v.map(r => r[i])) };
  }
  const matmul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
  const T = A => A[0].map((_, j) => A.map(r => r[j]));
  const signCols = L => { const k = L[0].length; for (let j = 0; j < k; j++) { let s = 0; for (const r of L) s += r[j]; if (s < 0) for (const r of L) r[j] = -r[j]; } return L; };
  /* psych::principal: loadings = vectors * sqrt(values), signs so column sums are positive */
  function pca(R, k) {
    const e = jacobi(R);
    const L = R.map((_, i) => Array.from({ length: k }, (_, j) => e.vectors[j][i] * Math.sqrt(Math.max(e.values[j], Number.EPSILON))));
    return { L: signCols(L), eig: e.values };
  }
  /* qmethod::centroid (Frans Hermans 2021, after Brown 1980 pp. 208-224) */
  function centroid(R, k, spc = 1e-5) {
    const n = R.length; let M = R.map(r => r.slice()); const L = R.map(() => Array(k).fill(0));
    const colSums = A => A[0].map((_, j) => A.reduce((s, r) => s + r[j], 0));
    for (let f = 0; f < k; f++) {
      for (let i = 0; i < n; i++) M[i][i] = 0;
      const refvec = [];
      for (let guard = 0; guard < 10 * n * n; guard++) {
        const cs = colSums(M); if (cs.every(x => x > 0)) break;
        const mn = Math.min(...cs), oo = cs.map((x, i) => (x === mn ? i : -1)).filter(i => i >= 0);
        for (const o of oo) { for (let j = 0; j < n; j++) { M[o][j] = -M[o][j]; M[j][o] = -M[j][o]; } M[o][o] = -M[o][o]; refvec.push(o); }
      }
      const cs = colSums(M);
      let rmean = cs.map(x => x / (n - 1));
      let t1 = rmean.map((x, i) => x + cs[i]), st = t1.reduce((a, b) => a + b, 0);
      let f1 = t1.map(x => x / Math.sqrt(st));
      for (let it = 0; it < 10000; it++) {
        if (rmean.every((x, i) => Math.abs(x - f1[i] ** 2) < spc)) break;
        rmean = f1.map(x => x * x);
        const t2 = cs.map((x, i) => x + f1[i] ** 2), s2 = t2.reduce((a, b) => a + b, 0);
        f1 = t2.map(x => x / Math.sqrt(s2));
      }
      const tfac = f1.slice(); for (const r of refvec) tfac[r] = -tfac[r];
      for (let i = 0; i < n; i++) L[i][f] = tfac[i];
      const res = M.map((r, i) => r.map((x, j) => x - f1[i] * f1[j]));
      for (const r of refvec.slice().reverse()) { for (let j = 0; j < n; j++) res[r][j] = -res[r][j]; for (let j = 0; j < n; j++) res[j][r] = -res[j][r]; }
      M = res;
    }
    return { L, eig: jacobi(R).values };
  }
  /* stats::varimax(x, normalize = TRUE, eps = 1e-5): polar factor of B via eigen of BᵀB */
  function varimax(L0, eps = 1e-5) {
    const nc = L0[0].length; if (nc < 2) return L0.map(r => r.slice());
    const p = L0.length, sc = L0.map(r => Math.sqrt(r.reduce((s, x) => s + x * x, 0)) || 1);
    const x = L0.map((r, i) => r.map(v => v / sc[i]));
    let TT = Array.from({ length: nc }, (_, i) => Array.from({ length: nc }, (_, j) => (i === j ? 1 : 0))), d = 0;
    for (let it = 0; it < 1000; it++) {
      const z = matmul(x, TT);
      const cs = z[0].map((_, j) => z.reduce((s, r) => s + r[j] ** 2, 0));
      const W = z.map(r => r.map((v, j) => v ** 3 - (v * cs[j]) / p));
      const B = matmul(T(x), W);
      const e = jacobi(matmul(T(B), B));
      const sv = e.values.map(v => Math.sqrt(Math.max(v, 0)));
      const V = T(e.vectors); // columns = eigenvectors
      const Sinv = sv.map(s => (s > 1e-300 ? 1 / s : 0));
      const VSV = V.map((r, i) => V.map((r2, j) => r.reduce((s, vv, k) => s + vv * Sinv[k] * r2[k], 0)));
      TT = matmul(B, VSV);
      const dpast = d; d = sv.reduce((a, b) => a + b, 0);
      if (d < dpast * (1 + eps)) break;
    }
    return matmul(x, TT).map((r, i) => r.map(v => v * sc[i]));
  }
  function rotatePair(L, p, q, deg) {
    const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    return L.map(r => { const o = r.slice(), x = r[p], y = r[q]; o[p] = c * x + s * y; o[q] = -s * x + c * y; return o; });
  }
  /* qmethod::qflag */
  function autoFlags(L, N) {
    const crit = 1.96 / Math.sqrt(N);
    return L.map(r => { const h2 = r.reduce((s, x) => s + x * x, 0); return r.map(a => a * a > h2 - a * a && Math.abs(a) > crit); });
  }
  /* qzscores for one array: weighted sum, z with sample SD, factor scores with qmethod tie rule
     (qmethod 1.8.4: tied z-scores all get qscores[floor(average rank)]) */
  function scoreArray(X, members, qAsc) {
    const N = X[0].length, S = Array(N).fill(0);
    for (const { i, w } of members) for (let s = 0; s < N; s++) S[s] += w * X[i][s];
    const m = mean(S), sd = sdS(S) || 1, z = S.map(v => (v - m) / sd);
    const order = z.map((_, s) => s).sort((a, b) => z[a] - z[b]), arr = Array(N);
    order.forEach((s, r) => (arr[s] = qAsc[r]));
    for (let r = 0; r < N;) { let e = r; while (e + 1 < N && z[order[e + 1]] === z[order[r]]) e++; if (e > r) { const v = qAsc[Math.floor((r + e + 2) / 2) - 1]; for (let k = r; k <= e; k++) arr[order[k]] = v; } r = e + 1; }
    const nl = members.length, rel = (0.8 * nl) / (1 + (nl - 1) * 0.8);
    return { z, arr, n: nl, idx: members.map(o => o.i), rel, se: sdS(z) * Math.sqrt(1 - rel) };
  }
  const LV = [[4.8916, 4], [3.291, 3], [2.576, 2], [1.96, 1]];
  const level = (d, sed) => { for (const [t, l] of LV) if (Math.abs(d) > t * sed) return l; return 0; };
  /* qmethod::qdc generalised to any list of arrays */
  function qdc(A) {
    const m = A.length, N = A[0]?.z.length || 0, pairs = [];
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) pairs.push([a, b]);
    const rows = [];
    for (let s = 0; s < N; s++) {
      const cmp = pairs.map(([a, b]) => { const d = A[a].z[s] - A[b].z[s], sed = Math.sqrt(A[a].se ** 2 + A[b].se ** 2); return { a, b, d, lev: level(d, sed) }; });
      const sig = cmp.filter(c => c.lev > 0);
      let label = '', dist = [];
      if (m >= 2) {
        if (!sig.length) label = 'consensus';
        else if (m === 2) { label = 'distinguishing'; dist = [0, 1]; }
        else {
          for (let i = 0; i < m; i++) { const vin = cmp.filter(c => c.a === i || c.b === i); if (vin.every(c => c.lev > 0)) dist.push(i); }
          if (sig.length === cmp.length) label = 'all';
          else if (dist.length) label = 'some';
        }
      }
      rows.push({ s, cmp, label, dist });
    }
    const distOf = A.map((_, i) => rows.filter(r => r.dist.includes(i)).map(r => ({ s: r.s, lev: Math.min(...r.cmp.filter(c => c.a === i || c.b === i).map(c => c.lev)) })));
    return { pairs, rows, distOf, consensus: rows.filter(r => r.label === 'consensus').map(r => r.s) };
  }
  /* Checks the input of run() and throws a TypeError/RangeError with a readable message. */
  function check(X, opt) {
    if (!Array.isArray(X) || X.length < 2) throw new TypeError('X must be an array of at least 2 Q-sorts');
    const N = Array.isArray(X[0]) ? X[0].length : 0;
    if (N < 2) throw new TypeError('each Q-sort must be an array of at least 2 statement values');
    X.forEach((r, i) => { if (!Array.isArray(r) || r.length !== N) throw new TypeError(`Q-sort ${i} has ${Array.isArray(r) ? r.length : 'no'} values, expected ${N}`);
      if (r.some(v => typeof v !== 'number' || !Number.isFinite(v))) throw new TypeError(`Q-sort ${i} contains a value that is not a finite number`); });
    if (!opt || typeof opt !== 'object') throw new TypeError('options object is required');
    if (!Number.isInteger(opt.k) || opt.k < 1 || opt.k > X.length) throw new RangeError(`k must be an integer from 1 to ${X.length} (number of Q-sorts)`);
    if (opt.method && !['pca', 'centroid'].includes(opt.method)) throw new RangeError("method must be 'pca' or 'centroid'");
    if (opt.rot && !['varimax', 'none'].includes(opt.rot)) throw new RangeError("rot must be 'varimax' or 'none'");
    if (!Array.isArray(opt.gridDesc) || opt.gridDesc.length !== N) throw new RangeError(`gridDesc must list the ${N} grid values (one per statement)`);
    if (opt.gridDesc.some((v, i) => i && v > opt.gridDesc[i - 1])) throw new RangeError('gridDesc must be sorted from highest to lowest');
  }
  function run(X, opt) {
    check(X, opt);
    const n = X.length, N = X[0].length, k = opt.k;
    const R = corrMat(X);
    let U, eig;
    if (opt.method === 'centroid') ({ L: U, eig } = centroid(R, k)); else ({ L: U, eig } = pca(R, k));
    const orientPos = opt.method === 'centroid' && opt.orient === 'positive'; // qmethod keeps the centroid signs as extracted
    if (orientPos) U = signCols(U.map(r => r.slice()));
    let L = U.map(r => r.slice());
    if (opt.rot === 'varimax' && k > 1) {
      L = varimax(L);
      if (opt.method !== 'centroid') { const ss = L[0].map((_, j) => L.reduce((s, r) => s + r[j] ** 2, 0)), ord = ss.map((_, j) => j).sort((a, b) => ss[b] - ss[a]); L = L.map(r => ord.map(j => r[j])); }
      if (opt.method !== 'centroid' || orientPos) L = signCols(L);
    }
    for (const m of opt.manual || []) if (m.p < k && m.q < k) L = rotatePair(L, m.p, m.q, m.deg);
    const flags = opt.flags && opt.flags.length === n && opt.flags[0].length === k ? opt.flags : autoFlags(L, N);
    const qAsc = opt.gridDesc.slice().reverse();
    const A = [];
    for (let j = 0; j < k; j++) {
      const fl = []; for (let i = 0; i < n; i++) if (flags[i][j]) { const a = Math.max(-0.9999, Math.min(0.9999, L[i][j])); fl.push({ i, a }); }
      if (opt.bipolar === 'split') {
        const pos = fl.filter(o => o.a > 0), neg = fl.filter(o => o.a < 0);
        if (pos.length) A.push({ key: 'F' + (j + 1), j, pole: 1, ...scoreArray(X, pos.map(o => ({ i: o.i, w: o.a / (1 - o.a * o.a) })), qAsc) });
        if (neg.length) A.push({ key: 'F' + (j + 1) + '−', j, pole: -1, ...scoreArray(X, neg.map(o => ({ i: o.i, w: -o.a / (1 - o.a * o.a) })), qAsc) });
      } else if (fl.length) A.push({ key: 'F' + (j + 1), j, pole: 1, neg: fl.filter(o => o.a < 0).length, ...scoreArray(X, fl.map(o => ({ i: o.i, w: o.a / (1 - o.a * o.a) })), qAsc) });
    }
    const D = qdc(A);
    const se = 1 / Math.sqrt(N);
    const unrot = Array.from({ length: k }, (_, j) => {
      const col = U.map(r => r[j]), ev = col.reduce((s, x) => s + x * x, 0), top = col.map(Math.abs).sort((a, b) => b - a);
      return { ev, humphrey: top.length > 1 && top[0] * top[1] > 2 * se };
    });
    const ss = Array.from({ length: k }, (_, j) => L.reduce((s, r) => s + r[j] ** 2, 0));
    const expl = ss.map(v => (100 * v) / n);
    const h2 = L.map(r => r.reduce((s, x) => s + x * x, 0));
    const acorr = A.map(a => A.map(b => corr(a.z, b.z)));
    return { R, U, L, flags, A, D, eig, unrot, ss, expl, h2, acorr, crit: 1.96 / Math.sqrt(N), crit01: 2.58 / Math.sqrt(N), N, n, k };
  }
  return { corr, corrMat, jacobi, pca, centroid, varimax, rotatePair, autoFlags, scoreArray, qdc, run, check, mean, sdS, version: '1.3.0' };
})();
if (typeof module !== 'undefined') module.exports = QS;
