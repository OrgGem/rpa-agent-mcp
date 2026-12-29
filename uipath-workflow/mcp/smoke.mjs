// Standalone MCP client for the bundled server. Only --lab and --full run Robot.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';

const flags = new Set(process.argv.slice(2));
const usage = 'node mcp/smoke.mjs [--static] [--lab | --full]';
if (flags.has('--help')) {
  console.log(usage);
  console.log('Mặc định chỉ kiểm tra MCP và cấu hình. --static chạy kiểm tra PowerShell.');
  console.log('--lab chạy Robot, nhập và bấm trên trang mẫu. --full chạy thêm bộ Full trước khi thử lab.');
  process.exit(0);
}
if ([...flags].some((x) => !['--static', '--lab', '--full'].includes(x))) {
  console.error(usage);
  process.exit(2);
}

const full = flags.has('--full');
const lab = full || flags.has('--lab');
const protocolVersion = '2025-06-18';
const toolNames = [
  'activity_schema',
  'project_compatibility',
  'workflow_open',
  'workflow_write',
  'workflow_verify',
  'workflow_run',
  'workflow_inspect',
  'studio_prepare',
  'project_inspect',
  'project_check',
  'xaml_plan',
  'xaml_repair',
  'uia_inspect',
  'uia_verify',
  'activity_run',
  'uia_invalidate',
  'job_status',
];
const web = process.env.SELECTORPROBE_PROFILE ?? 'web23';
if (!['web23', 'web24', 'chrome23'].includes(web)) {
  console.error('Invalid SELECTORPROBE_PROFILE. Expected web23, web24 or chrome23.');
  process.exit(2);
}
const required = web === 'web24' ? {
  profile: web,
  studioVersion: '24.10.10.0',
  targetFramework: 'Windows',
  expressionLanguage: 'VisualBasic',
  dependencies: { 'UiPath.System.Activities': '[24.10.7]', 'UiPath.UIAutomation.Activities': '[24.10.12]' },
} : {
  profile: web,
  studioVersion: '23.10.15.0',
  targetFramework: 'Windows',
  expressionLanguage: 'VisualBasic',
  dependencies: { 'UiPath.System.Activities': '[23.10.6]', 'UiPath.UIAutomation.Activities': '[23.10.17]' },
};
const server = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {
  windowsHide: true,
  shell: false,
  stdio: ['pipe', 'pipe', 'ignore'],
});
const lines = createInterface({ input: server.stdout, crlfDelay: Infinity });
const responses = lines[Symbol.asyncIterator]();
const shutdown = new Promise((resolve) => {
  server.once('error', () => resolve(-1));
  server.once('close', (code) => resolve(code));
});
server.stdin.on('error', () => lines.close());

let sequence = 0;
let phase = 'initialize';
class Failure extends Error {}
function check(ok, message = 'INVALID_RESPONSE') {
  if (!ok) throw new Failure(message);
}
function send(payload) {
  check(server.stdin.writable, 'SERVER_CLOSED');
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...payload }) + '\n');
}
async function rpc(method, params, limit = 30) {
  const id = ++sequence;
  send({ id, method, params });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Failure('TIMEOUT')), limit * 1000);
  });
  try {
    for (;;) {
      const { value, done } = await Promise.race([responses.next(), timeout]);
      check(!done, 'SERVER_CLOSED');
      const message = JSON.parse(value);
      check(message?.jsonrpc === '2.0');
      if (message.id === undefined && message.method?.startsWith('notifications/')) continue;
      check(message.id === id && message.result && !message.error, 'RPC_ERROR');
      return message.result;
    }
  } finally {
    clearTimeout(timer);
  }
}

