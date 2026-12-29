import { webProfiles, type WebProfile } from './web.js';
import { replaySuite } from './suite.js';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { Stop, requireOk, readJson, save, pinned, plain, digest, sourceFiles, newDir } from './files.js';
import { validateEvidence, type ProbeRequest, type RobotDiagnostic } from './evidence.js';

export const verdicts = {
  Static: 'STATIC_OK',
  Build: 'BUILD_OK',
  ReadOnly: 'READ_ONLY_OK',
  Full: 'FULL_PASS',
} as const;
export type Mode = keyof typeof verdicts;
export type Check = {
  code: string;
  fullVerified: boolean;
  report?: string;
  suites: number[];
  evidence?: ReturnType<typeof replaySuite>[];
  analysis?: string;
  packageHash?: string;
  runId?: string;
};
export interface Runner {
  check(root: string, dir: string, mode: Mode, web?: WebProfile): Promise<Check>;
  probe(root: string, dir: string, report: string, req: ProbeRequest, web?: WebProfile): Promise<unknown>;
}
const win = process.platform === 'win32';
const pending = join(tmpdir(), 'SelectorProbe-robot-uncertain.txt');
const idPattern = /^[0-9a-f]{32}$/;
const safeStage = (value: unknown) =>
  typeof value === 'string' && /^[a-z-]{1,45}$/.test(value) ? value : 'native';

