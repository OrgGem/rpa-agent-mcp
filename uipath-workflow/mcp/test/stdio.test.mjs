import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const source = fileURLToPath(new URL('../..', import.meta.url));
async function launch(t, web = 'web23', scopes) {
  const root = mkdtempSync(join(tmpdir(), 'SelectorProbe SDK '));
  for (const d of ['tools', 'lab', 'SelectorProbe', 'SelectorProbe24', 'SelectorProbeChrome23', 'mcp/baseline', 'mcp/server.mjs'])
    cpSync(join(source, d), join(root, d), { recursive: true });
  if (scopes) writeFileSync(join(root, 'mcp/scopes.json'), JSON.stringify(scopes));
  const client = new Client({ name: 'SelectorProbeAcceptance', version: '3.2.2' });
  t.after(async () => {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(root, 'mcp', 'server.mjs')],
      env: { ...process.env, SELECTORPROBE_PROFILE: web, LOCALAPPDATA: join(root, 'App Data') },
      cwd: tmpdir(),
    }),
  );
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    assert.deepEqual(r.structuredContent, JSON.parse(r.content[0].text));
    return r.structuredContent;
  };
  return { client, call, root, jobs: join(root, 'App Data', 'SelectorProbe', 'mcp-jobs') };
}
test('official SDK handshake and strict schemas on bundled server, without node_modules', async (t) => {
  const { client, call, root } = await launch(t);
  assert.equal((await client.listTools()).tools.length, 17);
  assert.equal((await call('project_inspect')).code, 'PROFILE_OK');
  for (const args of [
    { path: '../../' },
    { selector: '<webctrl />' },
    { command: 'echo' },
    { scope: '..' },
    { labMode: 'custom' },
  ])
    assert.equal((await call('uia_inspect', args)).code, 'INVALID_ARGUMENT');
  assert.equal((await call('uia_verify', { candidateId: 'a'.repeat(32) })).code, 'STALE_TARGET');
  assert.equal((await call('job_status', { jobId: '0'.repeat(32) })).code, 'UNKNOWN_JOB');
  if (process.platform !== 'win32') {
    const r = await call('project_check', { mode: 'Full' });
    assert.equal(r.code, 'BLOCKED');
    assert.equal(r.stage, 'windows_required');
    assert.equal((await call('job_status', { jobId: r.jobId })).code, 'BLOCKED');
  }
  const p = join(root, 'SelectorProbe', 'project.json');
  writeFileSync(p, readFileSync(p, 'utf8').replace('23.10.17', '21.10.0'));
  assert.equal((await call('project_inspect')).code, 'PROFILE_MISMATCH');
  assert.equal((await call('project_check', { mode: 'Build' })).code, 'PROFILE_MISMATCH');
});
test(
  'SDK → repair copy → real PowerShell static validation, stale guard and autoRepair',
  { skip: !process.env.SELECTORPROBE_PWSH && process.platform !== 'win32' && !process.env.RUN_PWSH },
  async (t) => {
    const { root, call, jobs } = await launch(t);
    const file = join(root, 'SelectorProbe', 'SelectorProbe.xaml');
    const good = readFileSync(file, 'utf8'),
      bad = good.replace('orders-panel', 'orders-typo');
    const old = await call('xaml_plan');
    writeFileSync(file, bad);
    assert.equal((await call('xaml_repair', { sourceHash: old.sourceHash })).code, 'STALE_FILE');
    const p = await call('xaml_plan');
    assert.equal(p.code, 'REPAIR_AVAILABLE');
    for (const r of [
      await call('xaml_repair', { sourceHash: p.sourceHash }),
      await call('project_check', { mode: 'Static' }),
    ]) {
      assert.equal(r.code, 'STATIC_OK');
      assert.equal(r.fullVerified, false);
      assert.equal(r.repair.code, 'REPAIRED_COPY');
      const dir = join(jobs, r.jobId);
      assert.match(readFileSync(join(dir, r.repair.diff), 'utf8'), /orders-typo/);
      assert.equal(readFileSync(join(dir, 'repair', 'SelectorProbe', 'SelectorProbe.xaml'), 'utf8'), good);
      assert.equal(readFileSync(file, 'utf8'), bad);
      assert.equal(
        JSON.parse(readFileSync(join(dir, 'runs', r.runId, 'verification.json'), 'utf8')).verdict,
        'STATIC_OK',
      );
      assert.deepEqual(await call('job_status', { jobId: r.jobId }), r);
    }
  },
);

test('SDK business session in standalone bundle. Generate, repair, plan and reject blind Robot runs', async (t) => {
  const { root, call, jobs } = await launch(t);
  cpSync(join(source, 'studio-work', 'ref-demo'), join(root, 'studio-work', 'ref-demo'), {
    recursive: true,
  });
  const spec = JSON.parse(readFileSync(join(source, 'examples', 'normalize.json'), 'utf8'));
  const { project, file } = spec;
  const opened = await call('workflow_open', { project });
  assert.equal(opened.graph.states.length, 4);
  assert.equal(opened.graph.states.flatMap((s) => s.transitions).length, 6);
  let baseHash = opened.baseHash,
    revision;
  for (const change of spec.changes) {
    const r = await call('workflow_write', { ...change, project, baseHash, revision });
    assert.equal(r.code, 'REVISION_CREATED');
    revision = r.revision;
    baseHash = r.baseHash;
  }
  const plan = await call('workflow_verify', {
    project,
    file,
    revision,
    baseHash,
    expected: spec.expected,
    inputs: spec.inputs,
  });
  assert.equal(plan.code, 'TEST_PLAN_READY');
  assert.equal(plan.robotEnabled, false);
  const harness = readFileSync(join(jobs, plan.jobId, plan.fixture), 'utf8');
  assert.match(harness, /InvokeWorkflowFile/);
  assert.match(harness, /mcpException/);
  assert.equal(
    (await call('workflow_run', { project, buildJob: plan.jobId, packageHash: 'A'.repeat(64) })).code,
    'UNKNOWN_BUILD',
  );
});

