# Port-parity drill — answer

Recorded live on 2026-09-24. The TS oracle was restored with `tools/restore-ts-oracle.mjs`, run on native PostgreSQL 18 and seeded with
`prisma/seed.ts`. The .NET API ran from `migrated-dotnet` (net8.0 on SDK 10 via `DOTNET_ROLL_FORWARD=Major`).
Raw outputs: `port-parity-runs/parity-ts.txt` (17/20), `parity-dotnet.txt` (13/20), `parity-inc001.txt` (INC-001 branch, 11/20).

## Part B — triage

| Check | Source says | TS live | .NET live | Class | Sev | Evidence |
|---|---|---|---|---|---|---|
| C03 salary -5 | 400 | **500** | **201** | oracle defect + port regression | High | TS: `error.middleware.ts:10` `instanceof ZodError`; .NET: `Contracts/Requests.cs` has no validation, `WorkerService.Create` stores it |
| C04 currency "DOLLARS" | 400 | **500** | **201** | same | High | same |
| C08 81 regular hours | 400 | **500** | 400 | oracle defect (port is right) | Med | .NET `Program.cs:233` checks the range by hand |
| C07 CLIENT_ADMIN approves onboarding task | 403 | 403 | **200** | port regression (authz) | **Critical** | TS `onboarding.routes.ts:58` `requireRole(['EOR_SPECIALIST','PLATFORM_ADMIN'])`; .NET `Program.cs:141-153` only blocks WORKER and has **no org check** |
| C09 approve a never-submitted timesheet | 400 | 400 | **200** | port regression (state machine) | High | TS `timesheets.service.ts:35` `Only SUBMITTED...`; .NET `ReviewTimesheet` (`Program.cs:393-408`) sets any status |
| C11 payroll for another org | 403 | 403 | **400** | port regression (error mapping) | Low | `PayrollService.Create` returns the string `"Forbidden"` and `Program.cs:268` maps every error to 400 |
| C12 calculate a missing run | 404 | 404 | **400** | port regression (error mapping) | Low | same pattern, `Program.cs:276` |
| C16 CLIENT_ADMIN approves payroll | 403 | 403 | **200** | port regression (authz, separation of duties) | **Critical** | TS `payroll.routes.ts:56` approve/lock are EOR/PLATFORM only; .NET `PayrollService.Approve` only checks org access |

**The oracle defect (C03/C04/C08), mechanism:** the schemas live in `packages/shared` and the error handler lives in `apps/api`.
The lockfile installs **two copies of zod** (`apps/api/node_modules/zod` and `packages/shared/node_modules/zod`, both 3.25.76, both
already in the committed `package-lock.json`). A `ZodError` thrown by the shared package's zod is not an `instanceof` the api's
`ZodError` class, so it falls through to the generic 500 branch (the log shows the full ZodError dumped by `console.error`).
The TS unit tests don't catch it because they mock the db and never go through the HTTP error middleware for these paths.
Fix options: hoist a single zod (dedupe, or make zod a peer dependency of `@globalhire/shared`), or duck-type the check (`err?.name === 'ZodError'`
or `issues` in err). Lesson: **the oracle is evidence, not truth.** Parity means matching the *intended* contract. Where the oracle is broken,
write down the intended behaviour and flag it. Don't copy the bug into the port.

**Route drift:** `POST → PATCH` for onboarding-task and timesheet (and leave) actions, and `generate-invoice → invoice`. The port's own
thin client (`GlobalHireLite.Web/src/api.ts`, 58 lines) doesn't call the review endpoints at all, so it doesn't notice. The **original**
web app (`apps/web/src/api/resources.api.ts:13-15`, `payroll.api.ts:10`) would get 404/405 on every approve/reject and on invoice generation.
It would also break on response shape: .NET wraps `{ worker, organization, employment, ... }` and `{ run, items }`, and leave rows have no
nested `worker` (TS `LeavePage.tsx:56` reads `leave.worker.firstName`).

## Part C — checks worth adding (all predicted to diverge; verified by reading the code, then confirm them live)

1. **Bearer token is the user id.** `POST /auth/login` returns `token = user.Id` (`Program.cs:48`), and `CurrentUser` accepts any
   `Authorization: Bearer <id>` (`Program.cs:420-428`). Seeded ids are guessable (`user-admin`). `GET /api/auth/me` with
   `Bearer user-admin` → .NET 200 as PLATFORM_ADMIN, TS 401 (JWT verify, `auth.middleware.ts:20`). **Critical: authentication bypass.**
2. **A WORKER approves their own timesheet or leave:** `ReviewTimesheet`/`ReviewLeave` only check `CanAccessWorker`, which is true for your own
   record. TS: 403 `Reviewer role required` (`timesheets.service.ts:31`).
3. **A WORKER completes their own offboarding:** `PATCH /api/offboarding-cases/{id}/COMPLETED` sets the worker TERMINATED, with no role check
   (`Program.cs:352-363`). TS: `POST /:id/approve` and `/:id/complete` are EOR/PLATFORM only (`offboarding.routes.ts:28-42`). Note that this is also route drift: the TS routes are named actions, while the port has a generic `/{status}` route.
4. **A CLIENT_ADMIN PATCHes `status: ACTIVE` / `contractStatus: SIGNED`:** `WorkerService.Update` sets both directly, which skips the activation gates
   that `Activate` enforces.
5. **Onboarding submit on another org's task:** `PATCH /onboarding-tasks/{id}/submit` has no access check at all (`Program.cs:130-139`).
6. **Invoice numbering:** `INV-{date}-{store.Invoices.Count + 1}` (`Program.cs:321`) is global and count-based, so it isn't per org and
   can duplicate under concurrency. TS derives the number from the run (`INV-{year}-{last 6 of run.id}`, `invoices.service.ts:75`), so it is deterministic per run. This is a format drift that finance exports would notice.

## Part D — model decision

No. Do not switch traffic. Blocking, in order: (1) the bearer-token-is-user-id authentication bypass; (2) the missing role gates on
payroll approve/lock and onboarding/timesheet/leave/offboarding review (authz parity with every `requireRole` in the TS routes);
(3) missing request validation (salary, currency, and so on); (4) error-status mapping (403/404 collapsed to 400); (5) route and shape
drift for the existing web client. Gate: run `contract.mjs` in CI against both stacks and fail the build on any DIVERGE that
isn't in a reviewed `KNOWN_DRIFT` allow-list. Pair it with a `[Theory]` per forbidden state transition in xUnit.
