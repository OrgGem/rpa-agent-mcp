import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEvidence } from '../dist/evidence.js';
import { makeReport, makeRequest } from './samples.mjs';

const started = Date.now() - 1000;
const attach = (options = {}) =>
  makeRequest({
    in_PageSelector: "<html app='msedge.exe' title='Hóa đơn' />",
    in_RootSelector: "<webctrl tag='DIV' id='orders' />",
    ...options,
  });

function rejectCorruption(request, mutations, options) {
  for (const mutate of mutations) {
    const report = makeReport(request, options);
    mutate(report);
    assert.throws(
      () => validateEvidence(report, request, started),
      { message: 'INVALID_EVIDENCE' },
      String(mutate),
    );
  }
}

test('read-only lab checks independent replays, scoped candidates and the last live IDs', () => {
  for (const in_Mode of ['normal', 'swapped', 'slow', 'iframe']) {
    const request = makeRequest({ in_Mode });
    const result = validateEvidence(makeReport(request), request, started);
    assert.deepEqual(
      [result.state, result.verified, result.actual, result.failure],
      ['VERIFIED', true, 'Sẵn sàng', ''],
    );
    assert.deepEqual(result.checks, Array(3).fill({ activity: 'GetText', passed: true, reason: 'PASS' }));
    assert.deepEqual(
      result.candidates.map((c) => [c.target, c.id, c.verified]),
      [
        ['orderCode', 'field-test-3', true],
        ['search', 'action-test-3', true],
        ['result', 'order-result', true],
      ],
    );
    const scope =
      (in_Mode === 'iframe' ? "<webctrl tag='IFRAME' id='orders-frame' />" : '') +
      "<webctrl tag='DIV' id='orders-panel' />";
    assert.equal(result.candidates[1].selector, scope + "<webctrl tag='BUTTON' innertext='Tra cứu' />");
    assert.ok(result.candidates.every((c) => !('nativeSelector' in c)));
  }
});

test('smoke checks the lookup mapping and all six activities', () => {
  for (const [in_OrderCode, status] of [
    ['TEST-104', 'Đã giao'],
    ['TEST-105', 'Đang xử lý'],
    ['TEST-404', 'Không có bản ghi'],
  ]) {
    const request = makeRequest({ in_Exercise: true, in_OrderCode });
    const report = makeReport(request);
    report.polls = 20;
    const result = validateEvidence(report, request, started);
    assert.equal(result.state, 'SMOKE_OK');
    assert.equal(result.verified, true);
    assert.equal(result.actual, in_OrderCode + ' | ' + status);
    assert.deepEqual(
      result.checks.map((c) => c.activity),
      ['GetText', 'GetText', 'GetText', 'TypeInto', 'Click', 'GetText'],
    );
  }
});

test('reject stale/future/malformed reports, wrong run, scope and forged verdicts', () => {
  const request = makeRequest();
  rejectCorruption(request, [
    (r) => {
      r.schema = 'selector-probe/v1';
    },
    (r) => {
      r.profile = 'wrong';
    },
    (r) => {
      r.utc = new Date(started - 1).toISOString();
    },
    (r) => {
      r.utc = 'yesterday';
    },
    (r) => {
      r.utc = new Date(Date.now() + 300000).toISOString();
    },
    (r) => {
      r.utc = r.utc.replace('Z', '+00:00');
    },
    (r) => {
      r.jobId += 'x';
    },
    (r) => {
      r.browserSelector += '*';
    },
    (r) => {
      r.rootSource = 'supplied';
    },
    (r) => {
      r.mode = 'swapped';
    },
    (r) => {
      r.root = '';
    },
    (r) => {
      r.verifiedField = 'nativeSelector';
    },
    (r) => {
      r.state = 'SMOKE_OK';
    },
    (r) => {
      r.errorType = 'System.Exception';
    },
    (r) => {
      r.verified = 'true';
    },
    (r) => {
      r.result = r.expected = 'fake';
    },
    (r) => {
      r.result = '';
    },
    (r) => {
      delete r.checks;
    },
    (r) => {
      r.passesCompleted = 2;
    },
    (r) => {
      r.checks.pop();
    },
    (r) => {
      r.candidatesTruncated = true;
    },
    (r) => {
      r.lastMatchCount = '1';
    },
    (r) => {
      r.controlClicks = 1;
    },
    (r) => {
      r.clickAttempted = true;
    },
    (r) => {
      r.observations.splice(4, 1);
    },
    (r) => {
      r.observations[1].selector = r.observations[1].nativeSelector;
    },
    (r) => {
      r.observations[2].pass = 2;
    },
    (r) => {
      r.observations[5].nativeSelector = ' ';
    },
    (r) => {
      r.observations[6].currentId = r.observations[6].resolvedId = r.observations[0].currentId;
    },
    (r) => {
      r.observations[7].currentId = r.observations[7].resolvedId = 'fixed-id';
    },
    (r) => {
      r.observations[7].resolvedId = 'action-other-id';
    },
    (r) => {
      r.observations[8].verified = false;
    },
    (r) => {
      r.observations[8].matchCount = 2;
    },
    (r) => {
      r.observations[8].target = 'element';
    },
  ]);
  for (const value of [null, 1, 'report', {}, undefined, []]) {
    assert.throws(() => validateEvidence(value, request, started), /INVALID_EVIDENCE/);
  }
});

