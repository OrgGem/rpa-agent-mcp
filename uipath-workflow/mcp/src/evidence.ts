/** Validate the v2 report independently of UiPath's verdict. Never return native selectors. */
import { webProfiles, type WebProfile } from './web.js';
export type ProbeRequest = {
  in_RunId: string;
  in_Mode: string;
  in_Exercise: boolean;
  in_OrderCode: string;
  in_PageSelector: string;
  in_RootSelector: string;
  in_Tag: string;
  in_SelectedId: string;
  in_Check: string;
  in_Attribute: string;
  in_Expected: string;
};

type Candidate = {
  target: string;
  tag: string;
  id: string;
  label: string;
  selector: string;
  verified: boolean;
};
type Check = { activity: string; passed: boolean; reason: string };
// Robot exception messages, raw selectors and labels must stay on the worker.
const probeSteps = new Map([
  ['Validate inputs', 'VALIDATE_INPUTS'],
  ['Attach existing browser', 'ATTACH_BROWSER'],
  ['Open Edge with UiPath extension', 'OPEN_BROWSER'],
  ['Open Chrome with UiPath extension', 'OPEN_BROWSER'],
  ['Find Chrome lab marker', 'FIND_LAB_MARKER'],
  ['Read Chrome lab marker', 'READ_LAB_MARKER'],
  ['Resolve document body', 'RESOLVE_BODY'],
  ['Read document body tag', 'READ_BODY_TAG'],
  ['Check local URL before refresh', 'CHECK_URL_BEFORE_REFRESH'],
  ['Refresh Edge', 'REFRESH_BROWSER'],
  ['Refresh Chrome', 'REFRESH_BROWSER'],
  ['Enter current browser scope', 'BROWSER_SCOPE'],
  ['Check local URL before reading the page', 'CHECK_URL_BEFORE_READ'],
  ['Verify mode marker', 'VERIFY_MODE'],
  ['Check initial click counters', 'CHECK_INITIAL_CLICKS'],
  ['Resolve body in bound tab', 'RESOLVE_BOUND_BODY'],
  ['Find every matching root in document body', 'FIND_ROOT'],
  ['Count candidates with Find Children', 'FIND_CHILDREN'],
  ['Capture up to 20 native candidates', 'LIST_CANDIDATES'],
  ['Read native selector and identity', 'READ_SELECTOR'],
  ['Resolve saved selector with Find Element', 'RESOLVE_ELEMENT'],
  ['Extract with GetText', 'GET_TEXT'],
  ['Extract with GetAttribute', 'GET_ATTRIBUTE'],
]);
const probeErrors = new Set([
  'UiPath.Core.UninitializedNodeException',
  'UiPath.Core.SelectorNotFoundException',
  'UiPath.Core.InvalidSelectorException',
  'UiPath.Core.ElementOperationException',
  'System.TimeoutException',
]);
export type RobotDiagnostic = { step: string; errorType: string };
export type ProbeResult = {
  robotDiagnostic?: RobotDiagnostic;
  state: string;
  verified: boolean;
  matchCount: number;
  actual: string;
  expected: string;
  failure: string;
  candidates: Candidate[];
  checks: Check[];
};

type RecordJson = Record<string, unknown>;

function requireEvidence(condition: unknown): asserts condition {
  if (!condition) throw new Error('INVALID_EVIDENCE');
}

function record(value: unknown): RecordJson {
  requireEvidence(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value as RecordJson;
}

function fields(row: RecordJson, expected: RecordJson): void {
  for (const [name, value] of Object.entries(expected)) {
    requireEvidence(Object.hasOwn(row, name) && row[name] === value);
  }
}

function rows(value: unknown, max: number): RecordJson[] {
  requireEvidence(Array.isArray(value) && value.length <= max);
  return Array.from(value, record);
}

function str(value: unknown, nonempty = false): string {
  requireEvidence(typeof value === 'string' && (!nonempty || value.trim() !== ''));
  return value;
}

function count(value: unknown, max = 2147483647, min = 0): number {
  requireEvidence(typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max);
  return value;
}

function checkTime(value: unknown, startedMs: number): void {
  const utc = str(value);
  // UtcNow.ToString("o") uses seven decimals. Also accept millisecond precision.
  requireEvidence(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}(?:\d{4})?Z$/.test(utc));
  const ms = Date.parse(utc);
  requireEvidence(Number.isSafeInteger(startedMs) && startedMs >= 0 && startedMs <= ms && ms <= Date.now());
  requireEvidence(new Date(ms).toISOString() === utc.slice(0, 23) + 'Z');
}

