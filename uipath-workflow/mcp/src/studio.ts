import { webProfiles, type WebProfile } from './web.js';
import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { copyFileSync, constants, readdirSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { readJson, requireOk, plain, digest, newDir, pinned, save, Stop } from './files.js';
import {
  references,
  SYSTEM,
  EXCEL,
  AUTOMATION,
  profileOf,
  profileFor,
  validTool,
  studioDir,
  dependencyCheck,
  type Release,
} from './profiles.js';
import { launch } from './native.js';

export const packageId = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,99}$/);
const spec = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/),
  shareSource: z.boolean().optional(),
  shareResults: z.boolean().optional(),
  robotTargets: z.array(z.string().max(220)).max(100).optional(),
  approved: z.record(packageId, z.string().regex(/^\d+(\.\d+){2,3}$/)),
});
export type Registered = z.output<typeof spec> & { dir: string };
export function projects(root: string, web: WebProfile = 'web23') {
  const probe = webProfiles[web];
  const approved = references[probe.release].packages;
  const map = new Map<string, Registered>();
  map.set('probe', {
    name: 'probe',
    dir: join(root, probe.folder),
    approved: { [SYSTEM]: approved[SYSTEM], [AUTOMATION]: approved[AUTOMATION] },
  });
  const file = join(root, 'mcp', 'projects.json');
  if (existsSync(file)) {
    try {
      for (const p of z.array(spec).max(30).parse(readJson(file, 65536))) {
        if (map.has(p.name)) throw Error();
        plain(join(root, 'studio-work'), false);
        const dir = join(root, 'studio-work', p.name);
        plain(dir, false);
        map.set(p.name, { ...p, dir });
      }
    } catch {
      throw new Stop('INVALID_PROJECT_CONFIG', 'projects');
    }
  }
  for (const [name, release] of Object.entries({
    'ref-demo': '2023.10',
    'ref-2024': '2024.10',
    'ref-2021': '2021.10',
    'ref-2022': '2022.10',
  })) {
    const sample = join(root, 'studio-work', name);
    if (!map.has(name) && existsSync(join(sample, 'project.json'))) {
      plain(dirname(sample), false);
      plain(sample, false);
      map.set(name, {
        name,
        dir: sample,
        approved: {
          [SYSTEM]: references[release as Release].packages[SYSTEM],
          ...(name === 'ref-demo' ? {} : { [EXCEL]: references[release as Release].packages[EXCEL] }),
        },
        shareSource: true,
        shareResults: true,
        robotTargets: [],
      });
    }
  }
  return map;
}
type Inventory = Record<string, string>;
// Stage all project content including .settings, .objects and references. Never share machine caches.
export function inventory(dir: string): Inventory {
  const files: Inventory = Object.create(null);
  let bytes = 0,
    count = 0;
  function visit(folder: string, depth: number) {
    requireOk(depth < 24, 'PROJECT_LIMIT', 'depth');
    const path = join(dir, folder);
    plain(path, false);
    for (const d of readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const name = d.name;
      requireOk(
        !d.isSymbolicLink() && !/[\\:\x00-\x1f]/.test(name) && !/[. ]$/.test(name),
        'UNSAFE_PATH',
        'stage',
      );
      if (d.isDirectory() && ['.git', '.svn', '.local', '.vs', 'node_modules'].includes(name.toLowerCase()))
        continue;
      const key = folder ? folder + '/' + name : name;
      requireOk(++count <= 5000, 'PROJECT_LIMIT', 'count');
      if (d.isDirectory()) {
        visit(key, depth + 1);
        continue;
      }
      requireOk(
        d.isFile() && !/^nuget\.config$|^\.env(\.|$)|\.(pfx|p12|pem|key|nupkg)$/i.test(name),
        'UNSAFE_PATH',
        'stage',
      );
      const p = join(dir, key);
      const stat = plain(p);
      requireOk(stat.nlink === 1, 'UNSAFE_PATH', 'stage');
      bytes += stat.size;
      requireOk(bytes <= 128 * 1024 * 1024, 'PROJECT_LIMIT', 'size');
      files[key] = digest(p, 64 * 1024 * 1024);
    }
  }
  visit('', 0);
  return files;
}
export function stage(src: string, dir: string, files: Inventory) {
  const out = newDir(join(dir, 'src'));
  for (const [f, h] of Object.entries(files)) {
    const dest = join(out, f);
    mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
    copyFileSync(join(src, f), dest, constants.COPYFILE_EXCL);
    requireOk(digest(dest, 64 * 1024 * 1024) === h, 'STALE_FILE', 'copy');
  }
  return out;
}
export type StudioArgs = {
  mode: 'Plan' | 'Analyze' | 'Build';
  project: string;
  packages: string[];
  planHash?: string;
};
export function studioPlan(p: Registered, a: StudioArgs) {
  if (p.name !== 'probe') plain(dirname(p.dir), false);
  const files = inventory(p.dir);
  requireOk(files['project.json'], 'MISSING_MANIFEST', 'plan');
  const meta = readJson(join(p.dir, 'project.json'));
  const profile = profileFor(meta);
  requireOk(
    typeof meta.name === 'string' &&
      /^[a-zA-Z0-9_.-]{1,100}$/.test(meta.name) &&
      typeof meta.main === 'string' &&
      Object.hasOwn(files, meta.main.replaceAll('\\', '/')) &&
      /\.xaml$/i.test(meta.main) &&
      meta.dependencies &&
      typeof meta.dependencies === 'object' &&
      !Array.isArray(meta.dependencies),
    'PROFILE_MISMATCH',
    'manifest',
  );
  const requested = [...new Set(a.packages)].sort();
  const existing = Object.keys(meta.dependencies);
  const all = [...new Set([...requested, ...existing])];
  requireOk(
    all.length <= 80 && new Set(all.map((k) => k.toLowerCase())).size === all.length,
    'PROFILE_MISMATCH',
    'packages',
  );
  const expected: Record<string, string> = Object.create(null);
  const changes = [];
  for (const id of all) {
    requireOk(Object.hasOwn(p.approved, id), 'PACKAGE_DENIED', 'packages');
    const version = p.approved[id];
    expected[id] = '[' + version + ']';
    if (meta.dependencies[id] !== expected[id]) {
      requireOk(requested.includes(id), 'VERSION_MISMATCH', 'packages');
      changes.push({ id, version });
    }
  }
  const check = dependencyCheck(profile, expected);
  requireOk(!check.conflicts.length, 'DEPENDENCY_CONFLICT', 'packages');
  const manifest = files['project.json'];
  const planHash = createHash('sha256')
    .update(JSON.stringify({ project: p.name, files, requested, approved: p.approved }))
    .digest('hex');
  return {
    profile,
    plan: { planHash, manifest, expected, changes, name: meta.name, main: meta.main },
    files,
  };
}

