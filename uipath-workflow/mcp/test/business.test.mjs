import { test } from 'node:test';
import { strict as eq } from 'node:assert';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { readFileSync, writeFileSync, rmSync, mkdtempSync, cpSync, mkdirSync, existsSync } from 'node:fs';
import { Engine } from '../dist/engine.js';
import { prepareTest, runTest, assertOutputs } from '../dist/harness.js';
import { snapshot } from '../dist/edit.js';
import { projects } from '../dist/studio.js';
import { fresh, save, newDir, digest } from '../dist/files.js';
const home = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const project = 'orders-qa',
  file = 'Process.xaml',
  hash = 'C'.repeat(64);
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'workflow author '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['tools', 'lab', 'mcp/baseline'])
    cpSync(join(home, dir), join(root, dir), { recursive: true });
  const dir = join(root, 'studio-work', project);
  cpSync(join(home, 'studio-work', 'ref-demo'), dir, { recursive: true });
  writeFileSync(
    join(root, 'mcp', 'projects.json'),
    JSON.stringify([
      {
        name: project,
        shareSource: true,
        robotTargets: [file],
        approved: { 'UiPath.System.Activities': '23.10.6' },
      },
    ]),
  );
  const jobs = join(root, 'jobs');
  const e = new Engine(root, undefined, jobs);
  const p = projects(root).get(project);
  const baseHash = snapshot(p).baseHash;
  const a = {
    project,
    file,
    baseHash,
    mode: 'Plan',
    inputs: { in_Code: 'OK', in_Attempt: 1 },
    expected: { out_Status: 'SUCCESS' },
  };
  return { root, dir, jobs, e, p, a };
}
const recipe = {
  name: 'NormalizeOrder',
  arguments: [
    { name: 'in_Value', type: 'String', direction: 'In' },
    { name: 'out_Value', type: 'String', direction: 'Out' },
  ],
  steps: [{ kind: 'Assign', id: 'normalize', to: 'out_Value', value: 'in_Value.Trim()' }],
};
test('reads graph, generates and edits child, preserves assets and original, refuses stale and overwritten inputs', async (t) => {
  const { e, jobs, dir, a } = setup(t);
  const opened = await e.call('workflow_open', { project });
  eq.equal(opened.graph.states.length, 4);
  eq.deepEqual(opened.graph.unreachable, []);
  eq.deepEqual(opened.graph.unresolved, []);
  const arg = { project, baseHash: opened.baseHash, file: 'Orders/Normalize.xaml' };
  const r = await e.call('workflow_write', { fallback: 'no_matching_tool', ...arg, recipe });
  eq.equal(r.code, 'REVISION_CREATED');
  eq.equal(r.inspection.code, 'WORKFLOW_OK');
  eq.equal(existsSync(join(dir, arg.file)), false);
  const copy = join(jobs, r.revision, 'src');
  eq.equal(readFileSync(join(copy, 'Main.xaml'), 'utf8'), readFileSync(join(dir, 'Main.xaml'), 'utf8'));
  const next = { ...arg, revision: r.revision, baseHash: r.baseHash };
  eq.equal(
    (await e.call('workflow_write', { fallback: 'no_matching_tool', ...next, recipe })).code,
    'REPLACE_REQUIRED',
  );
  const edits = [{ find: 'in_Value.Trim()', replace: 'in_Value.Trim().ToUpperInvariant()' }];
  eq.equal(
    (await e.call('workflow_write', { fallback: 'no_matching_tool', ...next, baseHash: a.baseHash, edits }))
      .code,
    'STALE_FILE',
  );
  const r2 = await e.call('workflow_write', { fallback: 'no_matching_tool', ...next, edits });
  eq.equal(r2.code, 'REVISION_CREATED');
  eq.match(readFileSync(join(jobs, r2.revision, 'changes.diff'), 'utf8'), /ToUpperInvariant/);
  eq.doesNotMatch(readFileSync(join(copy, arg.file), 'utf8'), /ToUpperInvariant/);
  const planned = await e.call('workflow_verify', {
    project,
    file: arg.file,
    baseHash: r2.baseHash,
    revision: r2.revision,
    inputs: { in_Value: '  a  ' },
    expected: { out_Value: 'A' },
  });
  eq.equal(planned.code, 'TEST_PLAN_READY');
  const pkg = await e.call('studio_prepare', { project, revision: r2.revision });
  eq.equal(pkg.workflowCount, 3);
  writeFileSync(join(copy, 'Process.xaml'), 'changed');
  eq.equal((await e.call('workflow_open', { project, revision: r.revision })).code, 'REVISION_CHANGED');
});
test('guards path traversal, dynamic file names, invalid XML and nonunique edits', async (t) => {
  const { e, a } = setup(t);
  const z = { project, baseHash: a.baseHash };
  for (const file of [
    '../Bad.xaml',
    'C:/bad.xaml',
    'X\\Y.xaml',
    '/home/x.xaml',
    'A/.git/x.xaml',
    'CON.xaml',
    'other.txt',
  ])
    eq.equal(
      (await e.call('workflow_write', { fallback: 'no_matching_tool', ...z, file, recipe })).code,
      'INVALID_ARGUMENT',
    );
  eq.equal(
    (await e.call('workflow_write', { fallback: 'no_matching_tool', ...z, file: 'McpVerify.xaml', recipe }))
      .code,
    'RESERVED_FILE',
  );
  eq.equal(
    (
      await e.call('workflow_write', {
        fallback: 'no_matching_tool',
        ...z,
        file: 'X.xaml',
        xaml: '<!DOCTYPE x><Activity/>',
      })
    ).code,
    'INVALID_XML',
  );
  eq.equal(
    (
      await e.call('workflow_write', {
        fallback: 'no_matching_tool',
        ...z,
        file,
        edits: [{ find: 'Assign', replace: 'bad' }],
      })
    ).code,
    'EDIT_NOT_UNIQUE',
  );
  eq.equal(
    (
      await e.call('workflow_write', {
        fallback: 'no_matching_tool',
        ...z,
        file,
        edits: [{ find: 'not-present', replace: 'x' }],
      })
    ).code,
    'EDIT_NOT_UNIQUE',
  );
  eq.equal((await e.call('workflow_open', { project: 'probe' })).code, 'PROBE_RESERVED');
});
test('metadata auto repair restores missing prefix and unique argument case only on a private copy', async (t) => {
  const { e, dir } = setup(t),
    f = join(dir, 'Main.xaml'),
    good = readFileSync(f, 'utf8');
  const bad = good.replace(/ xmlns:ui="[^"]+"/, '').replace('x:Key="in_Code"', 'x:Key="in_CODE"');
  eq.notEqual(bad, good);
  writeFileSync(f, bad);
  const init = await e.call('workflow_open', { project });
  const fixed = await e.call('workflow_write', {
    project,
    file: 'Main.xaml',
    baseHash: init.baseHash,
    autoFix: true,
  });
  eq.equal(fixed.code, 'REVISION_CREATED');
  eq.deepEqual(fixed.changed, ['DECLARE_ui', 'BINDING_CASE']);
  eq.equal(fixed.inspection.code, 'WORKFLOW_OK');
  eq.equal(readFileSync(f, 'utf8'), bad);
});
test('typed plan adds independent entry without altering the source or leaking a literal expected output', async (t) => {
  const { e, a, jobs, dir } = setup(t);
  const plan = await e.call('workflow_verify', {
    ...a,
    inputs: { in_Code: '" & throw <bad/>', in_Attempt: 1 },
    expected: { out_Status: 'ORACLE-123' },
  });
  eq.equal(plan.code, 'TEST_PLAN_READY');
  eq.equal(plan.verified, false);
  const f = join(jobs, plan.jobId, 'fixture', 'src');
  const xml = readFileSync(join(f, 'McpVerify.xaml'), 'utf8');
  eq.doesNotMatch(xml, /ORACLE-123|<bad\/>/);
  eq.match(xml, /InvokeWorkflowFile/);
  eq.equal(
    JSON.parse(readFileSync(join(f, 'project.json'), 'utf8')).entryPoints.at(-1).filePath,
    'McpVerify.xaml',
  );
  eq.equal(existsSync(join(dir, 'McpVerify.xaml')), false);
  eq.equal(
    (await e.call('workflow_verify', { ...a, mode: 'Build', planHash: plan.planHash })).code,
    'STALE_PLAN',
  );
  for (const [params, code] of [
    [{ expected: {} }, 'EXPECTATION_REQUIRED'],
    [{ inputs: { in_Attempt: '1' } }, 'ARGUMENT_TYPE_MISMATCH'],
    [{ expected: { in_Code: 'A' } }, 'ARGUMENT_DIRECTION_MISMATCH'],
    [{ inputs: { bad: 2 } }, 'UNKNOWN_ARGUMENT'],
  ])
    eq.equal((await e.call('workflow_verify', { ...a, ...params })).code, code);
  eq.equal(
    (await e.call('workflow_run', { project, buildJob: plan.jobId, packageHash: hash })).code,
    'UNKNOWN_BUILD',
  );
});
async function built(t) {
  const opt = setup(t),
    { root, p, a } = opt;
  const plan = await prepareTest(root, p, a, newDir(join(root, 'plan')), fresh());
  const job = newDir(join(root, 'build'));
  const { ticket } = await prepareTest(
    root,
    p,
    { ...a, mode: 'Build', planHash: plan.summary.planHash },
    job,
    fresh(),
    undefined,
    async () => ({ code: 'STUDIO_BUILD_OK', packageHash: hash, warnings: 0 }),
  );
  const sample = () => ({
    exceptionType: '',
    schema: 'workflow-actual/v1',
    jobId: ticket.jobId,
    planHash: ticket.planHash,
    utc: new Date().toISOString().replace('Z', '0000Z'),
    outputs: { out_Status: 'SUCCESS' },
  });
  return { ...opt, job, ticket, sample };
}
test('verification rejects forged summary, missing field, stale cases, wrong type and changed expectation', async (t) => {
  const { ticket, sample } = await built(t);
  const check = (r) => assertOutputs(ticket, r, Date.now() - 5000, Date.now() + 50);
  eq.equal(check(sample()).code, 'ACTIVITY_VERIFIED');
  for (const change of [
    { jobId: fresh() },
    { planHash: '0'.repeat(64) },
    { utc: '2001-01-01T00:00:00.0000000Z' },
    { outputs: {} },
    { outputs: { extra: 'x', out_Status: 'SUCCESS' } },
  ])
    eq.throws(() => check({ ...sample(), ...change }), /INVALID_EVIDENCE/);
  for (const value of ['success', true, null]) {
    const result = check({ ...sample(), verified: true, outputs: { out_Status: value } });
    eq.equal(result.code, 'ASSERTION_FAILED');
    eq.equal(result.checks[0].actual, undefined);
  }
});
test('native run is bound to explicit target, package, hash, job and single use', async (t) => {
  const { root, p, job, ticket, sample } = await built(t);
  let count = 0;
  const worker = async (_root, script, args) => {
    count++;
    eq.equal(script, 'Invoke-BusinessRun.ps1');
    eq.ok(args.includes(ticket.jobId));
    const raw = sample();
    save(join(job, 'actual.json'), raw);
    save(join(job, 'robot.json'), {
      stage: 'done',
      code: 'OK',
      jobId: ticket.jobId,
      packageHash: hash,
      actualHash: digest(join(job, 'actual.json')),
      startedUtc: raw.utc,
      finishedUtc: raw.utc,
    });
    return 0;
  };
  await eq.rejects(
    () => runTest(root, { ...p, robotTargets: [] }, ticket, hash, undefined, worker),
    /ROBOT_NOT_ENABLED/,
  );
  await eq.rejects(() => runTest(root, p, ticket, 'A'.repeat(64), undefined, worker), /INVALID_BUILD/);
  const ok = await runTest(root, p, ticket, hash, undefined, worker);
  eq.equal(ok.code, 'ACTIVITY_VERIFIED');
  await eq.rejects(() => runTest(root, p, ticket, hash, undefined, worker), /ALREADY_CONSUMED/);
  eq.equal(count, 1);
});
test('a disconnected worker consumes its ticket without retry', async (t) => {
  const { root, p, ticket } = await built(t);
  await eq.rejects(() => runTest(root, p, ticket, hash, undefined, async () => 1), /INCONCLUSIVE/);
  eq.equal(ticket.used, true);
});

