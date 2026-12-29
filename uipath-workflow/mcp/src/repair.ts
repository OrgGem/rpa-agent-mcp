/**
 * Field-level recovery for the bundled, versioned SelectorProbe only. Neither
 * XML nor paths are MCP inputs. The caller owns the trusted baseline and the
 * private output parent. This module never evaluates VB, XAML or selectors.
 */
import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DOMParser, type Element, type Node } from '@xmldom/xmldom';

const workflows = ['SelectorProbe.xaml', 'RunSuite.xaml', 'VerifyResult.xaml'] as const;
const files = [...workflows, 'project.json'] as const;
type File = (typeof files)[number];
type Project = Record<File, string>;
type Change = { file: File; activity: string; field: string; reason: string };
export interface RepairPlan {
  sourceHash: string;
  eligible: boolean;
  code: string;
  changes: Change[];
  repairedHash?: string;
}

class Refused extends Error {}
function requireSafe(ok: unknown, code = 'UNSUPPORTED_CHANGE'): asserts ok {
  if (!ok) throw new Refused(code);
}

// lstat every component including junctions. Do not follow a final symlink
// when opening the file, and inspect the opened descriptor before reading.
function checkDir(path: string) {
  for (let p = resolve(path); ; p = dirname(p)) {
    requireSafe(lstatSync(p).isDirectory(), 'UNSAFE_PATH');
    if (dirname(p) === p) break;
  }
}

function readProject(dir: string): Project {
  try {
    checkDir(dir);
    const names = readdirSync(dir);
    requireSafe(
      files.every((name) => names.includes(name)),
      'UNSAFE_PATH',
    );
    requireSafe(
      !names.some((name) => /\.(xaml|cs|vb)$/i.test(name) && !files.some((file) => file === name)),
      'PROFILE_MISMATCH',
    );
    const contents = {} as Project;
    for (const file of files) {
      const path = join(dir, file);
      const before = lstatSync(path);
      requireSafe(before.isFile() && before.nlink === 1, 'UNSAFE_PATH');
      const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const stat = fstatSync(fd);
        requireSafe(
          stat.isFile() &&
            stat.dev === before.dev &&
            stat.ino === before.ino &&
            stat.nlink === 1 &&
            stat.size <= 1024 * 1024,
          'UNSAFE_PATH',
        );
        const bytes = readFileSync(fd);
        requireSafe(bytes.length === stat.size, 'STALE_FILE');
        contents[file] = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      } finally {
        closeSync(fd);
      }
    }
    return contents;
  } catch (e) {
    if (e instanceof Refused) throw e;
    throw new Refused('UNSAFE_PATH');
  }
}

function digest(p: Project): string {
  const hash = createHash('sha256');
  for (const file of files) hash.update(file + ':' + Buffer.byteLength(p[file]) + ':').update(p[file]);
  return hash.digest('hex');
}

