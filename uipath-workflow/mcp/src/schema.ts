import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { DOMParser, XMLSerializer, type Element } from '@xmldom/xmldom';
import { stage, studioPlan, type Registered } from './studio.js';
import { requireOk, Stop, plain } from './files.js';
import { snapshot, sha } from './edit.js';
import { packageFor, type Profile } from './profiles.js';
import { isBareBodySelector } from './workflow.js';
import type { z } from 'zod';
import type { tools } from './tools.js';

export type SchemaArgs = z.output<typeof tools.activity_schema.schema>;
export type Compose = z.output<typeof tools.workflow_write.schema>['compose'];
export type Candidate = {
  project: string;
  baseHash: string;
  revision?: string;
  className: string;
  provider: string;
  fragment: string;
  fields: string[];
};
const NS = 'http://schemas.microsoft.com/netfx/2009/xaml/activities';
const VIEW = 'http://schemas.microsoft.com/netfx/2010/xaml/activities/presentation';
const UI = 'http://schemas.uipath.com/workflow/activities';
const X = 'http://schemas.microsoft.com/winfx/2006/xaml';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const serializer = new XMLSerializer();
function parseXml(s: string) {
  requireOk(s.length <= 4194304 && !/<!\s*(DOCTYPE|ENTITY)/i.test(s), 'INVALID_XML', 'schema');
  try {
    const doc = new DOMParser({
      onError() {
        throw Error();
      },
    }).parseFromString(s, 'application/xml');
    if (doc.documentElement) return doc.documentElement;
  } catch {}
  throw new Stop('INVALID_XML', 'schema');
}
function elements(n: Element) {
  return Array.from(n.childNodes).filter((c): c is Element => c.nodeType === 1);
}
function all(n: Element) {
  return [n, ...Array.from(n.getElementsByTagNameNS('*', '*'))];
}
function allowedAttrs(n: Element) {
  return Array.from(n.attributes)
    .filter((a) => !a.namespaceURI && /^[A-Za-z_]\w*$/.test(a.name))
    .map((a) => a.name);
}
export function argsFor(profile: Profile, dir: string, fullName: string) {
  return profile.targetFramework === 'Legacy'
    ? [
        'rpa-legacy',
        'find-activities',
        dir,
        '--query',
        fullName.split('.').at(-1)!,
        '--exact',
        '--output',
        'json',
      ]
    : [
        'rpa',
        'activities',
        'get-default-xaml',
        '--activity-class-name',
        fullName,
        '--project-dir',
        dir,
        '--output',
        'json',
      ];
}
// Accept only a preconfigured native executable or the official Node entrypoint. No shell, no npx, no agent-provided commands.
function runCli(args: string[], dir: string, signal?: AbortSignal): Promise<string> {
  const client = process.env.UIPATH_UIP_PATH;
  requireOk(process.platform === 'win32' && client, 'CLI_UNAVAILABLE', 'windows_uip_required');
  requireOk(
    isAbsolute(client) &&
      !client.startsWith('\\\\') &&
      !/["\r\n]/.test(client) &&
      /(?:\.exe|\.m?js|\.cjs)$/i.test(client),
    'BLOCKED',
    'uip_path',
  );
  plain(client);
  const js = !/\.exe$/i.test(client);
  return new Promise((resolve, reject) => {
    const p = spawn(js ? process.execPath : client, js ? [client, ...args] : args, {
      cwd: dir,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      signal,
      env: {
        ...process.env,
        DOTNET_CLI_TELEMETRY_OPTOUT: '1',
        POWERSHELL_TELEMETRY_OPTOUT: '1',
        NO_COLOR: '1',
      },
    });
    const buffers: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => {
      p.kill();
      reject(new Stop('INCONCLUSIVE', 'uip_timeout'));
    }, 240000);
    p.stdout.on('data', (b: Buffer) => {
      size += b.length;
      if (size > 2 * 1024 * 1024) {
        p.kill();
        reject(new Stop('CLI_OUTPUT_LIMIT', 'uip'));
        return;
      }
      buffers.push(b);
    });
    p.once('error', () => {
      clearTimeout(timer);
      reject(new Stop('CLI_UNAVAILABLE', 'uip_launch'));
    });
    p.once('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Stop('CLI_FAILED', 'uip_schema'));
      else
        resolve(
          Buffer.concat(buffers)
            .toString('utf8')
            .replace(/^\uFEFF/, '')
            .trim(),
        );
    });
  });
}

