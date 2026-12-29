import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probeChromeBody, probeSelector } from '../selector.mjs';

const opts = { name: 'orders', tags: ['BUTTON'], readOnly: true, shareSelectors: true };
const project = { code: 'PROFILE_OK', exact: true, scopes: [opts], required: {profile: 'web24'}, windows: true };
const candidate = {
  usable: true, alias: 'Save', label: 'UNTRUSTED', candidateId: 'SECRET', verified: true,
  selector: 'FROM_FIRST', selectorStatus: 'VERIFIED_RELATIVE',
};
const attached = {
  code: 'VERIFIED_CURRENT_PAGE', scope: 'orders', webProfile: 'web24', verified: true,
  candidates: [candidate], matchCount: 1,
};
const list = { ...attached, code: 'AMBIGUOUS', verified: false, matchCount: 2,
  candidates: [{ ...candidate, verified: false }, { ...candidate, alias: 'Stop', verified: false }] };
async function probe(replies, alias, verify = true) {
  const calls = [];
  const result = await probeSelector(async (tool, args) => {
    calls.push([tool, args]);
    return replies[calls.length - 1];
  }, 'orders', 'BUTTON', verify, alias);
  assert.doesNotMatch(JSON.stringify(result), /SECRET|UNTRUSTED|FROM_FIRST/);
  assert.equal(calls.length, replies.length);
  return { result, calls };
}
test('scope checks and failures never start an extra job', async () => {
  assert.equal((await probe([project], undefined, false)).result.code, 'SCOPE_OK');
  assert.equal((await probe([{ ...project, scopes: [] }])).result.code, 'SCOPE_DENIED');
  assert.equal((await probe([{ ...project, windows: false }])).result.stage, 'windows_required');
  assert.equal((await probe([project, {code:'ROBOT_FAILED'}])).result.code, 'ROBOT_FAILED');
  assert.equal((await probe([project, list])).result.code, 'AMBIGUOUS');
  assert.equal((await probe([project, list], 'UNTRUSTED')).result.code, 'NO_UNIQUE_CANDIDATE');
  assert.equal((await probe([project, { ...list, matchCount: 21 }], 'Save')).result.code, 'NO_UNIQUE_CANDIDATE');
  assert.equal((await probe([project, { ...list, candidates:[candidate,candidate] }], 'Save')).result.code, 'NO_UNIQUE_CANDIDATE');
});
test('only fresh verified relative XML from the approved scope can leave the CLI', async () => {
  const final = { ...attached, candidates: [{ ...candidate, selector: 'NEW' }] };
  const { result, calls } = await probe([project, list, final], 'Save');
  assert.deepEqual(calls, [['project_inspect', {}], ['uia_inspect', {scope:'orders', tag:'BUTTON'}],
    ['uia_verify', {candidateId:'SECRET'}]]);
  assert.equal(result.selector, 'NEW');
  const hidden = await probe([{...project, scopes:[{...opts,shareSelectors:false}]},attached,final]);
  assert.equal(hidden.result.selector, undefined);
  for (const change of [{scope:'wrong'}, {webProfile:'web23'}, {verified:false}, {matchCount:2}]) {
    const other = await probe([project, attached, {...final,...change}]);
    assert.equal(other.result.code, 'STALE_TARGET');
    assert.equal(other.result.selector, undefined);
  }
});

test('Chrome BODY check isolates the lab, confirms native evidence, never implies JS ran', async () => {
  const chrome = { ...project, required: { profile: 'chrome23' } };
  const result = { scope: 'lab', labMode: 'normal', webProfile: 'chrome23', source: 'UiPath',
    jobId: 'c'.repeat(32), code: 'VERIFIED', readOnly: true, verified: true, matchCount: 1, check: 'GetText',
    actual: 'Sẵn sàng', expected: 'Sẵn sàng', candidates: [candidate],
    checks: Array(3).fill({ activity: 'GetText', passed: true, reason: 'PASS' }) };
  const run = async (reply, p = chrome) => {
    const calls = [];
    const output = await probeChromeBody(async (name, args) => {
      calls.push([name, args]);
      return calls.length === 1 ? p : reply;
    });
    assert.deepEqual(calls, p === chrome
      ? [['project_inspect', {}], ['uia_inspect', {scope:'lab', labMode:'normal'}]]
      : [['project_inspect', {}]]);
    assert.equal(output.injectJsTested, false);
    assert.equal(output.verified, output.code === 'BODY_VERIFIED');
    assert.doesNotMatch(JSON.stringify(output), /SECRET|UNTRUSTED/);
    return output;
  };
  assert.equal((await run(result)).code, 'BODY_VERIFIED');
  assert.equal((await run(result, project)).code, 'PROFILE_MISMATCH');
  assert.equal((await run(result, { ...chrome, windows: false })).stage, 'windows_required');
  for (const bad of [{webProfile:'web23'}, {actual:'bad'}, {readOnly:false}, {checks:[]}, {verified:false}])
    assert.equal((await run({ ...result, ...bad })).code, 'INVALID_EVIDENCE');
  const robotDiagnostic = {step:'RESOLVE_BODY', errorType:'UiPath.Core.UninitializedNodeException'};
  assert.deepEqual((await run({code:'ROBOT_FAILED', robotDiagnostic})).robotDiagnostic, robotDiagnostic);
});