export async function studioPrepare(
  root: string,
  p: Registered,
  a: StudioArgs,
  job: string,
  signal?: AbortSignal,
  web: WebProfile = 'web23',
) {
  pinned(root, true, p.name === 'probe', web);
  const { plan, files, profile } = studioPlan(p, a);
  const summary = {
    profile,
    project: p.name,
    planHash: plan.planHash,
    mode: a.mode,
    changes: plan.changes,
    expected: plan.expected,
    fileCount: Object.keys(files).length,
    workflowCount: Object.keys(files).filter((k) => /\.xaml$/i.test(k)).length,
    robotRun: false,
  };
  if (a.mode === 'Plan') return { ...summary, code: 'PLAN_READY' };
  requireOk(a.planHash === plan.planHash, 'STALE_PLAN', 'plan');
  requireOk(process.platform === 'win32', 'BLOCKED', 'windows_required');
  const src = stage(p.dir, job, files);
  const path = join(job, 'plan.json');
  save(path, { ...plan, mode: a.mode });
  const studio = studioDir(profile);
  const args = ['-PlanPath', path, ...(studio ? ['-StudioDir', studio] : [])];
  requireOk(!signal?.aborted, 'CANCELLED', 'before_launch');
  const exit = await launch(root, 'Invoke-StudioProject.ps1', args, 2000, false);
  requireOk(existsSync(join(job, 'studio.json')), 'BLOCKED', 'powershell');
  const result = readJson(join(job, 'studio.json'), 65536);
  const stageName =
    typeof result.stage === 'string' && /^[a-z-]{1,40}$/.test(result.stage) ? result.stage : 'studio';
  if (exit !== 0)
    throw new Stop(exit === 2 ? 'BLOCKED' : exit === 3 ? 'INCONCLUSIVE' : 'STUDIO_FAILED', stageName);
  requireOk(
    result.planHash === plan.planHash &&
      result.stage === 'done' &&
      validTool(profile, result.version) &&
      validTool(profile, result.cliVersion) &&
      result.targetFramework === profile.targetFramework &&
      result.exits?.['studio-analyze'] === 0 &&
      (!plan.changes.length || result.exits?.['studio-manage'] === 0) &&
      Number.isInteger(result.warnings) &&
      result.warnings >= 0,
  );
  requireOk(studioPlan(p, a).plan.planHash === plan.planHash, 'STALE_FILE', 'original');
  const after = readJson(join(src, 'project.json'));
  requireOk(
    isDeepStrictEqual(after.dependencies, { ...plan.expected }) &&
      profileOf(after)?.release === profile.release &&
      after.targetFramework === profile.targetFramework &&
      after.name === plan.name &&
      after.main === plan.main,
    'INVALID_MANIFEST',
    'postcheck',
  );
  for (const [f, h] of Object.entries(files)) {
    if (/\.xaml$/i.test(f))
      requireOk(digest(join(src, f), 64 * 1024 * 1024) === h, 'SOURCE_CHANGED', 'postcheck');
  }
  let packageHash: string | undefined;
  if (a.mode === 'Build') {
    const pkg = result.package;
    requireOk(
      result.code === 'STUDIO_BUILD_OK' &&
        result.exits?.['studio-publish'] === 0 &&
        /^1\.0\.\d+\.\d+$/.test(pkg?.version),
    );
    plain(join(job, 'feed'), false);
    packageHash = digest(join(job, 'feed', plan.name + '.' + pkg.version + '.nupkg'), 512 * 1024 * 1024);
    requireOk(packageHash === pkg.sha256);
  } else requireOk(result.code === 'STUDIO_ANALYSIS_OK' && result.package === null);
  return {
    ...summary,
    packageHash,
    studio: result.version,
    code: result.code as string,
    warnings: result.warnings as number,
    staged: 'src/project.json',
    report: 'studio.json',
  };
}

// Never return free-form Studio log lines. They may include expressions, paths or input values.
export function diagnosticCodes(dir: string) {
  const codes = new Set<string>();
  for (const stage of ['studio-manage', 'studio-analyze', 'studio-publish']) {
    for (const stream of ['err', 'out']) {
      const path = join(dir, stage + '.' + stream + '.log');
      try {
        if (!existsSync(path) || plain(path).size > 8 * 1024 * 1024) continue;
        const value = readFileSync(path, 'utf8');
        for (const entry of value.matchAll(
          /\b(?:BC\d{5}|CS\d{4}|NU\d{4}|(?:ST|UI|DB|SY|PR)-[A-Z]{2,5}-\d{3})\b/g,
        )) {
          codes.add(entry[0]);
          if (codes.size === 20) return [...codes];
        }
      } catch {
        continue;
      }
    }
  }
  return [...codes];
}
