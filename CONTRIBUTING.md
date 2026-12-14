# Contributing to Qonsort Lab

Thank you for helping. Qonsort Lab is used for research with human participants, so correctness and data protection come first.

## Ways to help

- **Report a problem** with the issue templates. Never include participant data, names or e-mail addresses.
- **Report a difference in results** compared with R qmethod, PQMethod or another program. Please attach the output of the R script from the Export tab.
- **Suggest a feature**: describe the research task you need it for, and methodological references if there are any.
- **Improve the documentation or the translations** (English and Bosnian/Croatian/Serbian).
- **Contribute code** through a pull request.

## Pull requests

1. Open an issue first for anything larger than a small fix, so we can agree on the approach.
2. Fork the repository and create a branch.
3. Run `npm test`. If you changed `qstats.js`, also run `sh validation/run_all.sh` (see [docs/architecture.md](docs/architecture.md)).
4. Test interface changes in English and BHS, on a computer and on a phone.
5. Add a line to `CHANGELOG.md` under "Unreleased".
6. Open the pull request and fill in the template.

By contributing, you agree that your contribution is released under the MIT License of the project.

## Code style

Plain JavaScript without frameworks, the existing formatting style, user-facing text through `tr(bhs, en)` in both languages, no new runtime dependencies without discussion, and no tracking or third-party requests from the participant pages.

## Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
