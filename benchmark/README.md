# Accuracy benchmark

How well does Cadence's score separate human writing from AI output? This
directory measures it and publishes the numbers, so the claim isn't just "trust
us."

The scoring arithmetic and the distinction between grades, benchmark cutoffs,
and CLI strict mode are documented in [SCORING.md](../SCORING.md). The benchmark
also reports score distributions and sample-level lexical rule diagnostics so
threshold changes can be reviewed without treating the detector as ground truth.
The proposed separation between regression fixtures and held-out evaluation is
documented in [EVALUATION.md](EVALUATION.md).

```
npm run bench          # human-readable report + threshold sweep
npm run bench:check     # CI gate: fails if recall or specificity drops
node benchmark/bench.mjs --json     # machine-readable metrics
node benchmark/bench.mjs --sweep     # full precision/recall curve
```

## Results

Two sets, scored by the same `analyze()`:

- **Regression corpus** ([corpus.json](corpus.json)): 122 samples, 62 human
  and 60 AI. Rules are tuned against it, and CI guards it.
- **Held-out set** ([heldout-0.9.json](heldout-0.9.json)): 80 samples, 40
  human and 40 AI, in matched registers. The human side is modern: Stack
  Exchange, Wikinews, Wikipedia, and US federal pages, all dated before
  November 30, 2022. It was frozen before the 0.9.0 rule work and scored once,
  after the rules were final. The exact reports are in [reports/](reports/). It
  may now be used for development.
- **Modern human set** ([modern-human.json](modern-human.json)): 80 human
  passages written before November 30, 2022 (Stack Exchange, Wikinews,
  Wikipedia, Wikibooks), under CC BY-SA or CC BY with source links. It checks
  that a rule does not just flag modern writing. It is development data.
- **Earlier held-out sets** ([heldout.json](heldout.json), 66 samples, and
  [heldout-0.6.json](heldout-0.6.json), 70 samples): each was scored once for
  its release and has been development data since.

The first 48 corpus samples are the original seed set. Most of those were written
by the project author, who knew the rules. The rest of the corpus and all of the
held-out set came from two sources. Human samples are verbatim public-domain
passages: Project Gutenberg books and US federal pages saved before 2021, each
with its URL. AI samples were written by Claude Opus 5.5 answering realistic
requests in seven registers, with no access to the detector or its rules.
Samples were split per register, alternating, before any scores were looked at.

A sample counts as "flagged" when its score passes the A/B grade boundary
(score > 10). Each rate carries a Wilson 95% interval.

| metric | regression corpus | held-out (0.9) | modern human |
| --- | --- | --- | --- |
| specificity (human left clean) | **100%** (62/62, CI 94 to 100%) | **95.0%** (38/40, CI 84 to 99%) | **97.5%** (78/80, CI 91 to 99%) |
| recall (AI caught) | **28.3%** (17/60, CI 19 to 41%) | **2.5%** (1/40, CI 0 to 13%) | n/a |
| precision | 100% | 33.3% | n/a |

On the same held-out set, the released 0.8.0 detector left 32 of 40 human
passages clean and caught 5 of 40 AI samples. The 0.9.0 changes cut false alarms
from 8 to 2 and catches from 5 to 1.

Cutoff tradeoff on the regression corpus:

| flag when score > | recall | specificity | precision |
| --- | --- | --- | --- |
| 5 | 40.0% | 88.7% | 77.4% |
| 10 (A/B boundary) | 28.3% | 100% | 100% |
| 15 | 23.3% | 100% | 100% |
| 25 (C, the fix-loop cutoff) | 10.0% | 100% | 100% |

What this means: on fresh text, Cadence does not identify AI writing. With 0.8.0,
most flags on the held-out set came from uniform rhythm alone, and that rule
flagged more human passages than AI ones. Capping it removed most false alarms
and most catches together, which shows the catches were not skill. What remains
is the stated purpose: naming stock phrases and habits in a draft, whoever wrote
it. The regression corpus still shows 28% recall because many of its AI samples
were written to display those habits.

## Honesty caveat

Both sets are small, and every new AI sample comes from one model family. The
public-domain human passages skew older and more formal than most writing people
check today. Treat these numbers as a regression guard and a sanity check, not an
accuracy claim. To grow either set, follow [EVALUATION.md](EVALUATION.md): record
provenance and keep held-out samples out of rule tuning.

## How it works

[bench.mjs](bench.mjs) runs the same `analyze()` the CLI, the browser extension,
and the score page all use, over every sample, then reports the confusion matrix
and derived metrics. No network, no model calls — the detector is deterministic,
so the numbers are reproducible on any machine.
