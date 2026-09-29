# Model review — GlobalHire Lite .NET port (`globalhire-lite/migrated-dotnet`)

Ranked by production severity. **R** = regression introduced by the port. **I** = inherited from the TS original. **AI** = typical
old-AI-generated smell. Paths are relative to `globalhire-lite/migrated-dotnet/src/GlobalHireLite.Api/` unless they say otherwise.
Findings marked (live) were confirmed by running the API on 2026-09-24 (see `port-parity-runs/`). The rest are from reading the code.

## Critical

1. **The bearer token is the user id (authentication bypass).** R, AI. Login returns `token = user.Id` (`Program.cs:48`). `CurrentUser`
   (`Program.cs:420-428`) accepts a cookie `globalhire_user_id` *or* `Authorization: Bearer <anything>` and looks it up as a user id.
   Seeded ids are literal strings (`user-admin`, `user-client`, `InMemoryGlobalHireStore.cs`), so `Bearer user-admin` is a
   PLATFORM_ADMIN session with no password, no signature and no expiry. The TS original signs a JWT (`auth.service.ts:26`) and verifies it
   (`auth.middleware.ts:20`). *Production impact:* anyone who can guess or observe any user id owns that account.
2. **Role gates dropped on payroll approve/lock (separation of duties).** R. TS: `payroll.routes.ts:56-57` `requireRole(['EOR_SPECIALIST','PLATFORM_ADMIN'])`.
   Port: `PayrollService.Approve/Lock` only check org access, so the client admin who created and calculated a run can approve and lock it
   (live: C16 → 200). *Impact:* one person can push money out of the system with nobody else checking it.
3. **Onboarding approve/reject: wrong role gate and no tenant check.** R. `Program.cs:141-167` blocks only WORKER. It never checks that the
   task belongs to the actor's org, so a client admin of org B can approve org A's KYC/contract tasks by id (live: C07 → 200 for own org).
   TS: EOR/PLATFORM only (`onboarding.routes.ts:58,79`).
4. **Workers can approve their own timesheets and leave, and complete their own offboarding.** R. `ReviewTimesheet`/`ReviewLeave`
   (`Program.cs:379-408`) and the offboarding `/{status}` route (`Program.cs:352-363`) check only `CanAccessWorker`, which is true for
   your own record. Self-approved overtime flows straight into `PayrollService.Calculate` (APPROVED sheets only). TS: `canReviewPeopleWorkflows`
   (`timesheets.service.ts:31`, `leave.service.ts:12,35`), and offboarding approve/complete are EOR/PLATFORM only.
5. **Onboarding submit has no authorization at all.** R. `Program.cs:130-139`: any authenticated user can submit any task id in any org.
   TS checks worker ownership and org (`onboarding.routes.ts:35-38`).

## High

6. **No request validation.** R. `Contracts/Requests.cs` records have no constraints. Negative salary and a currency of `"DOLLARS"` are stored (live: C03/C04 → 201).
   The TS original validates with shared zod schemas. Only timesheet hours are checked, by hand (`Program.cs:233`).
7. **State machines only partly ported.** R. Timesheet review sets any status from any status (live: C09, approving a never-submitted sheet → 200).
   Leave can go APPROVED → CANCELLED → APPROVED. Offboarding accepts any enum value in the URL. Payroll is the only entity with guarded transitions,
   and its tests cover the happy path only (see INC-001).
8. **Singleton `List<T>` store under concurrent requests.** R (TS had Postgres), AI. `InMemoryGlobalHireStore` is registered
   `AddSingleton` (`Program.cs:23`) and every collection is a plain `List<T>`. Kestrel serves requests in parallel, so concurrent `Add`/`RemoveAll`
   (`PayrollService.cs:71-72`) can corrupt the list or throw `InvalidOperationException` during enumeration in `WithDetails`/`WithItems`.
   Two concurrent `Create` calls both pass the duplicate-run check (`PayrollService.cs:13-18`). There is also **no persistence**: a restart erases every run,
   invoice and audit row.
9. **Payroll calculation isn't atomic.** R. TS wraps it in `db.$transaction` (`payroll.service.ts:103`). The port's items/totals/status are separate
   mutations with no lock, and a reader can see new items with old totals.
10. **Plaintext passwords, one default for everyone.** R, AI. `Domain/Entities.cs:7` `public string Password { get; init; } = "password123";`, compared
    with `==` (`Program.cs:38`). TS uses bcrypt (`auth.service.ts:22`).
