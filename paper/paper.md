---
title: 'Qonsort Lab: an open-source web platform for collecting and analysing Q methodology studies'
tags:
  - Q methodology
  - Q-sort
  - subjectivity
  - factor analysis
  - JavaScript
  - online survey
authors:
  - name: Muamer Hirkić
    orcid: 0000-0002-6071-3657
    affiliation: 1
affiliations:
  - index: 1
    name: University of Sarajevo, Bosnia and Herzegovina
date: 14 December 2026
bibliography: paper.bib
---

# Summary

Q methodology studies human subjectivity: how people rank, weigh and interpret a set of
statements about a topic [@stephenson1935; @brown1980; @watts2012]. Each participant sorts a
sample of statements (the Q-set) into a fixed or suggested quasi-normal grid, from "most
disagree" to "most agree". The sorts are then correlated and factor-analysed by person rather
than by variable, so that each factor describes a shared viewpoint. Interpretation relies on
the factor arrays, on statements that distinguish one factor from the others, and on the
comments participants give about their placements.

Qonsort Lab is an open-source web platform that covers a Q study from set-up to analysis in
one place. A researcher defines the Q-set, the grid (forced or free distribution), the condition
of instruction, the consent text and post-sort questions, and shares one link or single-use
participant codes. Participants give informed consent, pre-sort the statements into three piles,
place them in the grid (drag-and-drop on computers, tap-to-place on phones) and comment on the
extreme placements. The researcher then runs the analysis in the browser: principal components
or Brown's centroid extraction, varimax and manual pairwise rotation, automatic or manual
flagging, weighted factor scores and arrays, distinguishing and consensus statements, and a
crib sheet per factor [@watts2012]. Results are exported as an Excel workbook, CSV files,
figures, and an R script that reproduces the whole analysis with the `qmethod` package
[@zabala2014] and checks that every z-score and factor array is identical.

The platform runs on ordinary PHP hosting with SQLite, is available in English and
Bosnian/Croatian/Serbian, and is archived on Zenodo [@qonsortlab].

# Statement of need

Online data collection has widened the reach of Q methodology beyond face-to-face sorting
[@meehan2022], but most researchers still combine separate tools: one program to collect sorts,
another to analyse them, and spreadsheets to move data between the two. Each hand-over is a
chance to lose comments, mismatch statement numbers or apply a different grid. Researchers
without programming experience often cannot use the reference implementation in R
[@zabala2014], while researchers who report results from point-and-click programs cannot easily
show reviewers that the numbers follow the standard algorithms.

Qonsort Lab is aimed at researchers and students in the social, health, education and
environmental sciences who run Q studies and need (1) a participant-friendly sorting interface
that works on phones, (2) the standard Q analysis without installing software, and (3) results
they can verify independently. Data protection is part of the design: participants have no
accounts, dropouts are recorded without answers, studies have an automatic deletion period, and
the software can be self-hosted by a university or research group.

# State of the field

Several tools support parts of a Q study. PQMethod [@schmolck2014] is the long-standing desktop
analysis program. The R package `qmethod` [@zabala2014; @zabala2016] provides a scriptable,
peer-reviewed implementation of the analysis, including non-forced distributions and
bootstrapping. In Stata, `qfactor` offers several extraction and rotation options
[@akhtardanesh2018]. KADE and its web counterpart Ken-Q Analysis provide interactive analysis
with judgmental rotation [@banasick2019], and EQ Web Sort collects sorts online with a separate
configurator [@banasick_eqwebsort]. Commercial services such as Q-Assessor combine collection
and analysis but are closed source.

Qonsort Lab does not replace these tools. Its contribution is to join collection and analysis
in one open-source platform while keeping the analysis numerically identical to `qmethod`, and
to make that equivalence checkable for every individual study through the exported R script.
This combination, rather than a single new statistical feature, is the reason for a new
package instead of a contribution to an existing one: the existing collection tools have no
analysis that is validated against `qmethod`, and the existing analysis tools do not collect data.

# Software design

The statistical core (`qstats.js`) is a dependency-free JavaScript module that runs in the
browser and in Node.js. It implements Pearson correlations, principal components as in
`psych::principal` [@revelle_psych], Brown's centroid method as in `qmethod` [@brown1980],
varimax with Kaiser normalisation, manual pairwise rotation, the `qflag` flagging rule, weighted
z-scores, the `qmethod` 1.8.4 rule for tied z-scores, factor reliability and standard errors, and
the `qdc` significance thresholds for distinguishing and consensus statements. Keeping the core
separate from the interface allows it to be tested directly against R.

The interface is written in plain JavaScript without a framework and is built into a single
HTML file. The server (`api.php`) is a small PHP application with SQLite or MySQL storage,
session-based researcher accounts with e-mail verification, rate limiting, participant codes,
automatic deletion and daily database copies. This choice trades the conveniences of a modern
web framework for easy deployment: a research group can install the platform by copying files to
standard web hosting, without containers, build servers or a database administrator.

Design decisions follow the established practice of Q methodology rather than introduce new
defaults. Options that `qmethod` does not offer, such as a separate factor array for the negative
pole of a bipolar factor or positive orientation of centroid factors, are off by default and
are documented as deviations.

Correctness is tested by comparing `qstats.js` with `qmethod` 1.8.4 on 213 analyses: the
Lipset dataset shipped with `qmethod` and 13 simulated studies, with 2 to 4 factors, both
extraction methods, varimax and no rotation, manual rotations, hand-set flags, and forced and
free distributions. Loadings, flags, z-scores (tolerance 1e-9), factor arrays, pairwise
significance levels and consensus statements are identical in all analyses. The comparison is
repeated with one command (`validation/run_all.sh`), and every computational step is described
on the project's methods page.

# Research impact statement

<!-- TODO (author): replace with evidence of realised use before submission. JOSS asks for
     published papers, preprints, theses, external research groups or workflows that use the
     software; plans for future use do not count. Examples of what to list:
     - number of registered researchers / studies / completed Q-sorts on qonsortlab.com
       (and in how many countries or institutions);
     - studies, theses or conference papers that used Qonsort Lab (with DOIs where possible);
     - courses or workshops where it was used for teaching;
     - other groups who self-host it.  -->

Qonsort Lab has been publicly available at qonsortlab.com since November 2026 and is archived
on Zenodo [@qonsortlab]. [Evidence of use to be added.]

# AI usage disclosure

<!-- TODO (author): check that this describes your actual use accurately; JOSS treats an
     inaccurate disclosure as an ethical breach. -->

Generative AI was used extensively in developing Qonsort Lab and in preparing this manuscript.
Anthropic's Claude (Claude Opus 5.5, through the Claude app) was used to write and refactor code
for the interface, the PHP server and the statistical module, to write the validation harness
that compares the results with R `qmethod`, to draft documentation and installation guides, and
to draft this paper. The author defined the scope, features and methodological requirements,
chose the reference implementation (`qmethod`) and the validation design, tested the software as
a researcher and participant, reviewed all outputs, and takes full responsibility for the
software and the manuscript. Numerical correctness was established independently of the AI
tools by comparison with `qmethod` in R, as described above.

# Acknowledgements

<!-- TODO (author): funding (or "This work received no specific funding."), people who tested
     the platform or gave feedback. -->

The author thanks Aiora Zabala and the maintainers of `qmethod`, whose open implementation made
the validation possible.

# References
