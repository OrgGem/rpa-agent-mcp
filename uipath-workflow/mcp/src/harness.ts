import { legacyRefs, legacySettings, studioDir, validTool, type Profile } from './profiles.js';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, save, digest, requireOk, Stop, newDir } from './files.js';
import type { WebProfile } from './web.js';
import { stage, studioPlan, studioPrepare, type Registered } from './studio.js';
import { launch } from './native.js';
import { inspectWorkflow } from './workflow.js';
import { snapshot, sha, type Params } from './edit.js';
import type { z } from 'zod';
import type { tools } from './tools.js';

export type TestArgs = z.output<typeof tools.workflow_verify.schema>;
type Value = string | number | boolean | null;
const entry = 'McpVerify.xaml';
const xml = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const str = (s: string) =>
  'System.Text.Encoding.UTF8.GetString(System.Convert.FromBase64String("' +
  Buffer.from(s, 'utf8').toString('base64') +
  '"))';
const render = (s: string) => '[' + xml(s) + ']';
const keyOK = /^[A-Za-z_][A-Za-z0-9_]{0,100}$/;
const qtypes: Record<string, string> = {
  String: 'x:String',
  Boolean: 'x:Boolean',
  Int32: 'x:Int32',
  Int64: 's:Int64',
  Double: 'x:Double',
  Decimal: 's:Decimal',
};
function typedValue(type: string, v: Value) {
  if (type === 'String' && (typeof v === 'string' || v === null))
    return v === null ? 'DirectCast(Nothing, String)' : str(v);
  if (type === 'Boolean' && typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (type === 'Int32' && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647)
      return 'CInt(' + v + 'L)';
    if (type === 'Int64' && Number.isSafeInteger(v)) return v + 'L';
    if (type === 'Double' || type === 'Decimal') {
      requireOk(
        Math.abs(v) <= Number.MAX_SAFE_INTEGER && (type !== 'Decimal' || v === 0 || Math.abs(v) >= 1e-28),
        'NUMBER_RANGE',
        'arguments',
      );
      return (
        type +
        '.Parse("' +
        String(v) +
        '", System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture)'
      );
    }
  }
  throw new Stop('ARGUMENT_TYPE_MISMATCH', 'arguments');
}
type TestCase = {
  target: string;
  inputs: Record<string, Value>;
  expected: Record<string, Value>;
  expectedException?: string;
};
function summarizeCase(t: TestCase) {
  return {
    target: t.target,
    inputs: Object.keys(t.inputs),
    outputs: Object.keys(t.expected),
    expectedException: t.expectedException,
  };
}
export function renderHarness(
  test: TestCase,
  signature: Params[],
  xmlns: Record<string, string>,
  jobId: string,
  planHash: string,
  path: string,
  profile?: Profile,
) {
  const { target, inputs, expected } = test;
  const indexes = new Set([...Object.keys(inputs), ...Object.keys(expected)]);
  requireOk(
    indexes.size <= 40 &&
      (test.expectedException ? Object.keys(expected).length === 0 : Object.keys(expected).length > 0),
    'EXPECTATION_REQUIRED',
    'arguments',
  );
  requireOk(
    [...indexes].every((k) => keyOK.test(k) && signature.some((a) => a.name === k)),
    'UNKNOWN_ARGUMENT',
    'arguments',
  );
  const locals: string[] = [],
    initial: string[] = [],
    bindings: string[] = [],
    capture: string[] = [];
  for (const [i, arg] of signature.entries()) {
    const k = arg.name,
      hasInput = Object.hasOwn(inputs, k),
      check = Object.hasOwn(expected, k);
    if (arg.required && arg.direction !== 'Out')
      requireOk(hasInput, 'MISSING_REQUIRED_ARGUMENT', 'arguments');
    if (!indexes.has(k)) continue;
    requireOk(
      (!hasInput || arg.direction !== 'Out') &&
        (!check || arg.direction !== 'In') &&
        (arg.direction !== 'InOut' || hasInput),
      'ARGUMENT_DIRECTION_MISMATCH',
      'arguments',
    );
    const [prefix, type] = arg.type.split(':');
    requireOk(
      Object.hasOwn(qtypes, type) &&
        (/^clr-namespace:System;assembly=(System\.Private\.CoreLib|mscorlib|System\.Runtime)$/.test(
          xmlns[prefix],
        ) ||
          xmlns[prefix] === 'http://schemas.microsoft.com/winfx/2006/xaml'),
      'ADAPTER_REQUIRED',
      'arguments',
    );
    const variable = 'mcpArg' + i,
      q = qtypes[type];
    if (check) {
      typedValue(type, expected[k]);
      capture.push('{"' + k + '", ' + variable + '}');
    }
    let value = variable;
    if (arg.direction === 'In') value = typedValue(type, inputs[k]);
    else {
      locals.push('<Variable Name="' + variable + '" x:TypeArguments="' + q + '"/>');
      if (hasInput)
        initial.push(
          '<Assign DisplayName="Initialize ' +
            k +
            '" sap2010:WorkflowViewState.IdRef="Assign_' +
            i +
            '"><Assign.To><OutArgument x:TypeArguments="' +
            q +
            '">[' +
            variable +
            ']</OutArgument></Assign.To><Assign.Value><InArgument x:TypeArguments="' +
            q +
            '">' +
            render(typedValue(type, inputs[k])) +
            '</InArgument></Assign.Value></Assign>',
        );
    }
    const direction = arg.direction + 'Argument';
    bindings.push(
      '<' +
        direction +
        ' x:Key="' +
        k +
        '" x:TypeArguments="' +
        q +
        '">' +
        render(value) +
        '</' +
        direction +
        '>',
    );
  }
  const output =
    'Newtonsoft.Json.JsonConvert.SerializeObject(New Dictionary(Of String,Object) From {{' +
    '"schema","workflow-actual/v1"},{"jobId","' +
    jobId +
    '"},{"planHash","' +
    planHash +
    '"},{"utc",System.DateTime.UtcNow.ToString("o")},{"exceptionType",If(mcpException,String.Empty)},{"outputs",New Dictionary(Of String,Object) From {' +
    capture.join(',') +
    '}}})';
  const ns = [
    'System',
    'System.Activities',
    'System.Activities.Statements',
    'System.Collections.Generic',
    'Microsoft.VisualBasic',
    'UiPath.Core.Activities',
    'Newtonsoft.Json',
  ];
  const legacy = profile?.targetFramework === 'Legacy';
  const core = legacy ? 'mscorlib' : 'System.Private.CoreLib';
  const list = legacy ? 'sco:Collection' : 'scg:List';
  const settings = legacy
    ? legacySettings
    : profile && profile.release !== '2023.10'
      ? 'VisualBasic.Settings="{x:Null}"'
      : '';
  const refs = legacy
    ? [...legacyRefs, 'UiPath.System.Activities', 'Newtonsoft.Json']
    : [
        'System.Activities',
        'System.Collections',
        'System.Linq',
        'System.Linq.Expressions',
        'System.Private.CoreLib',
        'System.Runtime',
        'System.Runtime.Extensions',
        'System.Text.Encoding.Extensions',
        'Microsoft.VisualBasic.Core',
        'Microsoft.VisualBasic',
        'UiPath.System.Activities',
        'Newtonsoft.Json',
      ];
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<Activity xmlns="http://schemas.microsoft.com/netfx/2009/xaml/activities" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:ui="http://schemas.uipath.com/workflow/activities" xmlns:scg="clr-namespace:System.Collections.Generic;assembly=' +
      core +
      '" xmlns:s="clr-namespace:System;assembly=' +
      core +
      '" ' +
      settings +
      ' xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:sap2010="http://schemas.microsoft.com/netfx/2010/xaml/activities/presentation" x:Class="McpVerify" mc:Ignorable="sap2010" sap2010:WorkflowViewState.IdRef="ActivityBuilder_1">',
    '<TextExpression.NamespacesForImplementation><' +
      list +
      ' x:TypeArguments="x:String">' +
      ns.map((n) => '<x:String>' + n + '</x:String>').join('') +
      '</' +
      list +
      '></TextExpression.NamespacesForImplementation>',
    '<TextExpression.ReferencesForImplementation><' +
      list +
      ' x:TypeArguments="AssemblyReference">' +
      refs.map((n) => '<AssemblyReference>' + n + '</AssemblyReference>').join('') +
      '</' +
      list +
      '></TextExpression.ReferencesForImplementation>',
    '<Sequence DisplayName="Verify selected workflow" sap2010:WorkflowViewState.IdRef="Sequence_1">',
    '<Sequence.Variables><Variable Name="mcpException" x:TypeArguments="x:String"/>',
    ...locals,
    '</Sequence.Variables>',
    ...initial,
    '<TryCatch DisplayName="Capture invocation exception type" sap2010:WorkflowViewState.IdRef="TryCatch_1"><TryCatch.Try>',
    '<ui:InvokeWorkflowFile WorkflowFileName="' +
      xml(target.replaceAll('/', '\\')) +
      '" ContinueOnError="False" UnSafe="False"' +
      (profile && profile.release !== '2023.10' ? '' : ' LogEntry="No" LogExit="No"') +
      ' DisplayName="Invoke target once" sap2010:WorkflowViewState.IdRef="InvokeWorkflowFile_1">',
    '<ui:InvokeWorkflowFile.Arguments>',
    ...bindings,
    '</ui:InvokeWorkflowFile.Arguments></ui:InvokeWorkflowFile>',
    '</TryCatch.Try><TryCatch.Catches><Catch x:TypeArguments="s:Exception"><ActivityAction x:TypeArguments="s:Exception">',
    '<ActivityAction.Argument><DelegateInArgument Name="mcpThrown" x:TypeArguments="s:Exception"/></ActivityAction.Argument>',
    '<Assign sap2010:WorkflowViewState.IdRef="Assign_301"><Assign.To><OutArgument x:TypeArguments="x:String">[mcpException]</OutArgument></Assign.To>',
    '<Assign.Value><InArgument x:TypeArguments="x:String">[mcpThrown.GetBaseException().GetType().FullName]</InArgument></Assign.Value></Assign>',
    '</ActivityAction></Catch></TryCatch.Catches></TryCatch>',
    '<ui:WriteTextFile DisplayName="Capture observed outputs" FileName="' +
      render(str(path)) +
      '" Text="' +
      render(output) +
      '" Encoding="utf-8" sap2010:WorkflowViewState.IdRef="WriteTextFile_1"/>',
    '</Sequence>',
    '</Activity>',
    '',
  ].join('\n');
}
function canonical(obj: Record<string, Value>) {
  return Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, obj[k]]),
  );
}
export type Ticket = {
  project: string;
  revision?: string;
  baseHash: string;
  test: TestCase;
  planHash: string;
  hash: string;
  job: string;
  jobId: string;
  used: boolean;
};
export type Build = typeof studioPrepare;
export async function prepareTest(
  root: string,
  p: Registered,
  a: TestArgs,
  job: string,
  id: string,
  signal?: AbortSignal,
  build: Build = studioPrepare,
  web: WebProfile = 'web23',
) {
  const source = snapshot(p);
  requireOk(source.baseHash === a.baseHash, 'STALE_FILE', 'test_source');
  const meta = source.meta;
  requireOk(meta.designOptions?.outputType === 'Process', 'PROCESS_REQUIRED', 'test_source');
  requireOk(
    Object.hasOwn(source.files, a.file) && !/^[{[]/.test(a.file),
    'WORKFLOW_NOT_FOUND',
    'test_source',
  );
  requireOk(
    !Object.keys(source.files).some((f) => f.toLowerCase() === entry.toLowerCase()),
    'ENTRY_COLLISION',
    'test_source',
  );
  requireOk(meta.dependencies?.['UiPath.System.Activities'], 'SYSTEM_PACKAGE_REQUIRED', 'dependencies');
  const args = { project: p.name, packages: [], mode: 'Build' as const };
  const base = studioPlan(p, args);
  const signature = inspectWorkflow(p.dir, a.file);
  requireOk(signature.code === 'WORKFLOW_OK', 'FIX_WORKFLOW_FIRST', 'signature');
  const test = {
    target: a.file,
    inputs: canonical(a.inputs),
    expected: canonical(a.expected),
    expectedException: a.expectedException,
  };
  const planHash = sha({ version: 2, profile: source.profile, base: base.plan.planHash, test });
  if (a.mode === 'Build') requireOk(planHash === a.planHash, 'STALE_PLAN', 'test_plan');
  const harness = renderHarness(
    test,
    signature.arguments as Params[],
    signature.xmlns as Record<string, string>,
    id,
    planHash,
    join(job, 'actual.json'),
    source.profile,
  );
  const dir = stage(p.dir, newDir(join(job, 'fixture')), source.files);
  writeFileSync(join(dir, entry), harness, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  // Studio manage handles packages. Register one temporary test entry only on this copy.
  const entries = meta.entryPoints ?? [];
  requireOk(
    Array.isArray(entries) &&
      !entries.some(
        (x) => typeof x.filePath !== 'string' || x.filePath.toLowerCase() === entry.toLowerCase(),
      ),
    'INVALID_ENTRYPOINTS',
    'entry',
  );
  meta.entryPoints = [...entries, { filePath: entry, uniqueId: randomUUID(), input: [], output: [] }];
  save(join(dir, 'project.json'), meta);
  const inspect = inspectWorkflow(dir, entry);
  requireOk(
    inspect.code === 'WORKFLOW_OK' && (inspect.invocations as unknown[]).length === 1,
    'INVALID_HARNESS',
    'inspect',
  );
  const fixture = { ...p, dir };
  const bp = studioPlan(fixture, args);
  const targetDiagnostics = (signature.diagnostics as { code: string }[])
    .filter((d) => d.code.startsWith('INJECT_JS_'));
  const summary = {
    ...summarizeCase(test),
    ...(targetDiagnostics.length ? { targetDiagnostics } : {}),
    profile: source.profile,
    project: p.name,
    revision: a.revision,
    baseHash: a.baseHash,
    planHash,
    entry,
    fixture: 'fixture/src/McpVerify.xaml',
    robotRun: false,
    verified: false,
    robotEnabled: !!p.robotTargets?.includes(a.file),
  };
  requireOk(snapshot(p).baseHash === a.baseHash, 'STALE_FILE', 'after_plan');
  if (a.mode === 'Plan') return { summary: { code: 'TEST_PLAN_READY', ...summary } };
  const built = await build(root, fixture, { ...args, planHash: bp.plan.planHash }, job, signal, web);
  requireOk(
    built.code === 'STUDIO_BUILD_OK' && 'packageHash' in built && built.packageHash,
    'INVALID_BUILD',
    'studio',
  );
  requireOk(snapshot(p).baseHash === a.baseHash, 'STALE_FILE', 'after_build');
  const ticket: Ticket = {
    project: p.name,
    revision: a.revision,
    baseHash: a.baseHash,
    test,
    planHash,
    hash: built.packageHash,
    job,
    jobId: id,
    used: false,
  };
  return {
    ticket,
    summary: {
      ...summary,
      code: 'TEST_BUILT',
      packageHash: ticket.hash,
      buildJob: id,
      warnings: 'warnings' in built ? built.warnings : undefined,
    },
  };
}
export function assertOutputs(
  ticket: Ticket,
  report: unknown,
  started: number,
  ended: number,
  expose = false,
) {
  const r = report as {
    schema: string;
    jobId: string;
    planHash: string;
    utc: string;
    exceptionType: string;
    outputs: Record<string, Value>;
  };
  requireOk(
    r &&
      r.schema === 'workflow-actual/v1' &&
      r.jobId === ticket.jobId &&
      r.planHash === ticket.planHash &&
      typeof r.utc === 'string' &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z$/.test(r.utc) &&
      Date.parse(r.utc) >= started &&
      Date.parse(r.utc) <= ended &&
      r.outputs &&
      !Array.isArray(r.outputs) &&
      typeof r.outputs === 'object',
  );
  const keys = Object.keys(ticket.test.expected);
  requireOk(Object.keys(r.outputs).length === keys.length && keys.every((k) => Object.hasOwn(r.outputs, k)));
  requireOk(typeof r.exceptionType === 'string' && r.exceptionType.length <= 300);
  if (r.exceptionType || ticket.test.expectedException) {
    const observed = /^[A-Za-z0-9_.+]+$/.test(r.exceptionType)
      ? r.exceptionType
      : r.exceptionType
        ? 'OTHER'
        : 'NONE';
    const passed = !!ticket.test.expectedException && ticket.test.expectedException === r.exceptionType;
    return {
      code: passed ? 'ACTIVITY_VERIFIED' : r.exceptionType ? 'ACTIVITY_FAILED' : 'ASSERTION_FAILED',
      verified: passed,
      robotRun: true,
      ...(observed === 'UiPath.Core.UninitializedNodeException' ? { next: 'CHECK_UI_TARGET' } : {}),
      checks: [
        {
          argument: 'exceptionType',
          actual: observed,
          expected: ticket.test.expectedException ?? 'NONE',
          passed,
          reason: passed ? 'PASS' : 'EXCEPTION_MISMATCH',
        },
      ],
    };
  }
  const checks = keys.map((k) => {
    const actual = r.outputs[k],
      expected = ticket.test.expected[k];
    requireOk(actual === null || ['string', 'boolean', 'number'].includes(typeof actual));
    const passed = expected === actual;
    const safe = (v: Value) => (expose && (typeof v !== 'string' || v.length <= 1024) ? v : undefined);
    return {
      argument: k,
      passed,
      reason: passed ? 'PASS' : typeof actual !== typeof expected ? 'TYPE_MISMATCH' : 'VALUE_MISMATCH',
      actual: safe(actual),
      expected: safe(expected),
    };
  });
  const verified = checks.every((c) => c.passed);
  return { code: verified ? 'ACTIVITY_VERIFIED' : 'ASSERTION_FAILED', verified, robotRun: true, checks };
}
export async function runTest(
  root: string,
  p: Registered,
  t: Ticket,
  hash: string,
  signal?: AbortSignal,
  worker: typeof launch = launch,
) {
  requireOk(p.name === t.project && hash === t.hash, 'INVALID_BUILD', 'package');
  requireOk(!t.used, 'ALREADY_CONSUMED', 'run');
  requireOk(p.robotTargets?.includes(t.test.target), 'ROBOT_NOT_ENABLED', 'policy');
  const src = snapshot(p);
  requireOk(src.baseHash === t.baseHash, 'STALE_FILE', 'before_run');
  requireOk(!signal?.aborted, 'CANCELLED', 'before_launch');
  if (worker === launch) requireOk(process.platform === 'win32', 'BLOCKED', 'windows_required');
  const args = ['-JobDir', t.job, '-JobId', t.jobId, '-PackageHash', t.hash, '-TimeoutSeconds', '300'];
  const studio = studioDir(src.profile);
  if (studio) args.push('-StudioDir', studio);
  const started = Date.now();
  t.used = true;
  const exit = await worker(root, 'Invoke-BusinessRun.ps1', args, 390, false);
  const file = join(t.job, 'robot.json');
  requireOk(existsSync(file), 'INCONCLUSIVE', 'missing_status');
  const r = readJson(file, 65536);
  requireOk(r.jobId === t.jobId && r.packageHash === t.hash);
  if (exit !== 0 || r.code !== 'OK' || r.stage !== 'done') {
    const legal = ['BLOCKED', 'ROBOT_FAILED', 'TIMEOUT', 'BUSY', 'INVALID_BUILD', 'INVALID_EVIDENCE'];
    throw new Stop(
      legal.includes(r.code) ? r.code : 'INCONCLUSIVE',
      /^[a-z-]{1,30}$/.test(r.stage) ? r.stage : 'robot',
    );
  }
  if (worker === launch || r.robotVersion !== undefined)
    requireOk(validTool(src.profile, r.robotVersion), 'INVALID_EVIDENCE', 'robot_version');
  const actual = join(t.job, 'actual.json'),
    start = Date.parse(r.startedUtc),
    end = Date.parse(r.finishedUtc);
  requireOk(
    digest(actual) === r.actualHash && start >= started - 1000 && end >= start && end <= Date.now() + 1000,
  );
  const result = assertOutputs(t, readJson(actual), start, end, !!p.shareResults);
  requireOk(snapshot(p).baseHash === t.baseHash, 'STALE_FILE', 'after_run');
  return {
    ...result,
    profile: src.profile,
    robotVersion: r.robotVersion,
    buildJob: t.jobId,
    project: p.name,
    entry,
    packageHash: t.hash,
    planHash: t.planHash,
    target: t.test.target,
  };
}
