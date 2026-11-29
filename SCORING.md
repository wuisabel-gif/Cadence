# Cadence scoring model

Cadence reports a deterministic score from 0 to 100. The score is a transparent
heuristic for editing feedback, not a probability that text was written by an AI
and not a scientific measurement of authorship. The current constants are design
choices protected by the benchmark; they are not presented as statistically
proven thresholds.

## Lexical findings

Each finding contributes one severity weight:

| Severity | Points | Current use |
| --- | ---: | --- |
| High | 6 | Banned phrases and negation pivots |
| Medium | 4 | Hollow-confidence words |
| Low | 2 | Triads, hedge stacking, and cliché openers |

A finding is counted each time its detector matches. The score starts at zero and
adds the weights for all findings.

The programmatic result also exposes `breakdown.lexical` with the high, medium,
and low subtotals, plus `breakdown.structural` with one contribution per signal.
Their totals sum to `breakdown.total`, the raw total **before** the 0–100 clamp.
`score` is the clamped value, so it can be 100 while `breakdown.total` is higher.

## Structural contributions

Structural rates are normalized per 100 words unless noted otherwise.

| Signal | Activation | Contribution |
| --- | --- | --- |
| Uniform rhythm | At least 5 sentences and sentence-length CV `< 0.4` | `round((0.4 - CV) * 60)`, at most 10 |
| Uniform rhythm, short text | 3 or 4 sentences and CV `< 0.3` | `round((0.3 - CV) * 50)`, at most 10 |
| Adverbs | Adverb rate `> 5` | `round((rate - 5) * 2)` |
| Em dashes | Em-dash rate `> 2.5` | `round((rate - 2.5) * 3)` |
| Triad density | At least 3 sentences and triad findings / sentence count `> 0.25` | `round((density - 0.25) * 40)` |
| Vocabulary variety | At least 40 words and variety `> 0.93` | `round((variety - 0.93) * 300)`, up to 21 |

The sentence-length coefficient of variation is standard deviation divided by
mean sentence length. A low value means sentence lengths cluster closely. The
minimum sentence count keeps one or two sentences from being judged on rhythm.
Three or four sentences get a stricter cutoff and a smaller weight, because a CV
from so few lengths is noisy.

Vocabulary variety is the share of distinct words in each 30-word window,
averaged over the text. Unlike a plain distinct-word ratio, it does not rise as
text gets shorter. People repeat words more than AI models do; on the
development data, human text averaged 0.85 and AI text 0.90. The cutoff was
chosen so that modern human prose (Stack Exchange answers, Wikinews, and
Wikipedia from before November 2022) gained no new false alarms.

A triad finding needs exactly three items. A list with a fourth item before it, or
with a function word such as "the" or "even" as an item, is not counted.

Rhythm points stop at 10, the top of grade A. Flat rhythm adds to other evidence
but cannot move a text out of grade A alone. On the development data it flagged
six human passages and five AI passages with no other signal, so it said nothing
about who wrote them.

After all contributions are added, the result is rounded and clamped to the range
0–100. A threshold is only applied when the relevant structural condition is met;
there is no structural contribution on the other side of the threshold.

## Grades

| Score | Grade |
| ---: | :--- |
| 0–10 | A |
| 11–25 | B |
| 26–45 | C |
| 46–70 | D |
| 71–100 | F |

These boundaries are product-facing editing bands, not externally validated
quality standards. In particular, the benchmark's default classification rule is
`score > 10`, which treats text above the A band as flagged for evaluation. The
CLI's `--strict` mode uses a separate default gate of 25. Neither cutoff changes
the score itself.

## Worked example

Suppose a passage has two high-severity findings, one medium finding, and two low
findings. Its lexical subtotal is:

$$
2(6) + 1(4) + 2(2) = 20
$$

If its sentence-length CV is `0.30` across at least five sentences, uniform rhythm
adds `round((0.4 - 0.30) * 60) = 6`, for a score of 26 before any other structural
terms. The grade is C. This example illustrates the arithmetic; it does not claim
that these constants are optimal. A real passage can trigger more than one lexical
detector, so its final score may be higher than the subtotal illustrated here.

## Calibration and interpretation

Cadence is intentionally precision-first: a high score names visible patterns for
an editor to inspect, while a low score does not prove that prose is human. The
checked-in benchmark is a small, labeled regression corpus. It reports uncertainty
and should be treated as a sanity check rather than a validated authorship test.

When changing a weight or threshold, contributors should run the benchmark before
and after the change, inspect human false positives and missed AI samples, and
explain the tradeoff in the pull request. Detector behavior should not change just
because a constant looks more aesthetically pleasing.
