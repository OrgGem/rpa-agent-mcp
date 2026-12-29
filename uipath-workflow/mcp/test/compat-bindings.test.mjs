import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectWorkflow } from '../dist/workflow.js';

// Minimal synthetic contracts. Neither argument values nor CLR types are executed.
const x = 'http://schemas.microsoft.com/winfx/2006/xaml';
const ui = 'http://schemas.uipath.com/workflow/activities';
const wf = 'http://schemas.microsoft.com/netfx/2009/xaml/activities';
const root = (core, data) => `<Activity xmlns="${wf}" xmlns:x="${x}" xmlns:alias="${x}" xmlns:ui="${ui}"
  xmlns:g="clr-namespace:System.Collections.Generic;assembly=${core}"
  xmlns:d="clr-namespace:System.Data;assembly=${data}"
  xmlns:other="clr-namespace:System.Collections.Generic;assembly=Vendor">`;
const modern = root('System.Private.CoreLib', 'System.Data.Common');
const legacy = root('mscorlib', 'System.Data');
const required = '<x:Property.Attributes><RequiredArgumentAttribute/></x:Property.Attributes>';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'wf-bindings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, 'project.json'),
    JSON.stringify({
      name: 'Example',
      main: 'Main.xaml',
      expressionLanguage: 'VisualBasic',
      studioVersion: '23.10.15.0',
      targetFramework: 'Windows',
      dependencies: { 'UiPath.System.Activities': '[23.10.6]' },
      designOptions: { outputType: 'Process' },
    }),
  );
  return ({
    caller = modern,
    child = legacy,
    type = 'x:String',
    actual = type,
    attributes = 'ArgumentsVariable="{x:Null}"',
    dirName = 'In',
    value = '[v]',
    omit = false,
    mandatory = false,
    prop = '',
  } = {}) => {
    writeFileSync(
      join(dir, 'Worker.xaml'),
      child +
        `<x:Members>
      <x:Property Name="data" Type="${dirName}Argument(${type})">${mandatory ? required : ''}</x:Property>
    </x:Members><Sequence/></Activity>`,
    );
    const binding = `<${dirName}Argument x:TypeArguments="${actual}" x:Key="data">${value}</${dirName}Argument>`;
    writeFileSync(
      join(dir, 'Main.xaml'),
      caller +
        `<Sequence>
      <ui:InvokeWorkflowFile WorkflowFileName="Worker.xaml" ${attributes}>${prop}
        <ui:InvokeWorkflowFile.Arguments>${omit ? '' : binding}</ui:InvokeWorkflowFile.Arguments>
      </ui:InvokeWorkflowFile>
    </Sequence></Activity>`,
    );
    return inspectWorkflow(dir).diagnostics.map((d) => d.code);
  };
}

test('equivalent BCL contracts across Legacy and Windows assembly spellings', (t) => {
  const inspect = fixture(t);
  for (const [child, caller] of [
    [legacy, modern],
    [modern, legacy],
  ]) {
    for (const type of [
      'g:Dictionary(x:String, x:Object)',
      'd:DataTable',
      'g:List(d:DataRow)',
      'g:Dictionary(x:String,g:List(d:DataTable))',
    ]) {
      assert.deepEqual(inspect({ child, caller, type }), [], type);
    }
  }
});

test('preserves type mismatch for changed CLR type, nested generic, order or custom assembly', (t) => {
  const inspect = fixture(t);
  for (const [type, actual] of [
    ['d:DataRow', 'd:DataTable'],
    ['g:Dictionary(x:String, x:Object)', 'g:Dictionary(x:Object, x:String)'],
    ['g:Dictionary(x:String,g:List(d:DataRow))', 'g:Dictionary(x:String,g:List(d:DataTable))'],
    ['g:List(x:Int32)', 'other:List(x:Int32)'],
    ['g:Custom(x:Boolean)', 'g:Custom(x:Boolean)'],
  ]) {
    assert.deepEqual(inspect({ type, actual }), ['BINDING_TYPE_MISMATCH'], actual);
  }
});

test('literal XAML null keeps static required-argument checks active', (t) => {
  const inspect = fixture(t);
  for (const attributes of [
    'ArgumentsVariable="{x:Null}"',
    'Arguments="{alias:Null}"',
    'ArgumentsVariable=" {alias:Null} "',
  ]) {
    assert.deepEqual(inspect({ attributes, omit: true, mandatory: true }), ['MISSING_REQUIRED_ARGUMENT']);
  }
  const prop =
    '<ui:InvokeWorkflowFile.ArgumentsVariable><alias:Null/></ui:InvokeWorkflowFile.ArgumentsVariable>';
  assert.deepEqual(inspect({ prop, attributes: '' }), []);
});

test('computed dictionaries and a non-XAML Null extension still require dynamic resolution', (t) => {
  const inspect = fixture(t);
  for (const attributes of [
    'ArgumentsVariable="[map]"',
    'Arguments="[map]"',
    'ArgumentsVariable="{other:Null}"',
  ]) {
    assert.deepEqual(inspect({ attributes, omit: true, mandatory: true }), ['DYNAMIC_ARGUMENTS']);
  }
  const prop =
    '<ui:InvokeWorkflowFile.ArgumentsVariable><InArgument>[map]</InArgument></ui:InvokeWorkflowFile.ArgumentsVariable>';
  assert.deepEqual(inspect({ prop, attributes: '' }), ['DYNAMIC_ARGUMENTS']);
});

test('optional output placeholders can be empty while required ones cannot', (t) => {
  const inspect = fixture(t);
  for (const dirName of ['Out', 'InOut']) {
    assert.deepEqual(inspect({ value: '', dirName }), []);
    assert.deepEqual(inspect({ value: '', dirName, mandatory: true }), ['MISSING_REQUIRED_ARGUMENT']);
    assert.deepEqual(inspect({ value: '', dirName, actual: 'x:Boolean' }), ['BINDING_TYPE_MISMATCH']);
  }
});
