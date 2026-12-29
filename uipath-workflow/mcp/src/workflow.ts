import { profileOf, packageFor, SYSTEM, futurePackage } from './profiles.js';
/** Read-only, shallow XAML inventory. Never invokes a loader, resolves a CLR
 * type, restores a package, executes an expression or reads a remote URI. */
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DOMParser, type Element } from '@xmldom/xmldom';

const WF = 'http://schemas.microsoft.com/netfx/2009/xaml/activities';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const UI = 'http://schemas.uipath.com/workflow/activities';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const symbolName = /^[\p{L}_][\p{L}\p{M}\p{N}_]{0,127}$/u;
const qualifiedName = /^[\p{L}_][\p{L}\p{M}\p{N}_.-]{0,191}$/u;
const typeName = /^[\p{L}_][\p{L}\p{M}\p{N}_.,:() +\[\]]{0,255}$/u;
type Diagnostic = {
  severity: 'error' | 'warning';
  code: string;
  line?: number;
  name?: string;
  target?: string;
};
type Report = (code: string, e?: Element, name?: string, warning?: boolean) => void;
type Argument = { name: string; direction: string; type: string };
type InternalArg = Argument & { resolved: string; required: boolean };
type Invocation = { target: string | null; bindings: Argument[]; line?: number };
class Issue extends Error {}
function check(value: unknown, code: string): asserts value {
  if (!value) throw new Issue(code);
}
const reason = (e: unknown) => (e instanceof Issue ? e.message : 'INSPECTION_FAILED');
const metadata = ({ name, direction, type, required }: InternalArg): Argument => ({
  name,
  direction,
  type,
  ...(required ? { required: true } : {}),
});

function relativeXaml(value: unknown): string {
  check(typeof value === 'string' && value.length > 0, 'MISSING_WORKFLOW_NAME');
  check(value.length <= 512 && /\.xaml$/i.test(value), 'UNSAFE_WORKFLOW_PATH');
  const parts = value.split(/[\\/]/).filter((p) => p !== '.');
  check(
    parts.length <= 32 &&
      parts.every(
        (p) =>
          /^[\p{L}\p{M}\p{N}_. ()-]{1,180}$/u.test(p) &&
          p.trim() === p &&
          !p.endsWith('.') &&
          !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
      ),
    'UNSAFE_WORKFLOW_PATH',
  );
  return parts.join('/');
}

// No directory enumeration. Only project.json, the requested file and its
// directly invoked literal .xaml targets may be read.
function reader(folder: string) {
  const root = resolve(folder);
  let remaining = 16 * 1024 * 1024;
  return (file: string) => {
    const path = join(root, file);
    try {
      for (let dir = dirname(path); ; dir = dirname(dir)) {
        check(lstatSync(dir).isDirectory(), 'UNSAFE_WORKFLOW_PATH');
        if (dir === dirname(dir)) break;
      }
      const before = lstatSync(path);
      check(before.isFile() && before.nlink === 1, 'UNSAFE_WORKFLOW_PATH');
      const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const f = fstatSync(fd);
        check(
          f.isFile() && f.nlink === 1 && f.dev === before.dev && f.ino === before.ino,
          'UNSAFE_WORKFLOW_PATH',
        );
        check(f.size <= Math.min(remaining, 4 * 1024 * 1024), 'INSPECTION_LIMIT');
        const bytes = readFileSync(fd);
        check(bytes.length === f.size, 'CHANGED_DURING_READ');
        remaining -= bytes.length;
        const bom = bytes.length >= 2 ? bytes.readUInt16BE() : 0;
        const encoding = bom === 0xfffe ? 'utf-16le' : bom === 0xfeff ? 'utf-16be' : 'utf-8';
        try {
          return new TextDecoder(encoding, { fatal: true }).decode(bytes);
        } catch {
          throw new Issue('INVALID_ENCODING');
        }
      } finally {
        closeSync(fd);
      }
    } catch (e) {
      if (e instanceof Issue) throw e;
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        throw new Issue(file === 'project.json' ? 'PROJECT_NOT_FOUND' : 'WORKFLOW_NOT_FOUND');
      throw new Issue('UNREADABLE_FILE');
    }
  };
}

