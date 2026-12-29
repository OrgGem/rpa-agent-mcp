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

const idRef = 'Inject_1';
const bind = { idRef, targetElement: 'webNode' };
const slot = 'sap:WorkflowViewState.IdRef="Inject_1" ExecutionWorld="Page"';
const declaration =
  '<Sequence.Variables><Variable x:TypeArguments="u:UiElement" Name="webNode"/></Sequence.Variables>';
const classic = `<u:InjectJsScript ${slot}><u:InjectJsScript.Target><u:Target Element="{x:Null}" Selector="{x:Null}" TimeoutMS="900"/></u:InjectJsScript.Target></u:InjectJsScript>`;
function jsWorkflow(action, variables = declaration, members = '') {
  return `<Activity x:Class="Main" xmlns="http://schemas.microsoft.com/netfx/2009/xaml/activities"
      xmlns:u="${uri}" xmlns:n="${uri}/uix" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
      xmlns:sap="http://schemas.microsoft.com/netfx/2010/xaml/activities/presentation">
      ${members}<Sequence sap:WorkflowViewState.IdRef="Seq_1">${variables}${action}</Sequence></Activity>`;
}

const bodySelector = "&lt;webctrl tag='BODY' /&gt;";
const injectBody = classic.replace('Selector="{x:Null}"', `Selector="${bodySelector}"`);
const findBody = `<u:WaitUiElementAppear FoundElement="[webNode]" ContinueOnError="False">
  <u:WaitUiElementAppear.Target><u:Target Element="{x:Null}" Selector="[&quot;${bodySelector}&quot;]"/>
  </u:WaitUiElementAppear.Target></u:WaitUiElementAppear>`;
const chromeDo = (actions) => `<u:OpenBrowser BrowserType="Chrome"><u:OpenBrowser.Body>
  <ActivityAction x:TypeArguments="x:Object"><Sequence>${actions}</Sequence></ActivityAction>
</u:OpenBrowser.Body></u:OpenBrowser>`;
const replaceBody = { ...bind, replaceBodySelector: true };

async function privateBinding(t, original, operation, studioVersion, activities) {
  const base = job(t);
  const project = 'orders';
  const dir = join(base, 'studio-work', project);
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(base, 'mcp'));
  const approved = { 'UiPath.UIAutomation.Activities': activities };
  writeFileSync(join(base, 'mcp/projects.json'), JSON.stringify([{ name: project, approved }]));
  writeFileSync(join(dir, 'Main.xaml'), original);
  writeFileSync(
    join(dir, 'project.json'),
    JSON.stringify({
      name: 'Orders',
      main: 'Main.xaml',
      expressionLanguage: 'VisualBasic',
      targetFramework: 'Windows',
      studioVersion,
      dependencies: { 'UiPath.UIAutomation.Activities': '[' + activities + ']' },
      designOptions: { outputType: 'Process' },
    }),
  );
  const out = job(t);
  const engine = new Engine(base, undefined, out);
  const { baseHash } = await engine.call('workflow_open', { project });
  const req = { project, file: 'Main.xaml', baseHash };
  const bad = await engine.call('workflow_write', { ...req, compose: { idRef, targetElement: '[webNode]' } });
  assert.equal(bad.code, 'INVALID_ARGUMENT');
  const r = await engine.call('workflow_write', { ...req, compose: operation });
  assert.equal(r.code, 'REVISION_CREATED');
  assert.equal(r.verified, false);
  assert.ok(r.inspection.browser.warnings.includes('INJECT_JS_ELEMENT_REQUIRES_RUNTIME'));
  const revised = readFileSync(join(out, r.revision, 'src/Main.xaml'), 'utf8');
  assert.match(revised, /ExecutionWorld="Page"/);
  assert.equal(readFileSync(join(dir, 'Main.xaml'), 'utf8'), original);
  assert.equal((await engine.call('workflow_open', { project })).baseHash, baseHash);
  return revised;
}

test('bind the existing Classic Inject JS target on a private revision only', async (t) => {
  const revised = await privateBinding(t, jsWorkflow(classic), bind, '24.10.10.0', '24.10.12');
  assert.match(revised, /<u:Target Element="\[webNode\]" Selector="\{x:Null\}" TimeoutMS="900"/);
});

test('Chrome 23 BODY replacement is opt-in, scoped to Inject and leaves Find unchanged', async (t) => {
  const original = jsWorkflow(chromeDo(findBody + injectBody));
  assert.throws(() => composeXml(original, bind), { code: 'TARGET_TEMPLATE_REQUIRED' });
  const revised = await privateBinding(t, original, replaceBody, '23.10.15.0', '23.10.17');
  assert.match(revised, /<u:Target Element="\[webNode\]" TimeoutMS="900"\/>/);
  assert.ok(revised.includes(findBody));
  assert.equal(revised.match(/Selector=/g).length, 1);
  const omitted = original.replace('Element="{x:Null}" Selector="&lt;', 'Selector="&lt;');
  assert.match(composeXml(omitted, replaceBody), /<u:Target TimeoutMS="900" Element="\[webNode\]"\/>/);
});