// Never print payloads, selectors, page text, candidate IDs, file paths or child logs.
const knownCodes = new Set([
  'BLOCKED',
  'BUSY',
  'FAILED',
  'INCONCLUSIVE',
  'TIMEOUT',
  'PROFILE_MISMATCH',
  'REPAIR_AVAILABLE',
  'INTEGRITY_FAILED',
  'SOURCE_CHANGED',
  'INVALID_REPORT',
  'INVALID_BUILD',
  'INVALID_EVIDENCE',
  'ROBOT_FAILED',
  'ROBOT_ERROR',
  'ASSERTION_FAILED',
  'STALE_TARGET',
  'INVALID_ARGUMENT',
  'LOCAL_ERROR',
  'NATIVE_FAILED',
  'AMBIGUOUS',
  'NOT_FOUND',
  'ROOT_NOT_FOUND',
]);
const stages = new Set([
  'windows_required',
  'host_config',
  'powershell',
  'quarantine',
  'studio',
  'robot',
  'native',
  'worker_exit',
  'build',
  'report',
  'missing_status',
  'candidate',
  'archive',
]);
async function call(name, args, expected, limit) {
  phase = name;
  const reply = await rpc('tools/call', { name, arguments: args }, limit);
  const body = reply.structuredContent;
  check(body && reply.content?.[0]?.type === 'text' && same(body, JSON.parse(reply.content[0].text)));
  if (body.code !== expected) {
    if (/^[a-f0-9]{32}$/.test(body.jobId)) console.error('jobId=' + body.jobId);
    const code = knownCodes.has(body.code) ? body.code : 'UNEXPECTED_RESULT';
    throw new Failure(code + (stages.has(body.stage) ? ' / ' + body.stage : ''));
  }
  check(reply.isError === ['INVALID_ARGUMENT', 'STALE_TARGET', 'NOT_FOUND'].includes(expected));
  return body;
}

async function basic() {
  const hello = await rpc('initialize', {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: 'selectorprobe-smoke', version: '3.2.2' },
  });
  check(hello.protocolVersion === protocolVersion && hello.capabilities?.tools);
  send({ method: 'notifications/initialized' });
  phase = 'tools/list';
  const { tools } = await rpc('tools/list', {});
  check(
    same(tools.map((t) => t.name).sort(), [...toolNames].sort()) &&
      tools.every((t) => t.inputSchema?.type === 'object'),
  );
  const info = await call('project_inspect', {}, 'PROFILE_OK');
  check(info.exact === true && same(info.required, required), 'PROFILE_MISMATCH');
  const plan = await call('xaml_plan', {}, 'NO_CHANGES');
  check(
    same(info.repair, plan) &&
      plan.eligible === false &&
      plan.changes.length === 0 &&
      /^[a-f0-9]{64}$/.test(plan.sourceHash),
  );
  await call('project_inspect', { unknown: true }, 'INVALID_ARGUMENT');
  for (const file of ['SelectorProbe.xaml', 'RunSuite.xaml', 'VerifyResult.xaml']) {
    const x = await call('workflow_inspect', { file }, 'WORKFLOW_OK');
    check(x.staticOnly && x.workflow === file && same(x.dependencies, required.dependencies));
  }
  const p = await call('studio_prepare', {}, 'PLAN_READY');
  check(!p.robotRun && p.changes.length === 0 && p.workflowCount === 3);
  console.log('MCP_OK  17 công cụ, ' + web + ', XAML nguyên bản, từ chối đầu vào sai.');
}

async function projectCheck(mode) {
  const expected = mode === 'Full' ? 'FULL_PASS' : 'STATIC_OK';
  console.log('Đang chạy project_check ' + mode + '…');
  const run = await call(
    'project_check',
    { mode, autoRepair: false },
    expected,
    mode === 'Full' ? 3400 : 120,
  );
  check(
    run.webProfile === web && run.mode === mode &&
      run.fullVerified === (mode === 'Full') &&
      same(run.suites, mode === 'Full' ? [7, 9] : []),
  );
  if (mode === 'Full') check(/^[a-fA-F0-9]{64}$/.test(run.packageHash));
  console.log(expected + (mode === 'Full' ? '  7/7 + 9/9' : '') + '  jobId=' + run.jobId);
}