const ready = 'Sẵn sàng';
const statuses = new Map([
  ['TEST-104', 'Đã giao'],
  ['TEST-105', 'Đang xử lý'],
  ['TEST-404', 'Không có bản ghi'],
]);
const labRoot = "<webctrl tag='DIV' id='orders-panel' />";
const frame = "<webctrl tag='IFRAME' id='orders-frame' />";
const targets = [
  {
    target: 'orderCode',
    tag: 'INPUT',
    attr: 'name',
    label: 'order-code',
    pattern: /^field-[a-z0-9]+-[a-z0-9]+$/,
  },
  {
    target: 'search',
    tag: 'BUTTON',
    attr: 'innertext',
    label: 'Tra cứu',
    pattern: /^action-[a-z0-9]+-[a-z0-9]+$/,
  },
  { target: 'result', tag: 'SPAN', attr: 'id', label: 'order-result', pattern: /^order-result$/ },
];
const negativeModes = new Map([
  ['duplicate', 'AMBIGUOUS'],
  ['missing', 'NOT_FOUND'],
  ['wrongroot', 'ROOT_NOT_FOUND'],
]);
const failures = new Set([
  'ROBOT_ERROR',
  'WRONG_ORIGIN',
  'WRONG_PAGE',
  'UNEXPECTED_CLICK',
  'WRONG_ROOT',
  'ROOT_NOT_FOUND',
  'AMBIGUOUS_ROOT',
  'NOT_FOUND',
  'AMBIGUOUS',
  'STALE_SELECTION',
  'NEEDS_INDICATION',
  'IDENTITY_MISMATCH',
  'SELECTOR_DRIFT',
  'STALE_DOCUMENT',
  'STALE_TARGET',
  'ASSERTION_FAILED',
  'UNVERIFIED',
  'INVALID_SCOPE',
  'INVALID_ACTION',
  'INVALID_CHECK',
  'INVALID_SELECTION',
  'INVALID_MODE',
]);

function context(request: ProbeRequest, web: WebProfile) {
  const { app } = webProfiles[web];
  const jobId = str(request.in_RunId);
  requireEvidence(/^[a-zA-Z0-9_-]{1,60}$/.test(jobId) && typeof request.in_Exercise === 'boolean');
  const lab = !request.in_PageSelector.trim();
  const mode = lab ? request.in_Mode.trim().toLowerCase() || 'normal' : 'attach';
  const code = request.in_OrderCode.trim().toUpperCase() || 'TEST-104';
  const exercise = request.in_Exercise;
  const root = lab ? labRoot : request.in_RootSelector.trim();
  const page = lab
    ? "<html app='" + app + "' title='SelectorProbe Lab - Orders' url='http://127.0.0.1:18763/?mode=" +
      mode +
      "' />"
    : request.in_PageSelector.trim();
  const tag = request.in_Tag.trim().toUpperCase() || 'BUTTON';
  const selected = request.in_SelectedId.trim();
  const attr = request.in_Attribute.trim().toLowerCase();
  const read = request.in_Check.trim().toLowerCase() || 'identity';
  const expected = lab
    ? exercise
      ? code + ' | ' + statuses.get(code)
      : ready
    : request.in_Expected.trim();
  if (lab) {
    requireEvidence(
      statuses.has(code) &&
        (negativeModes.has(mode) || ['normal', 'iframe', 'swapped', 'slow'].includes(mode)),
    );
    requireEvidence(
      !request.in_RootSelector.trim() &&
        !request.in_Expected.trim() &&
        !selected &&
        !attr &&
        read === 'identity',
    );
  } else {
    // Mirror Invoke-Activity's single-app selector. A second app must never authorize another browser.
    const attached = /^<html app='([^']+)' title='[\p{L}\p{M}\p{N}_ .:(),/|+-]{1,120}' \/>$/u.exec(page);
    requireEvidence(!exercise && attached?.[1] === app);
    requireEvidence(/^<webctrl [^<>]+\/>$/.test(root) && /^[A-Z][A-Z0-9-]{0,24}$/.test(tag));
    requireEvidence(!selected || /^[\p{L}\p{M}\p{N}_.:-]{1,80}$/u.test(selected));
    requireEvidence(
      ['identity', 'gettext', 'getattribute'].includes(read) && !(read === 'identity' && expected),
    );
    requireEvidence(
      read === 'getattribute' ? ['id', 'name', 'aaname', 'role', 'title', 'tag'].includes(attr) : !attr,
    );
  }
  return { jobId, mode, lab, root, page, tag, attr, read, expected, selected, exercise, code };
}
type Context = ReturnType<typeof context>;

