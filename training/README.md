# VGdemo / GlobalHire Lite — training (B07 DRILL: TS → .NET port)

**Focus:** code-migration and porting regressions, and .NET service depth. The repo holds an Express/Prisma EOR app
(`globalhire-lite/apps`, `packages`, now entirely commented out with `// MIGRATION_NOTE`) and its ASP.NET Core minimal-API port
(`globalhire-lite/migrated-dotnet`, in-memory store, xUnit tests).

Git: this folder had no `.git`. A baseline was committed first (`61367ad chore: baseline snapshot before training`).
Answers are sealed in `_answers/`. Don't open a file there until you've finished the matching exercise.

**In a fresh clone of `elirc/vgdemo`:** `origin` has only `main`; the baseline `61367ad` and the two `training/incidents/*`
branches were local and are not in this history, and the default branch is `main` (read "master" in these files as `main`).
Both incident briefs contain the full diff of the bad change, so you can recreate each branch yourself:
`git worktree add -b training/incidents/001-locked-payroll-reopened <scratch>/inc-001 main`, apply the brief's diff to
`globalhire-lite/migrated-dotnet/src/GlobalHireLite.Api/Services/PayrollService.cs` (the guard it replaces is at line 37 on
`main`) or, for INC-002, to the files its diff names, and commit. The `_answers/` text still matches once you have done that.

## Suggested order (about 7 h)

| # | Exercise | Time | Answer |
|---|---|---|---|
| 1 | `review/EXERCISE.md`: 60-minute blind review of the port, then fill in `review/COMPARE.md` | 1.5 h | `_answers/review.md` |
| 2 | `review/port-parity/EXERCISE.md`: run `contract.mjs` against the restored TS oracle and the port, triage, extend, decide | 2.5 h | `_answers/port-parity.md` (+ `port-parity-runs/`) |
| 3 | `incidents/001-locked-payroll-reopened.md` (branch `training/incidents/001-locked-payroll-reopened`) | 1.25 h | `_answers/incident-001.md` |
| 4 | `incidents/002-worker-missing-from-payroll.md` (branch `training/incidents/002-worker-missing-from-payroll`) | 1.25 h | `_answers/incident-002.md` |
| 5 | `interview/TECHNICAL_QUESTIONS.md` (10), then write `interview/PROJECT_STORIES.md` from what you did | 0.5 h + | `_answers/interview-questions.md` |

Regression tests for both incidents (xUnit, drop into `migrated-dotnet/tests/GlobalHireLite.Api.Tests/` in a worktree): `_answers/regtests/`.

## Running things (verified 2026-09-24 on this laptop)

- .NET: the projects target `net8.0`, and only SDK 10 is installed. Set `DOTNET_ROLL_FORWARD=Major` for `dotnet run` / `dotnet test`.
  The baseline suite is 10 tests, all green.
- Incident branches: always use a worktree (`git worktree add <scratch>/inc-00N training/incidents/00N-...`). Never switch `master`'s tree.
- TS oracle: `node training/review/port-parity/tools/restore-ts-oracle.mjs <empty dir outside the repo>`. Read its header: `npm ci` fails on the
  committed lockfile, so use `npm install`. It needs Postgres.

## Central curriculum pages (read instead of re-explaining)
`opusorganize/apprenticeship/curriculum/04-characterization-tests.md` (write tests that pin the old behaviour before porting),
`05-verify-before-trust.md` (the README says it was never compiled), `13-release-safety.md` (gating a traffic switch).
Authz/IDOR and concurrency are covered elsewhere and deliberately not drilled here beyond the review findings.

## Existing learning docs in this repo (not part of this training)
`fable/` (8 files), `globalhire-lite/docs/{learning,architectural-cartographer,mission-learning-path,user-story-build-path}`, and
`globalhire-lite/prep/` (interview prep).
- **Spoiler warning:** `fable/03-what-needs-improvement.md` is an accurate review of the .NET port and covers many of the Critical/High findings.
  Do the blind review (exercise 1) **before** you read `fable/`.
- The four `globalhire-lite/docs/*` trees describe the **TS/Prisma** stack (they mention Prisma and never .NET). That code is now commented out,
  so treat them as the spec of the oracle, not of the running app.