function parse(text: string): Element {
  check(!/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text), 'UNSAFE_XML');
  let code = 'INVALID_XML';
  try {
    const doc = new DOMParser({
      locator: true,
      onError(_severity, message) {
        if (/NamespaceError|unbound prefix/i.test(message)) code = 'UNBOUND_XML_PREFIX';
        throw new Issue(code);
      },
    }).parseFromString(text, 'application/xml');
    check(doc.documentElement, code);
    return doc.documentElement;
  } catch {
    throw new Issue(code);
  }
}

function children(e: Element): Element[] {
  return Array.from(e.childNodes).filter((n): n is Element => n.nodeType === 1);
}
function walk(root: Element, visit: (node: Element) => void, depth = 0) {
  check(depth <= 256, 'INSPECTION_LIMIT');
  visit(root);
  for (const child of children(root)) walk(child, visit, depth + 1);
}

// A prefixed type in an attribute value is not validated by XML parsers.
// Compare expanded names, not local prefix spellings across two files.
function resolveType(raw: string, node: Element, report: Report) {
  if (!raw || !typeName.test(raw)) {
    report('UNRESOLVED_TYPE', node, undefined, true);
    return '';
  }
  const canonical = raw
    .replaceAll(' ', '')
    .replace(
      /([\p{L}_][\p{L}\p{M}\p{N}_.-]*):([\p{L}\p{M}\p{N}_.-]*)/gu,
      (_, prefix: string, local: string) => {
        const uri = node.lookupNamespaceURI(prefix);
        if (!uri) report('UNBOUND_TYPE_PREFIX', node, symbolName.test(prefix) ? prefix : undefined);
        check(!uri || uri.length <= 512, 'INSPECTION_LIMIT');
        // Common Studio aliases for the XAML built-in scalar types.
        if (
          uri &&
          /^clr-namespace:System;assembly=(?:System\.Private\.CoreLib|mscorlib|System\.Runtime)$/.test(uri)
        )
          return '{' + X + '}' + local;
        // Studio can save Main in Windows format while child files retain Legacy
        // assembly names. Compare only known BCL types, preserving generic arguments.
        if (
          uri &&
          /^(Dictionary|List)$/.test(local) &&
          /^clr-namespace:System\.Collections\.Generic;assembly=(?:mscorlib|System\.Private\.CoreLib|System\.Collections)$/.test(
            uri,
          )
        )
          return '{clr-namespace:System.Collections.Generic;assembly=mscorlib}' + local;
        if (
          uri &&
          /^(DataTable|DataRow)$/.test(local) &&
          /^clr-namespace:System\.Data;assembly=System\.Data(?:\.Common)?$/.test(uri)
        )
          return '{clr-namespace:System.Data;assembly=System.Data}' + local;
        return '{' + (uri ?? '') + '}' + local;
      },
    );
  check(canonical.length <= 4096, 'INSPECTION_LIMIT');
  return canonical;
}

function signature(root: Element, report: Report): InternalArg[] {
  if (root.namespaceURI !== WF) report('UNRECOGNIZED_WORKFLOW_NAMESPACE', root);
  const args = new Map<string, InternalArg>();
  for (const members of children(root)) {
    if (members.namespaceURI !== X || members.localName !== 'Members') continue;
    for (const node of children(members)) {
      if (node.namespaceURI !== X || node.localName !== 'Property') continue;
      const raw = node.getAttribute('Type')?.trim() ?? '';
      const m = /^(?:[\w.-]+:)?(InOut|In|Out)Argument\s*\((.+)\)$/.exec(raw);
      if (!m) {
        if (!raw || /(?:InOut|In|Out)Argument/.test(raw)) report('INVALID_ARGUMENT_TYPE', node);
        continue; // Non-argument properties are legal.
      }
      const name = node.getAttribute('Name') ?? '';
      const prefix = /^([\w.-]+):/.exec(raw)?.[1];
      if (prefix && !node.lookupNamespaceURI(prefix)) report('UNBOUND_TYPE_PREFIX', node);
      if (!symbolName.test(name)) {
        report('INVALID_ARGUMENT_NAME', node);
        continue;
      }
      if (args.has(name)) {
        report('DUPLICATE_ARGUMENT', node, name);
        continue;
      }
      check(args.size < 256, 'INSPECTION_LIMIT');
      const type = m[2].trim();
      const resolved = resolveType(type, node, report);
      const required = children(node).some(
        (a) =>
          a.localName === 'Property.Attributes' &&
          children(a).some((v) => v.localName === 'RequiredArgumentAttribute'),
      );
      args.set(name, { name, direction: m[1], type: resolved ? type : '', resolved, required });
    }
  }
  return [...args.values()];
}