// Only the last pass supplies the current IDs. Rebuild every relative selector from
// its authorized scope, then check every earlier observation against the same rule.
function replay(observations: RecordJson[], ctx: Context, verified: boolean): Candidate[] {
  const latest = new Map<string, Candidate>();
  const seen = new Set<string>();
  for (const [index, row] of observations.entries()) {
    const id = str(row.currentId, true);
    const spec = ctx.lab
      ? targets[index % 3]
      : {
          target: 'element',
          tag: ctx.tag,
          attr: 'id',
          label: id,
          pattern: /^[\p{L}\p{M}\p{N}_ .:-]{1,80}$/u,
        };
    const { target, tag, attr, label, pattern } = spec;
    requireEvidence(pattern.test(id));
    if (ctx.lab && target !== 'result') {
      requireEvidence(!seen.has(id));
      seen.add(id);
    } else if (!ctx.lab) {
      requireEvidence(!ctx.selected || ctx.selected === id);
      requireEvidence(!latest.has(target) || latest.get(target)?.id === id);
    }
    const pass = 1 + Math.floor(index / (ctx.lab ? 3 : 1));
    const selector =
      (ctx.mode === 'iframe' ? frame : '') +
      ctx.root +
      "<webctrl tag='" +
      tag +
      "' " +
      attr +
      "='" +
      label +
      "' />";
    fields(row, { pass, target, tag, matchCount: 1, verified: true, resolvedId: id, selector });
    str(row.nativeSelector, true);
    latest.set(target, { target, tag, id, label, selector, verified });
  }
  return Array.from(latest.values());
}

function alternatives(list: RecordJson[], ctx: Context, targetIndex: number): Candidate[] {
  const spec = targets[targetIndex];
  const tag = ctx.lab ? spec.tag : ctx.tag;
  const seen = new Set<string>();
  return list.map((row) => {
    fields(row, { tag, verified: false });
    const id = str(row.id);
    const label = str(row.aaname);
    requireEvidence(label.length <= 120);
    // Attach candidate attributes may be unavailable. No candidate in a
    // shortlist counts as a verified selector, even if it has a unique ID.
    str(row.nativeSelector, ctx.lab);
    if (ctx.lab) {
      requireEvidence(spec.pattern.test(id) && !seen.has(id));
      seen.add(id);
    } else if (ctx.selected && id) requireEvidence(id === ctx.selected);
    return { target: ctx.lab ? spec.target : 'element', tag, id, label, selector: '', verified: false };
  });
}

function checkPlan(ctx: Context, expected: string) {
  if (!ctx.lab) {
    if (!expected) return [];
    const activity = ctx.read === 'gettext' ? 'GetText' : 'GetAttribute';
    return [1, 2].map((pass) => ({ pass, activity, expected, ordersClicks: -1 }));
  }
  const plan = [1, 2, 3].map((pass) => ({ pass, activity: 'GetText', expected: ready, ordersClicks: 0 }));
  if (ctx.exercise)
    plan.push(
      { pass: 3, activity: 'TypeInto', expected: ctx.code, ordersClicks: 0 },
      { pass: 3, activity: 'Click', expected: '1', ordersClicks: 1 },
      { pass: 3, activity: 'GetText', expected, ordersClicks: 1 },
    );
  return plan;
}

