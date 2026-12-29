import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { projects } from '../dist/studio.js';
import { snapshot, writeWorkflow } from '../dist/edit.js';
import { extractActivity, prepareActivity, composeXml } from '../dist/schema.js';
import { Engine } from '../dist/engine.js';
const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const full = 'UiPath.Core.Activities.LogMessage';
const uri = 'http://schemas.uipath.com/workflow/activities';
const xml = '<ui:LogMessage xmlns:ui="' + uri + '" Message="[Nothing]" Level="Info"/>';
const legacy = {
  TypeFullName: full,
  ClassName: 'LogMessage',
  XmlnsDeclaration: 'xmlns:ui="' + uri + '"',
  XamlSnippet: '<ui:LogMessage Level="Info"/>',
  Arguments: [{ Name: 'Message', Direction: 'In', Type: 'String' }],
};
function job(t) {
  const dir = mkdtempSync(join(tmpdir(), 'UiPath schema '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
for (const year of ['2021', '2022', '2024']) {
  test(
    year + ' official command contract on a staged copy, isolated snippet composition and stale guard',
    async (t) => {
      const project = 'ref-' + year,
        p = projects(root).get(project);
      const { baseHash } = snapshot(p),
        a = { className: full, project, baseHash, mode: 'Plan' };
      const plan = await prepareActivity(p, a, job(t));
      assert.equal(plan.summary.code, 'SCHEMA_PLAN_READY');
      const req = { ...a, mode: 'Fetch', planHash: plan.summary.planHash };
      const fake = async (args, dir) => {
        assert.notEqual(dir, p.dir);
        assert.equal(
          readFileSync(join(dir, 'project.json'), 'utf8'),
          readFileSync(join(p.dir, 'project.json'), 'utf8'),
        );
        if (year === '2021') {
          assert.deepEqual(args, [
            'rpa-legacy',
            'find-activities',
            dir,
            '--query',
            'LogMessage',
            '--exact',
            '--output',
            'json',
          ]);
          return JSON.stringify({ data: { Activities: [legacy] } });
        }
        assert.deepEqual(args, [
          'rpa',
          'activities',
          'get-default-xaml',
          '--activity-class-name',
          full,
          '--project-dir',
          dir,
          '--output',
          'json',
        ]);
        return JSON.stringify({ content: [{ type: 'text', text: xml }] });
      };
      const r = await prepareActivity(p, req, job(t), null, fake);
      assert.equal(r.summary.code, 'CLI_SNIPPET_READY');
      const compose = {
        template: 'Process.xaml',
        idRef: 'Sequence_1',
        activityJob: '1'.repeat(32),
        properties: { Message: '["A & B"]' },
      };
      const target = { compose, project, file: 'Tests/LogOrder.xaml', baseHash };
      const dest = job(t);
      const written = writeWorkflow(p, target, dest, '2'.repeat(32), r.candidate);
      assert.equal(written.inspection.code, 'WORKFLOW_OK');
      assert.equal(written.inspection.activities['ui:LogMessage'], 1);
      const out = readFileSync(join(dest, 'src', target.file), 'utf8');
      assert.match(out, /x:Class="LogOrder"/);
      assert.match(out, /A &amp; B/);
      assert.equal(snapshot(p).baseHash, baseHash);
      assert.throws(() => writeWorkflow(p, target, job(t), 'id', { ...r.candidate, project: 'other' }), {
        code: 'STALE_SCHEMA',
      });
      assert.throws(
        () =>
          writeWorkflow(
            p,
            { ...target, compose: { ...compose, properties: { Guess: 'x' } } },
            job(t),
            'id',
            r.candidate,
          ),
        { code: 'UNKNOWN_ACTIVITY_PROPERTY' },
      );
      await assert.rejects(prepareActivity(p, { ...req, planHash: 'a'.repeat(64) }, job(t), null, fake), {
        code: 'STALE_PLAN',
      });
      await assert.rejects(
        prepareActivity(p, req, job(t), null, async (_, dir) => {
          const f = join(dir, 'project.json');
          writeFileSync(f, readFileSync(f, 'utf8') + ' ');
          return xml;
        }),
        { code: 'STALE_FILE' },
      );
    },
  );
  test(year + ' typed template path and protocol first, no command execution', async (t) => {
    const spec = JSON.parse(readFileSync(join(root, 'examples', 'ref-template-' + year + '.json'), 'utf8'));
    const engine = new Engine(root, undefined, job(t)),
      project = spec.project;
    const { baseHash } = await engine.call('workflow_open', { project });
    const plan = await engine.call('activity_schema', { project, baseHash, className: full });
    assert.equal(plan.code, 'SCHEMA_PLAN_READY');
    const r = await engine.call('workflow_write', { ...spec.changes[0], project, baseHash });
    assert.equal(r.code, 'REVISION_CREATED');
    assert.equal(r.inspection.activityPackages['UiPath.Excel.Activities'][0], 'ReadRange');
    const audit = await engine.call('project_compatibility', { project, revision: r.revision });
    assert.equal(audit.scanned, 4);
    assert.equal(audit.status, 'NO_STATIC_CONFLICT');
    assert.equal(
      (await engine.call('workflow_write', { project, baseHash, file: 'X.xaml', xaml: xml })).code,
      'TOOL_FIRST',
    );
    assert.equal(
      (
        await engine.call('workflow_write', {
          project,
          baseHash,
          file: 'Process.xaml',
          edits: [{ find: 'x', replace: 'y' }],
        })
      ).code,
      'TOOL_FIRST',
    );
    assert.equal(
      (
        await engine.call('workflow_write', {
          project,
          baseHash,
          file: 'Process.xaml',
          compose: { idRef: 'Sequence_1', activityJob: '0'.repeat(32) },
        })
      ).code,
      'UNKNOWN_SCHEMA_JOB',
    );
  });
}
test('reject ambiguous matches, legacy name mismatch, malformed, unknown namespace or untrusted XML', () => {
  for (const [body, old] of [
    [JSON.stringify([legacy, legacy]), true],
    [JSON.stringify([{ ...legacy, TypeFullName: 'Other.LogMessage' }]), true],
    [JSON.stringify([{ ...legacy, XmlnsDeclaration: 'bad="value"' }]), true],
    [JSON.stringify({ success: false, data: xml }), false],
    ['<ui:Wrong xmlns:ui="' + uri + '"/>', false],
    ['<LogMessage/>', false],
    ['<!DOCTYPE x><LogMessage/>', false],
    [xml + xml, false],
  ])
    assert.throws(() => extractActivity(body, full, old));
});
test('Invoke Code is bound only to an existing Code attribute in a saved scope', () => {
  const x =
    '<Activity xmlns="http://schemas.microsoft.com/netfx/2009/xaml/activities" xmlns:ui="' +
    uri +
    '" xmlns:sap2010="http://schemas.microsoft.com/netfx/2010/xaml/activities/presentation"><Sequence><ui:InvokeCode Code="" sap2010:WorkflowViewState.IdRef="InvokeCode_1" Language="VBNet"/></Sequence></Activity>';
  const out = composeXml(x, { idRef: 'InvokeCode_1', properties: { Code: 'value = "A & B"' } });
  assert.match(out, /Code="value = &quot;A &amp; B&quot;"/);
  assert.match(out, /Language="VBNet"/);
  assert.throws(() => composeXml(x, { idRef: 'InvokeCode_1', properties: { Foo: 'X' } }), {
    code: 'UNKNOWN_ACTIVITY_PROPERTY',
  });
});
