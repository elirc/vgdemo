# INC-002 answer — worker silently missing from payroll

## Root cause (two defects that only cause harm together)

1. **Trigger (a normalization gap).** `WorkerService.Create` now *matches* the country rule case-insensitively (`OrdinalIgnoreCase`)
   but still *stores* the raw input: `CountryCode = input.CountryCode` stays `"ca"`. Validation and storage now disagree on
   what counts as the same country.
2. **Amplifier (fail-open).** `PayrollService.Calculate` still looks the rule up with `==` (case-sensitive). `"ca" != "CA"`, so the
   lookup misses, and the new code `continue`s past the worker instead of failing. The only trace is `Metadata = { skipped }`
   on the audit row, and nothing reads or alerts on it. The run goes on to CALCULATED/APPROVED/LOCKED with 3 of 4 workers, and
   `Approve` checks only `GrossTotal > 0`.

Before the PR, a lowercase code was rejected at create time. It could never reach payroll, and if it had, payroll would have failed
loudly. Each half of the PR looks reasonable on its own.

Other readers of `CountryCode` that miss the same way: `WorkerService.WithDetails` (`countryRule` is `null` for Kai), and
`InMemoryGlobalHireStore.OnboardingTemplates(worker.Id, rule)` is fine because it receives the matched rule object.

## What the TS original does

`workers.service.ts:83` calls `db.countryRule.findUnique({ where: { countryCode: input.countryCode } })`. Postgres text equality is
case-sensitive, so `"ca"` returns 400 `Country rule not found for worker country`. The shared zod schema
(`packages/shared/src`, `countryCode: z.string().min(2).max(2)`) does not upper-case. So the original rejects the input, which is
safe. The port on master matched that. The branch is *friendlier* but no longer consistent with itself. This is a migration lesson:
"being more lenient than the original" is a behaviour change, and it needs a data-canonicalization decision.

## Fix

- **Normalize at the boundary:** `var countryCode = input.CountryCode.Trim().ToUpperInvariant();`. Use it for the lookup *and* the stored value
  (and in `List`'s filter it's already case-insensitive).
- **Fail closed in payroll:** restore `return (null, ...)` for a missing employment or rule, or keep collecting all problems but return
  **all** of them as one error without changing status. Skipping a worker in a payroll run must never be silent. If the business
  genuinely wants partial runs, it has to be an explicit, visible, approvable state (for example `items` + `exclusions` shown on the approve
  screen, and `Approve` refusing while exclusions are unacknowledged).
- **Backfill:** upper-case the existing rows (in a real DB: a one-off migration `UPDATE workers SET country_code = UPPER(country_code)`,
  plus a CHECK constraint `country_code = UPPER(country_code)`). Re-run June for the affected org as a correction run. Don't edit the LOCKED one (see INC-001).

## Regression tests

`_answers/regtests/PayrollCompletenessTests.cs`:
- `CalculateFailsWholeRunWhenAnActiveWorkerHasNoCountryRule`: fails on the branch, passes on master.
- `CreateStoresCanonicalUpperCaseCountryCode`: fails on the branch **and on master** (master rejects `"ca"`). It is the test for the
  *fix*, which accepts the lowercase input and stores it canonically.

Verified 2026-09-24 with `dotnet test` (SDK 10, `DOTNET_ROLL_FORWARD=Major`): both regression files added (5 cases + 10 existing tests): branch 2 failed / 13 passed; master 1 failed (the fix test) / 14 passed.

## Model postmortem

- **Impact:** one ACTIVE worker was left out of a LOCKED payroll run with no error. This is a wage-payment compliance risk.
- **Trigger:** GH-231 accepted lowercase country codes without canonicalizing the stored value.
- **Why silent:** the same PR converted payroll's hard failure into a skip that is recorded only in audit metadata.
- **Fix:** canonicalize at the boundary, make payroll fail closed, backfill, and run a correction for June.
- **Lesson:** when you relax validation, find every *reader* of the field. Never convert a hard failure into a `continue` in money code.