test('smoke rejects extra clicks, unverified reads, off-by-one counts and expected-value forgery', () => {
  rejectCorruption(makeRequest({ in_Exercise: true }), [
    (r) => {
      r.polls = 0;
    },
    (r) => {
      r.polls = 21;
    },
    (r) => {
      r.polls = 1.5;
    },
    (r) => {
      r.orderCode = 'TEST-404';
    },
    (r) => {
      r.readOnly = true;
    },
    (r) => {
      r.clickAttempted = false;
    },
    (r) => {
      r.ordersClicks = 2;
    },
    (r) => {
      r.controlClicks = 1;
    },
    (r) => {
      r.checks[0].reason = 'FAIL';
    },
    (r) => {
      r.checks[1].passed = false;
    },
    (r) => {
      r.checks[2].controlClicks = 1;
    },
    (r) => {
      r.checks[3].ordersClicks = 1;
    },
    (r) => {
      r.checks[3].activity = 'Click';
    },
    (r) => {
      r.checks[3].actual = r.checks[3].expected = 'TEST-404';
    },
    (r) => {
      r.checks[4].ordersClicks = 0;
    },
    (r) => {
      r.checks[4].identityOk = 'true';
    },
    (r) => {
      r.checks[4].matchCount = 2;
    },
    (r) => {
      r.checks[5].actual = '';
    },
    (r) => {
      r.checks[5].actual = r.checks[5].expected = r.expected = r.result = 'TEST-104 | other';
    },
  ]);
});

test('lab stop cases return no verified candidates and still require a clean click budget', () => {
  for (const in_Exercise of [true, false]) {
    for (const [in_Mode, state, count] of [
      ['duplicate', 'AMBIGUOUS', 2],
      ['missing', 'NOT_FOUND', 0],
      ['wrongroot', 'ROOT_NOT_FOUND', 0],
    ]) {
      const request = makeRequest({ in_Mode, in_Exercise });
      const result = validateEvidence(makeReport(request), request, started);
      assert.deepEqual(
        [result.state, result.failure, result.verified, result.matchCount],
        [state, state, false, count],
      );
      assert.equal(result.candidates.length, count);
      assert.ok(result.candidates.every((c) => !c.verified && !c.selector && c.target === 'search'));
      rejectCorruption(request, [
        (r) => {
          r.ordersClicks = 1;
        },
        (r) => {
          r.clickAttempted = true;
        },
        (r) => {
          r.verified = true;
        },
        (r) => {
          r.passesCompleted = 1;
        },
      ]);
      const forged = makeReport(makeRequest({ ...request, in_Mode: 'normal' }));
      forged.mode = in_Mode;
      forged.browserSelector = forged.browserSelector.replace('mode=normal', 'mode=' + in_Mode);
      assert.throws(() => validateEvidence(forged, request, started), /INVALID_EVIDENCE/);
    }
  }
  rejectCorruption(makeRequest({ in_Mode: 'duplicate' }), [
    (r) => {
      r.candidates[0].verified = true;
    },
    (r) => {
      r.candidates.pop();
    },
    (r) => {
      r.candidates[0].id = r.candidates[1].id;
    },
    (r) => {
      r.candidates[1].nativeSelector = '';
    },
  ]);
});

