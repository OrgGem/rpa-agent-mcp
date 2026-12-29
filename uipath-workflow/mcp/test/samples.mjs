// Synthetic v2 records for unit tests only. Never substitute these for Robot output.
import { randomUUID } from 'node:crypto';

export function makeRequest(overrides = {}) {
  return {
    in_RunId: randomUUID().replaceAll('-', ''),
    in_Mode: 'normal',
    in_Exercise: false,
    in_OrderCode: 'TEST-104',
    in_PageSelector: '',
    in_RootSelector: '',
    in_Tag: 'BUTTON',
    in_SelectedId: '',
    in_Check: 'Identity',
    in_Attribute: '',
    in_Expected: '',
    ...overrides,
  };
}

function row(pass, activity, expected, ordersClicks, actual = expected) {
  const reason = !actual ? 'MISSING_ACTUAL' : actual === expected ? 'PASS' : 'VALUE_MISMATCH';
  return {
    pass,
    activity,
    expected,
    actual,
    matchCount: 1,
    identityOk: true,
    ordersClicks,
    controlClicks: ordersClicks === -1 ? -1 : 0,
    passed: reason === 'PASS',
    reason,
  };
}

function observation(pass, target, tag, id, selector) {
  return {
    pass,
    target,
    tag,
    matchCount: 1,
    currentId: id,
    resolvedId: id,
    verified: true,
    nativeSelector: "<webctrl id='" + id + "' />",
    selector,
  };
}

function stop(report, state, step) {
  return Object.assign(report, {
    state,
    step,
    errorType: 'System.InvalidOperationException',
    verified: false,
  });
}

function unresolved(report, target, tag, alternatives) {
  report.lastMatchCount = alternatives.length;
  report.observations.push({ pass: 1, target, matchCount: alternatives.length, verified: false });
  if (!alternatives.length) {
    return stop(
      report,
      report.selectedId ? 'STALE_SELECTION' : 'NOT_FOUND',
      'Count candidates with Find Children',
    );
  }
  report.candidatesTruncated = alternatives.length > 20;
  report.candidates = alternatives.slice(0, 20).map(({ id, label }) => ({
    tag,
    id,
    aaname: label,
    nativeSelector: "<webctrl id='" + id + "' />",
    verified: false,
  }));
  return stop(report, 'AMBIGUOUS', 'Capture up to 20 native candidates');
}

export function makeReport(request, { id, actual, alternatives, web = 'web23' } = {}) {
  const attached = Boolean(request.in_PageSelector.trim());
  const mode = attached ? 'attach' : request.in_Mode.trim().toLowerCase() || 'normal';
  const exercise = !attached && request.in_Exercise;
  const orderCode = exercise ? request.in_OrderCode.trim().toUpperCase() || 'TEST-104' : '';
  const check = attached
    ? request.in_Check.trim().toLowerCase() || 'identity'
    : exercise
      ? 'lookup'
      : 'gettext';
  const root = attached ? request.in_RootSelector.trim() : "<webctrl tag='DIV' id='orders-panel' />";
  const app = web === 'chrome23' ? 'chrome.exe' : 'msedge.exe';
  const browserSelector = attached
    ? request.in_PageSelector.trim()
    : "<html app='" + app + "' title='SelectorProbe Lab - Orders' url='http://127.0.0.1:18763/?mode=" +
      mode +
      "' />";
  const status = { 'TEST-104': 'Đã giao', 'TEST-105': 'Đang xử lý', 'TEST-404': 'Không có bản ghi' };
  const expected = attached
    ? request.in_Expected.trim()
    : exercise
      ? orderCode + ' | ' + status[orderCode]
      : 'Sẵn sàng';
  const report = {
    schema: 'selector-probe/v2',
    jobId: request.in_RunId,
    utc: new Date().toISOString().replace('Z', '0000Z'),
    profile: web,
    mode,
    state: 'VERIFIED',
    step: 'Finished',
    errorType: null,
    passesCompleted: 0,
    readOnly: !exercise,
    clickAttempted: false,
    ordersClicks: attached ? -1 : 0,
    controlClicks: attached ? -1 : 0,
    orderCode,
    result: '',
    browserSelector,
    root,
    rootSource: attached ? 'supplied' : 'fixture',
    verifiedField: 'selector',
    lastMatchCount: 1,
    observations: [],
    checks: [],
    expected,
    verified: true,
    check,
    attribute: request.in_Attribute.trim().toLowerCase(),
    selectedId: request.in_SelectedId.trim(),
    polls: 0,
    candidates: [],
    candidatesTruncated: false,
  };
  if (attached) {
    const tag = request.in_Tag.trim().toUpperCase() || 'BUTTON';
    if (alternatives) return unresolved(report, 'element', tag, alternatives);
    id ??= report.selectedId || 'submit';
    const activity = check === 'gettext' ? 'GetText' : 'GetAttribute';
    if (check === 'identity') report.expected = id;
    report.result = actual ?? (report.expected || 'Observed');
    report.verified = Boolean(report.expected);
    report.state = report.verified ? 'VERIFIED_CURRENT_PAGE' : 'OBSERVED_ONLY';
    for (const pass of [1, 2]) {
      report.observations.push(
        observation(pass, 'element', tag, id, root + "<webctrl tag='" + tag + "' id='" + id + "' />"),
      );
      if (report.expected) {
        const checkRow = row(pass, activity, report.expected, -1, report.result);
        report.checks.push(checkRow);
        if (!checkRow.passed) return stop(report, 'ASSERTION_FAILED', 'Verify ' + activity);
      }
      report.passesCompleted++;
    }
    return report;
  }
  if (mode === 'wrongroot') {
    report.lastMatchCount = 0;
    return stop(report, 'ROOT_NOT_FOUND', 'Find every matching root in document body');
  }
  const scope = (mode === 'iframe' ? "<webctrl tag='IFRAME' id='orders-frame' />" : '') + root;
  for (const pass of [1, 2, 3]) {
    report.observations.push(
      observation(
        pass,
        'orderCode',
        'INPUT',
        'field-test-' + pass,
        scope + "<webctrl tag='INPUT' name='order-code' />",
      ),
    );
    if (mode === 'missing') return unresolved(report, 'search', 'BUTTON', []);
    if (mode === 'duplicate')
      return unresolved(
        report,
        'search',
        'BUTTON',
        ['action-test-a', 'action-test-b'].map((id) => ({ id, label: 'Tra cứu' })),
      );
    report.observations.push(
      observation(
        pass,
        'search',
        'BUTTON',
        'action-test-' + pass,
        scope + "<webctrl tag='BUTTON' innertext='Tra cứu' />",
      ),
    );
    report.observations.push(
      observation(
        pass,
        'result',
        'SPAN',
        'order-result',
        scope + "<webctrl tag='SPAN' id='order-result' />",
      ),
    );
    report.checks.push(row(pass, 'GetText', 'Sẵn sàng', 0));
    report.passesCompleted++;
  }
  report.result = expected;
  if (exercise) {
    Object.assign(report, { state: 'SMOKE_OK', polls: 2, clickAttempted: true, ordersClicks: 1 });
    report.checks.push(
      row(3, 'TypeInto', orderCode, 0),
      row(3, 'Click', '1', 1),
      row(3, 'GetText', expected, 1),
    );
  }
  return report;
}
