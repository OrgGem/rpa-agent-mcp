import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { DOMParser, type Element } from '@xmldom/xmldom';
import { composeXml, type Candidate } from './schema.js';
import { profileFor } from './profiles.js';
import { renderWorkflow } from './author.js';
import { fresh, plain, readJson, requireOk, Stop } from './files.js';
import { inventory, stage, type Registered } from './studio.js';
import { inspectWorkflow } from './workflow.js';
import type { z } from 'zod';
import type { tools } from './tools.js';

export type OpenArgs = z.output<typeof tools.workflow_open.schema>;
export type WriteArgs = z.output<typeof tools.workflow_write.schema>;
export type Inspect = ReturnType<typeof inspectWorkflow>;
export type Params = { name: string; type: string; direction: string; required?: boolean };
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const WF = 'http://schemas.microsoft.com/netfx/2009/xaml/activities';
const aliases: Record<string, string> = {
  x: X,
  ui: 'http://schemas.uipath.com/workflow/activities',
  scg: 'clr-namespace:System.Collections.Generic;assembly=System.Private.CoreLib',
  sap2010: 'http://schemas.microsoft.com/netfx/2010/xaml/activities/presentation',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
};

export function sha(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export function snapshot(p: Registered) {
  requireOk(p.name !== 'probe', 'PROBE_RESERVED', 'business');
  plain(dirname(p.dir), false);
  const files = inventory(p.dir);
  requireOk(files['project.json'], 'MISSING_MANIFEST', 'project');
  const meta = readJson(join(p.dir, 'project.json'));
  const profile = profileFor(meta);
  requireOk(
    typeof meta.main === 'string' &&
      Object.hasOwn(files, meta.main.replaceAll('\\', '/')) &&
      /\.xaml$/i.test(meta.main),
    'PROFILE_MISMATCH',
    'project',
  );
  return { files, meta, profile, baseHash: sha({ project: p.name, files }) };
}
function parse(text: string) {
  requireOk(text.length <= 4 * 1024 * 1024 && !/<!DOCTYPE|<!ENTITY/i.test(text), 'INVALID_XML', 'xml');
  try {
    const d = new DOMParser({
      onError() {
        throw Error();
      },
    }).parseFromString(text, 'application/xml');
    if (
      !d.documentElement ||
      !['Activity', 'DynamicActivity'].includes(d.documentElement.localName ?? '') ||
      d.documentElement.namespaceURI !== WF
    )
      throw Error();
    return d.documentElement;
  } catch {
    throw new Stop('INVALID_XML', 'xml');
  }
}
const elements = (e: Element) => Array.from(e.childNodes).filter((c): c is Element => c.nodeType === 1);
const descendants = (e: Element, tag: string) => Array.from(e.getElementsByTagNameNS('*', tag));

function stateGraph(text: string) {
  let root;
  try {
    root = parse(text);
  } catch {
    return undefined;
  }
  const machine = descendants(root, 'StateMachine')[0];
  if (!machine) return undefined;
  const rows = descendants(machine, 'State').slice(0, 100);
  const key = (e: Element) => e.getAttributeNS(X, 'Name') || 'state-' + rows.indexOf(e);
  const ref = (e: Element | null | undefined, attr: string) => {
    const prop = e && elements(e).find((x) => x.localName?.endsWith('.' + attr));
    const via = prop && elements(prop)[0];
    if (via?.localName === 'State') return key(via);
    const raw = e?.getAttribute(attr) || via?.textContent?.trim() || '';
    return raw.replace(/^\{(?:\w+:)?Reference\s+([^{} ]+)\}$/, '$1');
  };
  const states = rows.map((s) => {
    const prop = elements(s).find((e) => e.localName === 'State.Transitions');
    const here = prop ? elements(prop) : elements(s);
    const transitions = here
      .filter((e) => e.localName === 'Transition')
      .map((e) => ({
        to: ref(e, 'To'),
        conditional:
          e.hasAttribute('Condition') || elements(e).some((c) => c.localName === 'Transition.Condition'),
      }));
    return {
      id: key(s),
      name: (s.getAttribute('DisplayName') || '').slice(0, 100),
      final: /^true$/i.test(s.getAttribute('IsFinal') || ''),
      transitions,
    };
  });
  const initial = ref(machine, 'InitialState');
  const reachable = new Set<string>();
  const visit = (id: string) => {
    if (!id || reachable.has(id)) return;
    reachable.add(id);
    states.find((s) => s.id === id)?.transitions.forEach((t) => visit(t.to));
  };
  visit(initial);
  return {
    initial,
    states,
    unreachable: states.filter((s) => !reachable.has(s.id)).map((s) => s.id),
    unresolved: states.flatMap((s) =>
      s.transitions.filter((t) => !states.some((x) => x.id === t.to)).map(() => s.id),
    ),
    truncated: descendants(machine, 'State').length > 100,
    staticOnly: true,
  };
}
function sourceText(path: string) {
  requireOk(plain(path).size <= 4 * 1024 * 1024, 'SIZE_LIMIT', 'source');
  const bytes = readFileSync(path),
    bom = bytes.byteLength >= 2 ? bytes.readUInt16BE(0) : 0;
  const enc = bom === 0xfeff ? 'utf-16be' : bom === 0xfffe ? 'utf-16le' : 'utf-8';
  try {
    return {
      text: new TextDecoder(enc, { fatal: true }).decode(bytes),
      enc,
      bom: bytes.subarray(0, 3).toString('hex') === 'efbbbf',
    };
  } catch {
    throw new Stop('INVALID_ENCODING', 'source');
  }
}
function readFile(p: Registered, files: Record<string, string>, file: string) {
  requireOk(Object.hasOwn(files, file), 'WORKFLOW_NOT_FOUND', 'source');
  return sourceText(join(p.dir, file));
}
export function openWorkflow(p: Registered, a: OpenArgs) {
  const { files, meta, baseHash, profile } = snapshot(p);
  const file = String(a.file ?? meta.main.replaceAll('\\', '/'));
  const content = readFile(p, files, file);
  const lines = content.text.split(/\r?\n/);
  const share = !!p.shareSource;
  const window = lines.slice(Number(a.line) - 1, Number(a.line) + Number(a.lines) - 1).join('\n');
  const xamls = Object.keys(files).filter((k) => /\.xaml$/i.test(k));
  return {
    code: 'OPENED',
    profile,
    project: p.name,
    revision: a.revision,
    file,
    baseHash,
    workflowCount: xamls.length,
    files: xamls.slice(0, 500),
    fileHash: files[file],
    lineCount: lines.length,
    shareSource: share,
    source: share ? window.slice(0, 32768) : undefined,
    truncated: share && window.length > 32768,
    graph: share ? stateGraph(content.text) : undefined,
    inspection: inspectWorkflow(p.dir, file),
  };
}
// Only restore well-known prefixes actually used by XAML. Never infer custom CLR assembly mappings.
function autoFixWorkflow(dir: string, before: string, legacy: boolean) {
  let text = before;
  const changes: string[] = [];
  const header = /<Activity(?=\s)(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(text);
  requireOk(header, 'UNSUPPORTED_CHANGE', 'auto_fix');
  for (const [prefix, base] of Object.entries(aliases)) {
    const uri = legacy ? base.replace('System.Private.CoreLib', 'mscorlib') : base;
    if (new RegExp('\\bxmlns:' + prefix + '\\s*=').test(text)) continue;
    if (!new RegExp('(?:[<(/\\s"{=])' + prefix + ':[\\w.]+').test(text)) continue;
    text = text.replace(/<Activity(?=\s)/, '<Activity xmlns:' + prefix + '="' + uri + '"');
    changes.push('DECLARE_' + prefix);
  }
  const root = parse(text);
  // Exact case corrections only. Keep expressions and all unrelated designer bytes untouched.
  for (const call of descendants(root, 'InvokeWorkflowFile')) {
    const file = call.getAttribute('WorkflowFileName')?.replaceAll('\\', '/');
    if (
      !file ||
      !/^[\w .\-/]+\.xaml$/i.test(file) ||
      file.split('/').some((p) => p === '.' || p === '..' || !p)
    )
      continue;
    const other = inspectWorkflow(dir, file);
    if (other.code !== 'WORKFLOW_OK') continue;
    const args = other.arguments as Params[];
    for (const binding of descendants(call, '*')) {
      const old = binding.getAttributeNS(X, 'Key');
      if (!old || !/^\w+$/.test(old)) continue;
      const correct = args.filter(
        (x) =>
          x.name.toLowerCase() === old.toLowerCase() &&
          x.direction + 'Argument' === binding.localName &&
          x.type === binding.getAttributeNS(X, 'TypeArguments'),
      );
      if (correct.length !== 1 || correct[0].name === old) continue;
      const pattern = new RegExp('x:Key\\s*=\\s*(["\\x27])' + old + '\\1', 'g');
      if (Array.from(text.matchAll(pattern)).length !== 1) continue;
      text = text.replace(pattern, () => 'x:Key="' + correct[0].name + '"');
      changes.push('BINDING_CASE');
    }
  }
  requireOk(changes.length && changes.length <= 20, 'NO_SAFE_FIX', 'auto_fix');
  return { text, changes };
}
function patch(before: string, after: string, file: string) {
  const old = before ? before.split('\n') : [],
    now = after.split('\n');
  let n = 0,
    m = 0;
  while (n < Math.min(old.length, now.length) && old[n] === now[n]) n++;
  while (m < Math.min(old.length, now.length) - n && old.at(-1 - m) === now.at(-1 - m)) m++;
  const start = Math.max(n - 3, 0),
    end = Math.max(m - 3, 0);
  const result = [
    '--- ' + (before ? 'a/' + file : '/dev/null'),
    '+++ b/' + file,
    '@@ -' +
      (before ? start + 1 : 0) +
      ',' +
      (old.length - start - end) +
      ' +' +
      (start + 1) +
      ',' +
      (now.length - start - end) +
      ' @@',
    ...old.slice(start, n).map((s) => ' ' + s),
    ...old.slice(n, old.length - m).map((s) => '-' + s),
    ...now.slice(n, now.length - m).map((s) => '+' + s),
    ...now.slice(now.length - m, now.length - end).map((s) => ' ' + s),
  ];
  return result.join('\n') + '\n';
}
export function writeWorkflow(
  p: Registered,
  a: WriteArgs,
  jobDir: string,
  id: string,
  candidate?: Candidate,
) {
  const snap = snapshot(p),
    file = String(a.file);
  requireOk(snap.baseHash === a.baseHash, 'STALE_FILE', 'base');
  requireOk(!/^McpVerify\.xaml$/i.test(file), 'RESERVED_FILE', 'edit');
  const existed = Object.hasOwn(snap.files, file);
  const old = existed ? readFile(p, snap.files, file) : { text: '', enc: 'utf-8', bom: false };
  const before = old.text;
  const { recipe, xaml, edits, autoFix, compose } = a;
  requireOk(
    [recipe, xaml, edits, autoFix, compose].filter(Boolean).length === 1,
    'INVALID_ARGUMENT',
    'one_edit_method',
  );
  if (recipe || xaml || edits)
    requireOk(a.fallback === 'no_matching_tool', 'TOOL_FIRST', 'use_activity_schema_or_template');
  requireOk(
    !existed || a.replace === true || !!edits || !!autoFix || (compose && !compose.template),
    'REPLACE_REQUIRED',
    'edit',
  );
  const sameFile = Object.keys(snap.files).some((f) => f.toLowerCase() === file.toLowerCase() && f !== file);
  requireOk(!sameFile, 'PATH_COLLISION', 'edit');
  let text = before,
    changes: string[] = [];
  if (compose) {
    requireOk(!!candidate === !!compose.activityJob, 'UNKNOWN_SCHEMA_JOB', 'compose');
    if (candidate)
      requireOk(
        candidate.project === p.name &&
          candidate.revision === a.revision &&
          candidate.baseHash === snap.baseHash,
        'STALE_SCHEMA',
        'compose',
      );
    requireOk(existed || compose.template, 'TEMPLATE_REQUIRED', 'compose');
    const source = compose.template ? readFile(p, snap.files, compose.template).text : before;
    text = composeXml(
      source,
      compose,
      candidate,
      compose.template ? file.split('/').at(-1)!.slice(0, -5) : undefined,
    );
    changes = [candidate ? 'CLI_ACTIVITY' : 'PROJECT_TEMPLATE'];
  } else if (recipe) {
    try {
      text = renderWorkflow(recipe, snap.profile);
    } catch {
      throw new Stop('INVALID_RECIPE', 'generate');
    }
    changes = ['GENERATE'];
  } else if (xaml) {
    text = String(xaml).replace(/^\uFEFF/, '');
    changes = ['IMPORTED_XAML'];
  } else {
    requireOk(existed, 'WORKFLOW_NOT_FOUND', 'edit');
    if (autoFix)
      ({ text, changes } = autoFixWorkflow(p.dir, before, snap.profile.targetFramework === 'Legacy'));
    else
      for (const e of edits as { find: string; replace: string }[]) {
        const pos = text.indexOf(e.find);
        requireOk(pos >= 0 && text.indexOf(e.find, pos + 1) < 0, 'EDIT_NOT_UNIQUE', 'edit');
        text = text.slice(0, pos) + e.replace + text.slice(pos + e.find.length);
        requireOk(text.length <= 4 * 1024 * 1024, 'SIZE_LIMIT', 'edit');
        changes.push('EXACT_REPLACE');
      }
  }
  requireOk(before !== text, 'NO_CHANGES', 'edit');
  const root = parse(text);
  requireOk(root.getAttributeNS(X, 'Class'), 'MISSING_CLASS', 'edit');
  const output = stage(p.dir, jobDir, snap.files),
    dest = join(output, file);
  mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
  const tmp = dest + '.' + fresh();
  const encoding = /^<\?xml[^>]*encoding\s*=\s*["']utf-16/i.test(text)
    ? old.enc === 'utf-16be'
      ? 'utf-16be'
      : 'utf-16le'
    : 'utf-8';
  const buf = Buffer.from(
    (old.bom || encoding !== 'utf-8' ? '\uFEFF' : '') + text,
    encoding === 'utf-8' ? 'utf8' : 'utf16le',
  );
  if (encoding === 'utf-16be') buf.swap16();
  writeFileSync(tmp, buf, { flag: 'wx', mode: 0o600 });
  renameSync(tmp, dest);
  const revision = { ...p, dir: output },
    next = snapshot(revision);
  const inspection = inspectWorkflow(output, file);
  if (autoFix) requireOk(inspection.code === 'WORKFLOW_OK', 'MORE_REPAIRS_REQUIRED', 'auto_fix');
  requireOk(snapshot(p).baseHash === snap.baseHash, 'STALE_FILE', 'after_edit');
  writeFileSync(join(jobDir, 'changes.diff'), patch(before, text, file), { flag: 'wx', mode: 0o600 });
  return {
    code: 'REVISION_CREATED',
    profile: snap.profile,
    revision: id,
    project: p.name,
    file,
    baseHash: next.baseHash,
    parentHash: snap.baseHash,
    changed: changes,
    fallback: a.fallback,
    activityJob: compose?.activityJob,
    diff: 'changes.diff',
    staged: 'src/project.json',
    inspection,
    verified: false,
  };
}
