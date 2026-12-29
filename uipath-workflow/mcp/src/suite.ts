import type { WebProfile } from './web.js';
import { join } from 'node:path';
import { Stop, plain, readJson, requireOk } from './files.js';
import { validateEvidence } from './evidence.js';

const modes = [
  'normal',
  'swapped',
  'duplicate',
  'missing',
  'wrongroot',
  'slow',
  'iframe',
  'normal',
  'normal',
];
const stops: Record<string, string> = {
  duplicate: 'AMBIGUOUS',
  missing: 'NOT_FOUND',
  wrongroot: 'ROOT_NOT_FOUND',
};
// Read the PowerShell-audited archive again. Never follow paths from report content.
export function replaySuite(
  dir: string,
  sid: string,
  exercise: boolean,
  start: number,
  end: number,
  jobs: Set<string>,
  web: WebProfile = 'web23',
) {
  let index = -1;
  try {
    plain(dir, false);
    const n = exercise ? 9 : 7;
    const suite = readJson(join(dir, 'SelectorProbe-suite-' + sid + '.json'));
    const stamp = Date.parse(suite.utc);
    requireOk(
      suite.schema === 'selector-suite/v1' &&
        suite.suiteId === sid &&
        suite.exercise === exercise &&
        suite.passed === true &&
        suite.step === 'finished' &&
        !suite.errorType &&
        !suite.failure &&
        suite.planned === n &&
        suite.completed === n &&
        suite.passedCount === n &&
        stamp >= start &&
        stamp <= end &&
        Array.isArray(suite.cases) &&
        suite.cases.length === n,
    );
    let after = start,
      activityChecks = 0,
      observations = 0;
    const ids = new Set<string>();
    for (const [i, c] of suite.cases.entries()) {
      index = i;
      const mode = modes[i],
        id = c.jobId,
        code = i === 7 ? 'TEST-105' : i === 8 ? 'TEST-404' : 'TEST-104';
      const wanted = stops[mode] ?? (exercise ? 'SMOKE_OK' : 'VERIFIED');
      requireOk(typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) && id !== sid && !jobs.has(id));
      jobs.add(id);
      const row = readJson(join(dir, 'SelectorProbe-' + id + '.json'));
      const replay = validateEvidence(
        row,
        {
          in_RunId: id,
          in_Exercise: exercise,
          in_OrderCode: code,
          in_Mode: mode,
          in_PageSelector: '',
          in_RootSelector: '',
          in_SelectedId: '',
          in_Tag: 'BUTTON',
          in_Check: 'Identity',
          in_Attribute: '',
          in_Expected: '',
        },
        after,
        web,
      );
      requireOk(
        replay.state === wanted &&
          c.mode === mode &&
          c.code === code &&
          c.state === wanted &&
          c.expectedState === wanted &&
          c.passed === true &&
          c.verified === replay.verified &&
          c.actual === replay.actual &&
          c.expected === replay.actual,
      );
      after = Date.parse(row.utc);
      requireOk(after <= stamp);
      for (const o of row.observations) {
        if (!o.verified || o.target === 'result') continue;
        requireOk(!ids.has(o.currentId));
        ids.add(o.currentId);
      }
      activityChecks += replay.checks.length;
      observations += row.observations.length;
    }
    return { suiteId: sid, passedCount: n, activityChecks, observations };
  } catch {
    throw new Stop(
      'INVALID_EVIDENCE',
      (exercise ? 'exercise' : 'readonly') + (index < 0 ? '_summary' : '_case_' + (index + 1)),
    );
  }
}
