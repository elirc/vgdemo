# INC-002 — A new hire was not paid, and nothing failed

**Branch:** `training/incidents/002-worker-missing-from-payroll` (one commit on top of the baseline)
(Not in a fresh clone: create it from `main` and apply the diff under "Suspect change"; see `training/README.md`.)
**Severity:** SEV-2 (a worker went unpaid; EOR compliance exposure in Canada)
**Time box:** 45 min diagnosis + 30 min fix and test

## What on-call sees

Support ticket, 1 July:

> "Kai Nguyen (Designer, Toronto) started 1 June. HR shows Kai as ACTIVE, the contract is SIGNED, and every onboarding task is
> approved. The June payroll run for Acme was calculated, approved and locked without any error, but Kai is not on it.
> The client wants to know why the platform 'approved a payroll that forgot someone'."

Payroll run summary (`GET /api/payroll-runs/{id}`):

```
status: LOCKED   period: 2026-06-01..2026-06-30   currency: USD
items: 3          (Acme has 4 ACTIVE workers)
grossTotal: 21,450.00
```

`GET /api/workers?status=ACTIVE` (Acme, trimmed):

```
maya.singh@example.com     countryCode "US"   ACTIVE
jonas.weber@example.com    countryCode "DE"   ACTIVE
lucia.gomez@example.com    countryCode "MX"   ACTIVE
kai.nguyen@example.com     countryCode "ca"   ACTIVE
```

Metrics for June: payroll calculate errors 0 · 5xx 0 · p95 of `POST /calculate` 3 ms (unchanged).

## Suspect change (merged 3 June, "GH-231")

The PR had two parts. Its title: *"accept typed country codes; do not let one worker block payroll"*.

```diff
@@ WorkerService.cs  Create(...)
-        var rule = store.CountryRules.FirstOrDefault(candidate => candidate.CountryCode == input.CountryCode);
+        // GH-231: the new onboarding form sends country codes as typed ("ca", "Us").
+        var rule = store.CountryRules.FirstOrDefault(candidate =>
+            candidate.CountryCode.Equals(input.CountryCode, StringComparison.OrdinalIgnoreCase));

@@ PayrollService.cs  Calculate(...)
+        var skipped = new List<string>();
         foreach (var worker in workers)
         {
             var employment = store.Employments.FirstOrDefault(candidate => candidate.WorkerId == worker.Id);
-            if (employment is null) return (null, $"Worker {worker.Email} is missing employment terms");
+            if (employment is null) { skipped.Add($"{worker.Email}: missing employment terms"); continue; }
             var rule = store.CountryRules.FirstOrDefault(candidate => candidate.CountryCode == worker.CountryCode);
-            if (rule is null) return (null, $"Missing country rule for {worker.CountryCode}");
+            if (rule is null) { skipped.Add($"{worker.Email}: missing country rule for {worker.CountryCode}"); continue; }
 ...
-        store.AuditLogs.Add(new AuditLog { ..., Message = "Payroll run calculated" });
+        store.AuditLogs.Add(new AuditLog { ..., Message = "Payroll run calculated", Metadata = new { skipped } });
```

All 10 existing tests green.

## Your job

1. Reproduce it on the branch in a worktree (same setup as INC-001): create a worker with `"countryCode": "ca"`, take them
   through onboarding to ACTIVE, and calculate a payroll run.
2. Name the root cause. There are **two** defects in this PR, and they only cause harm together. Say which one is the
   trigger and which one turned a loud failure into a silent one.
3. Say what the original TypeScript API does with `"ca"` (read `globalhire-lite/apps/api/src/modules/workers/workers.service.ts`
   and `packages/shared/src`, which are commented out but readable). Is the port "more correct" than the original here?
4. Fix both defects. Add one test per defect. Decide what should happen to existing rows that are already stored as `"ca"`.
5. Write a 5-line postmortem and remove the worktree.

Answer: `training/_answers/incident-002.md`.
