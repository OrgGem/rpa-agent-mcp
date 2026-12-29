/**
 * Small Windows/VB workflow author. The recipe is program source. VB is XML
 * encoded but not sandboxed or evaluated here. Execution needs separate approval.
 */
import { type Profile, legacyRefs, legacySettings } from './profiles.js';
import { z } from 'zod';

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);
const reserved = new Set(
  'addhandler addressof alias and andalso as boolean byref byte byval call case catch cbool cbyte cchar cdate cdbl cdec char cint class clng cobj const continue csbyte cshort csng cstr ctype cuint culng cushort date decimal declare default delegate dim directcast do double each else elseif end endif enum erase error event exit false finally for friend function get gettype getxmlnamespace global gosub goto handles if implements imports in inherits integer interface is isnot let lib like long loop me mod module mustinherit mustoverride mybase myclass namespace narrowing new next not nothing notinheritable notoverridable object of on operator option optional or orelse out overloads overridable overrides paramarray partial private property protected public raiseevent readonly redim rem removehandler resume return sbyte select set shadows shared short single static step stop string structure sub synclock then throw to true try trycast typeof uinteger ulong ushort using variant wend when while widening with withevents writeonly xor'.split(
    ' ',
  ),
);
const symbol = id.refine(
  (s) => !reserved.has(s.toLowerCase()) && !s.toLowerCase().startsWith('mcpguard_'),
  'Use a VB identifier, not a reserved word',
);
const scalar = z.enum([
  'String',
  'Int32',
  'Int64',
  'Boolean',
  'Double',
  'Decimal',
  'DateTime',
  'Object',
  'DataTable',
]);
type Scalar = z.infer<typeof scalar>;
const qname: Record<Scalar, string> = {
  String: 'x:String',
  Int32: 'x:Int32',
  Int64: 's:Int64',
  Boolean: 'x:Boolean',
  Double: 'x:Double',
  Decimal: 's:Decimal',
  DateTime: 's:DateTime',
  Object: 'x:Object',
  DataTable: 'sd:DataTable',
};
const xmlChars = /^[\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]+$/u;
const vb = z
  .string()
  .min(1)
  .max(2048)
  .regex(xmlChars)
  .refine(
    (s) => s.trim() !== '' && !/^\s*\[.*\]\s*$/.test(s),
    'Supply a single VB expression without outer square brackets',
  );
const wfPath = z
  .string()
  .max(220)
  .regex(/\.xaml$/i)
  .refine(
    (p) =>
      p
        .split('/')
        .every(
          (part) =>
            /^[\p{L}\p{M}\p{N}_. ()-]{1,120}$/u.test(part) &&
            !part.endsWith('.') &&
            part.trim() === part &&
            !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
        ),
    'Use a project-relative workflow filename',
  );
const named = { name: symbol, type: scalar };
const arg = z.strictObject({ ...named, direction: z.enum(['In', 'Out', 'InOut']) });
const variable = z.strictObject({ ...named, initial: vb.optional() });
const binding = arg.extend({ value: vb });
const shared = {
  id,
  label: z
    .string()
    .max(140)
    .regex(xmlChars)
    .refine((s) => !s.startsWith('{'))
    .optional(),
};
const exception = z.enum(['InvalidOperationException', 'ArgumentException', 'BusinessRuleException']);
const write = z.strictObject({ ...shared, kind: z.literal('Assign'), to: symbol, value: vb });
const writeLine = z.strictObject({ ...shared, kind: z.literal('WriteLine'), text: vb });
const log = z.strictObject({
  ...shared,
  kind: z.literal('LogMessage'),
  message: vb,
  level: z.enum(['Trace', 'Info', 'Warn', 'Error', 'Fatal']).optional(),
});
const invoke = z.strictObject({
  ...shared,
  kind: z.literal('InvokeWorkflowFile'),
  file: wfPath,
  arguments: z.array(binding).max(48).optional(),
});
const fail = z.strictObject({
  ...shared,
  kind: z.literal('Throw'),
  message: vb,
  exception: exception.optional(),
});
const rethrow = z.strictObject({ ...shared, kind: z.literal('Rethrow') });
const readFile = z.strictObject({ ...shared, kind: z.literal('ReadTextFile'), path: vb, to: symbol });
const writeFile = z.strictObject({ ...shared, kind: z.literal('WriteTextFile'), path: vb, text: vb });
type Group = { id: string; label?: string };
type Node =
  | z.infer<
      | typeof write
      | typeof writeLine
      | typeof log
      | typeof invoke
      | typeof fail
      | typeof rethrow
      | typeof readFile
      | typeof writeFile
    >
  | (Group &
      (
        | { kind: 'Sequence'; steps: Node[] }
        | { kind: 'If'; condition: string; then: Node[]; else?: Node[] }
        | { kind: 'While'; condition: string; steps: Node[]; maxIterations: number }
        | { kind: 'ForEach'; item: string; type: Scalar; values: string; steps: Node[] }
        | {
            kind: 'TryCatch';
            try: Node[];
            catch: { name: string; steps: Node[] };
            businessCatch?: { name: string; steps: Node[] };
            finally?: Node[];
          }
      ));

