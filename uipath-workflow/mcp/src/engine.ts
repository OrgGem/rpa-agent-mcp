import { webProfiles, type WebProfile } from './web.js';
import { prepareActivity, type SchemaArgs, type Candidate } from './schema.js';
import { audit } from './compatibility.js';
import type { Release } from './profiles.js';
import { openWorkflow, writeWorkflow, snapshot, type WriteArgs, type OpenArgs } from './edit.js';
import { prepareTest, runTest, type Ticket as BusinessTicket, type TestArgs } from './harness.js';
import { inspectWorkflow } from './workflow.js';
import { diagnosticCodes, projects, studioPrepare, type StudioArgs, type Registered } from './studio.js';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { assessRepair, applyRepair, type RepairPlan } from './repair.js';
import { validateEvidence, type ProbeRequest, type ProbeResult } from './evidence.js';
import { Native, ProbeFailure, type Runner, type Mode } from './native.js';
import { Stop, requireOk, fresh, save, newDir, pinned, copyEngine, plain, readJson } from './files.js';
import { tools, scopes, domId, publicText, type Scope, type ToolName } from './tools.js';

export type Reply = Record<string, unknown> & { code: string };
type Target = { scope?: Scope; mode: string; tag: string };
type Ticket = {
  where: Target;
  sourceHash: string;
  expires: number;
  entry: ProbeResult['candidates'][number];
};
type Active = { root: string; sourceHash: string; repairJob?: string; report?: string; buildJob?: string };
type Job = { id: string; dir: string; signal?: AbortSignal; info: Record<string, unknown> };
const ttl = 180000;
const probeNext = new Map([
  ['NOT_FOUND', 'CHECK_TAG_AND_FRAME'],
  ['ROOT_NOT_FOUND', 'CHECK_ROOT_AND_TAB'],
  ['AMBIGUOUS_ROOT', 'NARROW_SCOPE'],
  ['NEEDS_INDICATION', 'INDICATE_IN_STUDIO'],
  ['STALE_SELECTION', 'INSPECT_AGAIN'],
  ['ROBOT_ERROR', 'CHECK_PREVIOUS_ROBOT_JOB'],
]);
const expired = (j: Job) => requireOk(!j.signal?.aborted, 'CANCELLED', 'before_launch');
const project = (root: string, web: WebProfile) => join(root, webProfiles[web].folder);
const defaultBase = () =>
  resolve(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'SelectorProbe', 'mcp-jobs');
const safeLabel = (s: string) =>
  publicText.test(s) && !/(password|secret|bearer|token|api.key|\d{8})/i.test(s) ? s : undefined;