const issued = new Set();
let generation = -1;
function labResult(r, mode, count) {
  check(r.webProfile === web && r.source === 'UiPath' && r.scope === 'lab' && r.labMode === mode && r.matchCount === count);
  check(Number.isInteger(r.generation) && r.generation > generation && /^[a-f0-9]{32}$/.test(r.jobId));
  generation = r.generation;
}
function verified(r, lookup = false) {
  labResult(r, 'normal', 1);
  check(r.verified === true && r.readOnly === !lookup && r.check === (lookup ? 'Lookup' : 'GetText'));
  check(r.actual === r.expected && r.actual === (lookup ? 'TEST-104 | Đã giao' : 'Sẵn sàng'));
  const checks = ['GetText', 'GetText', 'GetText'];
  if (lookup) checks.push('TypeInto', 'Click', 'GetText');
  check(
    same(
      r.checks,
      checks.map((activity) => ({ activity, passed: true, reason: 'PASS' })),
    ),
  );
  const tokens = {};
  check(r.candidates.length === 3);
  for (const [target, tag] of [
    ['orderCode', 'INPUT'],
    ['search', 'BUTTON'],
    ['result', 'SPAN'],
  ]) {
    const c = r.candidates.find((item) => item.target === target);
    check(
      c?.tag === tag &&
        c.verified === true &&
        c.usable === true &&
        c.selector?.startsWith("<webctrl tag='DIV' id='orders-panel' />"),
    );
    check(/^[a-f0-9]{32}$/.test(c.candidateId) && !issued.has(c.candidateId), 'REUSED_CANDIDATE');
    issued.add(c.candidateId);
    tokens[target] = c.candidateId;
  }
  return tokens;
}
async function exerciseLab() {
  console.log('Đang kiểm tra selector và thao tác trên lab cục bộ…');
  // First discovery can include a native build. Each subsequent call consumes
  // exactly one current token and supplies fresh ones. Never repeat a lookup.
  let tokens = verified(await call('uia_inspect', { scope: 'lab' }, 'VERIFIED', 3800));
  const first = tokens.orderCode;
  for (const target of ['orderCode', 'result', 'search']) {
    tokens = verified(await call('uia_verify', { candidateId: tokens[target] }, 'VERIFIED', 420));
  }
  await call('uia_verify', { candidateId: first }, 'STALE_TARGET');
  const run = await call(
    'activity_run',
    {
      candidateId: tokens.search,
      activity: 'Lookup',
      orderCode: 'TEST-104',
    },
    'SMOKE_OK',
    420,
  );
  verified(run, true);
  check(same(run, await call('job_status', { jobId: run.jobId }, 'SMOKE_OK')));
  for (const [labMode, state, count] of [
    ['duplicate', 'AMBIGUOUS', 2],
    ['missing', 'NOT_FOUND', 0],
  ]) {
    const r = await call('uia_inspect', { scope: 'lab', labMode }, state, 420);
    labResult(r, labMode, count);
    check(
      r.verified === false && r.readOnly === true && r.checks.length === 0 && r.candidates.length === count,
    );
    check(r.candidates.every((c) => !c.verified && !c.usable && !c.candidateId && !c.selector));
  }
  await call('uia_invalidate', {}, 'INVALIDATED');
  console.log(
    'LAB_OK  3 selector, từ chối ID cũ, Lookup TEST-104, duplicate và missing. Lookup jobId=' + run.jobId,
  );
}

try {
  await basic();
  if (full) await projectCheck('Full');
  else if (flags.has('--static')) await projectCheck('Static');
  if (lab) await exerciseLab();
  phase = 'shutdown';
  server.stdin.end();
  const timeout = setTimeout(() => server.kill(), 5000);
  const status = await shutdown;
  clearTimeout(timeout);
  check(status === 0, 'SERVER_EXIT');
} catch (error) {
  const code = error instanceof Failure ? error.message : 'INVALID_RESPONSE';
  console.error('FAIL  ' + phase + ' / ' + code);
  if (lab && !code.startsWith('BLOCKED'))
    console.error('Nếu Robot đã khởi chạy, xác nhận trạng thái job trước khi chạy lại.');
  process.exitCode = 1;
} finally {
  lines.close();
  server.stdin.end();
  if (server.exitCode === null && server.signalCode === null) server.kill();
}
