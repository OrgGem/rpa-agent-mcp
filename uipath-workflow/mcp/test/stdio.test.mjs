import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const source = fileURLToPath(new URL('../..', import.meta.url));
async function launch(t) {
  const root = mkdtempSync(join(tmpdir(), 'SelectorProbe SDK '));
  for (const d of ['tools', 'lab', 'SelectorProbe', 'mcp/baseline', 'mcp/server.mjs'])
    cpSync(join(source, d), join(root, d), { recursive: true });
  const client = new Client({ name: 'SelectorProbeAcceptance', version: '3.1.0' });
  t.after(async () => {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(root, 'mcp', 'server.mjs')],
      env: { ...process.env, LOCALAPPDATA: join(root, 'App Data') },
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
