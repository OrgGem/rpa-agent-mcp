import { createHash, randomBytes } from 'node:crypto';
import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  lstatSync,
  copyFileSync,
  constants,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { webProfiles, type WebProfile } from './web.js';
import { pins } from './pins.js';

export class Stop extends Error {
  constructor(
    public code: string,
    public stage: string,
  ) {
    super(code);
  }
}
export function requireOk(ok: unknown, code = 'INVALID_EVIDENCE', stage = 'evidence'): asserts ok {
  if (!ok) throw new Stop(code, stage);
}
export function plain(path: string, file = true) {
  const s = lstatSync(path);
  requireOk(!s.isSymbolicLink() && (file ? s.isFile() : s.isDirectory()), 'UNSAFE_PATH', 'filesystem');
  return s;
}
export const fresh = () => randomBytes(16).toString('hex');
export function newDir(path: string) {
  mkdirSync(path, { mode: 0o700 });
  return path;
}
export function readJson(path: string, bytes = 4 * 1024 * 1024) {
  requireOk(plain(path).size <= bytes);
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}
export function save(path: string, value: unknown) {
  const tmp = path + '.' + fresh() + '.tmp';
  writeFileSync(tmp, JSON.stringify(value, null, 2), { flag: 'wx', mode: 0o600 });
  renameSync(tmp, path);
}
export function digest(path: string, limit = 4 * 1024 * 1024) {
  requireOk(plain(path).size <= limit, 'SIZE_LIMIT', 'integrity');
  return createHash('sha256').update(readFileSync(path)).digest('hex').toUpperCase();
}
export const sourceFiles = ['project.json', 'RunSuite.xaml', 'SelectorProbe.xaml', 'VerifyResult.xaml'];
export function pinned(root: string, baseline: boolean, includeProject = false, web: WebProfile = 'web23') {
  try {
    const folder = webProfiles[web].folder;
    const paths = { ...pins } as Record<string, string>;
    if (includeProject)
      for (const file of sourceFiles)
        paths[folder + '/' + file] = paths['mcp/baseline/' + folder + '/' + file];
    for (const [rel, hash] of Object.entries(paths)) {
      if (rel.startsWith('mcp/') && (!baseline || !rel.startsWith('mcp/baseline/' + folder + '/'))) continue;
      const p = join(root, rel);
      for (let d = dirname(p); d !== root; d = dirname(d)) {
        if (dirname(d) === d) throw Error();
        plain(d, false);
      }
      if (digest(p) !== hash) throw Error();
    }
  } catch {
    throw new Stop('INTEGRITY_FAILED', 'trusted_files');
  }
}
// Only these pinned helper files may accompany a repaired project.
export function copyEngine(root: string, output: string, web: WebProfile = 'web23') {
  for (const rel of Object.keys(pins).filter((s) => !s.startsWith('mcp/'))) {
    mkdirSync(dirname(join(output, rel)), { recursive: true, mode: 0o700 });
    copyFileSync(join(root, rel), join(output, rel), constants.COPYFILE_EXCL);
  }
  pinned(output, false, true, web);
}
