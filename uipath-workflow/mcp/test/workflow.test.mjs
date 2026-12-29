import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  copyFileSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { inspectWorkflow } from '../dist/workflow.js';

const base = fileURLToPath(new URL('../baseline/SelectorProbe', import.meta.url));
const wf = 'http://schemas.microsoft.com/netfx/2009/xaml/activities';
const x = 'http://schemas.microsoft.com/winfx/2006/xaml';
const ui = 'http://schemas.uipath.com/workflow/activities';
const start = '<Activity xmlns="' + wf + '" xmlns:x="' + x + '" xmlns:ui="' + ui + '">';
const callee =
  '<Activity xmlns="' +
  wf +
  '" xmlns:a="' +
  x +
  '">' +
  '<a:Members><a:Property Name="out_Item" Type="OutArgument(a:String)"/>' +
  '<a:Property Name="in_Optional" Type="InArgument(a:Int32)"/></a:Members><Sequence/></Activity>';
const output = '<OutArgument x:Key="out_Item" x:TypeArguments="x:String">[secretExpression]</OutArgument>';
const caller =
  start +
  '<Sequence><ui:InvokeWorkflowFile WorkflowFileName="PrivateFolder\\Child.xaml">' +
  '<ui:InvokeWorkflowFile.Arguments>' +
  output +
  '</ui:InvokeWorkflowFile.Arguments>' +
  '</ui:InvokeWorkflowFile></Sequence></Activity>';
