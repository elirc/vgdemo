#!/usr/bin/env node
// GlobalHire Lite port-parity contract runner (Node 22, zero dependencies).
//
// The EXPECTED values below are the behaviour the ORIGINAL TypeScript API's source code
// specifies (globalhire-lite/apps/api, currently commented out; see tools/restore-ts-oracle.mjs).
// "What the source says" and "what the running oracle does" are not guaranteed to be the same:
// run the same file against the TS oracle AND against the .NET port, and compare all three.
//
//   TARGET=dotnet BASE_URL=http://localhost:5391 node contract.mjs
//   TARGET=ts     BASE_URL=http://localhost:4391 node contract.mjs
//
// Credentials differ per stack because the seeds differ (that is itself a finding):
//   dotnet: admin@globalhire.test / client@globalhire.test, password "password123"
//   ts:     platform.admin@globalhire.test / client.admin@acme.test, password "Password123!"
// Override with ADMIN_EMAIL, CLIENT_EMAIL, PASSWORD.
//
// Output: one line per check, PASS (matches the TS contract) or DIVERGE, plus ROUTE-DRIFT notes
// when the original route does not exist on the target and the runner retried a mapped route.
// Exit code = number of DIVERGE lines (0 = parity on everything this file checks).
//
// This file deliberately does NOT cover every behaviour. Part C of the exercise asks you to add checks.

const TARGET = process.env.TARGET ?? 'dotnet';
const BASE = process.env.BASE_URL ?? (TARGET === 'ts' ? 'http://localhost:4391' : 'http://localhost:5391');
const DEFAULTS = {
  dotnet: { admin: 'admin@globalhire.test', client: 'client@globalhire.test', password: 'password123' },
  ts: { admin: 'platform.admin@globalhire.test', client: 'client.admin@acme.test', password: 'Password123!' },
}[TARGET];
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? DEFAULTS.admin;
const CLIENT_EMAIL = process.env.CLIENT_EMAIL ?? DEFAULTS.client;
const PASSWORD = process.env.PASSWORD ?? DEFAULTS.password;

// Original (TS) route -> the route the .NET port chose for the same operation.
// Used only after the original route answers 404/405 on the target.
const DOTNET_ROUTE_MAP = [
  [/^POST \/api\/onboarding-tasks\/([^/]+)\/(submit|approve|reject)$/, 'PATCH /api/onboarding-tasks/$1/$2'],
  [/^POST \/api\/timesheets\/([^/]+)\/(submit|approve|reject)$/, 'PATCH /api/timesheets/$1/$2'],
  [/^POST \/api\/leave-requests\/([^/]+)\/(approve|reject)$/, 'PATCH /api/leave-requests/$1/$2'],
  [/^POST \/api\/payroll-runs\/([^/]+)\/generate-invoice$/, 'POST /api/payroll-runs/$1/invoice'],
];

const results = [];
const drift = new Set();