// CLI versions return XML, JSON, or an envelope containing text. Never run instructions in the output.
export function extractActivity(raw: string, fullName: string, legacy: boolean) {
  const simple = fullName.split('.').at(-1)!;
  const found: { xml: string; declaration: string; args: string[] }[] = [];
  function walk(v: any, depth: number): void {
    requireOk(depth < 12, 'CLI_OUTPUT_LIMIT', 'schema');
    if (typeof v === 'string') {
      const s = v.trim();
      if (s.startsWith('<') && !legacy) found.push({ xml: s, declaration: '', args: [] });
      else if (/^[{["]/.test(s)) {
        let parsed;
        try {
          parsed = JSON.parse(s);
        } catch {
          return;
        }
        walk(parsed, depth + 1);
      }
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) walk(item, depth + 1);
      return;
    }
    if (!v || typeof v !== 'object') return;
    requireOk(v.success !== false && v.isError !== true, 'CLI_FAILED', 'schema');
    const xml = v.XamlSnippet ?? v.xamlSnippet ?? v.Xaml ?? v.xaml ?? v.defaultXaml ?? v.activityXaml;
    if (typeof xml === 'string') {
      const type =
        v.TypeFullName ??
        v.typeFullName ??
        v.activityClassName ??
        (v.Namespace && v.ClassName ? v.Namespace + '.' + v.ClassName : undefined);
      if ((legacy || type) && type !== fullName) return;
      const inputs = v.Arguments ?? v.arguments;
      const args = Array.isArray(inputs)
        ? inputs
            .map((z) => z?.Name ?? z?.name)
            .filter((k) => typeof k === 'string' && /^[A-Za-z_]\w*$/.test(k))
        : [];
      found.push({ xml, declaration: v.XmlnsDeclaration ?? v.xmlnsDeclaration ?? '', args });
      return;
    }
    for (const key of [
      'data',
      'result',
      'results',
      'Activities',
      'activities',
      'Results',
      'content',
      'text',
      'items',
      'output',
      'value',
    ])
      if (Object.hasOwn(v, key)) walk(v[key], depth + 1);
  }
  walk(raw, 0);
  requireOk(found.length === 1, 'CLI_SCHEMA_AMBIGUOUS', 'class');
  const { xml, declaration, args } = found[0];
  requireOk(
    typeof declaration === 'string' &&
      declaration.length < 4096 &&
      /^(?:\s*xmlns(?::[\w.-]+)?\s*=\s*(?:"[^"<>]*"|'[^'<>]*')\s*)*$/.test(declaration),
    'INVALID_XML',
    'xmlns',
  );
  const envelope = parseXml('<Mcp ' + declaration + '>' + xml.trim().replace(/^<\?xml[^>]*>/, '') + '</Mcp>');
  const nodes = elements(envelope);
  requireOk(nodes.length === 1 && nodes[0].localName === simple, 'CLI_SCHEMA_MISMATCH', 'class');
  const node = nodes[0],
    uri = node.namespaceURI ?? '';
  requireOk(
    uri === NS ||
      uri === UI ||
      uri.startsWith(UI + '/') ||
      /^clr-namespace:UiPath\.[\w.]+;assembly=[\w.-]+$/.test(uri),
    'CLI_SCHEMA_MISMATCH',
    'namespace',
  );
  if (uri.startsWith('clr-namespace:'))
    requireOk(
      uri.slice('clr-namespace:'.length).split(';')[0] + '.' + simple === fullName,
      'CLI_SCHEMA_MISMATCH',
      'namespace',
    );
  for (const a of Array.from(envelope.attributes))
    if (!node.hasAttribute(a.name)) node.setAttributeNS(XMLNS, a.name, a.value);
  const fragment = serializer.serializeToString(node);
  const check = parseXml(fragment);
  requireOk(
    check.namespaceURI === uri && !check.hasAttributeNS(X, 'Class'),
    'CLI_SCHEMA_MISMATCH',
    'snippet',
  );
  return {
    fragment,
    fields: [...new Set([...allowedAttrs(node), ...args])],
    packageId: packageFor(uri, simple),
  };
}

export async function prepareActivity(
  p: Registered,
  a: SchemaArgs,
  job: string,
  signal?: AbortSignal,
  run = runCli,
) {
  const snap = snapshot(p);
  requireOk(a.baseHash === snap.baseHash, 'STALE_FILE', 'schema');
  const plan = studioPlan(p, { project: p.name, packages: [], mode: 'Plan' });
  requireOk(sha({ project: p.name, files: plan.files }) === snap.baseHash, 'STALE_FILE', 'schema');
  const legacy = snap.profile.targetFramework === 'Legacy';
  const provider = legacy ? 'uip rpa-legacy find-activities' : 'uip rpa activities get-default-xaml';
  const summary = {
    project: p.name,
    revision: a.revision,
    className: a.className,
    provider,
    profile: snap.profile,
    baseHash: snap.baseHash,
    planHash: sha([plan.plan.planHash, provider, a.className]),
    verified: false,
    robotRun: false,
    configured: !!process.env.UIPATH_UIP_PATH && process.platform === 'win32',
    requiresTargetStudio: true,
  };
  if (a.mode === 'Plan') return { summary: { ...summary, code: 'SCHEMA_PLAN_READY' } };
  requireOk(a.planHash === summary.planHash, 'STALE_PLAN', 'schema');
  const dir = stage(p.dir, job, snap.files);
  const output = await run(argsFor(snap.profile, dir, a.className), dir, signal);
  const staged = studioPlan({ ...p, dir }, { project: p.name, packages: [], mode: 'Plan' });
  requireOk(
    staged.plan.manifest === plan.plan.manifest && snapshot(p).baseHash === a.baseHash,
    'STALE_FILE',
    'cli_changed_manifest',
  );
  const { fragment, fields, packageId } = extractActivity(output, a.className, legacy);
  if (packageId) requireOk(Object.hasOwn(plan.plan.expected, packageId), 'CHECK_PACKAGE_REFERENCE', 'schema');
  const candidate: Candidate = {
    project: p.name,
    baseHash: a.baseHash,
    revision: a.revision,
    className: a.className,
    provider,
    fragment,
    fields,
  };
  return {
    summary: {
      ...summary,
      code: 'CLI_SNIPPET_READY',
      fields,
      packageId,
      snippetHash: sha(fragment),
      snippet: p.shareSource ? fragment.slice(0, 16384) : undefined,
    },
    candidate,
  };
}

// A declaration identifies a VB slot, never proof that Find Element populated it.
// Reject shadowed names and unsupported declaration/scope shapes conservatively.
function declaredElement(root: Element, context: Element, name: string, variableOnly = false) {
  if (!/^[A-Za-z_]\w{0,99}$/.test(name) || /^(Nothing|True|False|Me|MyBase|MyClass)$/i.test(name))
    return false;
  const declarations = all(root).filter(
    (n) =>
      /^(Variable|Property|DelegateInArgument|DelegateOutArgument)$/.test(n.localName ?? '') &&
      n.getAttribute('Name')?.toLowerCase() === name.toLowerCase(),
  );
  if (declarations.length !== 1) return false;
  const decl = declarations[0],
    section = decl.parentElement,
    owner = section?.parentElement;
  if (!section || !owner) return false;
  const variable =
    decl.namespaceURI === NS &&
    decl.localName === 'Variable' &&
    section.namespaceURI === NS &&
    section.localName === 'Sequence.Variables' &&
    owner.namespaceURI === NS &&
    owner.localName === 'Sequence';
  const argument =
    !variableOnly &&
    decl.namespaceURI === X &&
    decl.localName === 'Property' &&
    section.namespaceURI === X &&
    section.localName === 'Members' &&
    owner === root;
  const type = variable
    ? decl.getAttributeNS(X, 'TypeArguments')
    : argument
      ? /^InArgument\(([^()]+)\)$/.exec(decl.getAttribute('Type') ?? '')?.[1]
      : '';
  const prefix = /^([\w.-]+):UiElement$/.exec(type ?? '')?.[1];
  if (!prefix || decl.lookupNamespaceURI(prefix) !== UI) return false;
  for (let scope: Element | null = context; scope; scope = scope.parentElement)
    if (scope === owner) return true;
  return false;
}

const targetField = /Target|Selector|Anchor|^(?:InputElement|Element|ImageBase64|CVText|NativeText)$/;
function vacantTargets(node: Element, exceptSelector = false) {
  // A nonempty second targeting strategy may refer to a different UI node.
  return Array.from(node.attributes).every((attr) => {
    if (attr.namespaceURI === XMLNS || !targetField.test(attr.localName ?? '')) return true;
    if (exceptSelector && attr.name === 'Selector') return true;
    const value = attr.value.trim(),
      nil = /^\{([\w.-]+):Null\}$/.exec(value);
    return !value || /^\[\s*Nothing\s*\]$/i.test(value) || (!!nil && node.lookupNamespaceURI(nil[1]) === X);
  });
}

// A BODY replacement is narrower than filling a vacant template. Require an
// adjacent Find Element for the same node in the same Chrome Open Browser.Do.
// Do not infer data flow across branches, frames, navigation or other actions.
function followsChromeBodyLookup(item: Element, name: string) {
  const sequence = item.parentElement;
  if (sequence?.namespaceURI !== NS || sequence.localName !== 'Sequence') return false;
  const action = sequence.parentElement,
    body = action?.parentElement,
    browser = body?.parentElement;
  if (
    action?.namespaceURI !== NS || action.localName !== 'ActivityAction' ||
    body?.namespaceURI !== UI || body.localName !== 'OpenBrowser.Body' ||
    browser?.namespaceURI !== UI || browser.localName !== 'OpenBrowser' ||
    browser.getAttribute('BrowserType') !== 'Chrome'
  ) return false;
  const siblings = elements(sequence);
  const find = siblings[siblings.indexOf(item) - 1];
  if (
    find?.namespaceURI !== UI || find.localName !== 'WaitUiElementAppear' || !vacantTargets(find) ||
    find.getAttribute('FoundElement')?.toLowerCase() !== '[' + name.toLowerCase() + ']' ||
    (find.hasAttribute('ContinueOnError') && !/^(?:False|\[False\])$/i.test(find.getAttribute('ContinueOnError')!))
  ) return false;
  const parts = elements(find);
  if (parts.length !== 1 || parts[0].namespaceURI !== UI || parts[0].localName !== 'WaitUiElementAppear.Target')
    return false;
  const targets = elements(parts[0]);
  return targets.length === 1 && targets[0].namespaceURI === UI && targets[0].localName === 'Target' &&
    !elements(targets[0]).length && isBareBodySelector(targets[0].getAttribute('Selector') ?? '') &&
    vacantTargets(targets[0], true);
}

function bindJsElement(root: Element, context: Element, item: Element, name: string, replaceBody = false) {
  const ensure = (ok: boolean) => requireOk(ok, 'TARGET_TEMPLATE_REQUIRED', 'compose');
  const classic = item.namespaceURI === UI && item.localName === 'InjectJsScript';
  const modern = (item.namespaceURI === UI || item.namespaceURI === UI + '/uix') &&
    item.localName === 'NInjectJsScript';
  ensure(classic || modern);
  const parts = elements(item).filter((e) => targetField.test((e.localName ?? '').split('.').at(-1)!));
  ensure(parts.length === (classic ? 1 : 0));
  let slot = item;
  if (classic) {
    const prop = parts[0],
      children = elements(prop);
    ensure(prop.namespaceURI === UI && prop.localName === 'InjectJsScript.Target' && children.length === 1);
    slot = children[0];
    ensure(slot.namespaceURI === UI && slot.localName === 'Target' && !elements(slot).length);
  }
  const fields = (classic ? ['Element'] : ['InputElement', 'Element']).filter((k) => slot.hasAttribute(k));
  if (replaceBody) {
    ensure(classic && item === context && isBareBodySelector(slot.getAttribute('Selector') ?? ''));
    ensure(followsChromeBodyLookup(item, name));
  } else ensure(fields.length === 1);
  ensure((!classic || vacantTargets(item)) && vacantTargets(slot, replaceBody));
  requireOk(declaredElement(root, context, name, replaceBody), 'TARGET_ELEMENT_REQUIRED', 'compose');
  if (replaceBody) slot.removeAttribute('Selector');
  slot.setAttribute(classic ? 'Element' : fields[0], '[' + name + ']');
}

// A saved Studio workflow in this snapshot supplies the container, imports, scopes, Designer metadata and bindings.
export function composeXml(text: string, op: NonNullable<Compose>, candidate?: Candidate, newClass?: string) {
  const root = parseXml(text);
  requireOk(root.namespaceURI === NS && root.localName === 'Activity', 'INVALID_XML', 'compose');
  const ids = all(root)
    .map((e) => e.getAttributeNS(VIEW, 'WorkflowViewState.IdRef'))
    .filter(Boolean);
  if (newClass) {
    requireOk(
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(newClass) && root.lookupNamespaceURI('x') === X,
      'INVALID_ARGUMENT',
      'class',
    );
    root.setAttributeNS(X, 'x:Class', newClass);
  }
  const targets = all(root).filter((e) => e.getAttributeNS(VIEW, 'WorkflowViewState.IdRef') === op.idRef);
  requireOk(targets.length === 1, 'TARGET_NOT_UNIQUE', 'idref');
  const parent = targets[0];
  const item = candidate ? parseXml(candidate.fragment) : parent;
  if (candidate) {
    requireOk(
      parent.namespaceURI === NS &&
        parent.localName === 'Sequence' &&
        !elements(parent).some((c) => c.localName === 'Sequence.Activities'),
      'SEQUENCE_REQUIRED',
      'compose',
    );
    for (const el of all(item)) {
      const id = el.getAttributeNS(VIEW, 'WorkflowViewState.IdRef');
      if (id) requireOk(!ids.includes(id), 'DESIGNER_ID_COLLISION', 'compose');
    }
  }
  const allowed = candidate?.fields ?? allowedAttrs(item);
  const changes = Object.entries(op.properties ?? {});
  if (op.replaceBodySelector)
    requireOk(!candidate && !op.template && !newClass && op.targetElement, 'TARGET_TEMPLATE_REQUIRED', 'compose');
  if (op.targetElement !== undefined) {
    requireOk(changes.length === 0, 'TARGET_TEMPLATE_REQUIRED', 'compose');
    bindJsElement(root, parent, item, op.targetElement, op.replaceBodySelector);
  } else requireOk(candidate || changes.length > 0 || newClass, 'NO_CHANGES', 'compose');
  for (const [key, value] of changes) {
    requireOk(
      (allowed.includes(key) || key === 'DisplayName') &&
        !elements(item).some((c) => c.localName === item.localName + '.' + key),
      'UNKNOWN_ACTIVITY_PROPERTY',
      'compose',
    );
    item.setAttribute(key, value);
  }
  if (candidate) parent.appendChild(root.ownerDocument!.importNode(item, true));
  return serializer.serializeToString(root.ownerDocument!);
}