export class Engine {
  private busy = false;
  private snippets = new Map<string, Candidate>();
  private builds = new Map<string, BusinessTicket>();
  private source(name: unknown, revision?: unknown): Registered {
    const p = projects(this.root, this.web).get(String(name));
    requireOk(p, 'PROJECT_DENIED', 'project');
    if (!revision) return p;
    const r = this.jobs.get(String(revision));
    requireOk(
      r?.project === p.name &&
        r.revision === revision &&
        ['REVISION_CREATED', 'STUDIO_ANALYSIS_OK', 'STUDIO_BUILD_OK'].includes(r.code),
      'UNKNOWN_REVISION',
      'revision',
    );
    const src = { ...p, dir: join(this.base, String(revision), 'src') };
    requireOk(snapshot(src).baseHash === r.baseHash, 'REVISION_CHANGED', 'revision');
    return src;
  }
  private generation = 0;
  private tickets = new Map<string, Ticket>();
  private jobs = new Map<string, Reply>();
  private active?: Active;
  private readonly baseline: string;
  private readonly allowed: Map<string, Scope>;
  constructor(
    private root: string,
    private host: Runner = new Native(),
    private base = defaultBase(),
    private readonly web: WebProfile = 'web23',
  ) {
    this.root = resolve(root);
    this.baseline = join(this.root, 'mcp', 'baseline', webProfiles[web].folder);
    this.allowed = new Map([...scopes(this.root)].filter(([, s]) => s.browser === webProfiles[web].browser));
  }
  private invalidate() {
    this.generation++;
    this.tickets.clear();
  }
  private diagnose() {
    pinned(this.root, true, false, this.web);
    const p = assessRepair(project(this.root, this.web), this.baseline);
    if (this.active && this.active.sourceHash !== p.sourceHash) {
      this.active = undefined;
      this.invalidate();
    }
    return p;
  }
  async call(name: string, params: unknown, signal?: AbortSignal): Promise<Reply> {
    if (!Object.hasOwn(tools, name)) return { code: 'UNKNOWN_TOOL' };
    const key = name as ToolName;
    let a: Record<string, unknown>;
    try {
      const parsed = tools[key].schema.safeParse(params);
      if (!parsed.success)
        return {
          code: 'INVALID_ARGUMENT',
          fields: parsed.error.issues.slice(0, 6).map((e) => e.path.slice(0, 8).join('.')),
        };
      a = parsed.data as Record<string, unknown>;
    } catch {
      return { code: 'INVALID_ARGUMENT' };
    }
    if (key === 'job_status') return this.jobs.get(a.jobId as string) ?? { code: 'UNKNOWN_JOB' };
    if (this.busy) return { code: 'BUSY' };
    if (key === 'uia_invalidate') {
      this.invalidate();
      return { code: 'INVALIDATED', generation: this.generation };
    }
    this.busy = true;
    let job: Job | undefined;
    let answer: Reply;
    try {
      if (key === 'project_compatibility')
        return {
          ...audit(this.source(a.project, a.revision), a.release as Release | undefined),
          revision: a.revision,
        };
      if (key === 'workflow_open') return openWorkflow(this.source(a.project, a.revision), a as OpenArgs);
      if (key === 'workflow_inspect') {
        requireOk(!(a.revision && a.preparedJob), 'INVALID_ARGUMENT', 'revision');
        const p = this.source(a.project, a.revision);
        let dir = p.dir;
        if (a.preparedJob) {
          const summary = this.jobs.get(a.preparedJob as string);
          requireOk(
            summary &&
              summary.project === p.name &&
              ['STUDIO_ANALYSIS_OK', 'STUDIO_BUILD_OK'].includes(summary.code),
            'UNKNOWN_JOB',
            'prepared',
          );
          dir = join(this.base, a.preparedJob as string, 'src');
        }
        plain(dirname(dir), false);
        plain(dir, false);
        return {
          ...inspectWorkflow(dir, a.file as string | undefined),
          project: p.name,
          preparedJob: a.preparedJob,
          revision: a.revision,
        };
      }
      if (key === 'project_inspect' || key === 'xaml_plan') {
        const p = this.diagnose();
        if (key === 'xaml_plan') return { ...p };
        const profile = readJson(join(this.baseline, 'project.json'));
        let exact = true;
        try {
          pinned(this.root, false, true, this.web);
        } catch {
          exact = false;
        }
        return {
          code: p.code === 'NO_CHANGES' ? (exact ? 'PROFILE_OK' : 'INTEGRITY_FAILED') : p.code,
          exact,
          required: {
            profile: this.web,
            studioVersion: profile.studioVersion,
            targetFramework: profile.targetFramework,
            expressionLanguage: profile.expressionLanguage,
            dependencies: profile.dependencies,
          },
          windows: process.platform === 'win32',
          scopes: [
            { name: 'lab', targets: ['orderCode', 'search', 'result'] },
            ...Array.from(this.allowed.values(), (s) => ({
              name: s.name,
              ...(s.browser === 'Chrome' ? { browser: s.browser } : {}),
              tags: s.tags,
              readOnly: true,
              shareSelectors: s.shareSelectors,
              shareText: s.shareText,
            })),
          ],
          projects: Array.from(projects(this.root, this.web).values(), (item) => ({
            name: item.name,
            approved: item.approved,
            shareSource: !!item.shareSource,
            shareResults: !!item.shareResults,
            robotTargets: item.robotTargets ?? [],
          })),
          repair: p,
          activeRepairJob: this.active?.repairJob,
          activeBuildJob: this.active?.buildJob,
          generation: this.generation,
        };
      }
      mkdirSync(this.base, { recursive: true, mode: 0o700 });
      plain(this.base, false);
      const id = fresh(),
        dir = newDir(join(this.base, id));
      job = { id, dir, signal, info: { tool: name, jobId: id } };
      if (this.jobs.size >= 100) {
        const oldest = this.jobs.keys().next().value!;
        this.jobs.delete(oldest);
        this.builds.delete(oldest);
        this.snippets.delete(oldest);
      }
      this.jobs.set(id, { code: 'RUNNING', ...job.info });
      save(join(dir, 'job.json'), this.jobs.get(id));
      expired(job);
      if (key === 'activity_schema') {
        job.info.project = a.project;
        const schema = await prepareActivity(
          this.source(a.project, a.revision),
          a as SchemaArgs,
          job.dir,
          signal,
        );
        if (schema.candidate) this.snippets.set(id, schema.candidate);
        answer = schema.summary;
      } else if (key === 'workflow_write') {
        job.info.project = a.project;
        const p = this.source(a.project, a.revision);
        const req = a as WriteArgs;
        const cid = req.compose?.activityJob;
        if (cid) requireOk(this.jobs.get(cid)?.code === 'CLI_SNIPPET_READY', 'UNKNOWN_SCHEMA_JOB', 'compose');
        answer = writeWorkflow(p, req, job.dir, id, cid ? this.snippets.get(cid) : undefined);
      } else if (key === 'workflow_verify') {
        job.info.project = a.project;
        job.info.mode = a.mode;
        const p = this.source(a.project, a.revision);
        const { ticket, summary } = await prepareTest(this.root, p, a as TestArgs, job.dir, id, signal, undefined, this.web);
        answer = summary;
        if (ticket) this.builds.set(id, ticket);
      } else if (key === 'workflow_run') {
        job.info.project = a.project;
        job.info.buildJob = a.buildJob;
        const t = this.builds.get(String(a.buildJob));
        requireOk(
          t && t.project === a.project && this.jobs.get(t.jobId)?.code === 'TEST_BUILT',
          'UNKNOWN_BUILD',
          'package',
        );
        const p = this.source(a.project, t.revision);
        this.invalidate();
        answer = await runTest(this.root, p, t, String(a.packageHash), signal);
      } else if (key === 'studio_prepare') {
        const registered = this.source(a.project, a.revision);
        job.info.project = registered.name;
        job.info.mode = a.mode;
        answer = await studioPrepare(this.root, registered, a as StudioArgs, job.dir, signal, this.web);
        if (registered.name !== 'probe' && ['STUDIO_ANALYSIS_OK', 'STUDIO_BUILD_OK'].includes(answer.code)) {
          answer.revision = id;
          answer.baseHash = snapshot({ ...registered, dir: join(job.dir, 'src') }).baseHash;
        }
      } else {
        const p = this.diagnose();
        if (key === 'xaml_repair' || key === 'project_check') {
          this.invalidate();
          if (key === 'xaml_repair') requireOk(a.sourceHash === p.sourceHash, 'STALE_FILE', 'repair');
          if (key === 'xaml_repair' && !p.eligible) throw new Stop(p.code, 'repair');
          this.active = undefined;
          const active = this.prepare(job, p, key === 'xaml_repair' || a.autoRepair === true);
          answer = await this.check(job, active, a.mode as Mode);
        } else {
          const old = key === 'uia_inspect' ? undefined : this.tickets.get(a.candidateId as string);
          if (key !== 'uia_inspect')
            requireOk(
              old && old.expires > Date.now() && old.sourceHash === p.sourceHash,
              'STALE_TARGET',
              'candidate',
            );
          const where = old?.where ?? this.target(a);
          this.invalidate();
          const active = this.active ?? this.prepare(job, p, true);
          const request = this.request(job, where, key, a, old);
          if (!active.report) await this.check(job, active, 'Build');
          requireOk(active.report, 'INVALID_BUILD', 'build');
          job.info.buildJob = active.buildJob;
          job.info.repairJob = active.repairJob;
          if (old) requireOk(old.expires > Date.now(), 'STALE_TARGET', 'candidate');
          expired(job);
          pinned(active.root, false, true, this.web);
          const start = Date.now();
          const raw = await this.host.probe(active.root, dir, active.report, request, this.web);
          let result: ProbeResult;
          try {
            result = validateEvidence(raw, request, start, this.web);
          } catch {
            throw new Stop('INVALID_EVIDENCE', 'report');
          }
          requireOk(this.diagnose().sourceHash === p.sourceHash, 'STALE_FILE', 'after_run');
          if (old && result.verified) {
            const found = result.candidates.find((c) => c.target === old.entry.target);
            requireOk(
              found && (where.scope ? found.id === old.entry.id : found.selector === old.entry.selector),
              'STALE_TARGET',
              'identity',
            );
          }
          answer = this.present(job, p.sourceHash, where, result, request);
          if (signal?.aborted) this.invalidate();
        }
      }
    } catch (e) {
      if (e instanceof Stop) {
        answer = { code: e.code, stage: e.stage };
        if (e instanceof ProbeFailure) {
          answer.robotDiagnostic = e.diagnostic;
          answer.next = 'CHECK_PREVIOUS_ROBOT_JOB';
        }
        if (job && e.code === 'STUDIO_FAILED') answer.diagnostics = diagnosticCodes(job.dir);
        if (['INVALID_BUILD', 'SOURCE_CHANGED', 'INTEGRITY_FAILED'].includes(e.code)) this.active = undefined;
      } else answer = { code: 'LOCAL_ERROR', stage: 'local_io' };
    } finally {
      this.busy = false;
    }
    if (job) {
      answer = { ...job.info, ...answer };
      try {
        save(join(job.dir, 'job.json'), answer);
      } catch {
        this.invalidate();
        answer = { code: 'INCONCLUSIVE', stage: 'archive', jobId: job.id };
      }
      this.jobs.set(job.id, answer);
    }
    return answer;
  }
  private prepare(j: Job, p: RepairPlan, auto: boolean): Active {
    if (p.code === 'NO_CHANGES') {
      pinned(this.root, false, true, this.web);
      return { root: this.root, sourceHash: p.sourceHash };
    }
    requireOk(auto && p.eligible, p.code, 'diagnose');
    const root = newDir(join(j.dir, 'repair'));
    const r = applyRepair(project(this.root, this.web), this.baseline, project(root, this.web), p.sourceHash);
    requireOk(r.code === 'REPAIRED_COPY', r.code, 'repair');
    j.info.repair = { ...r, diff: 'repair/repair.diff', project: 'repair/' + webProfiles[this.web].folder + '/project.json' };
    // One deterministic attempt. Never retry a native action after an unknown outcome.
    copyEngine(this.root, root, this.web);
    return { root, sourceHash: p.sourceHash, repairJob: j.id };
  }
  private async check(j: Job, active: Active, mode: Mode): Promise<Reply> {
    expired(j);
    j.info.mode = mode;
    const { report, ...summary } = await this.host.check(active.root, j.dir, mode, this.web);
    requireOk(this.diagnose().sourceHash === active.sourceHash, 'STALE_FILE', 'after_check');
    if (mode !== 'Static') {
      requireOk(report, 'INVALID_BUILD', 'build');
      active.report = report;
      active.buildJob = j.id;
    }
    this.active = active;
    return { ...summary, webProfile: this.web, repairJob: active.repairJob };
  }
  private target(a: Record<string, unknown>): Target {
    if (a.scope === 'lab') {
      requireOk(!a.tag, 'INVALID_ARGUMENT', 'scope');
      return { mode: a.labMode as string, tag: 'BUTTON' };
    }
    const scope = this.allowed.get(a.scope as string);
    requireOk(
      scope && a.labMode === 'normal' && scope.tags.includes(a.tag as string),
      'SCOPE_DENIED',
      'scope',
    );
    return { scope, tag: a.tag as string, mode: 'normal' };
  }
  private request(j: Job, w: Target, key: ToolName, a: Record<string, unknown>, old?: Ticket): ProbeRequest {
    const s = w.scope;
    const req: ProbeRequest = {
      in_RunId: j.id,
      in_Mode: w.mode,
      in_Tag: w.tag,
      in_Exercise: false,
      in_OrderCode: 'TEST-104',
      in_PageSelector: s ? "<html app='" + webProfiles[this.web].app + "' title='" + s.title + "' />" : '',
      in_RootSelector: s ? "<webctrl tag='" + s.rootTag + "' id='" + s.rootId + "' />" : '',
      in_SelectedId: s && old ? old.entry.id : '',
      in_Check: 'Identity',
      in_Expected: '',
      in_Attribute: '',
    };
    if (key === 'activity_run') {
      requireOk(old?.entry.verified, 'VERIFY_FIRST', 'candidate');
      if (s) {
        requireOk(
          a.activity !== 'Lookup' && !a.orderCode && (a.activity === 'GetAttribute') === !!a.attribute,
          'ACTION_DENIED',
          'activity',
        );
        req.in_Check = a.activity as string;
        req.in_Attribute = (a.attribute as string) ?? '';
        req.in_Expected = (a.expected as string) ?? '';
      } else {
        requireOk(!a.expected && !a.attribute, 'INVALID_ARGUMENT', 'lab');
        if (a.activity === 'Lookup') {
          requireOk(old.entry.target === 'search' && a.orderCode, 'ACTION_DENIED', 'lab');
          req.in_Exercise = true;
          req.in_OrderCode = a.orderCode as string;
        } else
          requireOk(
            a.activity === 'GetText' && old.entry.target === 'result' && !a.orderCode,
            'ACTION_DENIED',
            'lab',
          );
      }
    }
    return req;
  }
  private present(j: Job, sourceHash: string, w: Target, r: ProbeResult, req: ProbeRequest): Reply {
    const s = w.scope;
    const candidates = r.candidates.map((c) => {
      const usable = s
        ? domId.test(c.id) && c.id.length <= 80 && r.candidates.filter((x) => x.id === c.id).length === 1
        : c.verified;
      const token = usable ? fresh() : undefined;
      if (token) this.tickets.set(token, { sourceHash, entry: c, where: w, expires: Date.now() + ttl });
      const alias = s && Object.hasOwn(s.aliases, c.id) ? s.aliases[c.id] : undefined;
      const label = alias ?? (!s || s.shareText ? safeLabel(c.label) : undefined);
      const selector = c.verified && (!s || s.shareSelectors) ? c.selector : undefined;
      const selectorStatus = c.verified
        ? (selector ? 'VERIFIED_RELATIVE' : 'HIDDEN_BY_SCOPE')
        : (usable ? 'VERIFY_FIRST' : 'NEEDS_INDICATION');
      return {
        target: c.target,
        tag: c.tag,
        candidateId: token,
        verified: c.verified,
        selector,
        selectorStatus,
        alias,
        label,
        usable,
      };
    });
    const display = (value: string) =>
      s ? (s.shareText && req.in_Check !== 'Identity' ? safeLabel(value) : undefined) : value;
    return {
      code: r.state,
      robotDiagnostic: r.robotDiagnostic,
      source: 'UiPath',
      webProfile: this.web,
      scope: s?.name ?? 'lab',
      labMode: s ? undefined : w.mode,
      generation: this.generation,
      ttlSeconds: ttl / 1000,
      verified: r.verified,
      matchCount: r.matchCount,
      candidates,
      check: s ? req.in_Check : req.in_Exercise ? 'Lookup' : 'GetText',
      expected: display(r.expected),
      actual: display(r.actual),
      checks: r.checks,
      readOnly: !req.in_Exercise,
      jobId: j.id,
      next:
        r.state === 'AMBIGUOUS'
          ? candidates.some((x) => x.usable)
            ? 'CHOOSE_AND_VERIFY'
            : 'NARROW_SCOPE'
          : (s || r.state === 'ROBOT_ERROR') ? probeNext.get(r.state) : undefined,
    };
  }
}