function hostArgs(web: WebProfile, build: boolean) {
  const a: string[] = [];
  const key = 'UIPATH_STUDIO_DIR_' + webProfiles[web].release.replace('.', '_');
  for (const [path, n] of [
    [process.env[key] || process.env.SELECTORPROBE_STUDIO_DIR, '-StudioDir'],
    [build ? process.env.SELECTORPROBE_CLI : undefined, '-CliPath'],
  ] as const) {
    if (path) {
      requireOk(
        isAbsolute(path) && !path.startsWith('\\\\') && !/["\r\n]/.test(path),
        'BLOCKED',
        'host_config',
      );
      a.push(n, path);
    }
  }
  return a;
}
export function launch(
  root: string,
  script: string,
  args: string[],
  limit: number,
  checkProject = true,
  web: WebProfile = 'web23',
): Promise<number> {
  const ps = win
    ? join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      )
    : process.env.SELECTORPROBE_PWSH || 'pwsh';
  pinned(root, false, checkProject, web);
  return new Promise((resolve, reject) => {
    const p = spawn(
      ps,
      ['-NoProfile', '-NoLogo', '-NonInteractive', '-File', join(root, 'tools', script), ...args],
      {
        env: { ...process.env, POWERSHELL_TELEMETRY_OPTOUT: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1' },
        shell: false,
        windowsHide: true,
        cwd: root,
        stdio: 'ignore',
      },
    );
    // The worker waits on its own per-command limit first. Never clear its Robot quarantine.
    let timedOut = false;
    const t = setTimeout(() => {
      timedOut = true;
      p.kill();
    }, limit * 1000);
    p.once('error', () => {
      clearTimeout(t);
      reject(new Stop('BLOCKED', 'powershell'));
    });
    p.once('close', (code) => {
      clearTimeout(t);
      if (timedOut || code === null) reject(new Stop('INCONCLUSIVE', 'worker_exit'));
      else resolve(code);
    });
  });
}
export function verifyBuild(
  root: string,
  runs: string,
  mode: Mode,
  start: number,
  exit: number,
  cli: boolean,
  web: WebProfile = 'web23',
): Check {
  const ids = readdirSync(runs);
  requireOk(ids.length === 1 && idPattern.test(ids[0]), 'MISSING_VERIFICATION', 'native');
  const run = join(runs, ids[0]);
  plain(run, false);
  const report = join(run, 'verification.json');
  const r = readJson(report);
  requireOk(
    r.schema === 'selector-verification/v1' &&
      r.runId === ids[0] &&
      r.mode === mode &&
      Date.parse(r.startedUtc) >= start - 1000 &&
      Date.parse(r.finishedUtc) >= Date.parse(r.startedUtc) &&
      Date.parse(r.finishedUtc) <= Date.now() + 1000,
  );
  if (exit !== 0)
    throw new Stop(
      exit === 3 || r.robotState === 'NO_CONFIRMED_RESULT'
        ? 'INCONCLUSIVE'
        : exit === 2
          ? 'BLOCKED'
          : 'FAILED',
      safeStage(r.stage),
    );
  requireOk(
    r.verdict === verdicts[mode] &&
      r.stage === 'done' &&
      r.project?.Passed === true &&
      r.fullVerified === (mode === 'Full'),
  );
  pinned(root, false, true, web);
  requireOk(r.webProfile === web, 'INVALID_EVIDENCE', 'profile');
  for (const f of sourceFiles)
    requireOk(digest(join(root, webProfiles[web].folder, f)) === r.source?.[f]);
  const counts = mode === 'Full' ? [7, 9] : mode === 'ReadOnly' ? [7] : [];
  requireOk(Array.isArray(r.suites) && r.suites.length === counts.length);
  const out: Check = {
    code: verdicts[mode],
    fullVerified: r.fullVerified,
    report,
    suites: counts,
    runId: r.runId,
  };
  if (mode === 'Static') return out;
  const release = webProfiles[web].release;
  const matches = (version: unknown) =>
    typeof version === 'string' && version.startsWith(release + '.') && /^202[34]\.10\.\d+(?:\.\d+)?$/.test(version);
  requireOk(
    matches(r.tools?.Studio) &&
      (matches(r.tools.StudioCli) || (release === '2023.10' && r.tools.StudioCli === 'unknown')) &&
      (!cli || matches(r.tools.CliVersion)) && (!counts.length || matches(r.tools.Robot)),
    'INVALID_EVIDENCE', 'tool_versions',
  );
  const exits = ['studio-analyze', ...(cli ? ['uipcli-analyze', 'uipcli-pack'] : ['studio-publish'])];
  if (counts.length) exits.push('robot-readonly');
  if (counts.length > 1) exits.push('robot-exercise');
  requireOk(
    r.studioAnalysis === 'PASS' &&
      r.cliAnalysis === (cli ? 'PASS' : 'NOT_REQUESTED') &&
      exits.every((k) => r.exits?.[k] === 0) &&
      /^1\.2\.\d+\.\d+$/.test(r.package?.version),
  );
  plain(join(run, 'feed'), false);
  const pkg = join(run, 'feed', 'SelectorProbe.' + r.package.version + '.nupkg');
  requireOk(pkg === r.package.path && digest(pkg, 512 * 1024 * 1024) === r.package.sha256);
  const seen = new Set<string>(),
    jobs = new Set<string>();
  const evidence = [];
  for (const [i, count] of counts.entries()) {
    const s = r.suites[i],
      e = s.evidence;
    requireOk(
      r.robotState === 'EVIDENCE_OK' &&
        s.verified === true &&
        s.exercise === (i === 1) &&
        idPattern.test(s.suiteId) &&
        !seen.has(s.suiteId) &&
        e?.SuiteId === s.suiteId &&
        e.Exercise === s.exercise &&
        e.Passed === true &&
        e.PassedCount === count,
    );
    seen.add(s.suiteId);
    const started = Date.parse(s.startedUtc);
    requireOk(started >= Date.parse(r.startedUtc));
    const replay = replaySuite(
      join(run, i ? 'robot-exercise' : 'robot-readonly'),
      s.suiteId,
      i === 1,
      started,
      Date.parse(r.finishedUtc),
      jobs,
      web,
    );
    requireOk(replay.activityChecks === e.ActivityChecks && replay.observations === e.Observations);
    evidence.push(replay);
  }
  return { ...out, evidence, analysis: cli ? 'STUDIO_AND_CLI' : 'STUDIO', packageHash: r.package.sha256 };
}
// SelectorProbe writes a failure report before throwing. A failed CLI can leave
// it in TEMP. Recover only a validated, redacted hint. The failure and lock stand.
export class ProbeFailure extends Stop {
  constructor(public diagnostic: RobotDiagnostic) {
    super('ROBOT_FAILED', 'robot');
  }
}
export function failedProbeDiagnostic(
  req: ProbeRequest, web: WebProfile, started: number, folder = tmpdir(),
): RobotDiagnostic | undefined {
  if (!idPattern.test(req.in_RunId)) return;
  try {
    const file = join(folder, 'SelectorProbe-' + req.in_RunId + '.json');
    const stat = plain(file);
    if (stat.nlink !== 1 || stat.mtimeMs < started - 1 || stat.mtimeMs > Date.now() + 1) return;
    return validateEvidence(readJson(file), req, started, web).robotDiagnostic;
  } catch {
    return undefined;
  }
}

export class Native implements Runner {
  async check(root: string, dir: string, mode: Mode, web: WebProfile = 'web23'): Promise<Check> {
    if (!win && mode !== 'Static') throw new Stop('BLOCKED', 'windows_required');
    if ((mode === 'Full' || mode === 'ReadOnly') && existsSync(pending))
      throw new Stop('BLOCKED', 'quarantine');
    const runs = newDir(join(dir, 'runs'));
    const opts = mode === 'Static' ? [] : hostArgs(web, true);
    const start = Date.now();
    const exit = await launch(
      root,
      'Invoke-Verification.ps1',
      ['-Mode', mode, '-WebProfile', web, '-ResultsDir', runs, '-TimeoutSeconds', '600', ...opts],
      mode === 'Static' ? 60 : 3250,
      true,
      web,
    );
    if (!readdirSync(runs).length && exit !== 0) throw new Stop('BLOCKED', 'powershell');
    try {
      return verifyBuild(root, runs, mode, start, exit, opts.includes('-CliPath'), web);
    } catch (e) {
      if (e instanceof Stop) throw e;
      throw new Stop('INVALID_EVIDENCE', 'verification');
    }
  }
  async probe(root: string, dir: string, report: string, req: ProbeRequest, web: WebProfile = 'web23'): Promise<unknown> {
    if (!win) throw new Stop('BLOCKED', 'windows_required');
    if (existsSync(pending)) throw new Stop('BLOCKED', 'quarantine');
    const input = join(dir, 'request.json');
    save(input, req);
    const opts = hostArgs(web, false);
    const started = Date.now();
    const exit = await launch(
      root,
      'Invoke-Activity.ps1',
      ['-RequestPath', input, '-VerificationPath', report, '-WebProfile', web, '-TimeoutSeconds', '240', ...opts],
      330,
      true,
      web,
    );
    const file = join(dir, 'status.json');
    if (!existsSync(file)) throw new Stop('INCONCLUSIVE', 'missing_status');
    const s = readJson(file, 4096);
    if (exit !== 0 || s.code !== 'OK' || s.stage !== 'done') {
      if (exit === 1 && s.code === 'ROBOT_FAILED' && s.stage === 'robot') {
        const diagnostic = failedProbeDiagnostic(req, web, started);
        if (diagnostic) throw new ProbeFailure(diagnostic);
      }
      const known = [
        'BLOCKED',
        'BUSY',
        'TIMEOUT',
        'INVALID_BUILD',
        'SOURCE_CHANGED',
        'INVALID_REPORT',
        'ROBOT_FAILED',
        'ARCHIVE_FAILED',
        'RUN_ID_EXISTS',
      ];
      throw new Stop(known.includes(s.code) ? s.code : 'NATIVE_FAILED', safeStage(s.stage));
    }
    pinned(root, false, true, web);
    try {
      return readJson(join(dir, 'result.json'));
    } catch {
      throw new Stop('INVALID_EVIDENCE', 'report');
    }
  }
}