test('expected business exception requires a fresh record and an exact class', async (t) => {
  const { ticket, sample, e, a } = await built(t);
  const expectedException = 'UiPath.Core.BusinessRuleException';
  const r = await e.call('workflow_verify', { ...a, expected: {}, expectedException });
  eq.equal(r.code, 'TEST_PLAN_READY');
  eq.equal((await e.call('workflow_verify', { ...a, expectedException })).code, 'EXPECTATION_REQUIRED');
  const ex = { ...ticket, test: { ...ticket.test, expected: {}, expectedException } };
  const check = (exceptionType) =>
    assertOutputs(ex, { ...sample(), outputs: {}, exceptionType }, Date.now() - 5000, Date.now() + 50);
  eq.equal(check(expectedException).code, 'ACTIVITY_VERIFIED');
  eq.equal(check('System.InvalidOperationException').code, 'ACTIVITY_FAILED');
  eq.equal(check('').code, 'ASSERTION_FAILED');
  eq.equal(
    assertOutputs(
      ticket,
      { ...sample(), exceptionType: expectedException },
      Date.now() - 5000,
      Date.now() + 50,
    ).code,
    'ACTIVITY_FAILED',
  );
});

test('Studio diagnostics disclose codes only', async (t) => {
  const { diagnosticCodes } = await import('../dist/studio.js');
  const { root } = setup(t);
  writeFileSync(
    join(root, 'studio-publish.err.log'),
    'C:/PRIVATE.xaml BC30451 access token PRIVATE. NU1102. BC30451',
  );
  eq.deepEqual(diagnosticCodes(root), ['BC30451', 'NU1102']);
});

test('Page-only Inject JS warning reaches Plan, and a missing Robot node is reported as failure', async (t) => {
  const { root, dir, p, a } = setup(t);
  const path = join(dir, file);
  const xml = readFileSync(path, 'utf8').replace('</Sequence>', '<ui:InjectJsScript ExecutionWorld="Page" ScriptCode="PRIVATE"/></Sequence>');
  writeFileSync(path, xml);
  const { summary } = await prepareTest(root, p, { ...a, baseHash: snapshot(p).baseHash }, newDir(join(root, 'plan')), fresh());
  eq.ok(summary.targetDiagnostics.some(d => d.code === 'INJECT_JS_TARGET_MISSING' && d.line > 0));
  eq.doesNotMatch(JSON.stringify(summary), /PRIVATE/);
  const { ticket, sample } = await built(t);
  const result = assertOutputs(ticket, { ...sample(), exceptionType: 'UiPath.Core.UninitializedNodeException' }, Date.now() - 1000, Date.now()+50);
  eq.equal(result.code, 'ACTIVITY_FAILED');
  eq.equal(result.next, 'CHECK_UI_TARGET');
  eq.equal(result.verified, false);
});
