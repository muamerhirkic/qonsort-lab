# Changelog

## Unreleased
- Tests: unit tests for the statistical core and 70 stored results of R qmethod 1.8.4 (`npm test`).
- Continuous integration on GitHub Actions: unit tests on Node 18, 20 and 22, build and PHP syntax check, and the full comparison with R qmethod (213 analyses).
- `qstats.js` checks its input and gives readable error messages; exposes `version` and `check`.
- Documentation: API of the statistical core (`docs/qstats-api.md`), architecture and developer guide (`docs/architecture.md`).
- Community files: CONTRIBUTING, Code of Conduct, SUPPORT, SECURITY, issue and pull request templates.
- Installation guides and `config.sample.php` now use SMTP port 587 with STARTTLS (port 465 is refused from Hetzner web hosting).
- JOSS paper draft in `paper/` with a workflow that builds the PDF.

## 1.3.0 (2026-12-14)
- New: free (non-forced) distribution. The grid is a suggestion; participants may put more or fewer statements in a column, on computers and phones. Factor arrays use the study grid, as `qmethod(forced = FALSE, distribution = ...)`. The distribution type locks once responses exist; the grid shape stays editable for free studies.
- Import: studies whose sorts share no distribution are imported as free distribution with a suggested quasi-normal grid.
- Server: daily copy of the SQLite database in `data/backups/`, kept 14 days (`backup_days` in `config.php`).
- Validation: 54 further analyses with free distribution; `validation/run_all.sh` now repeats all 213 comparisons with R qmethod.

## 1.2.0 (2026-12-14)
- New: R script export that reproduces the analysis with qmethod (extraction, rotation, manual rotations, flags) and checks every z-score and factor array against Qonsort Lab.
- New: crib sheet per factor (Watts & Stenner, 2012) in the analysis, as CSV and as a sheet in the Excel workbook.
- New: participant codes (open link or single-use codes with personal links and CSV list), e-mail notice of new responses (at most one per hour), copy study.
- New: Methods and validation page with every computational step and its R equivalent; static pages for search engines (`prerender.py`), sitemap.
- Server: e-mail verification for new researchers; SMTP sending (`smtp_*` keys in `config.php`) so e-mails do not land in spam; schema migration marks existing accounts as verified.
- Change: centroid factors keep the signs qmethod gives them (as before 1.2.0 they were turned so most loadings are positive). The old behaviour is an option in Analysis. Results differ from 1.1.0 only in the sign of some centroid factors.
- Validation: real comparison with R qmethod 1.8.4 on 159 analyses (forced distribution, PCA and centroid, varimax and none, manual rotation and flags).


## 1.1.0 (2026-12-01)
- New: import Q-sorts from Excel (.xlsx) or CSV, either as a new study or into an existing study. Downloadable templates; automatic centring of the scale; per-sort validation against the grid; optional comments sheet; imported sorts are marked in the responses table and in the consent export.
- New: phone-friendly sorting (tap a column to place a statement, tap to move or swap).
- New: information pages (What is Q methodology?, One method, many fields, Q resources) and a redesigned, animated home page.
- Server: new `import` endpoint in `api.php` (owner only, same grid validation as online responses).
- Fix: tied z-scores now get the factor score qmethod 1.8.4 assigns (`qscores[floor(average rank)]`). Results differ from 1.0.0 only when a factor array contains exactly tied z-scores, which mainly happens when a factor is defined by a single Q-sort.
- Validation: added `validation/ties_dump.js` and `validation/ties_check.py`.

## 1.0.0 (2026-11-20)
- First public release.