function isUi(e: Element) {
  return (
    e.namespaceURI === UI ||
    e.namespaceURI?.startsWith(UI + '/') === true ||
    e.namespaceURI?.startsWith('clr-namespace:UiPath.') === true
  );
}
const helpers = new Set([
  'Activity',
  'DynamicActivity',
  'ActivityAction',
  'ActivityFunc',
  'Variable',
  'Argument',
  'InArgument',
  'OutArgument',
  'InOutArgument',
  'DelegateInArgument',
  'DelegateOutArgument',
  'AssemblyReference',
  'Catch',
  'FlowStep',
  'FlowDecision',
  'FlowSwitch',
  'State',
  'Transition',
  'Literal',
  'Target',
  'TargetAnchorable',
  'TargetApp',
  'TargetAppContainer',
  'Anchor',
  'CursorPosition',
]);
const isActivity = (n: Element) =>
  !!n.localName &&
  (n.namespaceURI === WF || isUi(n)) &&
  !n.localName.includes('.') &&
  !helpers.has(n.localName);

function namespaceValue(uri: string) {
  if (
    /^clr-namespace:[\w.]+(?:;assembly=[\w.-]+)?$/.test(uri) ||
    /^https?:\/\/(?:schemas\.(?:uipath\.com|microsoft\.com|openxmlformats\.org)|www\.w3\.org)\/[\w./-]+$/i.test(
      uri,
    ) ||
    /^urn:[\w.:-]+$/.test(uri)
  )
    return uri;
  return '(custom)';
}

