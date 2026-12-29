import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { Engine } from '../dist/engine.js';
import { validateEvidence } from '../dist/evidence.js';
import { selectedWebProfile, webProfiles } from '../dist/web.js';
import { makeReport, makeRequest } from './samples.mjs';
const source = fileURLToPath(new URL('../..', import.meta.url));
const setup = (t, modify = () => {}, web = 'web23') => {
  const root = mkdtempSync(join(tmpdir(), 'MCP Unit '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = webProfiles[web].folder;
  for (const d of ['mcp/baseline', 'tools', 'lab', folder])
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
    { name: 'orders-chrome', browser: 'Chrome', title: 'Orders QA', rootId: 'panel', tags: ['BUTTON'] },
  ];
  writeFileSync(join(root, 'mcp', 'scopes.json'), JSON.stringify(config));
  const mock = {
    runs: [],
    checks: [],
    async check(r, d, mode, profile) {
      this.checks.push({ r, d, mode, profile });
      return {
        code: mode === 'Build' ? 'BUILD_OK' : 'STATIC_OK',
        report: 'synthetic',
        suites: [],
        fullVerified: false,
      };
    },
    async probe(r, d, p, req, profile) {
      this.runs.push(req);
      return makeReport(req, { web: profile, ...this.next });
    },
  };
  const file = join(root, folder, 'SelectorProbe.xaml');
  modify(root, file);
  return { engine: new Engine(root, mock, jobs, web), mock, root, file, jobs };
};
const pick = (r, t = 'search') => r.candidates.find((c) => c.target === t).candidateId;
const attach = { scope: 'orders', tag: 'BUTTON' };
test('chrome23 requires explicit opt-in at both server and scope, while legacy scopes stay Edge-only', async (t) => {
  assert.equal(selectedWebProfile('chrome23'), 'chrome23');
  for (const value of ['Chrome23', 'chrome23 ', 'chrome24', 'chrome']) {
    assert.throws(() => selectedWebProfile(value), /SELECTORPROBE_PROFILE/);
  }
  const chrome = { scope: 'orders-chrome', tag: 'BUTTON' };
  for (const web of ['web23', 'web24', 'chrome23']) {
    const { engine, mock } = setup(t, undefined, web);
    const isChrome = web === 'chrome23';
    const report = await engine.call('project_inspect', {});
    assert.equal(report.code, 'PROFILE_OK');
    assert.equal(report.required.profile, web);
    assert.deepEqual(report.scopes.map((s) => s.name), ['lab', isChrome ? chrome.scope : attach.scope]);
    assert.equal(report.scopes[1].browser, isChrome ? 'Chrome' : undefined);
    if (isChrome) {
      assert.equal(report.required.dependencies['UiPath.UIAutomation.Activities'], '[23.10.17]');
      assert.equal(report.required.dependencies['UiPath.System.Activities'], '[23.10.6]');
    }
    assert.equal((await engine.call('uia_inspect', isChrome ? attach : chrome)).code, 'SCOPE_DENIED');
    assert.equal((await engine.call('uia_inspect', { ...attach, browser: 'Chrome' })).code, 'INVALID_ARGUMENT');
    assert.equal(mock.checks.length, 0);
    const r = await engine.call('uia_inspect', isChrome ? chrome : attach);
    assert.equal(r.code, 'VERIFIED_CURRENT_PAGE');
    assert.equal(mock.checks[0].profile, web);
    assert.equal(mock.runs[0].in_PageSelector,
      isChrome ? "<html app='chrome.exe' title='Orders QA' />" : "<html app='msedge.exe' title='Orders QA' />");
    assert.doesNotMatch(JSON.stringify(r), /Orders QA|chrome\.exe|msedge\.exe/);
    const lab = await engine.call('uia_inspect', {});
    assert.equal(lab.code, 'VERIFIED');
    assert.equal(lab.webProfile, web);
  }
});

test('rejects cross-browser evidence even with a matching profile, including duplicated app attributes', () => {
  const start = Date.now();
  const lab = makeRequest();
  for (const [web, other] of [['web23', 'chrome23'], ['web24', 'chrome23'], ['chrome23', 'web23']]) {
    const report = makeReport(lab, { web: other });
    assert.throws(() => validateEvidence(report, lab, start, web), /INVALID_EVIDENCE/);
    assert.throws(() => validateEvidence({ ...report, profile: web }, lab, start, web), /INVALID_EVIDENCE/);
    for (const extra of ['', " app='" + webProfiles[web].app + "'"]) {
      const req = makeRequest({
        in_PageSelector: "<html app='" + webProfiles[other].app + "'" + extra + " title='Orders QA' />",
        in_RootSelector: "<webctrl tag='DIV' id='panel' />",
      });
      assert.throws(() => validateEvidence(makeReport(req, { web }), req, start, web), /INVALID_EVIDENCE/);
    }
  }
});

test('Chrome startup errors identify the stage without exposing selectors or page text', () => {
  const start = Date.now();
  const req = makeRequest();
  const report = {
    ...makeReport(req, { web: 'chrome23' }), state: 'ROBOT_ERROR', verified: false,
    errorType: 'UiPath.Core.UninitializedNodeException', passesCompleted: 0, observations: [],
    checks: [], result: '', lastMatchCount: 0, ordersClicks: -1, controlClicks: -1,
  };
  const mismatch = { ...report, step: 'Read document body tag', state: 'WRONG_PAGE',
    errorType: 'System.InvalidOperationException' };
  assert.deepEqual(validateEvidence(mismatch, req, start, 'chrome23').robotDiagnostic,
    {step:'READ_BODY_TAG', errorType:'System.InvalidOperationException'});
  for (const [step, code] of [
    ['Open Chrome with UiPath extension', 'OPEN_BROWSER'],
    ['Find Chrome lab marker', 'FIND_LAB_MARKER'],
    ['Read Chrome lab marker', 'READ_LAB_MARKER'],
    ['Resolve document body', 'RESOLVE_BODY'],
    ['Read document body tag', 'READ_BODY_TAG'],
    ['Resolve body in bound tab', 'RESOLVE_BOUND_BODY'],
    ['Check local URL before reading the page', 'CHECK_URL_BEFORE_READ'],
    ['Refresh Chrome', 'REFRESH_BROWSER'],
    ['Find Chrome lab marker PRIVATE', 'OTHER'],
  ]) {
    const result = validateEvidence({ ...report, step }, req, start, 'chrome23');
    assert.deepEqual(result.robotDiagnostic, { step: code, errorType: report.errorType });
    assert.deepEqual(result.candidates, []);
    assert.equal(result.verified, false);
  }
});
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
