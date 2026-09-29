# Blind review — the GlobalHire Lite .NET port (60 minutes)

You've been asked to review `globalhire-lite/migrated-dotnet` before it replaces the TypeScript API in front of a client.
Treat it as a PR titled *"Migrate API to ASP.NET Core (feature parity)"*.

**Scope (about 1,000 lines):** `src/GlobalHireLite.Api/Program.cs`, `Services/*.cs`, `Infrastructure/InMemoryGlobalHireStore.cs`,
`Domain/*.cs`, `Contracts/Requests.cs`, `tests/GlobalHireLite.Api.Tests/*.cs`, and `migrated-dotnet/README.md`.
Compare against the original where you need to: `globalhire-lite/apps/api/src/**` (commented out, still readable).

## Rules

- 60 minutes, timer on. No AI assistant, and don't open `training/_answers/`.
- Write findings in `training/review/MY_FINDINGS.md`, one line each:
  `SEVERITY | category | file:line | what breaks in production | fix in one line`.
  Severity: Critical / High / Medium / Low. Categories: correctness, security, data integrity, concurrency, failure handling,
  performance, operability, tests, maintainability, **port parity**.
- For each finding, say whether the TS original had the same problem (**inherited**) or the port introduced it (**regression**).
  Migration reviews are mostly about the second kind.
- Mark any finding you think is an **old-AI-generated smell**: a fake integration, docs claiming what the code doesn't do,
  hardcoded defaults, a missing transaction boundary, or tests that only cover happy paths.

## Prompts, if you get stuck at minute 30

- What exactly is the bearer token, and what does the server do with it?
- Pick one role (WORKER). Walk every mutating endpoint and ask whether a WORKER should be able to call it.
- The store is a singleton full of `List<T>`. How many threads does Kestrel run requests on?
- Which error messages turn into which HTTP status codes?
- The README says how to run it. Does the folder structure match what the README describes? Did the author ever run it?

When you're done, fill in `COMPARE.md` against `training/_answers/review.md`.
Related drill: `review/port-parity/EXERCISE.md` checks the same code by running it instead of reading it.