function invocation(node: Element, report: Report, load: (name: string) => InternalArg[]): Invocation {
  const props = children(node);
  const property = (s: string) => props.find((e) => e.localName === 'InvokeWorkflowFile.' + s);
  const target = node.getAttribute('WorkflowFileName') ?? property('WorkflowFileName')?.textContent ?? '';
  const raw = target.trim();
  const literal = /^\[\s*"([^"]+)"\s*\]$/.exec(raw)?.[1];
  const result: Invocation = { target: null, line: node.lineNumber, bindings: [] };
  let expected: InternalArg[] | undefined;
  if (!raw || /^\{\w+:Null\}$/.test(raw)) report('MISSING_WORKFLOW_NAME', node);
  else if (!literal && /^[\[{]/.test(raw)) report('DYNAMIC_WORKFLOW_TARGET', node, undefined, true);
  else
    try {
      const file = relativeXaml(literal ?? raw);
      result.target = file.split('/').at(-1)!;
      expected = load(file);
    } catch (e) {
      report(reason(e) === 'WORKFLOW_NOT_FOUND' ? 'INVOKED_WORKFLOW_NOT_FOUND' : reason(e), node);
    }

  // Studio emits ArgumentsVariable="{x:Null}" even for static dictionaries.
  // Only a prefix resolving to the XAML namespace denotes the null extension.
  const supplied = (value: string | null, owner: Element) => {
    const raw = value?.trim();
    if (!raw) return false;
    const match = /^\{\s*([\w.-]+):Null\s*\}$/.exec(raw);
    return !match || owner.lookupNamespaceURI(match[1]) !== X;
  };
  const variable = property('ArgumentsVariable');
  const dynamic =
    supplied(node.getAttribute('ArgumentsVariable'), node) ||
    supplied(node.getAttribute('Arguments'), node) ||
    (variable &&
      (supplied(variable.textContent, variable) ||
        children(variable).some((v) => v.namespaceURI !== X || v.localName !== 'Null')));
  if (dynamic) report('DYNAMIC_ARGUMENTS', node, undefined, true);
  const seen = new Set<string>();
  const args = property('Arguments');
  if (args)
    walk(args, (e) => {
      const direction = /^(InOut|In|Out)Argument$/.exec(e.localName ?? '')?.[1];
      if (!direction || (e.parentNode !== args && (e.parentNode as Element)?.localName !== 'Dictionary'))
        return;
      const name = e.getAttributeNS(X, 'Key') ?? '';
      if (!symbolName.test(name)) {
        report('INVALID_BINDING_KEY', e);
        return;
      }
      if (seen.has(name)) report('DUPLICATE_BINDING', e, name);
      check(result.bindings.length < 256, 'INSPECTION_LIMIT');
      seen.add(name);
      const type = e.getAttributeNS(X, 'TypeArguments')?.trim() ?? '';
      const resolved = resolveType(type, e, report);
      result.bindings.push({ name, direction, type: resolved ? type : '' });
      const decl = expected?.find((a) => a.name === name);
      if (expected && !decl) report('UNKNOWN_BINDING_KEY', e, name);
      if (decl && decl.direction !== direction) report('BINDING_DIRECTION_MISMATCH', e, name);
      if (decl?.resolved && resolved && decl.resolved !== resolved) report('BINDING_TYPE_MISMATCH', e, name);
      if (direction !== 'In' && !e.textContent?.trim() && !children(e).length) {
        // Generated REFramework test cases leave optional outputs unbound.
        if (decl?.required) report('MISSING_REQUIRED_ARGUMENT', e, name);
        else if (!decl) report('EMPTY_OUTPUT_BINDING', e, name, true);
      }
    });
  if (!dynamic && expected)
    for (const a of expected)
      if (a.required && !seen.has(a.name)) report('MISSING_REQUIRED_ARGUMENT', node, a.name);
  return result;
}

// Read designer metadata only. A selector can point at a different frame, tab
// or document at run time. No locator, URL, user-defined tag or expression is returned.
const publicTags = new Set(
  'HTML BODY IFRAME FRAME INPUT BUTTON SELECT OPTION LABEL TEXTAREA A IMG DIV SPAN P MAIN FORM NAV HEADER FOOTER SECTION UL OL LI H1 H2 H3 H4 H5 H6 TABLE THEAD TBODY TR TH TD STRONG CODE SVG'.split(
    ' ',
  ),
);
const scopeKinds = new Set([
  'OpenBrowser',
  'BrowserScope',
  'AttachBrowser',
  'NApplicationCard',
  'WindowScope',
  'AttachWindow',
  'OpenApplication',
]);
const targetKinds = new Set([
  'Target',
  'TargetApp',
  'TargetAppContainer',
  'TargetAnchorable',
  'Anchor',
  'TargetAnchor',
]);
const publicActions = new Set(
  'InjectJsScript NInjectJsScript Click TypeInto TypeSecureText GetAttribute GetValue GetText GetFullText GetVisibleText FindChildren FindElement SelectItem UiElementExists WaitUiElementAppear WaitUiElementVanish SendHotkey Hover TakeScreenshot ElementScope NClick NTypeInto NGetText NGetAttribute NCheckState NSelectItem NHover NExtractData NKeyboardShortcuts NFindElement NForEachUiElement'.split(
    ' ',
  ),
);
// Recognize only literals. A frame path, a second attribute or a computed
// expression may denote an entirely different document.
function selectorLiteral(value: string) {
  const vb = /^\[\s*"((?:[^"]|"")*)"\s*\]$/.exec(value);
  return vb ? vb[1].replaceAll('""', '"') : value;
}
export function isBareBodySelector(value: string) {
  return /^<webctrl\s+tag\s*=\s*(["'])BODY\1\s*\/>$/i.test(selectorLiteral(value.trim()).trim());
}

type WebScope = {
  kind: string;
  family: 'Classic' | 'Modern';
  line?: number;
  context: 'browser' | 'application' | 'unknown';
};
function browserInventory() {
  const scopes: WebScope[] = [];
  const byNode = new WeakMap<Element, WebScope>();
  const targets: {
    activity: string;
    family: WebScope['family'];
    line?: number;
    scopeLine?: number;
    role: string;
    strategies: string[];
    searchSteps: string[];
    dynamic: boolean;
    iframe: boolean;
    tags: string[];
  }[] = [];
  let truncated = false;
  const jsWarnings = new Set<string>();
  function fieldReader(node: Element) {
    const parts = children(node);
    return (key: string) => {
      const property = parts.find((p) => p.localName === node.localName + '.' + key);
      let value = node.getAttribute(key) ?? property?.textContent ?? '';
      if (!value.trim() && property)
        walk(property, (n) => {
          if (n.hasAttribute('ExpressionText')) value = '[' + n.getAttribute('ExpressionText') + ']';
        });
      if (value.length > 16384) {
        truncated = true;
        value = value.slice(0, 16384);
      }
      value = value.trim();
      const nil = /^\{([\w.-]+):Null\}$/.exec(value);
      if (nil && (property ?? node).lookupNamespaceURI(nil[1]) === X) return '';
      // These VB literals leave no usable selector or UiElement at runtime.
      if (/^\[\s*(?:(?:Nothing|(?:System\.)?String\.Empty|"\s*")\s*)?\]$/i.test(value)) return '';
      return value;
    };
  }
  function visit(e: Element, report: Report) {
    if (!isUi(e)) return;
    const local = e.localName ?? '';
    if (local.includes('.')) return;
    const modern =
      e.namespaceURI === UI + '/uix' ||
      /UIAutomationNext\./.test(e.namespaceURI ?? '') ||
      (/^N[A-Z]/.test(local) && (publicActions.has(local) || scopeKinds.has(local)));
    const family = modern ? 'Modern' : 'Classic';
    const scopeNode = scopeKinds.has(local);
    if (scopeNode) {
      const context =
        local === 'NApplicationCard' ? 'unknown' : local.includes('Browser') ? 'browser' : 'application';
      const entry: WebScope = { kind: local, line: e.lineNumber, family, context };
      byNode.set(e, entry);
      if (scopes.length >= 64) {
        truncated = true;
        return;
      }
      scopes.push(entry);
    }
    if (!scopeNode && !targetKinds.has(local) && !publicActions.has(local)) return;
    const inject = local === 'InjectJsScript' || local === 'NInjectJsScript';
    const full = targets.length >= 128;
    if (full) {
      truncated = true;
      if (!inject) return; // Keep diagnosing actions beyond the inventory cap.
    }
    let scope: WebScope | undefined,
      action = '',
      anchor = false;
    for (let n: Element | null = e; n?.nodeType === 1; n = n.parentNode as Element | null) {
      const name = n.localName ?? '';
      if (!action && (scopeKinds.has(name) || publicActions.has(name))) action = name;
      if (name === 'Anchor' || name === 'TargetAnchor' || name.endsWith('.Anchors')) anchor = true;
      if (scopeKinds.has(name) && isUi(n)) {
        scope = byNode.get(n);
        break;
      }
    }
    const field = fieldReader(e);
    if (inject) {
      // Inspect only the action and its own Target. Ancestor browser selectors,
      // nested anchors, ExecutionWorld and script text never prove a binding.
      const actionTargets = children(e)
        .filter((p) => isUi(p) && p.localName === local + '.Target')
        .flatMap(children)
        .filter((p) => isUi(p) && (p.localName === 'Target' || p.localName === 'TargetAnchorable'));
      const fields = [field, ...actionTargets.map(fieldReader)];
      const has = (...keys: string[]) => fields.some((read) => keys.some((key) => read(key)));
      const element = has('Element', 'InputElement');
      const selector = has('Selector', 'FullSelectorArgument', 'FuzzySelectorArgument');
      function issue(code: string, warning = true) {
        report(code, e, local, warning);
        if (warning) jsWarnings.add(code);
      }
      if (local === 'InjectJsScript' && selector && element) issue('INJECT_JS_TARGET_CONFLICT', false);
      else if (element) issue('INJECT_JS_ELEMENT_REQUIRES_RUNTIME');
      else if (local === 'InjectJsScript' && fields.some((read) => isBareBodySelector(read('Selector'))))
        issue('INJECT_JS_BODY_REQUIRES_RUNTIME');
      else {
        if (!selector && !has('ImageBase64', 'NativeText', 'CVText')) issue('INJECT_JS_TARGET_MISSING');
        if (local === 'NInjectJsScript' && scope?.kind !== 'NApplicationCard')
          issue('INJECT_JS_INPUT_ELEMENT_REQUIRED');
      }
    }
    if (full) return;
    const isApp = local === 'TargetApp' || local === 'TargetAppContainer';
    const strategies = new Set<string>(),
      tags = new Set<string>();
    let dynamic = false;
    let web = !!(
      field('BrowserURL') ||
      field('Url') ||
      /^(Chrome|Edge|Firefox|IE|InternetExplorer|Browser)$/i.test(field('BrowserType'))
    );
    let desktop = !!field('FilePath');
    for (const [key, mode] of [
      ['Selector', 'strict'],
      ['FullSelectorArgument', 'strict'],
      ['FuzzySelectorArgument', 'fuzzy'],
      ['ScopeSelectorArgument', 'scope'],
      ['Filter', 'filter'],
    ]) {
      let raw = field(key);
      if (!raw) continue;
      strategies.add(mode);
      // Studio can wrap a literal in a VB string expression. A computed
      // expression can contain a visible fragment but is still dynamic.
      raw = selectorLiteral(raw);
      if (/^\[|\{\{|^\{[^}]/.test(raw)) dynamic = true;
      for (const m of raw.matchAll(/<(html|webctrl|iframe|frame|wnd|ctrl)(?=[\s/>])[^<>]*>/gi)) {
        const kind = m[1].toUpperCase();
        if (kind === 'WND' || kind === 'CTRL') {
          desktop = true;
          continue;
        }
        web = true;
        const tag =
          kind === 'WEBCTRL' ? /\stag\s*=\s*(['"])([a-z0-9]{1,12})\1/i.exec(m[0])?.[2]?.toUpperCase() : kind;
        if (tag && publicTags.has(tag)) tags.add(tag);
      }
    }
    if (scope?.kind === 'NApplicationCard') {
      if (web) scope.context = 'browser';
      else if (desktop && scope.context === 'unknown') scope.context = 'application';
    }
    if (field('Element') || field('InputElement')) strategies.add('element');
    const searchSteps = field('SearchSteps')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => /^(Selector|FuzzySelector|Image|CV|Text|NativeText|ComputerVision)$/.test(x))
      .slice(0, 8);
    if (!strategies.size && !searchSteps.length && !targetKinds.has(local)) return;
    targets.push({
      activity: action || 'UiActivity',
      family: /^N[A-Z]/.test(action) || isApp || local === 'TargetAnchorable' ? 'Modern' : family,
      line: e.lineNumber,
      scopeLine: scope?.line,
      role: anchor ? 'anchor' : isApp || scopeNode ? 'scope' : strategies.has('filter') ? 'filter' : 'target',
      strategies: [...strategies],
      searchSteps,
      dynamic,
      iframe: tags.has('IFRAME') || tags.has('FRAME'),
      tags: [...tags],
    });
  }
  function summary() {
    const nativeValidationRequired = !!(scopes.length || targets.length || jsWarnings.size);
    const warnings = [];
    if (nativeValidationRequired) warnings.push('NATIVE_SELECTOR_VALIDATION_REQUIRED');
    if (targets.some((t) => t.dynamic)) warnings.push('DYNAMIC_SELECTOR_REQUIRES_RUNTIME');
    if (targets.some((t) => t.iframe)) warnings.push('FRAME_SCOPE_REQUIRES_VALIDATION');
    warnings.push(...jsWarnings);
    if (truncated) warnings.push('SUMMARY_TRUNCATED');
    return {
      staticOnly: true,
      verified: false,
      nativeValidationRequired,
      scopes,
      targets,
      truncated,
      warnings,
    };
  }
  return { visit, summary };
}

export function inspectWorkflow(
  dir: string,
  relativeFile?: string,
): Record<string, unknown> & { code: string } {
  const browser = browserInventory();
  const requiredPackages = new Map<string, Set<string>>(),
    unmapped = new Set<string>();
  const diagnostics: Diagnostic[] = [],
    invocations: Invocation[] = [],
    args: Argument[] = [];
  const activities = new Map<string, number>(),
    xmlns = new Map<string, string>();
  const packages = new Map<string, string>(),
    imports = new Set<string>(),
    refs = new Set<string>();
  let workflow = '',
    studioVersion = '',
    expressionLanguage = '',
    targetFramework = '';
  let mismatch = false,
    errors = false;
  const reporter =
    (target?: string): Report =>
    (code, e, name, warning = false) => {
      if (!warning) errors = true;
      if (diagnostics.length >= 100) {
        if (warning || diagnostics.some((d) => d.severity === 'error')) return;
        diagnostics.pop();
      }
      diagnostics.push({
        code,
        severity: warning ? 'warning' : 'error',
        ...(e?.lineNumber && { line: e.lineNumber }),
        ...(name && { name }),
        ...(target && { target }),
      });
    };
  const report = reporter();
  try {
    const read = reader(dir);
    const raw = read('project.json');
    let project;
    try {
      project = JSON.parse(raw);
    } catch {
      throw new Issue('INVALID_PROJECT_JSON');
    }
    check(project && typeof project === 'object' && !Array.isArray(project), 'INVALID_PROJECT_JSON');
    const label = (s: unknown) => (typeof s === 'string' && /^[A-Za-z0-9_. -]{1,80}$/.test(s) ? s : '');
    studioVersion = label(project.studioVersion);
    targetFramework = label(project.targetFramework);
    expressionLanguage = label(project.expressionLanguage);
    const profile = profileOf(project);
    mismatch = !profile;
    if (mismatch) report('PROFILE_MISMATCH');
    const deps = project.dependencies;
    if (deps == null) report('NO_DEPENDENCIES', undefined, undefined, true);
    else {
      check(typeof deps === 'object' && !Array.isArray(deps), 'INVALID_DEPENDENCIES');
      for (const [key, v] of Object.entries(deps)) {
        check(packages.size < 512, 'INSPECTION_LIMIT');
        if (
          !/^[\w.-]{1,128}$/.test(key) ||
          typeof v !== 'string' ||
          !/^[\[\]()0-9a-zA-Z.*, +_-]{1,128}$/.test(v) ||
          !/^[\[\](, ]*[\d*]/.test(v)
        ) {
          report('INVALID_DEPENDENCY');
          continue;
        }
        packages.set(key, v);
        if (profile && futurePackage(profile, key, v.replace(/^\[/, ''))) {
          report('FUTURE_ACTIVITY_LINE', undefined, key);
        }
      }
    }

    const file = relativeXaml(relativeFile === undefined ? project.main : relativeFile);
    workflow = file.split('/').at(-1)!;
    const root = parse(read(file));
    const declarations = signature(root, report);
    args.push(...declarations.map(metadata));
    const cached = new Map<string, InternalArg[]>([[file, declarations]]);
    const load = (name: string) => {
      check(cached.size < 65 || cached.has(name), 'INSPECTION_LIMIT');
      if (!cached.has(name)) cached.set(name, signature(parse(read(name)), reporter(name.split('/').at(-1))));
      return cached.get(name)!;
    };
    let bindingCount = 0;
    walk(root, (e) => {
      browser.visit(e, report);
      for (const a of Array.from(e.attributes)) {
        if (a.namespaceURI !== XMLNS) continue;
        const key = a.name === 'xmlns' ? '' : a.localName!;
        check(key.length <= 128 && a.value.length <= 512 && xmlns.size < 256, 'INSPECTION_LIMIT');
        const uri = namespaceValue(a.value);
        if (xmlns.has(key) && xmlns.get(key) !== uri) report('XMLNS_REBOUND', e, key, true);
        else xmlns.set(key, uri);
      }
      const local = e.localName ?? '';
      if (/^TextExpression\.(Namespaces|References)(ForImplementation)?$/.test(local)) {
        const ns = local.includes('.Namespaces');
        walk(e, (child) => {
          if (
            ns
              ? child.localName !== 'String' || child.namespaceURI !== X
              : child.localName !== 'AssemblyReference'
          )
            return;
          const value = child.textContent?.trim() ?? '';
          const name = ns ? value : value.split(',')[0].trim();
          if (qualifiedName.test(name)) (ns ? imports : refs).add(name);
          else report('UNRESOLVED_IMPORT', child, undefined, true);
          check(imports.size + refs.size <= 1024, 'INSPECTION_LIMIT');
        });
      }
      const t = e.getAttributeNS(X, 'TypeArguments');
      if (t && !(e.hasAttributeNS(X, 'Key') && /Argument$/.test(local))) resolveType(t, e, report);
      if (isActivity(e)) {
        check(e.tagName.length <= 192 && activities.size < 512, 'INSPECTION_LIMIT');
        activities.set(e.tagName, (activities.get(e.tagName) ?? 0) + 1);
        if (isUi(e)) {
          const pkg = packageFor(e.namespaceURI ?? '', local);
          if (pkg) {
            if (!requiredPackages.has(pkg)) requiredPackages.set(pkg, new Set());
            requiredPackages.get(pkg)!.add(local);
          } else if (symbolName.test(local)) unmapped.add(local);
          // 21.10.6 exposes FileName only. 22.10.8 also exposes File and Asset CacheStrategy.
          const system = packages.get(SYSTEM);
          if (
            system === '[21.10.6]' &&
            ((['ReadTextFile', 'WriteTextFile'].includes(local) && e.hasAttribute('File')) ||
              (local === 'GetRobotAsset' && e.hasAttribute('CacheStrategy')))
          )
            report('ACTIVITY_MEMBER_UNAVAILABLE', e, local);
          if (
            profile?.targetFramework === 'Legacy' &&
            local === 'InvokeWorkflowFile' &&
            (system === '[21.10.6]' || system === '[22.10.8]') &&
            e.hasAttribute('AssemblyName')
          )
            report('ACTIVITY_MEMBER_UNAVAILABLE', e, local);
        }
      }
      if (local === 'InvokeWorkflowFile' && isUi(e)) {
        check(invocations.length < 128, 'INSPECTION_LIMIT');
        const call = invocation(e, report, load);
        bindingCount += call.bindings.length;
        check(bindingCount <= 1024, 'INSPECTION_LIMIT');
        invocations.push(call);
      }
    });
    const declared = new Set([...packages.keys()].map((key) => key.toLowerCase()));
    // A dependency can arrive transitively. Its absence from project.json
    // alone says nothing conclusive about Studio package resolution.
    for (const id of requiredPackages.keys())
      if (!declared.has(id.toLowerCase())) report('CHECK_PACKAGE_REFERENCE', undefined, id, true);
    if (profile?.targetFramework === 'Legacy') {
      for (const a of ['System.Private.CoreLib', 'Microsoft.VisualBasic.Core']) {
        if (refs.has(a) || [...xmlns.values()].some((v) => v.endsWith(';assembly=' + a)))
          report('ASSEMBLY_TARGET_MISMATCH', undefined, a);
      }
    }
  } catch (e) {
    report(reason(e));
  }
  return {
    code: mismatch ? 'PROFILE_MISMATCH' : errors ? 'WORKFLOW_ISSUES' : 'WORKFLOW_OK',
    staticOnly: true,
    workflow,
    studioVersion,
    targetFramework,
    expressionLanguage,
    browser: browser.summary(),
    dependencies: Object.fromEntries(packages),
    activities: Object.fromEntries(activities),
    activityPackages: Object.fromEntries([...requiredPackages].map(([k, v]) => [k, [...v].sort()])),
    unmappedActivities: [...unmapped].sort().slice(0, 100),
    arguments: args,
    xmlns: Object.fromEntries(xmlns),
    expressionNamespaces: [...imports],
    assemblyReferences: [...refs],
    invocations,
    diagnostics,
  };
}