test('BODY replacement rejects other targets, ambiguous data flow and unsafe scopes', () => {
  const pair = findBody + injectBody;
  for (const actions of [
    injectBody,
    findBody + classic,
    findBody + injectBody.replace('BODY', 'BUTTON'),
    findBody + injectBody.replace('BODY', "BODY' id='secret"),
    findBody + injectBody.replace(bodySelector, "&lt;webctrl tag='IFRAME'/&gt;" + bodySelector),
    findBody + injectBody.replace(bodySelector, '[framePath &amp; &quot;' + bodySelector + '&quot;]'),
    findBody + injectBody.replace('Element="{x:Null}"', 'Element="[other]"'),
    findBody + injectBody.replace('TimeoutMS', 'ImageBase64="saved" TimeoutMS'),
    findBody + '<WriteLine Text="intervening step"/>' + injectBody,
    findBody.replace('BODY', 'INPUT') + injectBody,
    findBody.replace('webNode', 'other') + injectBody,
    findBody.replace('False', 'True') + injectBody,
    findBody.replace('False', '[ignore]') + injectBody,
    findBody.replace('Element="{x:Null}"', 'Element="[other]"') + injectBody,
  ]) {
    assert.throws(() => composeXml(jsWorkflow(chromeDo(actions)), replaceBody), {
      code: 'TARGET_TEMPLATE_REQUIRED',
    });
  }
  for (const scope of [pair, chromeDo(pair).replace('Chrome', 'Edge'), chromeDo(findBody) + injectBody])
    assert.throws(() => composeXml(jsWorkflow(scope), replaceBody), { code: 'TARGET_TEMPLATE_REQUIRED' });
  assert.throws(() => composeXml(jsWorkflow(chromeDo(pair), ''), replaceBody), { code: 'TARGET_ELEMENT_REQUIRED' });
  assert.throws(() => composeXml(jsWorkflow(chromeDo(pair)), { idRef, replaceBodySelector: true }), {
    code: 'TARGET_TEMPLATE_REQUIRED',
  });
});

test('bind a Modern template or CLI slot to an existing UiElement argument in scope', () => {
  const members = '<x:Members><x:Property Name="webNode" Type="InArgument(u:UiElement)"/></x:Members>';
  const modern = `<n:NInjectJsScript ${slot} InputElement="[Nothing]"/>`;
  const revised = composeXml(jsWorkflow(modern, '', members), bind);
  const other = composeXml(jsWorkflow(modern.replace('n:NInjectJsScript', 'u:NInjectJsScript')), bind);
  assert.ok(other.includes('InputElement="[webNode]"'));
  assert.match(revised, /InputElement="\[webNode\]"/);
  const cli = extractActivity(
    `<n:NInjectJsScript xmlns:n="${uri}/uix" Element=""/>`,
    'UiPath.UIAutomationNext.Activities.NInjectJsScript',
    false,
  );
  const inserted = composeXml(jsWorkflow(''), { idRef: 'Seq_1', targetElement: 'webNode' }, cli);
  assert.match(inserted, /<n:NInjectJsScript .*Element="\[webNode\]"/);
});

test('decline absent, ambiguous or populated slots and competing selector or anchor metadata', () => {
  for (const action of [
    `<u:InjectJsScript ${slot}/>`,
    `<n:NInjectJsScript ${slot} Target="saved" InputElement=""/>`,
    `<n:NInjectJsScript ${slot} NativeText="saved" InputElement=""/>`,
    `<n:NInjectJsScript ${slot} InputElement="" Element=""/>`,
    `<n:NInjectJsScript ${slot} InputElement=""><n:NInjectJsScript.Target><n:TargetAnchorable/></n:NInjectJsScript.Target></n:NInjectJsScript>`,
    `<n:NInjectJsScript ${slot} xmlns:n="urn:wrong" InputElement=""/>`,
    `<n:NClick ${slot} InputElement=""/>`,
    classic.replace('Element="{x:Null}"', 'Element="[current]"'),
    classic.replace('Selector="{x:Null}"', 'Selector="[currentSelector]"'),
    classic.replace('TimeoutMS="900"/>', '><u:Target.Selector>[sel]</u:Target.Selector></u:Target>'),
    classic.replace('<u:Target ', '<u:Target xmlns:u="urn:wrong" '),
  ])
    assert.throws(() => composeXml(jsWorkflow(action), bind), { code: 'TARGET_TEMPLATE_REQUIRED' });
  assert.throws(
    () =>
      composeXml(jsWorkflow(`<n:NInjectJsScript ${slot} Element="[old]"/>`), {
        ...bind,
        properties: { Element: '' },
      }),
    { code: 'TARGET_TEMPLATE_REQUIRED' },
  );
});

test('targetElement accepts only a visible, unambiguous UiElement name', () => {
  for (const name of ['[webNode]', 'webNode.ToString()', 'x] &amp; F() &amp; [x', 'missing', 'Nothing']) {
    assert.throws(() => composeXml(jsWorkflow(classic), { idRef, targetElement: name }), {
      code: 'TARGET_ELEMENT_REQUIRED',
    });
  }
  for (const body of [
    jsWorkflow(classic, declaration.replace('u:UiElement', 'x:String')),
    jsWorkflow(classic, declaration.replace('u:UiElement', 'other:UiElement')),
    jsWorkflow(classic, `<Sequence>${declaration}</Sequence>`),
    jsWorkflow(
      classic,
      '',
      '<x:Members><x:Property Name="webNode" Type="OutArgument(u:UiElement)"/></x:Members>',
    ),
    jsWorkflow(
      classic,
      declaration,
      '<x:Members><x:Property Name="WEBNODE" Type="InArgument(u:UiElement)"/></x:Members>',
    ),
  ])
    assert.throws(() => composeXml(body, bind), { code: 'TARGET_ELEMENT_REQUIRED' });
});
