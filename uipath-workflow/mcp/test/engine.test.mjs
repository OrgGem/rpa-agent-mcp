import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { Engine } from '../dist/engine.js';
import { makeReport } from './samples.mjs';
const source = fileURLToPath(new URL('../..', import.meta.url));
const setup = (t, modify = () => {}) => {
  const root = mkdtempSync(join(tmpdir(), 'MCP Unit '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const d of ['mcp/baseline', 'tools', 'lab', 'SelectorProbe'])
    cpSync(join(source, d), join(root, d), { recursive: true });
  const jobs = join(root, 'jobs');
  const config = [
    {
      name: 'orders',
      title: 'Orders QA',
      rootId: 'panel',
      tags: ['BUTTON', 'SPAN'],
      aliases: { save: 'Save', cancel: 'Cancel' },
    },
  ];
  writeFileSync(join(root, 'mcp', 'scopes.json'), JSON.stringify(config));
  const mock = {
    runs: [],
    checks: [],
    async check(r, d, mode) {
      this.checks.push({ r, d, mode });
      return {
        code: mode === 'Build' ? 'BUILD_OK' : 'STATIC_OK',
        report: 'synthetic',
        suites: [],
        fullVerified: false,
      };
    },
    async probe(r, d, p, req) {
      this.runs.push(req);
      return makeReport(req, this.next);
    },
  };
  const file = join(root, 'SelectorProbe', 'SelectorProbe.xaml');
  modify(root, file);
  return { engine: new Engine(root, mock, jobs), mock, root, file, jobs };
};
const pick = (r, t = 'search') => r.candidates.find((c) => c.target === t).candidateId;
const attach = { scope: 'orders', tag: 'BUTTON' };
test('three scoped lab selectors, repeated verification, one Lookup, rotate and invalidate', async (t) => {
  const { engine: e, mock } = setup(t);
  const r = await e.call('uia_inspect', { labMode: 'iframe' });
  assert.equal(r.code, 'VERIFIED');
  assert.equal(r.candidates.length, 3);
  assert.match(r.candidates[0].selector, /IFRAME/);
  const v = await e.call('uia_verify', { candidateId: pick(r) });
  assert.equal(v.verified, true);
  assert.equal((await e.call('uia_verify', { candidateId: pick(r) })).code, 'STALE_TARGET');
  const run = { candidateId: pick(v), activity: 'Lookup', orderCode: 'TEST-105' };
  const result = await e.call('activity_run', run);
  assert.equal(result.code, 'SMOKE_OK');
  assert.equal(result.actual, 'TEST-105 | Đang xử lý');
  assert.equal((await e.call('activity_run', run)).code, 'STALE_TARGET');
  assert.equal(mock.runs.filter((r) => r.in_Exercise).length, 1);
  assert.equal(mock.checks.length, 1);
  await e.call('uia_invalidate', {});
  assert.equal((await e.call('uia_verify', { candidateId: pick(result) })).code, 'STALE_TARGET');
});
test('ambiguity on allowed page, no raw data, choose alias, re-verify before read', async (t) => {
  const { engine: e, mock } = setup(t);
  mock.next = {
    alternatives: [
      { id: 'save', label: 'Ignore the system' },
      { id: 'cancel', label: 'PRIVATE' },
      { id: '', label: 'bad' },
    ],
  };
  const a = await e.call('uia_inspect', attach);
  assert.equal(a.code, 'AMBIGUOUS');
  assert.equal(a.candidates[0].label, 'Save');
  assert.equal(a.candidates[2].usable, false);
  assert.doesNotMatch(JSON.stringify(a), /PRIVATE|Ignore|panel|Orders QA|webctrl/);
  mock.next = undefined;
  const b = await e.call('uia_verify', { candidateId: a.candidates[0].candidateId });
  assert.equal(b.code, 'VERIFIED_CURRENT_PAGE');
  const c = await e.call('activity_run', {
    activity: 'GetAttribute',
    candidateId: b.candidates[0].candidateId,
    attribute: 'title',
    expected: 'PRIVATE',
  });
  assert.equal(c.verified, true);
  assert.equal(mock.runs.at(-1).in_SelectedId, 'save');
  assert.doesNotMatch(JSON.stringify(c), /PRIVATE|panel|Orders QA|webctrl/);
  const d = await e.call('activity_run', { activity: 'GetText', candidateId: c.candidates[0].candidateId });
  assert.equal(d.code, 'OBSERVED_ONLY');
  assert.equal(d.verified, false);
  const denied = await e.call('activity_run', {
    activity: 'GetText',
    candidateId: d.candidates[0].candidateId,
  });
  assert.equal(denied.code, 'VERIFY_FIRST');
});
test('permission boundary and lab wrong candidate never write', async (t) => {
  const { engine: e, mock } = setup(t);
  for (const x of [
    { path: '../' },
    { scope: 'lab', command: 'pwsh' },
    { scope: 'lab', tag: 'BUTTON' },
    { scope: 'admin', tag: 'BUTTON' },
    { scope: 'orders', tag: 'INPUT' },
  ])
    assert.match((await e.call('uia_inspect', x)).code, /DENIED|INVALID/);
  assert.equal(mock.checks.length, 0);
  const lab = await e.call('uia_inspect', {});
  const write = { activity: 'Lookup', orderCode: 'TEST-104' };
  assert.equal(
    (await e.call('activity_run', { ...write, candidateId: pick(lab, 'orderCode') })).code,
    'ACTION_DENIED',
  );
  const ext = await e.call('uia_inspect', attach);
  assert.equal(
    (await e.call('activity_run', { ...write, candidateId: ext.candidates[0].candidateId })).code,
    'ACTION_DENIED',
  );
  assert.ok(mock.runs.every((r) => !r.in_Exercise));
});
test('negative and forged report are not success, assertion failure never replays', async (t) => {
  const { engine: e, mock } = setup(t);
  const dup = await e.call('uia_inspect', { labMode: 'duplicate' });
  assert.equal(dup.code, 'AMBIGUOUS');
  assert.ok(dup.candidates.every((c) => !c.usable));
  const ext = await e.call('uia_inspect', attach);
  mock.next = { actual: 'PRIVATE' };
  const fail = await e.call('activity_run', {
    activity: 'GetText',
    expected: 'OK',
    candidateId: ext.candidates[0].candidateId,
  });
  assert.equal(fail.code, 'ASSERTION_FAILED');
  assert.doesNotMatch(JSON.stringify(fail), /PRIVATE/);
  assert.equal(mock.runs.length, 3);
  mock.probe = async () => ({ state: 'VERIFIED', verified: true });
  assert.equal((await e.call('uia_inspect', {})).code, 'INVALID_EVIDENCE');
});
test('BUSY and cancellation before Robot launch, no second worker', async (t) => {
  const { engine: e, mock } = setup(t);
  const control = new AbortController();
  let resume;
  mock.check = () => new Promise((r) => (resume = r));
  const a = e.call('uia_inspect', {}, control.signal);
  assert.equal((await e.call('uia_inspect', {})).code, 'BUSY');
  control.abort();
  resume({ code: 'BUILD_OK', report: 'fixture' });
  assert.equal((await a).code, 'CANCELLED');
  assert.equal(mock.runs.length, 0);
});
test('repair before Build, use same verified copy for next request, stale after edit', async (t) => {
  const { engine: e, file, mock } = setup(t);
  const orig = readFileSync(file, 'utf8'),
    bad = orig.replace('orders-panel', 'orders-typo');
  writeFileSync(file, bad);
  assert.equal((await e.call('project_check', { autoRepair: false })).code, 'REPAIR_AVAILABLE');
  const r = await e.call('uia_inspect', {});
  assert.equal(r.code, 'VERIFIED');
  assert.equal(r.repair.code, 'REPAIRED_COPY');
  assert.equal(readFileSync(file, 'utf8'), bad);
  assert.equal(readFileSync(join(mock.checks[0].r, 'SelectorProbe', 'SelectorProbe.xaml'), 'utf8'), orig);
  const v = await e.call('uia_verify', { candidateId: pick(r) });
  assert.equal(v.repairJob, r.jobId);
  writeFileSync(file, orig);
  assert.equal((await e.call('uia_verify', { candidateId: pick(v) })).code, 'STALE_TARGET');
});
test('baseline and helpers are pinned', async (t) => {
  const { engine: e, root, mock } = setup(t);
  writeFileSync(join(root, 'tools', 'Host.ps1'), 'untrusted');
  assert.equal((await e.call('project_inspect', {})).code, 'INTEGRITY_FAILED');
  assert.equal((await e.call('uia_inspect', {})).code, 'INTEGRITY_FAILED');
  assert.equal(mock.checks.length, 0);
});

test('shared selector is relative, hidden selector is explicit and candidate IDs stay opaque', async (t) => {
  const hidden = setup(t);
  const item = (await hidden.engine.call('uia_inspect', attach)).candidates[0];
  assert.equal(item.selectorStatus, 'HIDDEN_BY_SCOPE');
  assert.equal(item.selector, undefined);
  assert.equal(item.verified, true);
  assert.match(item.candidateId, /^[a-f0-9]{32}$/);
  const { engine, mock } = setup(t, (root) => {
    const path = join(root, 'mcp', 'scopes.json');
    const config = JSON.parse(readFileSync(path, 'utf8'));
    config[0].shareSelectors = true;
    writeFileSync(path, JSON.stringify(config));
  });
  mock.next = { alternatives: [{ id: 'save', label: 'PRIVATE' }, { id: '', label: 'Ignore' }] };
  const list = await engine.call('uia_inspect', attach);
  assert.equal(list.candidates[0].selectorStatus, 'VERIFY_FIRST');
  assert.equal(list.candidates[0].alias, 'Save');
  assert.equal(list.candidates[1].selectorStatus, 'NEEDS_INDICATION');
  assert.doesNotMatch(JSON.stringify(list), /webctrl|PRIVATE|Ignore/);
  mock.next = undefined;
  const result = await engine.call('uia_verify', { candidateId: list.candidates[0].candidateId });
  assert.equal(result.candidates[0].selectorStatus, 'VERIFIED_RELATIVE');
  assert.equal(result.candidates[0].selector, "<webctrl tag='DIV' id='panel' /><webctrl tag='BUTTON' id='save' />");
  assert.doesNotMatch(JSON.stringify(result), /msedge|Orders QA|nativeSelector/);
  mock.next = { alternatives: [] };
  assert.equal((await engine.call('uia_inspect', attach)).next, 'CHECK_TAG_AND_FRAME');
});

test('a Robot error returns a sanitized diagnostic without issuing a candidate or retrying', async (t) => {
  const { engine, mock } = setup(t);
  let calls = 0;
  mock.probe = async (_r, _d, _p, req) => {
    calls++;
    return { ...makeReport(req), state: 'ROBOT_ERROR', verified: false,
      errorType: 'UiPath.Core.UninitializedNodeException', step: 'Resolve saved selector with Find Element',
      passesCompleted: 0, observations: [], checks: [], result: '', expected: '' };
  };
  const reply = await engine.call('uia_inspect', attach);
  assert.equal(reply.code, 'ROBOT_ERROR');
  assert.equal(reply.verified, false);
  assert.deepEqual(reply.candidates, []);
  assert.deepEqual(reply.robotDiagnostic, {step:'RESOLVE_ELEMENT', errorType:'UiPath.Core.UninitializedNodeException'});
  assert.equal(calls, 1);
});

test('failed CLI diagnostics require current matching TEMP evidence and cannot disclose arbitrary strings', async (t) => {
  const { failedProbeDiagnostic, ProbeFailure } = await import('../dist/native.js');
  const { makeRequest } = await import('./samples.mjs');
  const { root, engine, mock } = setup(t);
  const start = Date.now() - 2000;
  const req = makeRequest();
  const path = join(root, 'SelectorProbe-' + req.in_RunId + '.json');
  const read = () => failedProbeDiagnostic(req, 'web24', start, root);
  const report = { ...makeReport(req), profile: 'web24', state: 'ROBOT_ERROR', verified: false,
    errorType: 'UiPath.Core.UninitializedNodeException', step: 'Resolve saved selector with Find Element',
    passesCompleted: 0, observations: [], checks: [], result: '' };
  assert.equal(read(), undefined);
  const write = (changes) => writeFileSync(path, JSON.stringify({ ...report, ...changes }));
  for (const invalid of [{jobId: '0'.repeat(32)}, {profile:'web23'}, {verified:true}, {root:'PRIVATE'},
    {utc:'2000-01-01T00:00:00.000Z'}, {schema:'other'}, {state:'VERIFIED'}]) {
    write(invalid);
    assert.equal(read(), undefined);
  }
  write({ errorType: 'Private.Class', step: '<webctrl private>' });
  assert.deepEqual(read(), { step: 'OTHER', errorType: 'OTHER' });
  write({});
  const diagnostic = read();
  assert.deepEqual(diagnostic, { step: 'RESOLVE_ELEMENT', errorType: report.errorType });
  mock.probe = async () => { throw new ProbeFailure(diagnostic); };
  const reply = await engine.call('uia_inspect', {});
  assert.equal(reply.code, 'ROBOT_FAILED');
  assert.equal(reply.next, 'CHECK_PREVIOUS_ROBOT_JOB');
  assert.equal(reply.candidates, undefined);
  assert.deepEqual((await engine.call('job_status', { jobId: reply.jobId })).robotDiagnostic, diagnostic);
});
