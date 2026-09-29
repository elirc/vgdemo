# Drill — port parity: is the .NET port behaviourally the same as the TypeScript original?

`globalhire-lite/migrated-dotnet` claims to be a port of the Express/Prisma API (`migrated-dotnet/README.md`: "ASP.NET Core minimal API
that mirrors the original Express routes"). The original is still in the repo, but every line is commented out with a `// MIGRATION_NOTE`
header. This drill checks that claim with a black-box contract instead of reading the code and trusting it.

**Time box:** 2.5 h total. **Tools:** `contract.mjs` (zero-dependency Node 22), `tools/restore-ts-oracle.mjs`.

## Part A — run the contract against both sides (60 min)

1. Restore the oracle **outside** the repo:
   `node training/review/port-parity/tools/restore-ts-oracle.mjs <scratch>/ts-oracle` and follow the header of that file.
   You need Postgres. Use `globalhire-lite/docker-compose.yml` with a different host port, or any local PG.
2. Start the .NET API: `DOTNET_ROLL_FORWARD=Major ASPNETCORE_URLS=http://localhost:5391 dotnet run` in
   `globalhire-lite/migrated-dotnet/src/GlobalHireLite.Api` (the project targets net8.0).
3. Run the contract against each side and save both outputs:
   `TARGET=ts BASE_URL=http://localhost:4391 node training/review/port-parity/contract.mjs`
   `TARGET=dotnet BASE_URL=http://localhost:5391 node training/review/port-parity/contract.mjs`

## Part B — triage every DIVERGE line (45 min)

You will get divergences on **both** sides. For each one, fill in this table:

| Check | Source says | TS live | .NET live | Class | Severity | Evidence (file:line) |
|---|---|---|---|---|---|---|

Class is one of: **port regression** (the port lost a rule), **oracle defect** (the original doesn't do what its own source intends),
**intentional drift** (a deliberate, documented API change), **contract bug** (the check itself is wrong).
For every "oracle defect", explain the mechanism. "The TS app is buggy" is not an answer.
Also list the ROUTE-DRIFT lines and decide whether they break the web client in `migrated-dotnet/src/GlobalHireLite.Web/src/api.ts`.

## Part C — extend the contract (45 min)

Add at least 4 checks that you predict will diverge, **before** running them. Write the prediction and the reason in a comment
above each check. Candidates to think about: who can review a timesheet or leave request, what a WORKER can do to their own records,
what the bearer token actually is on each side, which list endpoints a WORKER may call, and invoice numbering.
Score yourself: predictions right / predictions made.

## Part D — decide (10 min)

Write 5 lines for a tech lead: *"Can we switch traffic from the TS API to the .NET port?"* Say yes/no, list the blocking items in
priority order, and say what gate you would put in CI so this can't regress. Keep it to the checks you ran.

Answer: `training/_answers/port-parity.md` (recorded runs in `training/_answers/port-parity-runs/`).
