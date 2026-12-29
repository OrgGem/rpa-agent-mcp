import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { Engine } from '../dist/engine.js';
const source = fileURLToPath(new URL('../..', import.meta.url));
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'Studio project '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'studio-work', 'orders-qa');
  for (const d of ['mcp/baseline', 'tools', 'lab', 'SelectorProbe'])
    cpSync(join(source, d), join(root, d), { recursive: true });
  cpSync(join(root, 'SelectorProbe'), dir, { recursive: true });
  const manifest = join(dir, 'project.json');
  const data = JSON.parse(readFileSync(manifest, 'utf8'));
  delete data.dependencies['UiPath.System.Activities'];
  writeFileSync(manifest, JSON.stringify(data));
  writeFileSync(
    join(root, 'mcp', 'projects.json'),
    JSON.stringify([
      {
        name: 'orders-qa',
        approved: {
          'UiPath.UIAutomation.Activities': '23.10.17',
          'UiPath.System.Activities': '23.10.6',
        },
      },
    ]),
  );
  return { engine: new Engine(root, undefined, join(root, 'jobs')), dir, manifest };
}
const args = { project: 'orders-qa', packages: ['UiPath.System.Activities'] };
test('inspect registered project, detect dependency gap, plan strict reference without installing', async (t) => {
  const { engine: e, manifest } = setup(t);
  const r = await e.call('workflow_inspect', { project: args.project, file: 'RunSuite.xaml' });
  assert.equal(r.code, 'WORKFLOW_OK');
  assert.ok(r.diagnostics.some((d) => d.code === 'CHECK_PACKAGE_REFERENCE'));
  const p = await e.call('studio_prepare', args);
  assert.equal(p.code, 'PLAN_READY');
  assert.equal(p.robotRun, false);
  assert.deepEqual(p.changes, [{ id: 'UiPath.System.Activities', version: '23.10.6' }]);
  assert.equal(p.expected['UiPath.System.Activities'], '[23.10.6]');
  assert.ok(!readFileSync(manifest, 'utf8').includes('UiPath.System.Activities'));
  assert.equal(
    (await e.call('workflow_inspect', { project: args.project, preparedJob: p.jobId })).code,
    'UNKNOWN_JOB',
  );
  if (process.platform !== 'win32')
    assert.equal(
      (await e.call('studio_prepare', { ...args, mode: 'Build', planHash: p.planHash })).code,
      'BLOCKED',
    );
});
test('deny package substitution, unregistered project, traversal and stale plan', async (t) => {
  const { engine: e, dir } = setup(t);
  assert.equal((await e.call('workflow_inspect', { project: 'unknown' })).code, 'PROJECT_DENIED');
  for (const file of [
    '../Main.xaml',
    'dir/../secret.xaml',
    'C:/secret.xaml',
    '/secret.xaml',
    '..\\secret.xaml',
  ])
    assert.equal((await e.call('workflow_inspect', { file })).code, 'INVALID_ARGUMENT');
  assert.equal(
    (await e.call('studio_prepare', { ...args, packages: ['Custom.Unapproved'] })).code,
    'PACKAGE_DENIED',
  );
  assert.equal((await e.call('studio_prepare', { ...args, mode: 'Analyze' })).code, 'STALE_PLAN');
  const p = await e.call('studio_prepare', args);
  mkdirSync(join(dir, '.settings'));
  writeFileSync(join(dir, '.settings', 'Settings.json'), '{}');
  assert.equal(
    (await e.call('studio_prepare', { ...args, mode: 'Build', planHash: p.planHash })).code,
    'STALE_PLAN',
  );
  writeFileSync(join(dir, 'NuGet.Config'), 'sensitive');
  assert.equal((await e.call('studio_prepare', args)).code, 'UNSAFE_PATH');
});
test('built-in example cannot be upgraded or changed via studio_prepare', async (t) => {
  const { engine: e } = setup(t);
  const p = await e.call('studio_prepare', {});
  assert.equal(p.code, 'PLAN_READY');
  assert.equal(p.changes.length, 0);
  assert.equal(
    (await e.call('studio_prepare', { packages: ['UiPath.Excel.Activities'] })).code,
    'PACKAGE_DENIED',
  );
  assert.equal(
    (await e.call('studio_prepare', { packages: ['UiPath.System.Activities|25.4.0|lowest'] })).code,
    'INVALID_ARGUMENT',
  );
});
