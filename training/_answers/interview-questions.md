# Model answers — TECHNICAL_QUESTIONS.md

1. **Auth.** Anyone who knows or guesses a user id (`user-admin`) is that user: there's no secret, no signature and no expiry, and logout doesn't help
   because the id is still valid. The smallest safe fix is the ASP.NET Core cookie authentication handler (`AddAuthentication().AddCookie()`), which gives a
   data-protected, signed and expiring ticket. Alternatively, use `AddJwtBearer` with a secret from configuration (never a hardcoded default).
   Then put `RequireAuthorization("Reviewer")` policies on route groups. Roles belong at the **endpoint** (a policy, like TS `requireRole`). Tenant and
   ownership checks belong in the **service**, because they need the loaded entity. Keep both. The port has neither for review routes.
2. (a) Authn/authz middleware: TS `auth.middleware.ts:20` + `requireRole` in every `*.routes.ts`. .NET: the id lookup only, and roles are spot-checked in 3 handlers.
   (b) Validation: zod schemas in `packages/shared/src/index.ts`. .NET: none in `Contracts/Requests.cs` (C03/C04 → 201).
   (c) Transactions + constraints: `db.$transaction` in `payroll.service.ts:103` and Prisma unique indexes. .NET: sequential `List` mutations and a
   LINQ `Any` duplicate check (`PayrollService.cs:13-18`). Bonus: bcrypt vs plaintext `Password = "password123"` (`Domain/Entities.cs:7`).
3. (1) `List<T>.Add` from two threads can lose an item or corrupt internal state. (2) `WithItems`/`WithDetails` enumerate lists while
   `Calculate` does `RemoveAll`/`AddRange` (`PayrollService.cs:71-72`), which throws "Collection was modified" or produces a torn read. (3) Two `Create`s both pass the
   duplicate check. Locks would fix (1)/(2) but not the real problem: the store stands in for a database, so the answer is transactions and
   unique constraints in the real store. A process-wide lock also doesn't survive a second instance.
4. Unique index on `(OrganizationId, PeriodStart, PeriodEnd, Currency)`. Catch `DbUpdateException` with SQL Server error 2601/2627 and map it to 409. `Calculate`: one
   `DbContext` + `BeginTransaction`, delete and insert the items, update the totals and status, commit. Use a `rowversion` concurrency token on `PayrollRun`,
   so a concurrent Approve fails with `DbUpdateConcurrencyException` instead of approving stale totals. Better still, make each transition a conditional update
   (`UPDATE ... WHERE Id=@id AND Status='CALCULATED'`, check rows affected = 1). READ COMMITTED + rowversion is enough. SERIALIZABLE isn't needed.
5. Use a transition table (`Dictionary<(from, action), to>`) or a method per transition that checks `Status == expectedFrom`. Deny by default.
   Test with a `[Theory]` over *every* `(status, action)` pair. The forbidden ones must return an error and leave totals unchanged
   (`_answers/regtests/PayrollRecalculationGuardTests.cs` is the calculate slice of that matrix).
6. `decimal.Round(x, 2)` defaults to `MidpointRounding.ToEven` (banker's rounding). JS `Math.round(x*100)/100` rounds half up (and works on binary
   doubles). They disagree on exact .xx5 midpoints, for example overtime pay on salaries not divisible by 160. Proof: a fixture table of salaries and hours, run through both
   stacks, diffing every item (extend `contract.mjs` with item-level checks). Decide on one rounding policy explicitly and document it.
7. Return typed results (`Results<Ok<T>, NotFound, ForbidHttpResult, ValidationProblem>`) or a small `Result` type with an error *kind*. Map
   kinds to 403/404/409/400 in one place. It stays backward compatible because the body keeps `{ message }` and only the status codes get more precise.
   The existing client (`GlobalHireLite.Web/src/api.ts`) treats any non-2xx as an error, so check that it doesn't branch on 400.
8. Black-box parity tests the *behaviour the client sees* (routes, status codes, envelopes, authz), which is exactly what a port breaks. Porting unit
   tests re-tests the logic you already copied and misses the framework-level guarantees. Black-box tests miss internal invariants and are slower, so you need both.
   When the oracle is wrong: record the *intended* contract in the check, document the oracle defect with its mechanism (two zod copies → `instanceof` fails → 500),
   and don't reproduce it.
9. Boundary: `Trim().ToUpperInvariant()` plus validation against the rule table. Data: a backfill `UPDATE ... SET CountryCode = UPPER(CountryCode)`.
   Constraint: `CHECK (CountryCode = UPPER(CountryCode))` or an FK to `CountryRules(CountryCode)`, which catches the mismatch at write time. Readers: every `==` on
   the field (`PayrollService.cs:47`, `WorkerService.cs:129`). Payroll: fail closed, or produce explicit exclusions that block approval. Never skip silently.
10. Signals: an `items.Count == activeWorkers.Count` invariant checked in `Approve`; the approval screen showing "4 active / 3 paid"; a metric or alert on
    skipped workers; an audit row that is *read* by something. Under 50 lines: the invariant check in `Approve` plus returning `skipped` in the calculate response.