function checkRows(list: RecordJson[], ctx: Context, expected: string, assertionFailed = false): Check[] {
  const plan = checkPlan(ctx, expected);
  requireEvidence(list.length <= plan.length);
  return list.map((row, index) => {
    const spec = plan[index];
    const lastFailed = assertionFailed && index === list.length - 1;
    const actual = str(row.actual);
    const matchCount = count(row.matchCount);
    const orders = count(row.ordersClicks, 2147483647, -1);
    const control = count(row.controlClicks, 2147483647, -1);
    requireEvidence(typeof row.identityOk === 'boolean');
    if (!ctx.lab) requireEvidence(orders === -1 && control === -1);
    // Recompute VerifyResult.xaml's first failure; neither 'passed' nor 'reason'
    // is by itself authoritative.
    const reason =
      matchCount === 0
        ? 'NOT_FOUND'
        : matchCount > 1
          ? 'AMBIGUOUS'
          : !row.identityOk
            ? 'IDENTITY_MISMATCH'
            : ctx.lab && (orders < 0 || control < 0)
              ? 'INVALID_COUNTERS'
              : orders !== spec.ordersClicks || control !== (ctx.lab ? 0 : -1)
                ? 'UNEXPECTED_CLICK'
                : !actual.trim()
                  ? 'MISSING_ACTUAL'
                  : actual !== spec.expected
                    ? 'VALUE_MISMATCH'
                    : 'PASS';
    const passed = reason === 'PASS';
    requireEvidence(passed !== lastFailed);
    fields(row, { pass: spec.pass, activity: spec.activity, expected: spec.expected, passed, reason });
    return { activity: spec.activity, passed, reason };
  });
}

