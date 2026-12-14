# Qonsort Lab

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24407343.svg)](https://doi.org/10.5281/zenodo.24407343) [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Free online tool for Q methodology.** Live at [qonsortlab.com](https://qonsortlab.com).

Researchers set up a Q-set and a forced or free distribution grid, share one link with participants, and analyse the sorts in the browser. Participants give informed consent, pre-sort the statements into three piles, arrange them in the grid and comment on their choices. No participant accounts, no tracking.

## Features

- Study setup: statements, grid (quasi-normal suggestion), forced or free distribution, condition of instruction, consent text with age check, post-sort questions, automatic deletion period, open link or single-use participant codes, e-mail notice of new responses, copy study.
- Participant flow: consent, pre-sort, drag-and-drop grid on computers and tablets, tap-to-place grid on phones, comments; progress saved in the browser; dropouts recorded without answers.
- Import: Q-sorts collected on paper or in other software can be uploaded from an Excel (.xlsx) or CSV template (one row per statement, one column per participant, optional comments sheet). Any consecutive scale (e.g. 1 to 9) is centred automatically; sorts that do not follow the grid are reported and skipped; studies whose sorts share no distribution are imported as free distribution.
- Analysis: Pearson correlations; principal components (as `psych::principal`) or Brown's centroid (as `qmethod::centroid`); varimax (as `stats::varimax`) and manual pairwise rotation; automatic or manual flagging; bipolar factors; weighted z-scores and factor arrays; distinguishing and consensus statements (as `qmethod::qdc`); crib sheet per factor (Watts & Stenner, 2012) with the defining sorts' comments; saved, reproducible analyses.
- Export: an R script that reproduces the analysis with `qmethod` and checks every z-score and factor array; Excel workbook; Q-sort matrix (readable by R `qmethod`), long-format responses, comments, consent records, loadings, factor arrays, crib sheet, pairwise differences, analysis settings, figures (PNG/SVG).
- English and Bosnian/Croatian/Serbian interface.
- Server: researcher e-mail verification, SMTP sending, daily database copy with rotation, rate limits, automatic deletion.

## Validation

Qonsort Lab was compared with the R package `qmethod` 1.8.4 (R 4.3.3, psych 2.4.1) number by number on 213 analyses:

- 105 analyses with forced distribution: the Lipset dataset shipped with qmethod and 8 simulated studies with different grids (12 to 40 Q-sorts, 14 to 49 statements), 2 to 4 factors, PCA and centroid extraction, varimax and no rotation;
- 54 analyses with manual pairwise rotation, hand-set flags or both;
- 54 analyses with free distribution (5 simulated studies, `qmethod(forced = FALSE, distribution = grid)`).

Loadings, flags, z-scores (difference below 1e-9), factor arrays, significance levels for every pair of factors and consensus statements are identical in all 213 analyses. To repeat the comparison (needs R with qmethod and jsonlite, Node.js, Python 3 with numpy):

```
npm test                    # unit tests and 70 stored qmethod results, about 1 second
sh validation/run_all.sh    # full comparison with R qmethod, 213 analyses
```

Both run automatically on GitHub Actions for every change (`.github/workflows/ci.yml`).

The script stops with an error if any result differs. A description of every computational step is on [qonsortlab.com/methods](https://qonsortlab.com/methods/).

## Build and deploy

```
npm install          # installs the Plus Jakarta Sans font (SIL OFL)
node build.js        # writes index.html (single-file preview) and dist/qonsort/ (self-hosted package)
```

`python3 prerender.py` (needs Playwright) then writes static copies of the information pages for search engines. `dist/qonsort/` runs on ordinary PHP 8.1+ hosting with SQLite or MySQL. See `server/UPUTSTVO.md` (BHS) or `server/INSTALL_EN.md`. Copy `config.sample.php` to `config.php` and fill it in; never publish `config.php`.

The legal documents in `server/legal/` are templates and must be reviewed by a lawyer before use.

## Documentation

- [Methods and validation](https://qonsortlab.com/methods/): every computational step and its R equivalent
- [docs/qstats-api.md](docs/qstats-api.md): API of the statistical core, usable on its own in Node.js or the browser
- [docs/architecture.md](docs/architecture.md): repository layout, how the parts fit together, release steps
- `server/INSTALL_EN.md` and `server/UPUTSTVO.md`: installing your own copy

## Contributing and support

Contributions, bug reports and questions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and [SUPPORT.md](SUPPORT.md). Please report security problems privately (see [SECURITY.md](SECURITY.md)). This project follows a [Code of Conduct](CODE_OF_CONDUCT.md).

## How to cite

Hirkić, M. (2026). *Qonsort Lab: Free online tool for Q methodology* (Version 1.3.0) [Computer software]. https://qonsortlab.com

See `CITATION.cff` for machine-readable metadata.

## License

MIT, see `LICENSE`. © 2026 Muamer Hirkić.

## References

- Brown, S. R. (1980). *Political subjectivity: Applications of Q methodology in political science*. Yale University Press.
- Stephenson, W. (1935). Technique of factor analysis. *Nature, 136*, 297.
- Watts, S., & Stenner, P. (2012). *Doing Q methodological research: Theory, method and interpretation*. SAGE.
- Zabala, A. (2014). qmethod: A package to explore human perspectives using Q methodology. *The R Journal, 6*(2), 163-173.