11. **CLIENT_ADMIN can bypass activation gates.** I. `WorkerService.Update` sets `Status` and `ContractStatus` directly (`WorkerService.cs:80,87`),
    which skips the "all required tasks approved + contract SIGNED" rule in `Activate`. The TS PATCH schema allows the same thing (`workers.routes.ts:85-96`).
    The port faithfully copied a hole.

## Medium

12. **Every service error becomes 400.** R. The services return `(null, "Forbidden")` / `"Payroll run not found"` strings, and the endpoints map everything to 400
    (`Program.cs:268,276,284,292`). Live: C11 403→400, C12 404→400. Clients can't tell auth failures from validation failures, and string matching on error text
    (`Program.cs:108`) is fragile.
13. **Invoice numbering.** R. `INV-{date}-{store.Invoices.Count + 1:000}` (`Program.cs:321`) is global across tenants, count-based and race-prone. TS derives the number from
    the run id (`invoices.service.ts:75`).
14. **Invoice is never reconciled with its run.** I/R. `POST /payroll-runs/{id}/invoice` returns the existing invoice unchanged (`Program.cs:313-314`). Combined with any
    path that changes run totals (INC-001), finance ends up with two different numbers and no record of which one was paid.
15. **Audit gaps.** R. There's no audit row for lock, worker update, onboarding review, timesheet/leave review or offboarding. TS audits onboarding submit/review
    (`onboarding.routes.ts:44`). The audit log can't reconstruct who approved what.
16. **Route and response-shape drift.** R. POST → PATCH on review actions, `generate-invoice` → `invoice`, `/{status}` for offboarding, and wrapped
    `{worker,...}`/`{run,items}` envelopes. The original web app (`apps/web/src/api/*.ts`) breaks against the port. Live: 2 route drifts recorded.
17. **Country code is case-sensitive across three places.** I. `WorkerService.cs:40,129` and `PayrollService.cs:47` compare with `==`, and nothing canonicalizes the input.
    It's harmless today only because create rejects mismatches. This is the latent seam INC-002 exploits.
18. **Money math on salary/160 with banker's rounding.** I. `PayrollService.cs:53-66` uses `decimal.Round` (MidpointRounding.ToEven by default), while JS `Math.round`/`toFixed`
    semantics in the original differ. Cent-level drift between the TS and .NET runs is a classic porting regression. UNKNOWN whether TS rounds the same way: needs a side-by-side
    run with fixture salaries.

## Low / operability / tests / maintainability

19. **The README admits the port was written without ever being compiled.** AI. `migrated-dotnet/README.md` says "Install the .NET SDK first. It was not available on this machine
    when the migration files were created", so the port was written without being compiled. It targets `net8.0` with no `global.json`. It builds and 10/10 tests
    pass on SDK 10 only with `DOTNET_ROLL_FORWARD=Major`.
20. **Tests are happy-path service tests only.** AI. `tests/.../PayrollServiceTests.cs`/`WorkerServiceTests.cs` have no endpoint tests, no authz matrix, no forbidden-transition cases and
    no concurrency tests. Every Critical above passes the suite.
21. **The TS original can't be installed reproducibly.** I. `npm ci` fails because `package-lock.json` is out of sync with `package.json` (for example `@babel/types`). The oracle's
    own validation returns 500 because of two zod copies (`error.middleware.ts:10` `instanceof ZodError`). See `port-parity.md`.
22. **Cookie auth + CORS `AllowCredentials`** (`Program.cs:13-21,41-47`), with `Secure = false` and no anti-forgery. It's OK for localhost, but it needs a decision before deployment.
23. **`GET /api/country-rules` is anonymous** (`Program.cs:365`). Probably fine (reference data), but TS mounts all routes behind auth. Confirm this is intentional.
24. **The original source is commented out in place, with 1,000+ lines of `// ` prefixes.** Maintainability: it's greppable but not buildable, and it drifts silently. Keep the TS app in git
    history or a tag, and make parity a test (`review/port-parity/contract.mjs`), not a pile of comments.

## Why these matter together
The port **looks** complete: every route exists and the tests are green. But the security model (authn + per-route roles) and the data-integrity model
(transactions, validation, state guards) were the parts the TS framework gave you implicitly (`requireRole`, zod, Prisma transactions). A line-by-line port of the
*handlers* loses exactly those. That's the port-review habit: list the implicit guarantees of the old stack first, then check each one exists in the new one.