const stripBom = (s: string) => s.replace(/^\uFEFF/, '');
const normalize = (s: string) => stripBom(s).replace(/\r\n/g, '\n');
function parse(xml: string): Element {
  // Only a UTF-8 XML 1.0 declaration. No DTD, external entities, PIs, CDATA
  // or alternate line-separator conventions that could move source offsets.
  const body = xml.replace(/^<\?xml\s+version=(["'])1\.0\1(?:\s+encoding=(["'])utf-8\2)?\s*\?>/i, '');
  requireSafe(!/<!(?!--)|<\?|[\x00-\x08\x0B\x0C\x0E-\x1F\u0085\u2028]|\r(?!\n)/.test(body), 'INVALID_XML');
  try {
    const doc = new DOMParser({
      locator: true,
      onError() {
        throw new Refused('INVALID_XML');
      },
    }).parseFromString(xml, 'application/xml');
    requireSafe(doc.documentElement, 'INVALID_XML');
    return doc.documentElement;
  } catch {
    throw new Refused('INVALID_XML');
  }
}

const idAttr = 'sap2010:WorkflowViewState.IdRef';
function owner(e: Element) {
  for (let n: Node | null = e; n?.nodeType === 1; n = n.parentNode) {
    const id = (n as Element).getAttribute(idAttr);
    if (id) return id;
  }
  throw new Refused('UNSUPPORTED_CHANGE');
}
const selectorAssignments = new Set([
  'Assign_17',
  'Assign_18',
  'Assign_19',
  'Assign_63',
  'Assign_86',
  'Assign_87',
  'Assign_88',
  'Assign_89',
  'Assign_90',
  'Assign_93',
]);
const identifier = /^\[[A-Za-z_][A-Za-z0-9_]{0,79}\]$/;

function selectorFault(value: string, expected: string) {
  if (value.length > 512 || /[\r\n{};]/.test(value)) return false;
  if (identifier.test(value) || value === '') return true;
  if (/^<(?:webctrl|html) [^<>]*\/>$/.test(value)) return true;
  // VB control flow (including If(isLab,...)) must be intact. Allow changes
  // to quoted selector fragments without accepting new function calls.
  const shape = (s: string) => s.replace(/"[^"]*"/g, '""');
  return value.includes('"') && shape(value) === shape(expected);
}

// Every identifier in the plan is derived from the trusted tree. In
// particular no test assertion, input value or business guard is editable.
function classify(file: File, ref: Element, attr: string, value: string, expected: string): Change {
  requireSafe(file !== 'VerifyResult.xaml');
  const activity = owner(ref);
  const change = (field: string, reason: string) => ({ file, activity, field, reason });
  const tag = ref.tagName;
  if (
    tag === 'ui:InvokeWorkflowFile' &&
    attr === 'WorkflowFileName' &&
    /^(?:[\w-]{1,80}\.xaml)?$/i.test(value)
  ) {
    return change(attr, 'RESTORE_WORKFLOW_LINK');
  }
  if (tag === 'OutArgument' && ref.parentNode?.nodeName === 'ui:InvokeWorkflowFile.Arguments') {
    const key = ref.getAttribute('x:Key')!;
    requireSafe(/^out_\w+$/.test(key));
    if (!attr && (identifier.test(value) || value === '')) return change(key, 'RESTORE_OUTPUT_BINDING');
    if (attr === 'x:Key' && /^out_\w{1,64}$/.test(value)) return change(key + '.Key', 'RESTORE_OUTPUT_KEY');
    if (attr === 'x:TypeArguments' && /^x:(String|Boolean|Int32)$/.test(value))
      return change(key + '.Type', 'RESTORE_OUTPUT_TYPE');
  }
  requireSafe(file === 'SelectorProbe.xaml');
  if (
    tag === 'InArgument' &&
    !attr &&
    ref.parentNode?.nodeName === 'Assign.Value' &&
    selectorAssignments.has(activity) &&
    selectorFault(value, expected)
  )
    return change('Assign.Value', 'RESTORE_SCOPED_SELECTOR');
  if (tag === 'ui:FindChildren' && attr === 'Filter' && selectorFault(value, expected))
    return change(attr, 'RESTORE_FILTER');
  if (tag === 'ui:Target' || tag === 'ui:BrowserScope') {
    if (attr === 'TimeoutMS' && /^\d{0,9}$/.test(value)) return change(attr, 'RESTORE_TIMEOUT');
    if (attr === 'Selector' && selectorFault(value, expected)) return change(attr, 'RESTORE_SELECTOR');
    if (attr === 'Element' && identifier.test(value)) return change(attr, 'RESTORE_ELEMENT');
  }
  throw new Refused('UNSUPPORTED_CHANGE');
}

type Edit = { start: number; end: number; replacement: string; change: Change };
function offsets(xml: string) {
  const lines = [0];
  for (let i = 0; i < xml.length; i++) if (xml[i] === '\n') lines.push(i + 1);
  return (node: Node) => {
    const { lineNumber: line, columnNumber: column } = node;
    requireSafe(line && column && line <= lines.length, 'INVALID_XML');
    return lines[line - 1] + column - 1;
  };
}

function children(e: Element) {
  const nodes = Array.from(e.childNodes);
  const hasElements = nodes.some((n) => n.nodeType === 1);
  return nodes.filter(
    (n) => n.nodeType !== 8 && !(hasElements && n.nodeType === 3 && /^[\t\r\n ]*$/.test(n.nodeValue ?? '')),
  );
}

function differences(file: File, xml: string, root: Element, baseline: Element): Edit[] {
  const locate = offsets(xml);
  const edits: Edit[] = [];
  function edit(ref: Element, node: Node, trusted: Node, attr = '') {
    const old = node.nodeValue ?? '',
      expected = trusted.nodeValue ?? '';
    if (old === expected) return;
    const change = classify(file, ref, attr, old, expected);
    // The xmldom locator points to the quote for attributes and to the
    // beginning of the content for text. Replace only that lexical range.
    const p = locate(node),
      stop = attr ? xml[p] : '<';
    requireSafe(!attr || stop === '"' || stop === "'");
    const start = p + (attr ? 1 : 0),
      end = xml.indexOf(stop, start);
    requireSafe(end >= start && end - start <= 2048);
    let replacement = expected.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    if (attr) replacement = replacement.replaceAll(stop, stop === '"' ? '&quot;' : '&apos;');
    edits.push({ start, end, replacement, change });
  }
  function compare(actual: Element, ref: Element) {
    requireSafe(
      actual.tagName === ref.tagName &&
        actual.namespaceURI === ref.namespaceURI &&
        actual.attributes.length === ref.attributes.length,
    );
    for (const attr of Array.from(ref.attributes)) {
      const a = actual.getAttributeNode(attr.name);
      requireSafe(a && a.namespaceURI === attr.namespaceURI);
      edit(ref, a, attr, attr.name);
    }
    const a = children(actual),
      b = children(ref);
    // A cleared invocation output can be persisted either as an empty pair
    // of tags or as a self-closing OutArgument. Reinsert only the reference's
    // simple variable, never an arbitrary expression or a missing activity.
    const binding = b.length === 1 && b[0].nodeType === 3 ? (b[0].nodeValue ?? '') : '';
    if (ref.tagName === 'OutArgument' && !actual.childNodes.length && identifier.test(binding)) {
      const change = classify(file, ref, '', '', binding);
      const close = xml.indexOf('>', locate(actual));
      requireSafe(close > 0);
      const single = xml[close - 1] === '/';
      let start = single ? close - 1 : close + 1;
      if (single) while (xml[start - 1] === ' ') start--;
      const replacement = single ? '>' + binding + '</OutArgument>' : binding;
      edits.push({ start, end: close + 1, replacement, change });
      return;
    }
    requireSafe(a.length === b.length);
    for (const [i, child] of b.entries()) {
      requireSafe(a[i].nodeType === child.nodeType);
      if (child.nodeType === 1) compare(a[i] as Element, child as Element);
      else if (child.nodeType === 3) edit(ref, a[i], child);
      else throw new Refused('UNSUPPORTED_CHANGE');
    }
  }
  compare(root, baseline);
  return edits;
}

// Never recover arbitrary malformed XML. A single deleted token is provable
// when every byte on both sides agrees with the bundled template.
function missingToken(file: File, xml: string, raw: string, ref: Element): Edit[] {
  requireSafe(file !== 'VerifyResult.xaml', 'INVALID_XML');
  const template = xml.includes('\r\n') ? normalize(raw).replaceAll('\n', '\r\n') : normalize(raw);
  const delta = template.length - xml.length;
  requireSafe(delta > 0 && delta <= 32, 'INVALID_XML');
  let p = 0;
  while (p < xml.length && xml[p] === template[p]) p++;
  const token = template.slice(p, p + delta);
  requireSafe(xml.slice(p) === template.slice(p + delta), 'INVALID_XML');
  const tag =
    token === '/'
      ? 'ui:Target'
      : /^<\/(InArgument|OutArgument|ui:InvokeWorkflowFile|ui:FindChildren)>$/.exec(token)?.[1];
  requireSafe(tag, 'INVALID_XML');
  const locate = offsets(template);
  const node = Array.from(ref.getElementsByTagName(tag)).find((e) => {
    const start = locate(e);
    return start < p && template.indexOf(tag === 'ui:Target' ? '/>' : token, start) === p;
  });
  requireSafe(node, 'INVALID_XML');
  if (tag === 'InArgument' || tag === 'OutArgument') classify(file, node, '', '', '');
  return [
    {
      start: p,
      end: p,
      replacement: token,
      change: { file, activity: owner(node), field: tag, reason: 'RESTORE_XML_TOKEN' },
    },
  ];
}

function restore(file: File, original: string, template: string) {
  const xml = stripBom(original);
  const baseline = parse(stripBom(template));
  let edits: Edit[];
  try {
    edits = differences(file, xml, parse(xml), baseline);
  } catch (e) {
    if (!(e instanceof Refused) || e.message !== 'INVALID_XML') throw e;
    edits = missingToken(file, xml, template, baseline);
  }
  requireSafe(edits.length <= 8);
  let fixed = xml;
  for (const e of edits.sort((a, b) => b.start - a.start))
    fixed = fixed.slice(0, e.start) + e.replacement + fixed.slice(e.end);
  if (edits.length) requireSafe(differences(file, fixed, parse(fixed), baseline).length === 0);
  return {
    text: original.slice(0, original.length - xml.length) + fixed,
    changes: edits.reverse().map((e) => e.change),
  };
}

function diff(original: Project, fixed: Project) {
  const lines: string[] = [];
  for (const file of workflows) {
    if (original[file] === fixed[file]) continue;
    const before = original[file].split('\n'),
      after = fixed[file].split('\n');
    requireSafe(before.length === after.length);
    lines.push('--- a/' + file, '+++ b/' + file);
    for (let i = 0; i < before.length; i++)
      if (before[i] !== after[i])
        lines.push('@@ -' + (i + 1) + ',1 +' + (i + 1) + ',1 @@', '-' + before[i], '+' + after[i]);
  }
  return lines.join('\n') + '\n';
}

function inside(parent: string, path: string) {
  const rel = relative(parent, path);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

function save(
  currentDir: string,
  baselineDir: string,
  outputDir: string,
  expectedHash: string,
  fixed: Project,
  patch: string,
) {
  const parent = dirname(resolve(outputDir));
  for (const dir of [currentDir, baselineDir]) requireSafe(!inside(dir, parent), 'UNSAFE_PATH');
  const written: string[] = [];
  let created = false;
  try {
    checkDir(parent);
    requireSafe(digest(readProject(currentDir)) === expectedHash, 'STALE_FILE');
    mkdirSync(outputDir, { mode: 0o700 });
    created = true;
    const write = (path: string, value: string) => {
      const fd = openSync(path, 'wx', 0o600);
      written.push(path);
      try {
        writeFileSync(fd, value, 'utf8');
      } finally {
        closeSync(fd);
      }
    };
    for (const file of files) write(join(outputDir, file), fixed[file]);
    write(join(parent, 'repair.diff'), patch);
    requireSafe(digest(readProject(outputDir)) === digest(fixed), 'WRITE_FAILED');
    requireSafe(digest(readProject(currentDir)) === expectedHash, 'STALE_FILE');
  } catch (e) {
    // Never recursively delete or overwrite pre-existing work.
    for (const path of written)
      try {
        unlinkSync(path);
      } catch {}
    if (created)
      try {
        rmdirSync(outputDir);
      } catch {}
    if (e instanceof Refused) throw e;
    throw new Refused('WRITE_FAILED');
  }
}

function inspect(
  currentDir: string,
  baselineDir: string,
  apply?: { outputDir: string; expectedHash: string },
): RepairPlan {
  let sourceHash = '';
  try {
    const current = readProject(currentDir);
    sourceHash = digest(current);
    if (apply) requireSafe(sourceHash === apply.expectedHash, 'STALE_FILE');
    const trusted = readProject(baselineDir);
    requireSafe(
      normalize(current['project.json']) === normalize(trusted['project.json']),
      'PROFILE_MISMATCH',
    );
    const fixed = { ...current };
    const changes: Change[] = [];
    for (const file of workflows) {
      const recovered = restore(file, current[file], trusted[file]);
      changes.push(...recovered.changes);
      fixed[file] = recovered.text;
    }
    requireSafe(changes.length <= 8);
    if (!changes.length) return { sourceHash, eligible: false, code: 'NO_CHANGES', changes };
    if (!apply) return { sourceHash, eligible: true, code: 'REPAIR_AVAILABLE', changes };
    save(currentDir, baselineDir, apply.outputDir, sourceHash, fixed, diff(current, fixed));
    return { sourceHash, eligible: false, code: 'REPAIRED_COPY', changes, repairedHash: digest(fixed) };
  } catch (e) {
    return {
      sourceHash,
      eligible: false,
      code: e instanceof Refused ? e.message : 'UNSUPPORTED_CHANGE',
      changes: [],
    };
  }
}

export function assessRepair(currentDir: string, baselineDir: string): RepairPlan {
  return inspect(currentDir, baselineDir);
}

export function applyRepair(
  currentDir: string,
  baselineDir: string,
  outputDir: string,
  expectedHash: string,
): RepairPlan {
  return inspect(currentDir, baselineDir, { outputDir, expectedHash });
}