test('web24 selects its own pins, workflow inventory, package plan and immutable baseline', async (t) => {
  const { call, root } = await launch(t, 'web24');
  const report = await call('project_inspect');
  assert.equal(report.code, 'PROFILE_OK');
  assert.equal(report.required.profile, 'web24');
  assert.equal(report.required.studioVersion, '24.10.10.0');
  assert.deepEqual(report.required.dependencies, {
    'UiPath.System.Activities': '[24.10.7]',
    'UiPath.UIAutomation.Activities': '[24.10.12]',
  });
  assert.deepEqual((await call('workflow_inspect')).dependencies, report.required.dependencies);
  const plan = await call('studio_prepare');
  assert.equal(plan.code, 'PLAN_READY');
  assert.equal(plan.profile.release, '2024.10');
  assert.deepEqual(plan.expected, report.required.dependencies);
  assert.equal((await call('project_inspect', { webProfile: 'web23' })).code, 'INVALID_ARGUMENT');
  if (process.platform !== 'win32') {
    // A business build must check the current session's baseline only.
    cpSync(join(source, 'studio-work/ref-2024'), join(root, 'studio-work/ref-2024'), { recursive: true });
    rmSync(join(root, 'mcp/baseline/SelectorProbe'), { recursive: true });
    const spec = JSON.parse(readFileSync(join(source, 'examples/ref-order-2024.json'), 'utf8'));
    const { baseHash } = await call('workflow_open', { project: spec.project });
    const check = await call('workflow_verify', { ...spec, baseHash, mode: 'Plan' });
    assert.equal(check.code, 'TEST_PLAN_READY');
    const built = await call('workflow_verify', { ...spec, baseHash, mode: 'Build', planHash: check.planHash });
    assert.equal(built.stage, 'windows_required');
  }
  const old = join(root, 'SelectorProbe', 'project.json');
  const current = join(root, 'SelectorProbe24', 'project.json');
  const good = readFileSync(current);
  writeFileSync(current, readFileSync(old));
  assert.equal((await call('project_inspect')).code, 'PROFILE_MISMATCH');
  assert.equal((await call('project_check', { mode: 'Static' })).code, 'PROFILE_MISMATCH');
  writeFileSync(current, good);
  writeFileSync(join(root, 'mcp/baseline/SelectorProbe24/project.json'), readFileSync(old));
  assert.equal((await call('project_inspect')).code, 'INTEGRITY_FAILED');
});

test('web24 static validation repairs only the selected lab in an isolated copy', {
  skip: !process.env.SELECTORPROBE_PWSH && process.platform !== 'win32' && !process.env.RUN_PWSH,
}, async (t) => {
  const { call, root, jobs } = await launch(t, 'web24');
  const file = join(root, 'SelectorProbe24', 'SelectorProbe.xaml');
  const good = readFileSync(file, 'utf8');
  const bad = good.replace('orders-panel', 'orders-typo');
  writeFileSync(file, bad);
  const plan = await call('xaml_plan');
  assert.equal(plan.code, 'REPAIR_AVAILABLE');
  const r = await call('xaml_repair', { sourceHash: plan.sourceHash, mode: 'Static' });
  assert.equal(r.code, 'STATIC_OK');
  assert.equal(r.webProfile, 'web24');
  assert.equal(r.repair.project, 'repair/SelectorProbe24/project.json');
  assert.equal(readFileSync(join(jobs, r.jobId, 'repair/SelectorProbe24/SelectorProbe.xaml'), 'utf8'), good);
  assert.equal(readFileSync(file, 'utf8'), bad);
  assert.equal(r.fullVerified, false);
});

test('chrome23 requires dedicated scopes and preserves 23.10 dependencies', async t => {
  const shared = { title:'Orders', rootId:'orders', tags:['BUTTON'] };
  const scopes = [{...shared, name:'legacy'}, {...shared, name:'dedicated', browser:'Chrome'}];
  for (const profile of ['chrome23', 'web23', 'web24']) {
    const { call } = await launch(t, profile, scopes);
    const report = await call('project_inspect');
    assert.equal(report.code, 'PROFILE_OK');
    assert.deepEqual(report.scopes.map(x => x.name), ['lab', profile === 'chrome23' ? 'dedicated' : 'legacy']);
    if (profile === 'chrome23') {
      assert.equal(report.required.profile, 'chrome23');
      assert.equal(report.required.studioVersion, '23.10.15.0');
      assert.deepEqual(report.required.dependencies, {
        'UiPath.System.Activities':'[23.10.6]', 'UiPath.UIAutomation.Activities':'[23.10.17]',
      });
      assert.deepEqual((await call('workflow_inspect')).dependencies, report.required.dependencies);
      const plan = await call('studio_prepare');
      assert.equal(plan.profile.release, '2023.10');
      assert.deepEqual(plan.expected, report.required.dependencies);
    }
  }
});
