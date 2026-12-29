import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { verifyBuild } from '../dist/native.js';
import { newDir, save, readJson, fresh, sourceFiles, digest } from '../dist/files.js';
import { makeRequest, makeReport } from './samples.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url)).replace(/[\/\\]$/, '');
const iso = () => new Date().toISOString();

function fixture(t, web = 'web23') {
  const is24 = web === 'web24';
  const version = is24 ? '2024.10.10' : '2023.10.15';
  const start = Date.now(),
    runs = mkdtempSync(join(tmpdir(), 'suite archive '));
  t.after(() => rmSync(runs, { recursive: true, force: true }));
  const runId = fresh(),
    base = newDir(join(runs, runId)),
    file = join(base, 'verification.json');
  const source = Object.fromEntries(sourceFiles.map((f) => [f, digest(join(root, is24 ? 'SelectorProbe24' : web === 'chrome23' ? 'SelectorProbeChrome23' : 'SelectorProbe', f))]));
  const pkg = join(newDir(join(base, 'feed')), 'SelectorProbe.1.2.123.432.nupkg');
  writeFileSync(pkg, 'synthetic package, inert');
  const r = {
    schema: 'selector-verification/v1',
    startedUtc: iso(),
    runId,
    source,
    mode: 'Full',
    webProfile: web,
    tools: { Studio: version, StudioCli: version, Robot: version },
    stage: 'done',
    project: { Passed: true },
    verdict: 'FULL_PASS',
    fullVerified: true,
    robotState: 'EVIDENCE_OK',
    studioAnalysis: 'PASS',
    cliAnalysis: 'NOT_REQUESTED',
    exits: { 'studio-analyze': 0, 'studio-publish': 0, 'robot-readonly': 0, 'robot-exercise': 0 },
    package: { version: '1.2.123.432', path: pkg, sha256: digest(pkg) },
    suites: [],
  };
  const paths = [];
  for (const exercise of [false, true]) {
    const n = exercise ? 9 : 7,
      suiteId = fresh(),
      startedUtc = iso(),
      cases = [];
    const dir = newDir(join(base, exercise ? 'robot-exercise' : 'robot-readonly'));
    for (const [i, mode] of [
      'normal',
      'swapped',
      'duplicate',
      'missing',
      'wrongroot',
      'slow',
      'iframe',
      'normal',
      'normal',
    ]
      .slice(0, n)
      .entries()) {
      const code = i === 7 ? 'TEST-105' : i === 8 ? 'TEST-404' : 'TEST-104';
      const req = makeRequest({ in_Mode: mode, in_OrderCode: code, in_Exercise: exercise });
      const sample = JSON.parse(JSON.stringify(makeReport(req, {web})).replaceAll('-test-', '-test' + i + '-'));
      sample.profile = web;
      const { jobId, state, verified, result } = sample;
      const path = join(dir, 'SelectorProbe-' + jobId + '.json');
      save(path, sample);
      paths.push(path);
      cases.push({
        jobId,
        mode,
        code,
        state,
        verified,
        passed: true,
        actual: result,
        expected: result,
        expectedState: state,
      });
    }
    save(join(dir, 'SelectorProbe-suite-' + suiteId + '.json'), {
      schema: 'selector-suite/v1',
      exercise,
      suiteId,
      passed: true,
      step: 'finished',
      planned: n,
      completed: n,
      passedCount: n,
      cases,
      utc: iso(),
      errorType: null,
      failure: '',
    });
    r.suites.push({
      suiteId,
      startedUtc,
      verified: true,
      exercise,
      evidence: {
        SuiteId: suiteId,
        Passed: true,
        PassedCount: n,
        Exercise: exercise,
        ActivityChecks: exercise ? 36 : 12,
        Observations: exercise ? 58 : 40,
      },
    });
  }
  r.finishedUtc = iso();
  save(file, r);
  return { check: () => verifyBuild(root, runs, 'Full', start, 0, false, web), r, file, paths, pkg };
}
test('Full checks both suites, every activity and archived selector, rejects wrong click under passing summary', (t) => {
  const { check, paths } = fixture(t);
  const result = check();
  assert.deepEqual(result.suites, [7, 9]);
  assert.deepEqual(
    result.evidence.map((s) => s.activityChecks),
    [12, 36],
  );
  const bad = readJson(paths[9]);
  bad.controlClicks = 1;
  save(paths[9], bad);
  assert.throws(check, (e) => e.code === 'INVALID_EVIDENCE' && e.stage === 'exercise_case_3');
});
test('missing per-case evidence, duplicate suite, bad CLI exit and package replacement block Full', (t) => {
  const { check, r, file, paths, pkg } = fixture(t);
  const id = r.suites[1].suiteId;
  r.suites[1].suiteId = r.suites[0].suiteId;
  save(file, r);
  assert.throws(check, /INVALID_EVIDENCE/);
  r.suites[1].suiteId = id;
  r.exits['studio-publish'] = 1;
  save(file, r);
  assert.throws(check, /INVALID_EVIDENCE/);
  r.exits['studio-publish'] = 0;
  save(file, r);
  writeFileSync(pkg, 'substituted');
  assert.throws(check, /INVALID_EVIDENCE/);
  r.package.sha256 = digest(pkg);
  save(file, r);
  rmSync(paths[6]);
  assert.throws(check, (e) => e.stage === 'readonly_case_7');
});

test('web24 rejects a web23 build, mixed native toolchains and cross-profile case receipts', (t) => {
  const { check, r, file, paths } = fixture(t, 'web24');
  assert.deepEqual(check().suites, [7, 9]);
  save(file, { ...r, webProfile: 'web23' });
  assert.throws(check, { code: 'INVALID_EVIDENCE', stage: 'profile' });
  for (const key of ['Studio', 'StudioCli', 'Robot']) {
    save(file, { ...r, tools: { ...r.tools, [key]: '2023.10.15' } });
    assert.throws(check, { code: 'INVALID_EVIDENCE', stage: 'tool_versions' });
  }
  save(file, r);
  save(paths[0], { ...readJson(paths[0]), profile: 'web23' });
  assert.throws(check, { code: 'INVALID_EVIDENCE', stage: 'readonly_case_1' });
});

test('chrome23 rejects Edge evidence even with identical Studio and dependencies', (t) => {
  const { check, r, file, paths } = fixture(t, 'chrome23');
  assert.deepEqual(check().suites, [7, 9]);
  save(file, { ...r, webProfile: 'web23' });
  assert.throws(check, { code: 'INVALID_EVIDENCE', stage: 'profile' });
  save(file, r);
  const sample = readJson(paths[0]);
  sample.browserSelector = sample.browserSelector.replace('chrome.exe', 'msedge.exe');
  save(paths[0], sample);
  assert.throws(check, { code: 'INVALID_EVIDENCE', stage: 'readonly_case_1' });
});