export function validateEvidence(report: unknown, request: ProbeRequest, startedMs: number, web: WebProfile = 'web23'): ProbeResult {
  const r = record(report);
  const ctx = context(request, web);
  const { lab, mode, exercise, read, selected } = ctx;
  checkTime(r.utc, startedMs);
  fields(r, {
    schema: 'selector-probe/v2',
    jobId: ctx.jobId,
    profile: web,
    mode,
    root: ctx.root,
    rootSource: lab ? 'fixture' : 'supplied',
    browserSelector: ctx.page,
    verifiedField: 'selector',
    readOnly: !exercise,
    check: lab ? (exercise ? 'lookup' : 'gettext') : read,
    attribute: ctx.attr,
    selectedId: selected,
    orderCode: exercise ? ctx.code : '',
  });
  const state = str(r.state, true);
  const step = str(r.step, true);
  const matchCount = count(r.lastMatchCount);
  const passes = count(r.passesCompleted, lab ? 3 : 2);
  const polls = count(r.polls, 20);
  const actual = str(r.result);
  const expected = str(r.expected);
  const observations = rows(r.observations, lab ? 9 : 2);
  const list = rows(r.candidates, 20);
  const checks = rows(r.checks, lab ? (exercise ? 6 : 3) : 2);
  const identity = !lab && read === 'identity';
  if (!identity) requireEvidence(expected === ctx.expected);
  const result: ProbeResult = {
    state,
    verified: false,
    matchCount,
    actual,
    expected,
    failure: state,
    candidates: [],
    checks: [],
  };
  const terminal = lab
    ? exercise
      ? 'SMOKE_OK'
      : 'VERIFIED'
    : identity || ctx.expected
      ? 'VERIFIED_CURRENT_PAGE'
      : 'OBSERVED_ONLY';
  const negative = negativeModes.get(mode);
  const finished = state === terminal;
  const ambiguous = state === 'AMBIGUOUS';
  const clickCount = count(r.ordersClicks, 1, -1);
  const controlCount = count(r.controlClicks, 0, -1);
  requireEvidence(typeof r.clickAttempted === 'boolean');
  if (!exercise) requireEvidence(!r.clickAttempted && polls === 0);
  if (!lab) requireEvidence(clickCount === -1 && controlCount === -1);
  if (polls || clickCount === 1) requireEvidence(r.clickAttempted);
  if (!ambiguous) requireEvidence(list.length === 0);
  fields(r, { candidatesTruncated: list.length > 0 && list.length < matchCount });

  if (finished) {
    const verified = state !== 'OBSERVED_ONLY';
    requireEvidence(!negative && (r.errorType === null || r.errorType === ''));
    fields(r, {
      step: 'Finished',
      verified,
      passesCompleted: lab ? 3 : 2,
      lastMatchCount: 1,
      clickAttempted: exercise,
      ordersClicks: lab ? Number(exercise) : -1,
      controlClicks: lab ? 0 : -1,
    });
    requireEvidence((exercise ? polls > 0 : polls === 0) && observations.length === (lab ? 9 : 2));
    const candidates = replay(observations, ctx, verified);
    if (identity || ctx.attr === 'id') requireEvidence(actual === candidates[0].id);
    requireEvidence(actual.trim() && actual === actual.trim() && (!verified || actual === expected));
    requireEvidence(checks.length === checkPlan(ctx, expected).length);
    return { ...result, verified, candidates, failure: '', checks: checkRows(checks, ctx, expected) };
  }

  requireEvidence(failures.has(state) && r.verified === false);
  if (state === 'ROBOT_ERROR') {
    const error = str(r.errorType, true);
    result.robotDiagnostic = {
      step: probeSteps.get(step) ?? 'OTHER',
      errorType: probeErrors.has(error) ? error : 'OTHER',
    };
  } else {
    fields(r, { errorType: 'System.InvalidOperationException' });
    if (web === 'chrome23' && lab && state === 'WRONG_PAGE' &&
        (step === 'Read Chrome lab marker' || step === 'Read document body tag')) {
      result.robotDiagnostic = { step: probeSteps.get(step)!, errorType: 'System.InvalidOperationException' };
    }
  }

  if (lab && negative && state !== 'ROBOT_ERROR') {
    requireEvidence(state === negative && !actual && passes === 0 && !checks.length);
    requireEvidence(clickCount === 0 && controlCount === 0 && !r.clickAttempted && !polls);
    requireEvidence(matchCount === (ambiguous ? 2 : 0));
    requireEvidence(observations.length === (mode === 'wrongroot' ? 0 : 2));
    if (observations.length) replay(observations.slice(0, 1), ctx, false);
  }
  const rootFailure = state === 'ROOT_NOT_FOUND' || state === 'AMBIGUOUS_ROOT';
  const missing = state === 'NOT_FOUND' || (state === 'STALE_SELECTION' && matchCount === 0);
  if (rootFailure || ambiguous || missing) {
    requireEvidence(!r.clickAttempted && !polls);
    if (lab) requireEvidence(clickCount === 0 && controlCount === 0);
    if (rootFailure) {
      requireEvidence(step === 'Find every matching root in document body');
      requireEvidence(state === 'ROOT_NOT_FOUND' ? matchCount === 0 : matchCount > 1);
    } else {
      requireEvidence(ambiguous ? matchCount > 1 : matchCount === 0);
      if (missing) requireEvidence(state === (selected ? 'STALE_SELECTION' : 'NOT_FOUND'));
      const lateStop = exercise && /^Recheck live (INPUT|BUTTON) before action$/.test(step);
      if (!lateStop) {
        requireEvidence(
          step ===
            (ambiguous ? 'Capture up to 20 native candidates' : 'Count candidates with Find Children'),
        );
        const last = record(observations.at(-1));
        const targetIndex = (observations.length - 1) % 3;
        const target = lab ? targets[targetIndex].target : 'element';
        fields(last, { target, pass: passes + 1, matchCount, verified: false });
        requireEvidence(list.length === Math.min(20, matchCount));
        result.candidates = alternatives(list, ctx, targetIndex);
      } else requireEvidence(!negative && list.length === 0);
    }
    if (!lab) {
      requireEvidence(passes < 2 && observations.length === passes + Number(!rootFailure));
      const prior = replay(observations.slice(0, passes), ctx, false);
      if (identity) requireEvidence(expected === (prior[0]?.id ?? ''));
      requireEvidence(checks.length === (expected ? passes : 0));
      requireEvidence(!passes ? !actual : !expected || actual === expected);
    }
  }
  const assertionFailed = state === 'ASSERTION_FAILED';
  if (assertionFailed) {
    const last = record(checks.at(-1));
    requireEvidence(step === 'Verify ' + str(last.activity));
    fields(last, { matchCount, ordersClicks: clickCount, controlClicks: controlCount });
    if (!lab) {
      requireEvidence(!identity && !!expected && passes < 2 && checks.length === passes + 1);
      requireEvidence(
        observations.length === checks.length && matchCount === 1 && last.identityOk === true,
      );
      replay(observations, ctx, false);
      requireEvidence(last.actual === actual);
    }
  }
  result.checks = checkRows(checks, ctx, expected, assertionFailed);
  return result;
}
