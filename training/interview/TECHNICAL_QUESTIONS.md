# Technical questions — GlobalHire Lite (10, all about this repo)

Answer out loud in 2–3 minutes each, then check `training/_answers/interview-questions.md`.

1. **Auth.** `Program.cs:48` returns `token = user.Id`, and `CurrentUser` (`Program.cs:420-428`) reads either a cookie or a bearer header.
   What can an attacker do with this? Design the smallest safe replacement in ASP.NET Core. Where does role checking belong
   (endpoint filter / policy / service), given that the TS original used `requireRole([...])` per route?
2. **Porting implicit guarantees.** List three guarantees the TS stack gave "for free" (framework, ORM, validation library) that the
   .NET handlers have to provide explicitly. For each one, point at the TS line and the .NET line where it is (or isn't) implemented.
3. **Concurrency without a database.** `InMemoryGlobalHireStore` is a singleton with plain `List<T>`s. Describe two concrete failures
   under concurrent requests (name the methods). Would `ConcurrentBag`/`lock` be the right fix, or is that the wrong question?
4. **EF Core + SQL Server.** You are asked to replace the in-memory store with EF Core on SQL Server. What goes in the unique index that
   replaces the duplicate-run check in `PayrollService.Create`? How do you make `Calculate` atomic, and what isolation level or
   concurrency token would you choose for a run being calculated and approved at the same time?
5. **State machines.** INC-001 changed `!= DRAFT` to `== APPROVED`. How would you model payroll transitions so that adding a new status
   can't silently allow an old transition? How do you test it?
6. **Money.** `PayrollService.Calculate` computes `salary / 160 * 1.5` and rounds each component with `decimal.Round`. What rounding mode
   is that? Where can the TS and .NET versions disagree by a cent, and how would you prove parity?
7. **Error contracts.** The services return `(null, "Forbidden")` strings, and the endpoints map everything to 400. What would you change,
   and how do you keep the change backward compatible for the existing web client?
8. **Port parity testing.** Why test parity black-box over HTTP (`contract.mjs`) instead of porting the TS unit tests to xUnit? What does
   each approach miss? What do you do when the *oracle* is wrong (C03/C04/C08)?
9. **Data canonicalization.** After INC-002, `countryCode` can be stored as `"ca"`. Give the complete fix: API boundary, stored data,
   DB constraint, readers, and the payroll behaviour when a rule is missing.
10. **Operability.** A client says "the platform approved a payroll that forgot someone". What signals should have existed (metric, audit,
    approval-screen check) so that this is caught before approval? Which of them fit in this codebase with fewer than 50 lines of change?
