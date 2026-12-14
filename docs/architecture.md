# Architecture and developer guide

## Repository layout

| Path | Content |
|---|---|
| `qstats.js` | Statistical core, no dependencies (see [qstats-api.md](qstats-api.md)) |
| `app.js` | Interface: study setup, participant flow, analysis views, exports |
| `shell.html` | HTML and CSS shell into which `build.js` inserts the scripts |
| `build.js` | Builds `index.html` (single file, browser-only preview) and `dist/qonsort/` (self-hosted site) |
| `prerender.py` | Writes static copies of the information pages into `dist/qonsort/` for search engines (needs Playwright) |
| `server/` | PHP back end (`api.php`), configuration template, legal templates, install guides |
| `tests/` | Unit tests and stored qmethod results (`npm test`) |
| `validation/` | Full comparison with R qmethod, 213 analyses (`sh validation/run_all.sh`) |
| `paper/` | JOSS paper draft |

## How the parts fit together

```
participant ──► app.js (consent, pre-sort, grid, comments)
                   │  JSON over fetch, header X-Qonsort
                   ▼
               api.php ──► SQLite or MySQL (studies, responses, accounts)
                   ▲
researcher ──► app.js (setup, responses, analysis) ──► qstats.js ──► exports, R script
```

All statistics run in the researcher's browser. The server stores studies and responses, handles accounts, rate limits, participant codes, e-mail, automatic deletion and daily database copies. It never computes or sees analysis results.

`app.js` has three storage back ends chosen at start-up: the PHP API (self-hosted site), the Claude artifact database (preview) and memory (offline demo). The interface code is the same for all three.

## Working on the code

```
npm install           # font package used by the build
npm test              # unit tests, about 1 second
node build.js         # index.html and dist/qonsort/
sh validation/run_all.sh   # needs R with qmethod and jsonlite, and Python with numpy
```

To try the self-hosted version locally: copy `dist/qonsort/` to a folder, copy `server/config.sample.php` to `config.php` in that folder, set `site_url` to `http://127.0.0.1:8099` and run `php -S 127.0.0.1:8099` there.

## Rules for changes to `qstats.js`

1. Every change must keep `sh validation/run_all.sh` at 213/213 identical.
2. New options that qmethod does not have must be off by default and documented as a deviation on the Methods page and in `docs/qstats-api.md`.
3. Add a unit test in `tests/qstats.test.js` for the new behaviour.

## Releases

1. Update `VERSION` in `app.js`, `version` in `package.json` and `qstats.js`, `CITATION.cff` and `CHANGELOG.md`.
2. Tag the release on GitHub (`vX.Y.Z`).
3. Publish the same archive as a new version of the Zenodo record (concept DOI 10.5281/zenodo.24407343).
