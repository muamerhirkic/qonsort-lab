# Validation against R qmethod

`run_all.sh` analyses the same data in Qonsort Lab (`../qstats.js`) and in the R package qmethod and compares every result.

| Step | Files | Analyses |
|---|---|---|
| Data | `export_lipset.R` (Lipset data from qmethod), `gen.py` (simulated studies) | 9 forced + 5 free studies |
| Forced distribution | `r_main.R`, `js_main.js`, `compare_main.py` | 105 |
| Manual rotation and flags | `r_manual.R`, `js_manual.js`, `compare_manual.py` | 54 |
| Free distribution | `r_free.R`, `compare_free.js` | 54 |

Compared: loadings, flags, z-scores (tolerance 1e-9), factor arrays, significance level of every pair of factors, consensus statements. Each step exits with an error if anything differs.

Requirements: R with `qmethod` (tested with 1.8.4) and `jsonlite`; Node.js 18+; Python 3 with numpy.
