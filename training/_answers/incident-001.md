# INC-001 answer — locked payroll reopened

## Root cause

The GH-212 change turned an **allow-list** guard into a **deny-list** guard. `PayrollService.Calculate` used to allow exactly one
source state (`run.Status != DRAFT` returns an error). The new guard blocks exactly one state (`== APPROVED`). Every state the author
didn't list is now allowed, including `CALCULATED` (harmless) and `LOCKED` (a closed financial record). Calculate then overwrites
`GrossTotal`/`NetTotal`/items and sets `Status = CALCULATED`, so a locked run moves **backwards** in its state machine.

States the run can be recalculated from on the branch: DRAFT, CALCULATED, **LOCKED**. APPROVED is the only one blocked.

The invoice goes stale without anyone noticing because `POST /api/payroll-runs/{id}/invoice` (Program.cs:305-330) returns the *existing*
invoice when one exists (`if (existing is not null) return Results.Ok(existing);`). That makes it idempotent, but it never compares the
invoice with the run's current totals.

## Why the tests stayed green

`tests/GlobalHireLite.Api.Tests/PayrollServiceTests.cs` only tests the happy path (DRAFT → CALCULATED → APPROVED → LOCKED) and
the lock-from-DRAFT rejection. Nothing asserts *"calculate is rejected from every non-DRAFT state"*. A state machine needs
one test per forbidden transition. The cheap version is a `[Theory]` over the enum. That is a characterization test the port should
have had before anyone touched it (central page: `opusorganize/apprenticeship/curriculum/04-characterization-tests.md`).

## Diagnostic path a senior would take

1. Audit log: a `PAYROLL_CALCULATED` row **after** `PAYROLL_APPROVED`. That is an impossible transition, so check the guard in the code, not the data.
2. `git log -p -- '*PayrollService.cs'`: one recent commit touches the guard (GH-212).
3. Run the contract runner against the branch: C19/C20 diverge (`_answers/port-parity-runs/parity-inc001.txt`, recorded live 2026-09-24).
4. Check the TS original: `payroll.service.ts:49` throws `Payroll can only be calculated from DRAFT` and `assertPayrollEditable`
   (line 11) exists specifically for LOCKED. The port's original guard matched it, and GH-212 broke the parity.

## Fix

Restore the allow-list, and meet GH-212's real need in a way that doesn't reopen closed records:

```csharp
if (run.Status is not (PayrollRunStatus.DRAFT or PayrollRunStatus.CALCULATED))
    return (null, "Payroll can only be (re)calculated before approval");
```

(Recalculating CALCULATED is the legitimate "late timesheet" case: nothing downstream has consumed it yet.) Anything already
APPROVED/LOCKED needs a **correction run** (a new run, or an adjustment line referencing the locked one). It must never be mutated in place.
Keep the tests' single-DRAFT expectation if you choose the stricter fix. Either way, the test must enumerate the forbidden states.
Also add a `PAYROLL_LOCKED` audit row in `Lock()`, because its absence made the timeline harder to read.

## Regression test

`_answers/regtests/PayrollRecalculationGuardTests.cs`: a `[Theory]` over CALCULATED/APPROVED/LOCKED that adds a late APPROVED
overtime timesheet and asserts the error, the unchanged status and the unchanged `GrossTotal`. Verified 2026-09-24:
**3/3 fail on the incident branch, 3/3 pass on master** (`dotnet test`, SDK 10 with `DOTNET_ROLL_FORWARD=Major`).
If you adopt the "CALCULATED may be recalculated" fix, drop CALCULATED from the theory.

## Model postmortem

- **Impact:** a locked run's totals changed after its invoice was issued. The invoice and the run disagree, and there is no record of what was paid.
- **Trigger:** GH-212 replaced `!= DRAFT` with `== APPROVED` in `PayrollService.Calculate`.
- **Detection gap:** no test enumerates forbidden transitions, lock writes no audit row, and the invoice endpoint never re-checks totals.
- **Fix:** allow-list guard plus a correction-run workflow for late timesheets, with a transition test per forbidden state.
- **Lesson:** guard state machines with *allowed* source states. A deny-list silently allows every state added later.