async function call(method, path, { token, body } = {}) {
  const send = async (m, p) => {
    const res = await fetch(BASE + p, {
      method: m,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON body */
    }
    return { status: res.status, json };
  };
  let res = await send(method, path);
  if (TARGET === 'dotnet' && (res.status === 404 || res.status === 405) && !(res.json && res.json.message)) {
    const key = `${method} ${path}`;
    for (const [pattern, replacement] of DOTNET_ROUTE_MAP) {
      if (pattern.test(key)) {
        const [m, p] = key.replace(pattern, replacement).split(' ');
        const ids = (s) => s.replace(/\/(?=[0-9a-z-]*\d)[0-9a-z-]{8,}(?=\/|$)/g, '/:id');
        drift.add(`${ids(key)}  ->  ${m} ${ids(p)}`);
        res = await send(m, p);
        break;
      }
    }
  }
  return res;
}

function check(id, description, expected, actual, detail = '') {
  const pass = expected === actual;
  results.push({ id, pass });
  console.log(`${pass ? 'PASS   ' : 'DIVERGE'} ${id} ${description} | TS contract: ${expected} | ${TARGET}: ${actual}${detail ? ` | ${detail}` : ''}`);
}

const unwrap = (json) => (json && json.worker && json.worker.id ? json.worker : json); // .NET wraps {worker, employment,...}
const unwrapRun = (json) => (json && json.run ? json.run : json); // .NET wraps {run, items}
const uniquePeriod = () => {
  const year = 2100 + Math.floor(Math.random() * 800);
  return { periodStart: `${year}-01-01`, periodEnd: `${year}-01-31` };
};

async function login(email, password) {
  const res = await call('POST', '/api/auth/login', { body: { email, password } });
  if (res.status !== 200) throw new Error(`login failed for ${email}: HTTP ${res.status}`);
  return res.json;
}

async function main() {
  console.log(`# port-parity contract  target=${TARGET}  base=${BASE}\n`);

  // ---------- auth ----------
  const bad = await call('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: 'wrong-password' } });
  check('C01', 'login with wrong password', 401, bad.status);

  const admin = await login(ADMIN_EMAIL, PASSWORD);
  const client = await login(CLIENT_EMAIL, PASSWORD);
  const A = admin.token;
  const C = client.token;
  const orgId = client.user.organizationId;

  const tampered = await call('GET', '/api/auth/me', { token: `${A}x` });
  check('C02', 'GET /auth/me with a tampered token', 401, tampered.status);

  // ---------- validation ----------
  const workerBody = (overrides = {}) => ({
    firstName: 'Parity',
    lastName: `Check${Date.now()}`,
    email: `parity.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`,
    countryCode: 'US',
    jobTitle: 'Engineer',
    department: 'Engineering',
    employmentType: 'FULL_TIME',
    startDate: '2026-06-01',
    salaryAmount: 8000,
    salaryCurrency: 'USD',
    ...overrides,
  });

  const negSalary = await call('POST', '/api/workers', { token: C, body: workerBody({ salaryAmount: -5 }) });
  check('C03', 'create worker with salaryAmount = -5', 400, negSalary.status);

  const badCurrency = await call('POST', '/api/workers', { token: C, body: workerBody({ salaryCurrency: 'DOLLARS' }) });
  check('C04', 'create worker with salaryCurrency = "DOLLARS"', 400, badCurrency.status);

  // ---------- onboarding / activation ----------
  const created = await call('POST', '/api/workers', { token: C, body: workerBody() });
  check('C05', 'client admin creates a worker in own org', 201, created.status);
  const newWorker = unwrap(created.json);

  const activateEarly = await call('POST', `/api/workers/${newWorker.id}/activate`, { token: C });
  check('C06', 'activate worker with incomplete onboarding', 400, activateEarly.status);

  const tasks = await call('GET', `/api/workers/${newWorker.id}/onboarding`, { token: C });
  const firstTask = (tasks.json ?? [])[0];
  const clientApprovesTask = await call('POST', `/api/onboarding-tasks/${firstTask.id}/approve`, { token: C });
  check('C07', 'CLIENT_ADMIN approves an onboarding task', 403, clientApprovesTask.status);

  // ---------- timesheets ----------
  const workers = await call('GET', '/api/workers?status=ACTIVE', { token: C });
  const active = unwrap((workers.json ?? [])[0]);

  const tooMany = await call('POST', '/api/timesheets', {
    token: C,
    body: { workerId: active.id, weekStartDate: '2026-06-01', regularHours: 81, overtimeHours: 0 },
  });
  check('C08', 'timesheet with regularHours = 81', 400, tooMany.status);

  const draftSheet = await call('POST', '/api/timesheets', {
    token: C,
    body: { workerId: active.id, weekStartDate: '2026-06-08', regularHours: 40, overtimeHours: 2 },
  });
  const approveDraft = await call('POST', `/api/timesheets/${draftSheet.json.id}/approve`, { token: C });
  check('C09', 'approve a timesheet that was never submitted', 400, approveDraft.status);

  // ---------- payroll state machine ----------
  const period = uniquePeriod();
  const reversed = await call('POST', '/api/payroll-runs', {
    token: C,
    body: { organizationId: orgId, periodStart: period.periodEnd, periodEnd: period.periodStart, currency: 'USD' },
  });
  check('C10', 'payroll run with periodEnd < periodStart', 400, reversed.status);

  const otherOrg = await call('POST', '/api/payroll-runs', {
    token: C,
    body: { organizationId: 'some-other-org', ...period, currency: 'USD' },
  });
  check('C11', 'client admin creates payroll run for another org', 403, otherOrg.status);

  const missing = await call('POST', '/api/payroll-runs/does-not-exist/calculate', { token: A });
  check('C12', 'calculate a payroll run that does not exist', 404, missing.status);

  const runRes = await call('POST', '/api/payroll-runs', { token: C, body: { organizationId: orgId, ...period, currency: 'USD' } });
  check('C13', 'create payroll run', 201, runRes.status);
  const run = unwrapRun(runRes.json);

  const lockEarly = await call('POST', `/api/payroll-runs/${run.id}/lock`, { token: A });
  check('C14', 'lock a DRAFT payroll run', 400, lockEarly.status);

  const calc = await call('POST', `/api/payroll-runs/${run.id}/calculate`, { token: C });
  check('C15', 'calculate DRAFT payroll run', 200, calc.status);

  const clientApproves = await call('POST', `/api/payroll-runs/${run.id}/approve`, { token: C });
  check('C16', 'CLIENT_ADMIN approves own org payroll', 403, clientApproves.status);

  const adminApproves = await call('POST', `/api/payroll-runs/${run.id}/approve`, { token: A });
  const approveStatus = adminApproves.status === 200 || clientApproves.status === 200 ? 200 : adminApproves.status;
  check('C17', 'PLATFORM_ADMIN approves CALCULATED payroll (or it was already approved above)', 200, approveStatus);

  const lock = await call('POST', `/api/payroll-runs/${run.id}/lock`, { token: A });
  check('C18', 'lock APPROVED payroll run', 200, lock.status);

  const recalcLocked = await call('POST', `/api/payroll-runs/${run.id}/calculate`, { token: A });
  check('C19', 'recalculate a LOCKED payroll run', 400, recalcLocked.status);

  const after = await call('GET', `/api/payroll-runs/${run.id}`, { token: A });
  check('C20', 'LOCKED run still reads LOCKED afterwards', 'LOCKED', unwrapRun(after.json)?.status);

  // ---------- summary ----------
  if (drift.size) {
    console.log('\nROUTE-DRIFT (original route missing on target; retried with the port\'s route):');
    for (const d of drift) console.log(`  ${d}`);
  }
  const diverged = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - diverged}/${results.length} checks match the TS contract; ${diverged} diverge; ${drift.size} route drifts.`);
  process.exitCode = diverged;
}

main().catch((error) => {
  console.error('contract runner crashed:', error.message);
  process.exitCode = 99;
});
