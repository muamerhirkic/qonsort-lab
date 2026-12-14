#!/bin/sh
# Compares Qonsort Lab (qstats.js) with the R package qmethod, number by number.
# Needs: R with qmethod (tested with 1.8.4) and jsonlite; Node.js; Python 3 with numpy.
set -e
cd "$(dirname "$0")"
Rscript export_lipset.R
python3 gen.py
echo "== forced distribution: 2-4 factors x PCA/centroid x varimax/none"
Rscript r_main.R && node js_main.js && python3 compare_main.py
echo "== manual rotation and hand-set flags"
Rscript r_manual.R && node js_manual.js && python3 compare_manual.py
echo "== free distribution"
Rscript r_free.R 2>/dev/null && node compare_free.js
