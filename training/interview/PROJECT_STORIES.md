# Project stories — GlobalHire Lite (TS → .NET port)

Fill in these STAR stories **after** you've done the drills. Every blank must hold something you actually did or measured. If you
didn't do it, drop the story rather than making it up.

## 1. Migration — "the port looked done; a contract showed it wasn't"
- **S:** An EOR demo app (Express + Prisma + zod, `globalhire-lite/apps/api`) had been ported to an ASP.NET Core minimal API held in memory
  (`migrated-dotnet`). The README claimed it "mirrors the original Express routes", and the xUnit suite was green.
- **T:** Decide whether the port could replace the original.
- **A:** I restored the commented-out TS original as an oracle, wrote a black-box contract (`training/review/port-parity/contract.mjs`),
  ran it against both stacks, and triaged every divergence into port regression / oracle defect / intentional drift. My checks: ____
- **R:** TS 17/20, .NET 13/20 on the first 20 checks; my added checks: __ / __ predicted correctly. Blocking list: ____
- **Senior signal:** "Parity means the *intended* contract. The oracle had its own bug, and I didn't port it."

## 2. Debugging — "a worker went unpaid and nothing failed" (INC-002)
- **S/T:** The June payroll run was locked with 3 of 4 active workers and zero errors.
- **A:** How I narrowed it down (the audit metadata, the stored `"ca"`, the suspect PR): ____. Where I first looked in the wrong place: ____
- **R:** Two-part fix (canonicalize at the boundary + fail closed), a backfill plan and two regression tests: ____
- **Senior signal:** "Relaxing validation means auditing every *reader* of the field."

## 3. Incident — "a locked payroll run came back to life" (INC-001)
- **S/T:** An invoice didn't match its payroll run after a one-line change to a guard.
- **A:** Audit timeline → git log → the contract runner → deny-list vs allow-list. What I shipped instead of in-place recalculation: ____
- **R:** A `[Theory]` over forbidden transitions: ____ cases, failing before the fix and passing after.
- **Senior signal:** "State machines guard allowed *source* states. Closed financial records get correction runs, never edits."

## 4. Trade-off — "in-memory store now vs EF Core + SQL Server later"
- **S/T:** The port uses a singleton `List<T>` store (`InMemoryGlobalHireStore.cs`) so it can run without infrastructure.
- **A:** What I'd keep (fast demos, service-level tests) and what it hides (concurrency, transactions, persistence), and the migration path I proposed: ____
- **R:** ____
- **Senior signal:** naming exactly which guarantees Postgres/Prisma used to give for free (`$transaction`, unique constraints) and where each one lives in the .NET design.

## 5. Agent-caught / review-caught bug (optional)
- A finding from my blind review (`review/MY_FINDINGS.md`) that the model review ranked higher or lower than I did, and why I changed my mind: ____