test('attach requires two matching passes, scoped identity and a trusted expected value', () => {
  for (const [in_Check, in_Attribute, in_Expected, expected] of [
    ['Identity', '', '', 'submit'],
    ['GetText', '', 'Tra cứu', 'Tra cứu'],
    ['GetAttribute', 'Title', 'Tra cứu', 'Tra cứu'],
    ['GetAttribute', 'id', 'submit', 'submit'],
  ]) {
    const request = attach({
      in_Check,
      in_Attribute,
      in_Expected,
      in_SelectedId: 'submit',
      in_Tag: 'button',
    });
    const result = validateEvidence(makeReport(request), request, started);
    assert.deepEqual(
      [result.state, result.verified, result.actual, result.expected],
      ['VERIFIED_CURRENT_PAGE', true, expected, expected],
    );
    assert.deepEqual(
      result.checks.map((c) => c.activity),
      Array(2).fill(in_Check === 'GetText' ? 'GetText' : 'GetAttribute'),
    );
    assert.equal(
      result.candidates[0].selector,
      request.in_RootSelector + "<webctrl tag='BUTTON' id='submit' />",
    );
    rejectCorruption(request, [
      (r) => {
        r.selectedId = 'changed';
      },
      (r) => {
        r.root = 'another root';
      },
      (r) => {
        r.observations.pop();
      },
      (r) => {
        r.observations[0].tag = 'SPAN';
      },
      (r) => {
        r.observations[1].resolvedId = 'other';
      },
      (r) => {
        r.observations[1].selector += '*';
      },
      (r) => {
        r.checks[1].actual = expected.toUpperCase();
      },
      (r) => {
        r.result = 'other';
      },
      (r) => {
        r.ordersClicks = 0;
      },
      (r) => {
        r.checks[1].controlClicks = 0;
      },
      (r) => {
        r.attribute = 'name';
      },
      (r) => {
        r.checks.splice(0);
      },
      (r) => {
        r.readOnly = false;
      },
      (r) => {
        r.checks[0].identityOk = false;
      },
      (r) => {
        r.checks[1].pass = 1;
      },
    ]);
  }
  const request = attach({ in_SelectedId: 'wanted' });
  assert.throws(
    () => validateEvidence(makeReport(request, { id: 'other' }), request, started),
    /INVALID_EVIDENCE/,
  );
});

test('an unasserted read is observed only, and still needs two good identity observations and a value', () => {
  const request = attach({ in_Check: 'GetText' });
  const result = validateEvidence(makeReport(request, { actual: 'Fresh' }), request, started);
  assert.deepEqual([result.state, result.actual, result.verified], ['OBSERVED_ONLY', 'Fresh', false]);
  assert.equal(result.candidates[0].verified, false);
  assert.deepEqual(result.checks, []);
  rejectCorruption(request, [
    (r) => {
      r.state = 'VERIFIED_CURRENT_PAGE';
      r.verified = true;
    },
    (r) => {
      r.result = ' ';
    },
    (r) => {
      r.observations[1] = makeReport(request, { id: 'changed' }).observations[1];
    },
    (r) => {
      r.observations[0].nativeSelector = '';
    },
    (r) => {
      delete r.result;
    },
  ]);
});

test('ambiguous attach preserves bounded choices, never grants a usable selector', () => {
  const request = attach();
  const alternatives = Array.from({ length: 23 }, (_, i) => ({ id: 'target' + i, label: 'Choice ' + i }));
  const result = validateEvidence(makeReport(request, { alternatives }), request, started);
  assert.equal(result.state, 'AMBIGUOUS');
  assert.equal(result.matchCount, 23);
  assert.equal(result.candidates.length, 20);
  assert.deepEqual(result.candidates[1], {
    target: 'element',
    tag: 'BUTTON',
    label: 'Choice 1',
    id: 'target1',
    selector: '',
    verified: false,
  });
  rejectCorruption(
    request,
    [
      (r) => {
        r.candidatesTruncated = false;
      },
      (r) => {
        r.candidates[0].verified = true;
      },
      (r) => {
        r.candidates[0].tag = 'A';
      },
      (r) => {
        r.candidates.pop();
      },
      (r) => {
        r.lastMatchCount = 12;
      },
    ],
    { alternatives },
  );
});

