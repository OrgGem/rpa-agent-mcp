import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DOMParser } from '@xmldom/xmldom';
import { z } from 'zod';
import { recipeSchema, renderWorkflow } from '../dist/author.js';
import { inspectWorkflow } from '../dist/workflow.js';

const args = [
  { name: 'in_Text', direction: 'In', type: 'String' },
  { name: 'out_Text', direction: 'Out', type: 'String' },
];
const trim = {
  name: 'TrimOrder',
  arguments: args,
  steps: [{ id: 'trim', kind: 'Assign', to: 'out_Text', value: 'If(in_Text, String.Empty).Trim()' }],
};
const assign = (id, to, value) => ({ kind: 'Assign', id, to, value });
const tick = { id: 'tick', kind: 'WriteLine', text: '"tick"' };
function parse(recipe) {
  const xml = renderWorkflow(recipe);
  const root = new DOMParser({
    onError(level, message) {
      throw Error(level + ' ' + message);
    },
  }).parseFromString(xml, 'application/xml');
  const ids = Array.from(root.getElementsByTagName('*'))
    .map((el) => el.getAttribute('sap2010:WorkflowViewState.IdRef'))
    .filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  return root;
}
function rejects(input) {
  assert.equal(recipeSchema.safeParse(input).success, false);
  assert.throws(() => renderWorkflow(input), /INVALID_RECIPE/);
}
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'Recipe '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, 'project.json'),
    JSON.stringify({
      name: 'Demo',
      main: 'Main.xaml',
      dependencies: { 'UiPath.System.Activities': '[23.10.6]' },
      studioVersion: '23.10.15.0',
      expressionLanguage: 'VisualBasic',
      targetFramework: 'Windows',
    }),
  );
  return dir;
}
test('MCP input schema is finite and describes recursive steps in a nested recipe', () => {
  const tool = z.strictObject({ recipe: recipeSchema.optional() });
  const json = z.toJSONSchema(tool, { target: 'draft-7', io: 'input' });
  const refs = [...JSON.stringify(json).matchAll(/"\$ref":"#\/definitions\/([^"]+)"/g)];
  assert.ok(refs.length > 0);
  assert.ok(refs.every(([, key]) => Object.hasOwn(json.definitions, key)));
  assert.ok(tool.safeParse({ recipe: trim }).success);
  assert.ok(!tool.safeParse({ recipe: { ...trim, command: 'arbitrary' } }).success);
});
test('pure WF output is deterministic and never treats a VB string as XML', () => {
  const value = '"Đơn <A> & </InArgument><ui:Click/>"';
  const original = structuredClone(trim);
  const r = {
    ...trim,
    steps: [{ ...assign('display', 'out_Text', value), label: '<Review> "Đơn" & thể loại' }],
  };
  const root = parse(r);
  assert.equal(root.documentElement.getAttribute('x:Class'), 'TrimOrder');
  assert.equal(root.getElementsByTagName('ui:Click').length, 0);
  assert.equal(root.getElementsByTagName('InArgument')[0].textContent, '[' + value + ']');
  assert.equal(
    root.getElementsByTagName('Assign')[0].getAttribute('DisplayName'),
    'display | <Review> "Đơn" & thể loại',
  );
  assert.doesNotMatch(renderWorkflow(r), /UiPath\.System\.Activities/);
  assert.equal(renderWorkflow(trim), renderWorkflow(original));
});
test('author typed child and parent with verifiable InvokeWorkflowFile bindings', (t) => {
  const dir = setup(t);
  mkdirSync(join(dir, 'Logic'));
  writeFileSync(join(dir, 'Logic', 'TrimOrder.xaml'), renderWorkflow(trim));
  const r = {
    name: 'Main',
    arguments: args,
    steps: [
      {
        id: 'callTrim',
        kind: 'InvokeWorkflowFile',
        file: 'Logic/TrimOrder.xaml',
        arguments: args.map((a) => ({ ...a, value: a.name })),
      },
    ],
  };
  const doc = parse(r);
  assert.equal(
    doc.getElementsByTagName('ui:InvokeWorkflowFile')[0].getAttribute('ContinueOnError'),
    'False',
  );
  assert.match(renderWorkflow(r), /UiPath\.System\.Activities/);
  writeFileSync(join(dir, 'Main.xaml'), renderWorkflow(r));
  const result = inspectWorkflow(dir);
  assert.equal(result.code, 'WORKFLOW_OK');
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.invocations[0].bindings.length, 2);
});
test('typed loops, budget, sequence, initialization, branching and exception paths are emitted', () => {
  const r = {
    name: 'OrderWorkflow',
    arguments: args,
    variables: [{ name: 'counter', type: 'Int32', initial: '0' }],
    steps: [
      {
        id: 'guard',
        kind: 'TryCatch',
        try: [
          {
            id: 'all',
            kind: 'Sequence',
            steps: [
              {
                id: 'missing',
                kind: 'If',
                condition: 'String.IsNullOrWhiteSpace(in_Text)',
                then: [
                  {
                    id: 'reject',
                    kind: 'Throw',
                    exception: 'BusinessRuleException',
                    message: '"Missing input"',
                  },
                ],
                else: [assign('normalize', 'out_Text', 'in_Text.Trim()')],
              },
              {
                id: 'total',
                kind: 'ForEach',
                values: 'New Integer() {1,2,3}',
                type: 'Int32',
                item: 'numberItem',
                steps: [assign('plus', 'counter', 'counter + numberItem')],
              },
              {
                id: 'pad',
                kind: 'While',
                condition: 'counter < 8',
                maxIterations: 3,
                steps: [assign('increment', 'counter', 'counter+1')],
              },
            ],
          },
        ],
        businessCatch: { name: 'bre', steps: [assign('businessError', 'out_Text', 'bre.Message')] },
        catch: { name: 'ex', steps: [{ id: 'propagate', kind: 'Rethrow' }] },
        finally: [tick],
      },
    ],
  };
  const doc = parse(r);
  assert.equal(
    doc.getElementsByTagName('Catch')[0].getAttribute('x:TypeArguments'),
    'ui:BusinessRuleException',
  );
  assert.equal(doc.getElementsByTagName('Catch')[1].getAttribute('x:TypeArguments'), 's:Exception');
  assert.equal(doc.getElementsByTagName('TryCatch.Finally').length, 1);
  assert.equal(doc.getElementsByTagName('While').length, 1);
  assert.equal(doc.getElementsByTagName('ForEach')[0].getAttribute('x:TypeArguments'), 'x:Int32');
  assert.match(renderWorkflow(r), /McpGuard_pad &gt;= 3/);
  assert.match(renderWorkflow(r), /Iteration limit: pad/);
});
test('supports Windows types, references, text files, logging and deduplicated imports', (t) => {
  const dir = setup(t);
  const r = {
    name: 'Audit',
    variables: [
      'String',
      'Int32',
      'Int64',
      'Double',
      'Decimal',
      'DateTime',
      'Boolean',
      'Object',
      'DataTable',
    ].map((type) => ({ name: 'test_' + type, type })),
    imports: ['System.Data', 'System.Globalization'],
    references: ['System.Data.Common'],
    steps: [
      { id: 'read', kind: 'ReadTextFile', path: '"input.txt"', to: 'test_String' },
      { id: 'write', kind: 'WriteTextFile', path: '"output.txt"', text: 'test_String' },
      { id: 'done', kind: 'LogMessage', level: 'Info', message: '"OK"' },
    ],
  };
  const doc = parse(r);
  assert.equal(doc.getElementsByTagName('ui:ReadTextFile')[0].getAttribute('Content'), '[test_String]');
  assert.equal(doc.getElementsByTagName('ui:WriteTextFile')[0].getAttribute('Encoding'), 'utf-8');
  writeFileSync(join(dir, 'Main.xaml'), renderWorkflow(r));
  const inventory = inspectWorkflow(dir);
  assert.equal(inventory.code, 'WORKFLOW_OK');
  assert.ok(inventory.expressionNamespaces.includes('System.Globalization'));
  assert.equal(inventory.assemblyReferences.filter((x) => x === 'System.Data.Common').length, 1);
});
test('rejects invalid destinations, inputs as outputs, duplicate IDs, shadowing and unsupported actions', () => {
  const step = trim.steps[0];
  for (const entry of [
    { name: 'End' },
    { arguments: [...args, { name: 'OUT_text', direction: 'In', type: 'String' }] },
    { variables: [{ name: 'out_Text', type: 'String' }] },
    { steps: [step, { ...step, id: 'Trim' }] },
    { steps: [{ ...step, to: 'in_Text' }] },
    { steps: [{ ...step, to: 'unknown' }] },
    { steps: [{ ...step, value: '[in_Text]' }] },
    { steps: [{ ...step, label: 'broken\u0000' }] },
    { steps: [{ ...step, value: '\ud800' }] },
    {
      steps: [
        { id: 'loop', kind: 'ForEach', type: 'String', item: 'in_Text', values: 'in_Text', steps: [tick] },
      ],
    },
    { steps: [{ id: 'loop', kind: 'While', condition: 'True', steps: [tick] }] },
    { steps: [{ id: 'bad', kind: 'Rethrow' }] },
    { steps: [{ id: 'cmd', kind: 'InvokeCode' }] },
    {
      steps: [
        {
          id: 'x',
          kind: 'InvokeWorkflowFile',
          file: 'Child.xaml',
          arguments: [{ name: 'out_Value', type: 'Int32', direction: 'Out', value: 'out_Text' }],
        },
      ],
    },
    {
      steps: [
        {
          id: 'x',
          kind: 'InvokeWorkflowFile',
          file: 'Child.xaml',
          arguments: args.map((a) => ({ ...a, name: 'same', value: 'out_Text' })),
        },
      ],
    },
    { references: ['file:///C:/untrusted'] },
    { imports: ['System;assembly=untrusted'] },
  ])
    rejects({ ...trim, ...entry });
});
test('rejects paths escaping the project and deeply nested input without unbounded recursion', () => {
  for (const file of [
    '../Main.xaml',
    '\\server\\share.xaml',
    'C:/Main.xaml',
    '../Main.xaml',
    'file:Other.xaml',
    '{name}.xaml',
    './/A.xaml',
    'dir/CON.xaml',
    '[filename]',
    'Subfolder/Main.xaml/../Other.xaml',
    'HTTP://domain/Bad.xaml',
    'Main.exe',
  ]) {
    rejects({ name: 'Flow', steps: [{ id: 'call', kind: 'InvokeWorkflowFile', file }] });
  }
  let steps = [tick];
  for (let i = 0; i < 10000; i++) steps = [{ id: 'step' + i, kind: 'Sequence', steps }];
  rejects({ name: 'Flow', steps });
  rejects({ name: 'Flow', steps: Array.from({ length: 129 }, (_, i) => ({ ...tick, id: 'tick' + i })) });
});
