# Compare — my review vs the model review

Fill this in after `EXERCISE.md`, with `training/_answers/review.md` open.

| # | Model finding (id + one line) | Did I find it? (yes / partly / no) | My severity vs model's | If missed: why? |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| … | | | | |

## Findings I had that the model didn't
(Check each against the code again. Is it real? Would you still defend its severity in front of the author?)

## Score
- Criticals found: __ / __ · Highs found: __ / __ · Port-regression vs inherited labelled correctly: __ / __

## The pattern behind my misses (pick one or two and write a sentence each)
- [ ] I read the handler but never asked "which role is allowed to call this?" (authz is enforced per route in TS, but missing in the port)
- [ ] I trusted the README / tests instead of the code
- [ ] I didn't compare against the original (a migration review needs the old behaviour as a baseline)
- [ ] I didn't think about concurrency because there's no database
- [ ] I didn't look at status-code mapping or error contracts
- [ ] other: ______

## One habit I'll change in the next review
