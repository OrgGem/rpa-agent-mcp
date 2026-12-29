import { join } from 'node:path';
import { inventory, type Registered } from './studio.js';
import { readJson, requireOk } from './files.js';
import { sha } from './edit.js';
import { profileOf, references, dependencyCheck, type Release } from './profiles.js';
import { inspectWorkflow } from './workflow.js';

// A complete, bounded scan of the snapshot. Include Tests/, recovery and cleanup workflows
// even if Main has no static link to them. No loader, package restore, code or network.
export function audit(p: Registered, requested?: Release) {
  const files = inventory(p.dir);
  requireOk(files['project.json'], 'MISSING_MANIFEST', 'manifest');
  const meta = readJson(join(p.dir, 'project.json'));
  const profile = profileOf(meta);
  if (!profile)
    return {
      code: 'PROFILE_MISMATCH',
      project: p.name,
      staticOnly: true,
      reason:
        /^(20)?21\.10\.[0-5](\.|$)/.test(meta?.studioVersion) && meta?.targetFramework === 'Windows'
          ? 'WINDOWS_REQUIRES_2021_10_6'
          : 'CHECK_MANIFEST',
    };
  if (requested && requested !== profile.release)
    return { code: 'PROFILE_MISMATCH', project: p.name, staticOnly: true, profile, requested };
  const install = references[profile.release];
  const declared: Record<string, string> = meta.dependencies;
  requireOk(
    declared &&
      typeof declared === 'object' &&
      !Array.isArray(declared) &&
      Object.keys(declared).length <= 80 &&
      Object.entries(declared).every(
        ([id, v]) =>
          /^[a-zA-Z][\w.-]{0,99}$/.test(id) &&
          typeof v === 'string' &&
          /^[\[\]()0-9a-zA-Z.*, +_-]{1,128}$/.test(v) &&
          /^[\[\](, ]*[\d*]/.test(v),
      ),
    'INVALID_DEPENDENCIES',
    'manifest',
  );
  const check = dependencyCheck(profile, declared);
  const used = new Map<string, Map<string, string[]>>();
  const paths = Object.keys(files).filter((f) => /\.xaml$/i.test(f));
  const errors: string[] = [...check.conflicts],
    warnings: string[] = [];
  if (!paths.includes(String(meta.main).replaceAll('\\', '/'))) errors.push('MAIN_MISSING');
  if (meta.designOptions?.outputType !== 'Process') warnings.push('PROCESS_REQUIRED_FOR_ROBOT');
  if (paths.length > 250) warnings.push('PARTIAL_SCAN');
  const problems: { file: string; codes: string[] }[] = [];
  const unknown = new Set<string>();
  const scanned = paths.slice(0, 250);
  for (const file of scanned) {
    const r = inspectWorkflow(p.dir, file);
    const issues = r.diagnostics as { severity: string; code: string }[];
    if (r.code !== 'WORKFLOW_OK') errors.push('WORKFLOW_ISSUES:' + file);
    if (issues.length) problems.push({ file, codes: [...new Set(issues.map((x) => x.code))] });
    for (const [pkg, classes] of Object.entries(r.activityPackages as Record<string, string[]>)) {
      if (!used.has(pkg)) used.set(pkg, new Map());
      used.get(pkg)!.set(file, classes);
    }
    for (const name of r.unmappedActivities as string[]) unknown.add(name);
  }
  if (unknown.size) warnings.push('REVIEW_UNMAPPED_ACTIVITIES');
  if (problems.length) warnings.push('REVIEW_WORKFLOW_DIAGNOSTICS');
  const ids = [...new Set([...Object.keys(declared), ...used.keys()])].sort();
  if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length) errors.push('PACKAGE_ID_CASE');
  const packages = ids.map((id) => {
    const v = declared[id],
      approval = p.approved[id],
      reference = install.packages[id];
    if (!v) warnings.push('CHECK_PACKAGE_REFERENCE:' + id);
    if (!approval && v) errors.push('PACKAGE_DENIED:' + id);
    if (v && approval && v !== '[' + approval + ']') errors.push('VERSION_MISMATCH:' + id);
    const evidence = used.get(id) ?? new Map<string, string[]>();
    const group = check.groups.find((g) => g.id === id);
    return {
      id,
      declared: v ?? null,
      approved: approval ?? null,
      installerExample: reference ?? null,
      differsFromInstaller: !!(v && reference && v !== '[' + reference + ']'),
      activityNames: [...new Set([...evidence.values()].flat())].sort().slice(0, 100),
      examples: [...evidence]
        .slice(0, 12)
        .map(([file, classes]) => ({ file, classes: classes.slice(0, 30) })),
      filesUsing: evidence.size,
      tfm: group?.tfm,
      uiPathRequirements: group
        ? Object.fromEntries(Object.entries(group.requires).filter(([k]) => /^UiPath($|\.)/i.test(k)))
        : undefined,
    };
  });
  if (check.unknown.length) warnings.push('RESTORE_REQUIRED_FOR_UNKNOWN_METADATA');
  const baseHash = sha({ project: p.name, files });
  requireOk(sha({ project: p.name, files: inventory(p.dir) }) === baseHash, 'STALE_FILE', 'scan');
  return {
    code: 'COMPATIBILITY_REPORT',
    project: p.name,
    profile,
    baseHash,
    staticOnly: true,
    verified: false,
    status: errors.length ? 'BLOCKED' : warnings.length ? 'REVIEW' : 'NO_STATIC_CONFLICT',
    reference: install,
    packages,
    scanned: scanned.length,
    total: paths.length,
    errors: errors.slice(0, 100),
    warnings: warnings.slice(0, 100),
    problems: problems.slice(0, 50),
    unmappedActivities: [...unknown].slice(0, 100),
    missingMetadata: check.unknown,
    restoreVerified: false,
    robotRun: false,
  };
}