function project(t) {
  const dir = mkdtempSync(join(tmpdir(), 'workflow-inventory-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name, value) => writeFileSync(join(dir, name), value);
  const profile = JSON.parse(readFileSync(join(base, 'project.json'), 'utf8'));
  profile.main = 'Main.xaml';
  write('project.json', JSON.stringify(profile));
  mkdirSync(join(dir, 'PrivateFolder'));
  write('PrivateFolder/Child.xaml', callee);
  write('Main.xaml', caller);
  return { dir, write, profile, run: (file) => inspectWorkflow(dir, file) };
}
const has = (inventory, code, severity = 'error') =>
  inventory.diagnostics.some((d) => d.code === code && d.severity === severity);

test('all three pinned workflows report clean, static metadata only', () => {
  const probe = inspectWorkflow(base);
  const suite = inspectWorkflow(base, 'RunSuite.xaml');
  const verify = inspectWorkflow(base, 'VerifyResult.xaml');
  for (const result of [probe, suite, verify]) {
    assert.equal(result.code, 'WORKFLOW_OK');
    assert.equal(result.staticOnly, true);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.targetFramework, 'Windows');
    assert.equal(result.expressionLanguage, 'VisualBasic');
    assert.equal(result.dependencies['UiPath.System.Activities'], '[23.10.6]');
    assert.equal(result.dependencies['UiPath.UIAutomation.Activities'], '[23.10.17]');
    assert.equal(result.xmlns[''], wf);
    assert.equal(result.xmlns.x, x);
    assert.equal(result.activities.InArgument, undefined);
    assert.equal(result.activities['ui:Target'], undefined);
    assert.ok(result.activities.Assign > 0);
    assert.ok(result.assemblyReferences.includes('System.Activities'));
    assert.ok(result.expressionNamespaces.includes('System'));
    assert.doesNotMatch(
      JSON.stringify(result),
      /orders-panel|Sẵn sàng|rootSel|\[actualText\]|&lt;webctrl|DisplayName/,
    );
  }
  assert.equal(probe.workflow, 'SelectorProbe.xaml');
  assert.equal(probe.activities['ui:Click'], 1);
  assert.equal(probe.activities['ui:InvokeWorkflowFile'], 7);
  assert.equal(probe.invocations.length, 7);
  assert.equal(probe.expressionNamespaces.length, 13);
  assert.equal(probe.assemblyReferences.length, 21);
  assert.equal(suite.invocations[0].target, 'SelectorProbe.xaml');
  assert.equal(suite.xmlns.j, 'clr-namespace:Newtonsoft.Json.Linq;assembly=Newtonsoft.Json');
  assert.equal(verify.invocations.length, 0);
  assert.deepEqual(
    verify.arguments.find((a) => a.name === 'out_Passed'),
    { name: 'out_Passed', direction: 'Out', type: 'x:Boolean' },
  );
});

test('compares expanded type names, permits omitted optional inputs and does not expose paths or expressions', (t) => {
  const p = project(t),
    r = p.run();
  assert.equal(r.code, 'WORKFLOW_OK');
  assert.deepEqual(r.diagnostics, []);
  assert.equal(r.invocations[0].target, 'Child.xaml');
  assert.deepEqual(r.invocations[0].bindings, [{ name: 'out_Item', direction: 'Out', type: 'x:String' }]);
  assert.doesNotMatch(JSON.stringify(r), /PrivateFolder|secretExpression/);
  assert.equal(p.run('PrivateFolder/Child.xaml').workflow, 'Child.xaml');
  assert.equal(p.run('PrivateFolder\\Child.xaml').code, 'WORKFLOW_OK');
  p.write(
    'PrivateFolder/Child.xaml',
    callee
      .replace('<Activity ', '<Activity xmlns:s="clr-namespace:System;assembly=System.Private.CoreLib" ')
      .replace('a:String', 's:String'),
  );
  assert.equal(p.run().code, 'WORKFLOW_OK');
});

test('recognizes modern activities while excluding target metadata, including UTF-16 projects', (t) => {
  const p = project(t);
  const doc =
    start +
    '<Sequence xmlns:uix="' +
    ui +
    '/uix"><uix:NApplicationCard>' +
    '<uix:NClick><uix:NClick.Target><uix:TargetAnchorable/></uix:NClick.Target></uix:NClick>' +
    '</uix:NApplicationCard></Sequence></Activity>';
  p.write('Main.xaml', Buffer.from('\uFEFF' + doc, 'utf16le'));
  const result = p.run();
  assert.equal(result.code, 'WORKFLOW_OK');
  assert.deepEqual(result.activities, { Sequence: 1, 'uix:NApplicationCard': 1, 'uix:NClick': 1 });
  assert.equal(result.xmlns.uix, ui + '/uix');
});

test('static call diagnostics cover missing targets, wrong binding names, direction, type and required inputs', (t) => {
  const p = project(t);
  for (const [change, code] of [
    [caller.replace('Child.xaml', 'Missing.xaml'), 'INVOKED_WORKFLOW_NOT_FOUND'],
    [caller.replace('out_Item', 'out_Bad'), 'UNKNOWN_BINDING_KEY'],
    [caller.replaceAll('OutArgument', 'InArgument'), 'BINDING_DIRECTION_MISMATCH'],
    [caller.replace('x:String', 'x:Int32'), 'BINDING_TYPE_MISMATCH'],
    [caller.replace(output, output + output), 'DUPLICATE_BINDING'],
    [caller.replace('x:Key="out_Item"', ''), 'INVALID_BINDING_KEY'],
    [caller.replace('x:String', 'foreign:String'), 'UNBOUND_TYPE_PREFIX'],
    [caller.replace('PrivateFolder\\Child.xaml', '..\\Outside.xaml'), 'UNSAFE_WORKFLOW_PATH'],
  ]) {
    p.write('Main.xaml', change);
    const r = p.run();
    assert.equal(r.code, 'WORKFLOW_ISSUES', code);
    assert.ok(has(r, code), code);
    assert.doesNotMatch(JSON.stringify(r), /PrivateFolder|Outside|secretExpression/);
  }
  p.write('Main.xaml', caller);
  p.write(
    'PrivateFolder/Child.xaml',
    callee.replace(
      'InArgument(a:Int32)"/>',
      'InArgument(a:Int32)"><a:Property.Attributes><RequiredArgumentAttribute/></a:Property.Attributes></a:Property>',
    ),
  );
  assert.ok(has(p.run(), 'MISSING_REQUIRED_ARGUMENT'));
});

test('computed targets, custom namespaces and transitive dependencies remain non-blocking warnings', (t) => {
  const p = project(t);
  p.write(
    'Main.xaml',
    caller
      .replace('PrivateFolder\\Child.xaml', '[confidentialVariable]')
      .replace('<Sequence>', '<Sequence xmlns:vendor="https://private.invalid/secret?token=x"><ui:Click/>'),
  );
  p.write('project.json', JSON.stringify({ ...p.profile, dependencies: {} }));
  const result = p.run();
  assert.equal(result.code, 'WORKFLOW_OK');
  assert.ok(has(result, 'DYNAMIC_WORKFLOW_TARGET', 'warning'));
  assert.ok(has(result, 'CHECK_PACKAGE_REFERENCE', 'warning'));
  assert.equal(result.invocations[0].target, null);
  assert.equal(result.xmlns.vendor, '(custom)');
  assert.doesNotMatch(JSON.stringify(result), /private\.invalid|secret|confidential/i);
});

test('profile and metadata diagnostics never imply compilation or restore', (t) => {
  const p = project(t);
  for (const delta of [
    { studioVersion: '22.4.5' },
    { targetFramework: 'Windows-Legacy' },
    { expressionLanguage: 'CSharp' },
  ]) {
    p.write('project.json', JSON.stringify({ ...p.profile, ...delta }));
    assert.equal(p.run().code, 'PROFILE_MISMATCH');
  }
  p.write(
    'project.json',
    JSON.stringify({ ...p.profile, dependencies: { private: 'C:\\secret\\fake.nupkg' } }),
  );
  const r = p.run();
  assert.ok(has(r, 'INVALID_DEPENDENCY'));
  assert.doesNotMatch(JSON.stringify(r), /secret|nupkg/);
  p.write('project.json', '{garbage');
  assert.ok(has(p.run(), 'INVALID_PROJECT_JSON'));
});

test('safely handles malformed XML, unresolved namespaces, DTD and missing files', (t) => {
  const p = project(t);
  for (const [xml, code] of [
    ['<Activity>', 'INVALID_XML'],
    [start + '<undeclared:Click/></Activity>', 'UNBOUND_XML_PREFIX'],
    ['<!DOCTYPE Activity [<!ENTITY test SYSTEM "file:///etc/passwd">]>' + caller, 'UNSAFE_XML'],
    ['<Activity/>', 'UNRECOGNIZED_WORKFLOW_NAMESPACE'],
    [start + '<Variable x:TypeArguments="missing:Class"/></Activity>', 'UNBOUND_TYPE_PREFIX'],
  ]) {
    p.write('Main.xaml', xml);
    const r = p.run();
    assert.equal(r.code, 'WORKFLOW_ISSUES');
    assert.ok(has(r, code), code);
    assert.doesNotMatch(JSON.stringify(r), /passwd|secretExpression/);
  }
  assert.ok(has(p.run('absent.xaml'), 'WORKFLOW_NOT_FOUND'));
  rmSync(join(p.dir, 'project.json'));
  assert.ok(has(p.run(), 'PROJECT_NOT_FOUND'));
});

test('confines direct and indirect lookups to actual project files', (t) => {
  const p = project(t);
  for (const path of [
    '../Other.xaml',
    'C:\\Other.xaml',
    '/Other.xaml',
    '\\\\host\\Other.xaml',
    'PrivateFolder/../Other.xaml',
    'Main.xaml:ads.xaml',
    'file:///Other.xaml',
    'project.json',
  ]) {
    assert.ok(has(p.run(path), 'UNSAFE_WORKFLOW_PATH'), path);
  }
  symlinkSync(join(p.dir, 'PrivateFolder'), join(p.dir, 'Alias'), 'junction');
  assert.ok(has(p.run('Alias/Child.xaml'), 'UNSAFE_WORKFLOW_PATH'));
  p.write('Main.xaml', caller.replace('PrivateFolder', 'Alias'));
  assert.ok(has(p.run(), 'UNSAFE_WORKFLOW_PATH'));
  copyFileSync(join(p.dir, 'Main.xaml'), join(p.dir, 'Extra.xaml'));
  linkSync(join(p.dir, 'Extra.xaml'), join(p.dir, 'Hardlink.xaml'));
  assert.ok(has(p.run('Hardlink.xaml'), 'UNSAFE_WORKFLOW_PATH'));
});
