// Offline only. Never launch Studio, PowerShell, UiRobot, or a workflow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { selectedWebProfile } from '../dist/web.js';
import { Engine } from '../dist/engine.js';
import { audit } from '../dist/compatibility.js';
import { projects, studioPlan } from '../dist/studio.js';
import { snapshot, writeWorkflow } from '../dist/edit.js';
import { prepareTest } from '../dist/harness.js';
import { renderWorkflow } from '../dist/author.js';
import { fresh } from '../dist/files.js';
import {
  SYSTEM,
  AUTOMATION,
  EXCEL,
  MAIL,
  TEST,
  dependencyCheck,
  packageFor,
  profileOf,
  validTool,
  studioDir,
} from '../dist/profiles.js';

const home = fileURLToPath(new URL('../..', import.meta.url));
const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const manifest = (studioVersion, targetFramework = 'Windows') => ({
  studioVersion,
  targetFramework,
  expressionLanguage: 'VisualBasic',
});
const planArgs = { mode: 'Plan', packages: [] };
const fallback = 'no_matching_tool';
function folder(root, name) {
  const path = join(root, name);
  mkdirSync(path, { recursive: true });
  return path;
}
function temp(t) {
  const root = mkdtempSync(join(tmpdir(), 'MCP profile '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function sample(t, name) {
  const root = temp(t);
  // Only load the shipped fixture, never an operator's projects.json or other registered projects.
  cpSync(join(home, 'studio-work', name), join(root, 'studio-work', name), { recursive: true });
  const p = projects(root).get(name);
  return { root, p, m: join(p.dir, 'project.json'), engine: new Engine(root, undefined, join(root, 'jobs')) };
}
const cases = [
  ['ref-2021', '2021.10', 'Legacy', '21.10.6', '2.11.4', '.NETFramework4.6.1', '21.10.0'],
  ['ref-2022', '2022.10', 'Windows', '22.10.8', '2.16.4', 'net5.0-windows7.0', '22.10.2'],
  ['ref-2024', '2024.10', 'Windows', '24.10.7', '2.24.4', 'net6.0-windows7.0', '24.11.1'],
  ['ref-demo', '2023.10', 'Windows', '23.10.6', null, 'net6.0-windows7.0', '23.10.0'],
];
for (const [project, release, framework, system, excel, tfm, platform] of cases) {
  test(project + ' audits the State Machine and dependencies without granting Robot access', async (t) => {
    const { p, engine } = sample(t, project);
    const opened = await engine.call('workflow_open', { project });
    assert.equal(opened.graph.states.length, 4);
    assert.deepEqual(opened.graph.unresolved, []);
    const r = await engine.call('project_compatibility', { project, release });
    assert.equal(r.code, 'COMPATIBILITY_REPORT');
    assert.equal(r.baseHash, opened.baseHash);
    assert.equal(r.status, 'NO_STATIC_CONFLICT', JSON.stringify([r.errors, r.warnings]));
    assert.equal(r.profile.release, release);
    assert.equal(r.profile.targetFramework, framework);
    assert.equal(r.staticOnly, true);
    assert.equal(r.verified, false);
    assert.equal(r.restoreVerified, false);
    assert.equal(r.robotRun, false);
    assert.deepEqual(p.robotTargets, []);
    assert.equal(r.scanned, r.total);
    assert.equal(r.scanned, excel ? 3 : 2);
    const sys = r.packages.find((x) => x.id === SYSTEM);
    assert.equal(sys.approved, system);
    assert.equal(sys.tfm, tfm);
    assert.equal(sys.uiPathRequirements['UiPath.Platform'], platform);
    assert.ok(sys.activityNames.includes('InvokeWorkflowFile'));
    const xls = r.packages.find((x) => x.id === EXCEL);
    if (excel) {
      assert.equal(xls.approved, excel);
      assert.equal(xls.declared, '[' + excel + ']');
      assert.equal(xls.tfm, tfm);
      assert.ok(
        xls.examples.some(
          (e) => e.file === 'Framework/InitAllSettings.xaml' && e.classes.includes('ReadRange'),
        ),
      );
    } else assert.equal(xls, undefined);
    assert.deepEqual(studioPlan(p, planArgs).plan.changes, []);
    const other = release === '2022.10' ? '2021.10' : '2022.10';
    assert.equal(
      (await engine.call('project_compatibility', { project, release: other })).code,
      'PROFILE_MISMATCH',
    );
    assert.equal(snapshot(p).baseHash, opened.baseHash);
  });
  if (excel)
    test(project + ' plans a typed workbook check on a copy and detects workbook drift', async (t) => {
      const { root, p, m } = sample(t, project);
      const spec = json(join(home, 'examples', 'ref-config-' + release.slice(0, 4) + '.json'));
      assert.equal(spec.project, project);
      assert.deepEqual(spec.expected, { out_QueueName: 'Orders_QA', out_MaxRetries: 1 });
      const args = { ...spec, mode: 'Plan', baseHash: snapshot(p).baseHash };
      const job = folder(root, 'test');
      const { summary } = await prepareTest(root, p, args, job, fresh());
      assert.equal(summary.code, 'TEST_PLAN_READY');
      assert.equal(summary.robotEnabled, false);
      const copy = join(job, 'fixture', 'src');
      const book = 'Data/Config.xlsx';
      assert.deepEqual(readFileSync(join(copy, book)), readFileSync(join(p.dir, book)));
      assert.equal(json(join(copy, 'project.json')).main, json(m).main);
      assert.deepEqual(json(join(copy, 'project.json')).dependencies, json(m).dependencies);
      const code = read(join(copy, 'McpVerify.xaml'));
      assert.ok(code.includes('Framework\\InitAllSettings.xaml'));
      assert.match(code, /x:Key="out_MaxRetries"/);
      assert.match(code, /x:Key="out_QueueName"/);
      assert.doesNotMatch(code, /Orders_QA/);
      assert.equal(existsSync(join(p.dir, 'McpVerify.xaml')), false);
      writeFileSync(join(p.dir, book), 'changed in temporary project');
      await assert.rejects(prepareTest(root, p, args, folder(root, 'stale'), fresh()), {
        code: 'STALE_FILE',
      });
    });
}

test('2021 Windows enforces the .NET 6 boundary on source and tools, Legacy can use earlier patches', () => {
  const legacy = profileOf(manifest('21.10.5.0', 'Legacy'));
  const win = profileOf(manifest('2021.10.6'));
  assert.equal(profileOf(manifest('21.10.5.0')), undefined);
  assert.equal(win.minPatch, 6);
  assert.ok(validTool(legacy, '2021.10.5'));
  assert.equal(validTool(win, '2021.10.5'), false);
  assert.ok(validTool(win, '2021.10.6.0'));
  assert.ok(validTool(win, '2021.10.10'));
  for (const v of ['2022.10.18', '2021.4.6', 'unknown', '2021.10.6-rc', null])
    assert.equal(validTool(win, v), false);
  for (const v of ['20.10.1', '21.4.1', '2022.4.1', '22.10', '2025.10.1', '24.10.1-preview', '2024.4.1', '2022.10.1-preview']) {
    assert.equal(profileOf(manifest(v)), undefined);
  }
  assert.equal(profileOf(manifest('23.10.15', 'Legacy')), undefined);
  assert.equal(profileOf(manifest('24.10.10', 'Legacy')), undefined);
  assert.equal(profileOf(manifest('24.10.10', 'Portable')), undefined);
  const win24 = profileOf(manifest('2024.10.1'));
  assert.equal(win24.release, '2024.10');
  assert.ok(validTool(win24, '2024.10.10'));
  for (const v of ['2023.10.10', '2024.4.0', '2024.10.10-preview', '2025.10.1'])
    assert.equal(validTool(win24, v), false);
  assert.equal(profileOf(manifest('22.10.18', 'Portable')), undefined);
  assert.equal(profileOf({ ...manifest('21.10.10'), expressionLanguage: 'CSharp' }), undefined);
});
test('2021 Windows unsupported source is rejected before authoring or planning', (t) => {
  const { p, m } = sample(t, 'ref-2021');
  writeFileSync(m, JSON.stringify({ ...json(m), ...manifest('21.10.5.0') }));
  assert.equal(audit(p).reason, 'WINDOWS_REQUIRES_2021_10_6');
  assert.throws(() => snapshot(p), { code: 'PROFILE_MISMATCH' });
  assert.throws(() => studioPlan(p, planArgs), { code: 'PROFILE_MISMATCH' });
});
test('per-release Studio directory takes precedence and rejects unsafe overrides', (t) => {
  const root = temp(t);
  const keys = ['UIPATH_STUDIO_DIR_2021_10', 'UIPATH_STUDIO_DIR_2022_10', 'SELECTORPROBE_STUDIO_DIR'];
  const prev = keys.map((k) => process.env[k]);
  t.after(() =>
    keys.forEach((k, i) => {
      if (prev[i] === undefined) delete process.env[k];
      else process.env[k] = prev[i];
    }),
  );
  process.env[keys[0]] = join(root, 'Studio 21');
  delete process.env[keys[1]];
  process.env[keys[2]] = join(root, 'fallback');
  const win = profileOf(manifest('21.10.6'));
  assert.equal(studioDir(win), join(root, 'Studio 21'));
  assert.equal(studioDir(profileOf(manifest('22.10.18', 'Legacy'))), join(root, 'fallback'));
  for (const dir of ['relative', join(root, 'malformed"dir'), join(root, 'newline\n')]) {
    process.env[keys[0]] = dir;
    assert.throws(() => studioDir(win), { code: 'BLOCKED' });
  }
});

const recipe = {
  name: 'NormalizeOrder',
  arguments: [
    { name: 'in_Code', type: 'String', direction: 'In' },
    { name: 'out_Code', type: 'String', direction: 'Out' },
  ],
  steps: [{ kind: 'Assign', id: 'trim', to: 'out_Code', value: 'in_Code.Trim()' }],
};
for (const [version, framework, system] of [
  ['21.10.4.0', 'Legacy', '21.10.6'],
  ['21.10.6.0', 'Windows', '21.10.6'],
  ['2022.10.18', 'Legacy', '22.10.8'],
  ['22.10.18.0', 'Windows', '22.10.8'],
  ['23.10.15.0', 'Windows', '23.10.6'],
  ['24.10.10.0', 'Windows', '24.10.7'],
]) {
  test(
    version + ' ' + framework + ' generates, edits and plans one child using the correct CLR references',
    async (t) => {
      const root = temp(t);
      const dir = folder(root, 'orders');
      const p = { name: 'orders', dir, approved: { [SYSTEM]: system } };
      const meta = {
        name: 'Orders',
        main: 'Main.xaml',
        ...manifest(version, framework),
        designOptions: { outputType: 'Process' },
        dependencies: { [SYSTEM]: '[' + system + ']' },
      };
      writeFileSync(join(dir, 'project.json'), JSON.stringify(meta));
      const profile = profileOf(meta);
      writeFileSync(
        join(dir, 'Main.xaml'),
        renderWorkflow({ name: 'Main', steps: [{ kind: 'WriteLine', id: 'init', text: '"Init"' }] }, profile),
      );
      const baseHash = snapshot(p).baseHash;
      const file = 'Logic/Normalize.xaml';
      const generated = folder(root, 'generated');
      const args = { project: p.name, baseHash, file, recipe, fallback };
      const r = writeWorkflow(p, args, generated, fresh());
      assert.equal(r.code, 'REVISION_CREATED');
      const first = { ...p, dir: join(generated, 'src') };
      const edited = folder(root, 'edited');
      const edits = [{ find: 'in_Code.Trim()', replace: 'in_Code.Trim().ToUpperInvariant()' }];
      const r2 = writeWorkflow(
        first,
        { project: p.name, baseHash: r.baseHash, file, edits, fallback },
        edited,
        fresh(),
      );
      const second = { ...p, dir: join(edited, 'src') };
      const job = folder(root, 'plan');
      const { summary } = await prepareTest(
        root,
        second,
        {
          project: p.name,
          mode: 'Plan',
          baseHash: r2.baseHash,
          file,
          inputs: { in_Code: ' xyz ' },
          expected: { out_Code: 'XYZ' },
        },
        job,
        fresh(),
      );
      assert.equal(summary.code, 'TEST_PLAN_READY');
      assert.deepEqual(summary.profile, profile);
      assert.equal(summary.robotRun, false);
      const child = read(join(second.dir, file));
      const harness = read(join(job, summary.fixture));
      assert.match(child, /ToUpperInvariant/);
      assert.doesNotMatch(read(join(first.dir, file)), /ToUpperInvariant/);
      assert.equal(snapshot(p).baseHash, baseHash);
      assert.equal(existsSync(join(p.dir, file)), false);
      const parent = renderWorkflow(
        {
          name: 'Caller',
          arguments: recipe.arguments,
          steps: [
            {
              id: 'invoke',
              kind: 'InvokeWorkflowFile',
              file,
              arguments: recipe.arguments.map((a) => ({ ...a, value: a.name })),
            },
          ],
        },
        profile,
      );
      const data = renderWorkflow(
        {
          ...recipe,
          arguments: [...recipe.arguments, { name: 'in_Table', type: 'DataTable', direction: 'In' }],
        },
        profile,
      );
      for (const source of [child, parent, data, harness]) {
        if (framework === 'Legacy') {
          assert.match(source, /assembly=mscorlib/);
          assert.match(source, /<sco:Collection /);
          assert.match(source, /mva:VisualBasic.Settings=/);
          assert.doesNotMatch(source, /System.Private.CoreLib|System.Data.Common/);
        } else {
          assert.match(source, /assembly=System.Private.CoreLib/);
          assert.match(source, /<scg:List /);
          assert.doesNotMatch(source, /assembly=mscorlib/);
        }
      }
      assert.match(data, framework === 'Legacy' ? /assembly=System.Data"/ : /assembly=System.Data.Common"/);
      for (const source of [parent, harness]) {
        assert.equal((source.match(/<ui:InvokeWorkflowFile /g) ?? []).length, 1);
        if (profile.release !== '2023.10') assert.doesNotMatch(source, / LogEntry=| LogExit=/);
      }
    },
  );
}

test('REFramework activities map to package IDs by verified type or namespace', () => {
  const schema = 'http://schemas.uipath.com/workflow/activities';
  for (const [activity, pkg] of [
    ['ReadRange', EXCEL],
    ['ExcelApplicationScope', EXCEL],
    ['GetQueueItem', SYSTEM],
    ['SetTransactionStatus', SYSTEM],
    ['GetRobotAsset', SYSTEM],
    ['TakeScreenshot', AUTOMATION],
    ['SendSMTPMailMessage', MAIL],
    ['VerifyExpression', TEST],
  ])
    assert.equal(packageFor(schema, activity), pkg);
  assert.equal(
    packageFor('clr-namespace:UiPath.Excel.Activities;assembly=UiPath.Excel.Activities', 'WorkbookFoo'),
    EXCEL,
  );
  assert.equal(packageFor(schema, 'UnresolvedCustomAction'), undefined);
});
test('minimum and exact NuGet constraints apply to direct pins without injecting transitive packages', () => {
  const profile = profileOf(manifest('22.10.18'));
  const declared = { [SYSTEM]: '[22.10.8]', [AUTOMATION]: '[22.10.11]', [EXCEL]: '[2.16.4]' };
  const base = dependencyCheck(profile, declared);
  assert.deepEqual(base.conflicts, []);
  const ui = base.groups.find((g) => g.id === AUTOMATION);
  assert.equal(ui.tfm, 'net6.0-windows7.0');
  assert.equal(ui.requires.UiPath, '[22.10.136.43035]');
  assert.equal(base.groups.find((g) => g.id === EXCEL).requires['DocumentFormat.OpenXml'], '2.12.1');
  assert.deepEqual(Object.keys(declared), [SYSTEM, AUTOMATION, EXCEL]);
  const { conflicts } = dependencyCheck(profile, {
    ...declared,
    UiPath: '[22.10.136.43036]',
    'UiPath.Platform': '[22.10.1]',
  });
  assert.ok(conflicts.includes('DIRECT_PIN_CONFLICT:' + AUTOMATION + '>UiPath'));
  assert.ok(conflicts.includes('DIRECT_PIN_CONFLICT:' + SYSTEM + '>UiPath.Platform'));
  assert.deepEqual(
    dependencyCheck(profile, { ...declared, UiPath: ui.requires.UiPath, 'UiPath.Platform': '[22.10.2]' })
      .conflicts,
    [],
  );
  const legacy = dependencyCheck(profileOf(manifest('22.10.18', 'Legacy')), declared);
  assert.equal(legacy.groups.find((g) => g.id === EXCEL).requires['DocumentFormat.OpenXml'], '2.7.2');
});
test('a version newer than the selected Studio line blocks planning even with direct approval', (t) => {
  const { p, m } = sample(t, 'ref-2021');
  const meta = json(m);
  p.approved[AUTOMATION] = '22.10.11';
  meta.dependencies[AUTOMATION] = '[22.10.11]';
  writeFileSync(m, JSON.stringify(meta));
  const report = audit(p);
  assert.equal(report.status, 'BLOCKED');
  assert.ok(report.errors.includes('FUTURE_ACTIVITY_LINE:' + AUTOMATION));
  assert.throws(() => studioPlan(p, planArgs), { code: 'DEPENDENCY_CONFLICT' });
});
test('read-only audit detects omitted Excel from an unlinked workflow and preserves local policy', (t) => {
  const { p, m } = sample(t, 'ref-2022');
  const meta = json(m);
  cpSync(
    join(p.dir, 'Framework', 'InitAllSettings.xaml'),
    join(folder(p.dir, 'Tests'), 'UnlinkedCheck.xaml'),
  );
  delete meta.dependencies[EXCEL];
  writeFileSync(m, JSON.stringify(meta));
  const before = snapshot(p).baseHash;
  const report = audit(p);
  assert.notEqual(report.status, 'NO_STATIC_CONFLICT');
  assert.ok(report.warnings.includes('CHECK_PACKAGE_REFERENCE:' + EXCEL));
  const excel = report.packages.find((x) => x.id === EXCEL);
  assert.equal(excel.declared, null);
  assert.equal(excel.filesUsing, 2);
  assert.ok(excel.examples.some((e) => e.file === 'Tests/UnlinkedCheck.xaml'));
  assert.ok(excel.activityNames.includes('ReadRange'));
  assert.deepEqual(studioPlan(p, { ...planArgs, packages: [EXCEL] }).plan.changes, [
    { id: EXCEL, version: '2.16.4' },
  ]);
  assert.equal(snapshot(p).baseHash, before);
  delete p.approved[EXCEL];
  assert.throws(() => studioPlan(p, { ...planArgs, packages: [EXCEL] }), { code: 'PACKAGE_DENIED' });
});
test('approval drift changes the plan hash and invalidates a previous verification before build', async (t) => {
  const { root, p } = sample(t, 'ref-2021');
  const args = {
    ...json(join(home, 'examples', 'ref-config-2021.json')),
    baseHash: snapshot(p).baseHash,
    mode: 'Plan',
  };
  const original = studioPlan(p, planArgs).plan;
  const { summary } = await prepareTest(root, p, args, folder(root, 'first'), fresh());
  const changed = { ...p, approved: { ...p.approved, [AUTOMATION]: '21.10.8' } };
  assert.notEqual(studioPlan(changed, planArgs).plan.planHash, original.planHash);
  let called = false;
  const noBuild = async () => {
    called = true;
    throw Error('unexpected build');
  };
  await assert.rejects(
    prepareTest(
      root,
      changed,
      { ...args, mode: 'Build', planHash: summary.planHash },
      folder(root, 'stale'),
      fresh(),
      undefined,
      noBuild,
    ),
    { code: 'STALE_PLAN' },
  );
  assert.equal(called, false);
  changed.approved[EXCEL] = '2.11.3';
  assert.ok(audit(changed).errors.includes('VERSION_MISMATCH:' + EXCEL));
  assert.throws(() => studioPlan(changed, planArgs), { code: 'VERSION_MISMATCH' });
});
test('unknown package metadata and unapproved packages remain visibly distinct', (t) => {
  const { p, m } = sample(t, 'ref-2022');
  const meta = json(m);
  meta.dependencies['Example.Organization.Activities'] = '[1.2.3]';
  writeFileSync(m, JSON.stringify(meta));
  const denied = audit(p);
  assert.ok(denied.errors.includes('PACKAGE_DENIED:Example.Organization.Activities'));
  p.approved['Example.Organization.Activities'] = '1.2.3';
  const approved = audit(p);
  assert.equal(approved.status, 'REVIEW');
  assert.ok(approved.warnings.includes('RESTORE_REQUIRED_FOR_UNKNOWN_METADATA'));
  assert.deepEqual(approved.missingMetadata, ['Example.Organization.Activities']);
  assert.equal(approved.restoreVerified, false);
});

test('web lab profile rejects unknown values instead of selecting the wrong baseline', () => {
  for (const profile of ['web23', 'web24', 'chrome23']) assert.equal(selectedWebProfile(profile), profile);
  for (const profile of ['', 'web24 ', 'WEB24', '2024.10', 'web25', '../web23'])
    assert.throws(() => selectedWebProfile(profile), /SELECTORPROBE_PROFILE/);
});

test('2024 NuGet metadata distinguishes 24.10.1 community pins and the 24.10.10 installer', () => {
  const win = profileOf(manifest('24.10.10.0'));
  const pins = { [SYSTEM]: '[24.10.7]', [EXCEL]: '[2.24.4]', [AUTOMATION]: '[24.10.12]',
    [TEST]: '[24.10.4]', [MAIL]: '[1.24.2]' };
  const base = dependencyCheck(win, pins);
  assert.deepEqual(base.unknown, []);
  assert.deepEqual(base.conflicts, []);
  assert.equal(base.groups.length, 5);
  assert.equal(base.groups.find(g => g.id === AUTOMATION).requires[AUTOMATION + '.Runtime'], '[24.10.12]');
  const conflict = dependencyCheck(win, { ...pins, [AUTOMATION + '.Runtime']: '[24.10.3]' });
  assert.ok(conflict.conflicts.includes('DIRECT_PIN_CONFLICT:' + AUTOMATION + '>' + AUTOMATION + '.Runtime'));
  const earlier = dependencyCheck(profileOf(manifest('24.10.1.0')), {
    [SYSTEM]: '[24.10.4]', [EXCEL]: '[2.23.5]', [AUTOMATION]: '[24.10.3]', [TEST]: '[24.10.1]',
  });
  assert.deepEqual(earlier.unknown, []);
  assert.deepEqual(earlier.conflicts, []);
  assert.ok(dependencyCheck(profileOf(manifest('23.10.15')), pins).conflicts.includes('FUTURE_ACTIVITY_LINE:' + SYSTEM));
});