const steps: z.ZodType<Node[]> = z.lazy(() =>
  z
    .array(
      z.discriminatedUnion('kind', [
        write,
        writeLine,
        log,
        invoke,
        fail,
        rethrow,
        readFile,
        writeFile,
        z.strictObject({ ...shared, kind: z.literal('Sequence'), steps }),
        z.strictObject({
          ...shared,
          kind: z.literal('If'),
          condition: vb,
          then: steps,
          else: steps.optional(),
        }),
        z.strictObject({
          ...shared,
          kind: z.literal('While'),
          condition: vb,
          maxIterations: z.number().int().min(1).max(100000),
          steps,
        }),
        z.strictObject({
          ...shared,
          kind: z.literal('ForEach'),
          item: symbol,
          type: scalar,
          values: vb,
          steps,
        }),
        z.strictObject({
          ...shared,
          kind: z.literal('TryCatch'),
          try: steps,
          catch: z.strictObject({ name: symbol, steps }),
          businessCatch: z.strictObject({ name: symbol, steps }).optional(),
          finally: steps.optional(),
        }),
      ]),
    )
    .min(1)
    .max(128),
);

// Cap nesting and total volume *before* the recursive validator runs.
function limited(value: unknown): unknown {
  const queue: [unknown, number][] = [[value, 0]];
  let nodes = 0,
    chars = 0;
  while (queue.length) {
    const [part, depth] = queue.pop()!;
    if (depth > 28 || ++nodes > 12000 || chars > 160000) return undefined;
    if (typeof part === 'string') chars += part.length;
    if (part && typeof part === 'object') {
      if (Array.isArray(part) && part.length > 128) return undefined;
      for (const [key, child] of Object.entries(part)) {
        if (queue.length > 12000) return undefined;
        chars += key.length;
        queue.push([child, depth + 1]);
      }
    }
  }
  return chars <= 160000 ? value : undefined;
}
const imported = z
  .string()
  .max(150)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/);
const recipe = z.strictObject({
  name: symbol,
  arguments: z.array(arg).max(48).optional(),
  variables: z.array(variable).max(64).optional(),
  imports: z.array(imported).max(24).optional(),
  references: z.array(imported).max(24).optional(),
  steps: z.preprocess(limited, steps),
});
type Recipe = z.output<typeof recipe>;
type Scope = Map<string, Scalar>;
const key = (s: string) => s.toLowerCase();

function validate(r: Recipe) {
  const all = new Set<string>(),
    writable: Scope = new Map();
  const ids = new Set<string>();
  for (const p of [...(r.arguments ?? []), ...(r.variables ?? [])]) {
    if (all.has(key(p.name))) throw Error('Duplicate argument or variable');
    all.add(key(p.name));
    if (!('direction' in p) || p.direction !== 'In') writable.set(key(p.name), p.type);
  }
  const destination = (name: string, type?: Scalar) => {
    if (!writable.has(key(name)) || (type && writable.get(key(name)) !== type))
      throw Error('Target requires a writable variable or output argument of matching type');
  };
  function visit(nodes: Node[], names: Set<string>, inCatch = false) {
    for (const n of nodes) {
      if (ids.has(key(n.id))) throw Error('Duplicate recipe step ID');
      ids.add(key(n.id));
      if (ids.size > 256) throw Error('At most 256 activities');
      const nested = (name: string) => {
        if (names.has(key(name))) throw Error('A delegate name shadows an existing symbol');
        return new Set([...names, key(name)]);
      };
      switch (n.kind) {
        case 'Assign':
          destination(n.to);
          break;
        case 'ReadTextFile':
          destination(n.to, 'String');
          break;
        case 'InvokeWorkflowFile': {
          const used = new Set<string>();
          for (const p of n.arguments ?? []) {
            if (used.has(key(p.name))) throw Error('Duplicate invocation key');
            used.add(key(p.name));
            if (p.direction !== 'In') destination(p.value, p.type);
          }
          break;
        }
        case 'TryCatch':
          visit(n.try, names, inCatch);
          if (n.businessCatch) visit(n.businessCatch.steps, nested(n.businessCatch.name), true);
          visit(n.catch.steps, nested(n.catch.name), true);
          if (n.finally) visit(n.finally, names, inCatch);
          break;
        case 'ForEach':
          visit(n.steps, nested(n.item), inCatch);
          break;
        case 'If':
          visit(n.then, names, inCatch);
          if (n.else) visit(n.else, names, inCatch);
          break;
        case 'Sequence':
        case 'While':
          visit(n.steps, names, inCatch);
          break;
        case 'Rethrow':
          if (!inCatch) throw Error('Rethrow requires a Catch body');
          break;
      }
    }
  }
  visit(r.steps, all);
  return writable;
}

