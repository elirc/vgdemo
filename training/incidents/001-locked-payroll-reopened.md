# INC-001 — A LOCKED payroll run is CALCULATED again

**Branch:** `training/incidents/001-locked-payroll-reopened` (one commit on top of the baseline)
(Not in a fresh clone: create it from `main` and apply the diff under "Suspect change"; see `training/README.md`.)
**Severity:** SEV-2 (money: an invoice no longer matches the run it was issued for)
**Time box:** 45 min diagnosis + 30 min fix and test

## What on-call sees

Finance escalation, Tuesday 09:40:

> "Invoice INV-20260601-003 for Acme says USD 71,640.00. The payroll run it was issued for now shows a
> gross total of USD 64,012.50 and its status is **CALCULATED**. We locked that run on Friday. Nobody should be able
> to change a locked run. Which number did we actually pay?"

`GET /api/audit-log` for that run (trimmed):

```
2026-05-29T16:02:11Z  PAYROLL_CALCULATED  user-client  "Payroll run calculated"
2026-05-29T16:40:55Z  PAYROLL_APPROVED    user-admin   "Payroll run approved"
                      (no audit row for the lock: that endpoint does not write one)
2026-06-02T08:15:37Z  PAYROLL_CALCULATED  user-client  "Payroll run calculated"
```

API log (5 requests from the ops dashboard, Tuesday):

```
POST /api/payroll-runs/9f2c.../calculate  200  3.1 ms
GET  /api/payroll-runs/9f2c...            200  0.7 ms   -> "status":"CALCULATED"
POST /api/payroll-runs/9f2c.../invoice    200  0.4 ms   -> returns the EXISTING invoice unchanged
```

Contract runner output against the branch (`training/review/port-parity/contract.mjs`):

```
PASS    C18 lock APPROVED payroll run                    | TS contract: 200    | dotnet: 200
DIVERGE C19 recalculate a LOCKED payroll run             | TS contract: 400    | dotnet: 200
DIVERGE C20 LOCKED run still reads LOCKED afterwards     | TS contract: LOCKED | dotnet: CALCULATED
```

## Suspect change (merged Monday, "GH-212")

```diff
@@ PayrollService.cs  Calculate(...)
-        if (run.Status != PayrollRunStatus.DRAFT) return (null, "Payroll can only be calculated from DRAFT");
+        // GH-212: ops need to re-run the calculation after late timesheet approvals
+        // without deleting and recreating the run. Only an approved run is final.
+        if (run.Status == PayrollRunStatus.APPROVED) return (null, "Approved payroll cannot be recalculated");
```

PR description: *"Ops asked to re-run a payroll calculation when a timesheet is approved late, instead of deleting and
recreating the run."* Two approvals. All 10 existing tests green.

## Your job

1. Reproduce it on the branch. Use a worktree; do not switch `master`'s working tree:
   `git worktree add <scratch>/inc-001 training/incidents/001-locked-payroll-reopened`, then run the API
   (`dotnet run` in `globalhire-lite/migrated-dotnet/src/GlobalHireLite.Api`; the project targets net8.0, so with only SDK 10
   installed set `DOTNET_ROLL_FORWARD=Major`) and the contract runner.
2. Write down the root cause in one sentence, then list **every** state the run can be recalculated from on this branch.
3. Explain why the existing test suite stayed green.
4. Fix it, add the regression test you would want to have had, and write a 5-line postmortem. Include what should happen
   to GH-212's actual need (late timesheets).
5. Remove the worktree when you are done.

Answer: `training/_answers/incident-001.md` (open it only after you finish).