test('stale selection, absent targets and failed activities stop without an exported selector', () => {
  for (const in_SelectedId of ['', 'old']) {
    const request = attach({ in_SelectedId });
    const result = validateEvidence(makeReport(request, { alternatives: [] }), request, started);
    assert.equal(result.failure, in_SelectedId ? 'STALE_SELECTION' : 'NOT_FOUND');
    assert.equal(result.verified, false);
    assert.deepEqual(result.candidates, []);
  }
  const request = attach({ in_Check: 'GetText', in_Expected: 'Tra cứu' });
  for (const actual of ['tra cứu', '']) {
    const result = validateEvidence(makeReport(request, { actual }), request, started);
    assert.equal(result.failure, 'ASSERTION_FAILED');
    assert.equal(result.verified, false);
    assert.deepEqual(result.candidates, []);
    assert.deepEqual(result.checks, [
      { activity: 'GetText', passed: false, reason: actual ? 'VALUE_MISMATCH' : 'MISSING_ACTUAL' },
    ]);
    rejectCorruption(
      request,
      [
        (r) => {
          r.checks[0].reason = 'PASS';
        },
        (r) => {
          r.verified = true;
        },
      ],
      { actual },
    );
  }
});

test('partial failures cannot promote completed observations or page-provided states', () => {
  const request = attach();
  const report = makeReport(request);
  Object.assign(report, {
    state: 'ROBOT_ERROR',
    verified: false,
    step: 'Attach existing browser',
    errorType: 'System.Exception',
    passesCompleted: 0,
    lastMatchCount: 0,
    observations: [],
    checks: [],
    result: '',
    expected: '',
  });
  const result = validateEvidence(report, request, started);
  assert.equal(result.verified, false);
  assert.equal(result.failure, 'ROBOT_ERROR');
  assert.deepEqual(result.candidates, []);
  report.state = 'private page data';
  assert.throws(() => validateEvidence(report, request, started), { message: 'INVALID_EVIDENCE' });
});

test('a second-pass ambiguity never retains a verified choice from the first pass', () => {
  const request = attach();
  const prior = makeReport(request);
  const report = makeReport(request, {
    alternatives: [
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two' },
    ],
  });
  report.observations[0].pass = 2;
  report.observations.unshift(prior.observations[0]);
  report.checks = [prior.checks[0]];
  Object.assign(report, { passesCompleted: 1, result: prior.result, expected: prior.expected });
  const result = validateEvidence(report, request, started);
  assert.equal(result.verified, false);
  assert.deepEqual(
    result.candidates.map((c) => [c.id, c.verified, c.selector]),
    [
      ['one', false, ''],
      ['two', false, ''],
    ],
  );
  report.expected = 'another id';
  assert.throws(() => validateEvidence(report, request, started), /INVALID_EVIDENCE/);
});

test('reject forged assertion success even when the report internally agrees with itself', () => {
  const request = attach({ in_Check: 'GetAttribute', in_Attribute: 'name', in_Expected: 'action' });
  const different = makeReport({ ...request, in_Expected: 'untrusted' });
  assert.throws(() => validateEvidence(different, request, started), /INVALID_EVIDENCE/);
  const identityRequest = attach();
  const report = makeReport(identityRequest);
  report.expected = report.result = 'another';
  for (const check of report.checks) check.expected = check.actual = 'another';
  assert.throws(() => validateEvidence(report, identityRequest, started), /INVALID_EVIDENCE/);
});

test('partial logical failure cannot mask an unrequested click', () => {
  const request = makeRequest({ in_Exercise: false });
  const report = makeReport(request);
  Object.assign(report, {
    state: 'UNEXPECTED_CLICK',
    step: 'Verify click counters',
    verified: false,
    errorType: 'System.InvalidOperationException',
    ordersClicks: 1,
  });
  assert.throws(() => validateEvidence(report, request, started), /INVALID_EVIDENCE/);
});