export const recipeSchema = recipe.superRefine((r, ctx) => {
  try {
    validate(r);
  } catch (e) {
    ctx.addIssue({ code: 'custom', message: e instanceof Error ? e.message : 'Invalid recipe' });
  }
});

const xml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
const expr = (s: string) => '[' + xml(s) + ']';
const standardImports = [
  'System',
  'System.Activities',
  'System.Activities.Statements',
  'System.Collections',
  'System.Collections.Generic',
  'System.Linq',
  'System.IO',
  'System.Text',
  'System.Text.RegularExpressions',
  'Microsoft.VisualBasic',
];
const standardRefs = [
  'System.Activities',
  'System.Collections',
  'System.ComponentModel.Primitives',
  'System.ComponentModel.TypeConverter',
  'System.Linq',
  'System.Linq.Expressions',
  'System.ObjectModel',
  'System.Private.CoreLib',
  'System.Runtime',
  'System.Runtime.Extensions',
  'System.Collections.NonGeneric',
  'System.Text.RegularExpressions',
  'System.IO.FileSystem',
  'Microsoft.VisualBasic.Core',
  'Microsoft.VisualBasic',
];

class Author {
  private lines: string[] = [];
  private depth = 0;
  private count = 0;
  private readonly writable: Scope;
  private usesSystem = false;
  private usesData = false;
  constructor(
    private r: Recipe,
    private profile?: Profile,
  ) {
    this.writable = validate(r);
  }
  private type(t: Scalar) {
    if (t === 'DataTable') this.usesData = true;
    return qname[t];
  }
  private line(s: string) {
    this.lines.push('  '.repeat(this.depth) + s);
  }
  private group(tag: string, fn: () => void) {
    this.line('<' + tag + '>');
    this.depth++;
    fn();
    this.depth--;
    this.line('</' + tag.split(' ')[0] + '>');
  }
  private activity(tag: string, label: string, attrs: string, fn?: () => void) {
    if (tag.startsWith('ui:')) this.usesSystem = true;
    const id = tag.replace('ui:', '') + '_' + ++this.count;
    const header =
      tag +
      ' DisplayName="' +
      xml(label) +
      '" sap2010:WorkflowViewState.IdRef="' +
      id +
      '"' +
      (attrs ? ' ' + attrs : '');
    if (fn) this.group(header, fn);
    else this.line('<' + header + '/>');
  }
  private assign(label: string, name: string, type: Scalar, value: string) {
    const t = this.type(type);
    this.activity('Assign', label, '', () => {
      this.group('Assign.To', () =>
        this.line('<OutArgument x:TypeArguments="' + t + '">' + expr(name) + '</OutArgument>'),
      );
      this.group('Assign.Value', () =>
        this.line('<InArgument x:TypeArguments="' + t + '">' + expr(value) + '</InArgument>'),
      );
    });
  }
  private delegate(type: string, name: string, body: () => void) {
    this.group('ActivityAction x:TypeArguments="' + type + '"', () => {
      this.group('ActivityAction.Argument', () =>
        this.line('<DelegateInArgument Name="' + name + '" x:TypeArguments="' + type + '"/>'),
      );
      body();
    });
  }
  private sequence(label: string, nodes: Node[]) {
    this.activity('Sequence', label, '', () => nodes.forEach((n) => this.emit(n)));
  }
  private emit(n: Node) {
    const label = n.label ? n.id + ' | ' + n.label : n.id;
    switch (n.kind) {
      case 'Assign':
        return this.assign(label, n.to, this.writable.get(key(n.to))!, n.value);
      case 'WriteLine':
        return this.activity('WriteLine', label, 'Text="' + expr(n.text) + '"');
      case 'LogMessage':
        return this.activity(
          'ui:LogMessage',
          label,
          'Level="' + (n.level ?? 'Info') + '" Message="' + expr(n.message) + '"',
        );
      case 'ReadTextFile':
        return this.activity(
          'ui:ReadTextFile',
          label,
          'FileName="' + expr(n.path) + '" Encoding="utf-8" Content="' + expr(n.to) + '"',
        );
      case 'WriteTextFile':
        return this.activity(
          'ui:WriteTextFile',
          label,
          'FileName="' + expr(n.path) + '" Encoding="utf-8" Text="' + expr(n.text) + '"',
        );
      case 'InvokeWorkflowFile': {
        const args = n.arguments ?? [];
        return this.activity(
          'ui:InvokeWorkflowFile',
          label,
          'WorkflowFileName="' +
            xml(n.file.replaceAll('/', '\\')) +
            '" UnSafe="False" ContinueOnError="False"' +
            (this.profile && this.profile.release !== '2023.10' ? '' : ' LogEntry="No" LogExit="No"'),
          args.length
            ? () => {
                this.group('ui:InvokeWorkflowFile.Arguments', () => {
                  for (const a of args)
                    this.line(
                      '<' +
                        a.direction +
                        'Argument x:Key="' +
                        a.name +
                        '" x:TypeArguments="' +
                        this.type(a.type) +
                        '">' +
                        expr(a.value) +
                        '</' +
                        a.direction +
                        'Argument>',
                    );
                });
              }
            : undefined,
        );
      }
      case 'Throw': {
        if (n.exception === 'BusinessRuleException') this.usesSystem = true;
        const cls =
          n.exception === 'BusinessRuleException'
            ? 'UiPath.Core.BusinessRuleException'
            : 'System.' + (n.exception ?? 'InvalidOperationException');
        return this.activity(
          'Throw',
          label,
          'Exception="' + expr('New ' + cls + '(' + n.message + ')') + '"',
        );
      }
      case 'Rethrow':
        return this.activity('Rethrow', label, '');
      case 'Sequence':
        return this.sequence(label, n.steps);
      case 'If':
        return this.activity('If', label, 'Condition="' + expr(n.condition) + '"', () => {
          this.group('If.Then', () => this.sequence(n.id + ' | Then', n.then));
          if (n.else) this.group('If.Else', () => this.sequence(n.id + ' | Else', n.else!));
        });
      case 'While': {
        // Reset the guard on every entry, including when this loop sits inside another.
        const counter = 'McpGuard_' + n.id;
        return this.activity('Sequence', n.id + ' | Bounded loop', '', () => {
          this.group('Sequence.Variables', () =>
            this.line('<Variable Name="' + counter + '" x:TypeArguments="x:Int32"/>'),
          );
          this.assign(n.id + ' | Reset', counter, 'Int32', '0');
          this.activity('While', label, 'Condition="' + expr(n.condition) + '"', () =>
            this.group('While.Body', () => {
              this.activity('Sequence', n.id + ' | Body', '', () => {
                this.activity(
                  'If',
                  n.id + ' | Limit',
                  'Condition="' + expr(counter + ' >= ' + n.maxIterations) + '"',
                  () =>
                    this.group('If.Then', () => {
                      this.activity(
                        'Throw',
                        n.id + ' | Limit reached',
                        'Exception="' +
                          expr('New System.InvalidOperationException("Iteration limit: ' + n.id + '")') +
                          '"',
                      );
                    }),
                );
                this.assign(n.id + ' | Increment', counter, 'Int32', counter + ' + 1');
                for (const step of n.steps) this.emit(step);
              });
            }),
          );
        });
      }
      case 'ForEach': {
        const t = this.type(n.type);
        return this.activity(
          'ForEach',
          label,
          'x:TypeArguments="' + t + '" Values="' + expr(n.values) + '"',
          () => {
            this.group('ForEach.Body', () =>
              this.delegate(t, n.item, () => this.sequence(n.id + ' | Body', n.steps)),
            );
          },
        );
      }
      case 'TryCatch':
        return this.activity('TryCatch', label, '', () => {
          this.group('TryCatch.Try', () => this.sequence(n.id + ' | Try', n.try));
          this.group('TryCatch.Catches', () => {
            const business = n.businessCatch;
            if (business) {
              this.usesSystem = true;
              this.group('Catch x:TypeArguments="ui:BusinessRuleException"', () => {
                this.delegate('ui:BusinessRuleException', business.name, () =>
                  this.sequence(n.id + ' | Business', business.steps),
                );
              });
            }
            this.group('Catch x:TypeArguments="s:Exception"', () => {
              this.delegate('s:Exception', n.catch.name, () =>
                this.sequence(n.id + ' | Catch', n.catch.steps),
              );
            });
          });
          if (n.finally) this.group('TryCatch.Finally', () => this.sequence(n.id + ' | Finally', n.finally!));
        });
    }
  }
  render() {
    const r = this.r;
    // Collect required package and type references while rendering the body.
    this.depth = 1;
    this.activity('Sequence', r.name, '', () => {
      if (r.variables?.length) {
        this.group('Sequence.Variables', () => {
          for (const v of r.variables!)
            this.line('<Variable Name="' + v.name + '" x:TypeArguments="' + this.type(v.type) + '"/>');
        });
        for (const v of r.variables)
          if (v.initial) this.assign('Initialize ' + v.name, v.name, v.type, v.initial);
      }
      for (const n of r.steps) this.emit(n);
    });
    const body = this.lines;
    this.lines = [];
    if (r.arguments?.length)
      this.group('x:Members', () => {
        for (const a of r.arguments!)
          this.line(
            '<x:Property Name="' +
              a.name +
              '" Type="' +
              a.direction +
              'Argument(' +
              this.type(a.type) +
              ')"/>',
          );
      });
    const legacy = this.profile?.targetFramework === 'Legacy';
    const list = legacy ? 'sco:Collection' : 'scg:List';
    const core = legacy ? 'mscorlib' : 'System.Private.CoreLib';
    const data = legacy ? 'System.Data' : 'System.Data.Common';
    const imports = new Set(standardImports),
      refs = new Set(legacy ? legacyRefs : standardRefs);
    if (this.usesSystem) {
      imports.add('UiPath.Core');
      imports.add('UiPath.Core.Activities');
      refs.add('UiPath.System.Activities');
      refs.add('UiPath.Platform');
    }
    if (this.usesData) {
      imports.add('System.Data');
      refs.add(data);
      if (legacy) refs.add('System.Data.DataSetExtensions');
    }
    for (const n of r.imports ?? []) imports.add(n);
    for (const a of r.references ?? []) refs.add(a);
    this.group('TextExpression.NamespacesForImplementation', () =>
      this.group(list + ' x:TypeArguments="x:String"', () => {
        for (const n of imports) this.line('<x:String>' + n + '</x:String>');
      }),
    );
    this.group('TextExpression.ReferencesForImplementation', () =>
      this.group(list + ' x:TypeArguments="AssemblyReference"', () => {
        for (const a of refs) this.line('<AssemblyReference>' + a + '</AssemblyReference>');
      }),
    );
    const ns = [
      'xmlns="http://schemas.microsoft.com/netfx/2009/xaml/activities"',
      'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
      'xmlns:sap2010="http://schemas.microsoft.com/netfx/2010/xaml/activities/presentation"',
      'xmlns:scg="clr-namespace:System.Collections.Generic;assembly=' + core + '"',
      'xmlns:s="clr-namespace:System;assembly=' + core + '"',
      ...(legacy
        ? [legacySettings]
        : this.profile && this.profile.release !== '2023.10'
          ? ['VisualBasic.Settings="{x:Null}"']
          : []),
      ...(this.usesData ? ['xmlns:sd="clr-namespace:System.Data;assembly=' + data + '"'] : []),
      ...(this.usesSystem ? ['xmlns:ui="http://schemas.uipath.com/workflow/activities"'] : []),
      'xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"',
      'x:Class="' + r.name + '"',
      'mc:Ignorable="sap2010"',
      'sap2010:WorkflowViewState.IdRef="ActivityBuilder_1"',
    ];
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<Activity ' + ns.join(' ') + '>',
      ...this.lines,
      ...body,
      '</Activity>',
      '',
    ].join('\n');
  }
}

export function renderWorkflow(input: unknown, profile?: Profile): string {
  const parsed = recipeSchema.safeParse(input);
  if (!parsed.success) throw Error('INVALID_RECIPE');
  return new Author(parsed.data, profile).render();
}
