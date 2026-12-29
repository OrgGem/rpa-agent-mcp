import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from '@xmldom/xmldom';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectWorkflow } from '../dist/workflow.js';

const baseline = fileURLToPath(new URL('../baseline/SelectorProbe', import.meta.url));
function inventory(t, body, code = 'WORKFLOW_OK') {
  const folder = mkdtempSync(join(tmpdir(), 'browser-inventory-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(
    join(folder, 'project.json'),
    JSON.stringify({
      name: 'Shape',
      main: 'Main.xaml',
      studioVersion: '23.10.15.0',
      expressionLanguage: 'VisualBasic',
      targetFramework: 'Windows',
      designOptions: { outputType: 'Process' },
      dependencies: { 'UiPath.UIAutomation.Activities': '[23.10.17]' },
    }),
  );
  const ui = 'http://schemas.uipath.com/workflow/activities';
  writeFileSync(
    join(folder, 'Main.xaml'),
    `<Activity
    xmlns="http://schemas.microsoft.com/netfx/2009/xaml/activities"
    xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
    xmlns:c="${ui}" xmlns:m="${ui}/uix"><Sequence>
    ${body}
  </Sequence></Activity>`,
  );
  const result = inspectWorkflow(folder);
  assert.equal(result.code, code);
  const b = result.browser;
  assert.equal(b.staticOnly, true);
  assert.equal(b.verified, false);
  assert.doesNotMatch(JSON.stringify(b), /confidential|internal\.invalid|webctrl|&lt;|\[secret/i);
  assert.doesNotMatch(JSON.stringify(result.diagnostics), /confidential|internal\.invalid|webctrl|&lt;|\[secret/i);
  return result;
}
function inspect(t, body) {
  return inventory(t, body).browser;
}

test('native lab browser scope and runtime selectors are summarized without disclosing values', () => {
  const b = inspectWorkflow(baseline).browser;
  assert.deepEqual(
    b.scopes.map((s) => s.kind),
    ['BrowserScope', 'OpenBrowser', 'BrowserScope'],
  );
  assert.ok(b.targets.some((x) => x.role === 'filter' && x.dynamic));
  assert.ok(b.targets.some((x) => x.strategies.includes('element')));
  assert.ok(b.nativeValidationRequired && !b.verified);
  assert.ok(b.warnings.includes('NATIVE_SELECTOR_VALIDATION_REQUIRED'));
  assert.doesNotMatch(JSON.stringify(b), /orders-|pageSel|webctrl|sessionBrowser|[.]html|rootSel/i);
});

test('classic nested targets distinguish literal VB, dynamic expressions, frame and unknown tags', (t) => {
  const b = inspect(
    t,
    `<c:OpenBrowser Url="https://internal.invalid" DisplayName="Confidential">
    <c:OpenBrowser.Body>
      <c:Click><c:Click.Target>
        <c:Target Selector="[&quot;&lt;webctrl tag='IFRAME' id='Confidential'/&gt;&lt;webctrl tag='button' aaname='Confidential'/&gt;&quot;]"/>
      </c:Click.Target></c:Click>
      <c:GetText><c:GetText.Target><c:Target><c:Target.Selector>
        <InArgument x:TypeArguments="x:String">[secret &amp; "&lt;webctrl tag='Confidential'/&gt;"]</InArgument>
      </c:Target.Selector></c:Target></c:GetText.Target></c:GetText>
      <c:FindChildren Filter="&lt;webctrl tag='INPUT' id='{{Confidential}}'/&gt;" />
    </c:OpenBrowser.Body></c:OpenBrowser>`,
  );
  const [literal, computed, filter] = b.targets;
  assert.equal(literal.activity, 'Click');
  assert.equal(literal.family, 'Classic');
  assert.equal(literal.scopeLine, b.scopes[0].line);
  assert.deepEqual(literal.tags, ['IFRAME', 'BUTTON']);
  assert.equal(literal.dynamic, false);
  assert.ok(literal.iframe && computed.dynamic && filter.dynamic);
  assert.deepEqual(computed.tags, []);
  assert.deepEqual(filter.tags, ['INPUT']);
  assert.equal(filter.role, 'filter');
  assert.ok(b.warnings.includes('DYNAMIC_SELECTOR_REQUIRES_RUNTIME'));
  assert.ok(b.warnings.includes('FRAME_SCOPE_REQUIRES_VALIDATION'));
});

test('Modern scope resolved after the body, anchor metadata and enabled steps stay separate', (t) => {
  const b = inspect(
    t,
    `<m:NApplicationCard ScopeGuid="Confidential">
    <m:NApplicationCard.Body>
      <m:NClick ScopeIdentifier="Confidential"><m:NClick.Target>
        <m:TargetAnchorable Guid="Confidential" FullSelectorArgument="&lt;webctrl tag='INPUT'/&gt;"
          FuzzySelectorArgument="&lt;webctrl tag='INPUT' id='Confidential'/&gt;"
          ScopeSelectorArgument="&lt;html title='Confidential'/&gt;" SearchSteps="FuzzySelector, CV, Confidential">
          <m:TargetAnchorable.Anchors>
            <m:Anchor FullSelectorArgument="&lt;webctrl tag='LABEL' id='Confidential'/&gt;" />
          </m:TargetAnchorable.Anchors>
        </m:TargetAnchorable>
      </m:NClick.Target></m:NClick>
    </m:NApplicationCard.Body>
    <m:NApplicationCard.TargetApp>
      <m:TargetApp BrowserType="Edge" Selector="&lt;html title='Confidential'/&gt;" Url="https://internal.invalid"/>
    </m:NApplicationCard.TargetApp>
  </m:NApplicationCard>`,
  );
  assert.equal(b.scopes[0].context, 'browser');
  const [target, anchor, scope] = b.targets;
  assert.equal(target.family, 'Modern');
  assert.equal(target.activity, 'NClick');
  assert.deepEqual(target.strategies, ['strict', 'fuzzy', 'scope']);
  assert.deepEqual(target.searchSteps, ['FuzzySelector', 'CV']);
  assert.equal(anchor.role, 'anchor');
  assert.deepEqual(anchor.tags, ['LABEL']);
  assert.equal(scope.role, 'scope');
});

test('the nearest nested application scope owns property expressions, ignoring x:Null', (t) => {
  const b = inspect(
    t,
    `<c:BrowserScope>
    <m:NApplicationCard><m:NApplicationCard.TargetApp>
      <m:TargetApp FilePath="Confidential" Selector="&lt;wnd title='Confidential'/&gt;" Url="{x:Null}"/>
    </m:NApplicationCard.TargetApp>
    <m:NApplicationCard.Body><m:NGetText><m:NGetText.Target>
      <m:TargetAnchorable FuzzySelectorArgument="{x:Null}">
        <m:TargetAnchorable.FullSelectorArgument><InArgument>
          <VisualBasicValue ExpressionText="Confidential"/>
        </InArgument></m:TargetAnchorable.FullSelectorArgument>
      </m:TargetAnchorable></m:NGetText.Target></m:NGetText></m:NApplicationCard.Body>
    </m:NApplicationCard></c:BrowserScope>`,
  );
  assert.deepEqual(
    b.scopes.map((s) => s.context),
    ['browser', 'application'],
  );
  assert.equal(b.targets[1].scopeLine, b.scopes[1].line);
  assert.ok(b.targets[1].dynamic);
  assert.deepEqual(b.targets[1].strategies, ['strict']);
});

test('non-UI metadata ignored and result cardinality capped', (t) => {
  const n = inspect(t, '<WriteLine Text="Confidential &lt;webctrl tag=\'FRAME\'/&gt;"/>');
  assert.equal(n.nativeValidationRequired, false);
  assert.deepEqual(n.targets, []);
  assert.deepEqual(n.warnings, []);
  const b = inspect(t, '<c:Click Selector="[secret]"/>'.repeat(140));
  assert.equal(b.targets.length, 128);
  assert.ok(b.truncated && b.warnings.includes('SUMMARY_TRUNCATED'));
});

test('Page and a scoped browser cannot prove a local Inject JS target', (t) => {
  const r = inventory(t, `<c:BrowserScope Selector="&lt;html title='Confidential'/&gt;">
    <c:InjectJsScript ExecutionWorld="Page" ScriptCode="Confidential"/>
    <c:InjectJsScript ExecutionWorld="Page"><c:InjectJsScript.Target>
      <c:Target Element="{x:Null}" Selector="[Nothing]"/>
    </c:InjectJsScript.Target></c:InjectJsScript>
    <c:InjectJsScript><c:InjectJsScript.Target>
      <c:Target Element=" " Selector="[&quot;&quot;]"/>
    </c:InjectJsScript.Target></c:InjectJsScript>
    <c:InjectJsScript><c:InjectJsScript.Target>
      <c:Target><c:Target.Element><InArgument>
        <VisualBasicValue ExpressionText="Nothing"/>
      </InArgument></c:Target.Element></c:Target>
    </c:InjectJsScript.Target></c:InjectJsScript>
  </c:BrowserScope>`);
  assert.equal(r.diagnostics.length, 4);
  for (const d of r.diagnostics) {
    assert.equal(d.severity, 'warning');
    assert.equal(d.code, 'INJECT_JS_TARGET_MISSING');
    assert.equal(d.name, 'InjectJsScript');
    assert.ok(d.line > 0);
  }
  assert.deepEqual(r.activityPackages['UiPath.UIAutomation.Activities'], ['BrowserScope', 'InjectJsScript']);
  assert.equal(r.browser.warnings.filter((c) => c === 'INJECT_JS_TARGET_MISSING').length, 1);
  for (const x of r.browser.targets.filter((x) => x.role === 'target')) {
    assert.equal(x.activity, 'InjectJsScript');
    assert.deepEqual(x.strategies, []);
  }
});

test('Inject JS recognizes its own nested selector, warns on element variables, and rejects Classic conflicts', (t) => {
  const r = inventory(t, `<c:OpenBrowser>
    <c:InjectJsScript><c:InjectJsScript.Target>
      <c:Target Selector="&lt;webctrl tag='BUTTON' id='Confidential'/&gt;" Element="{x:Null}"/>
    </c:InjectJsScript.Target></c:InjectJsScript>
    <c:InjectJsScript><c:InjectJsScript.Target>
      <c:Target><c:Target.Element><InArgument>[secret]</InArgument></c:Target.Element></c:Target>
    </c:InjectJsScript.Target></c:InjectJsScript>
  </c:OpenBrowser>`);
  assert.deepEqual(r.browser.targets.map((x) => [x.activity, x.strategies]), [
    ['InjectJsScript', ['strict']], ['InjectJsScript', ['element']],
  ]);
  assert.deepEqual(r.diagnostics.map((d) => d.code), ['INJECT_JS_ELEMENT_REQUIRES_RUNTIME']);
  const conflict = inventory(t, `<c:InjectJsScript><c:InjectJsScript.Target>
      <c:Target Selector="[secretSelector]" Element="[secretElement]"/>
    </c:InjectJsScript.Target></c:InjectJsScript>`, 'WORKFLOW_ISSUES');
  assert.ok(conflict.diagnostics.some((d) => d.code === 'INJECT_JS_TARGET_CONFLICT' && d.severity === 'error'));
});

test('Classic BODY in Chrome Do is a runtime check, never proof of a missing target', (t) => {
  const inject = (value) => `<c:InjectJsScript ScriptCode="Confidential" ExecutionWorld="Page">
    <c:InjectJsScript.Target><c:Target Selector="${value}"/></c:InjectJsScript.Target>
  </c:InjectJsScript>`;
  const body = "&lt;webctrl tag='BODY' /&gt;";
  const r = inventory(t, `<c:OpenBrowser BrowserType="Chrome" Url="https://internal.invalid">
    <c:OpenBrowser.Body><ActivityAction><Sequence>
      ${inject(body)}
      ${inject('[&quot;' + body + '&quot;]')}
      ${inject('&lt;webctrl tag=&quot;body&quot;/&gt;')}
      ${inject('[secret &amp; &quot;' + body + '&quot;]')}
      ${inject("&lt;webctrl tag='IFRAME'/&gt;" + body)}
      ${inject("&lt;webctrl tag='BODY' id='Confidential'/&gt;")}
      <c:Click Selector="${body}"/>
    </Sequence></ActivityAction></c:OpenBrowser.Body>
  </c:OpenBrowser>`);
  assert.equal(r.diagnostics.length, 3);
  for (const d of r.diagnostics) {
    assert.equal(d.code, 'INJECT_JS_BODY_REQUIRES_RUNTIME');
    assert.equal(d.name, 'InjectJsScript');
    assert.equal(d.severity, 'warning');
    assert.ok(d.line > 0);
  }
  assert.ok(r.browser.warnings.includes('INJECT_JS_BODY_REQUIRES_RUNTIME'));
  assert.ok(r.browser.targets.every((x) => x.scopeLine === r.browser.scopes[0].line));
});

test('Modern Inject JS excludes anchor and app scope, and accepts a distinct target or runtime InputElement', (t) => {
  const r = inventory(t, `<m:NApplicationCard><m:NApplicationCard.Body>
    <m:NInjectJsScript InputElement="[Nothing]" ExecutionWorld="Page">
      <m:NInjectJsScript.Target><m:TargetAnchorable ScopeSelectorArgument="&lt;html title='Confidential'/&gt;">
        <m:TargetAnchorable.Anchors>
          <m:Anchor FullSelectorArgument="&lt;webctrl tag='LABEL' id='Confidential'/&gt;"/>
        </m:TargetAnchorable.Anchors>
      </m:TargetAnchorable></m:NInjectJsScript.Target>
    </m:NInjectJsScript>
    <m:NInjectJsScript><m:NInjectJsScript.Target>
      <m:TargetAnchorable FullSelectorArgument="&lt;webctrl tag='BUTTON'/&gt;"/>
    </m:NInjectJsScript.Target></m:NInjectJsScript>
  </m:NApplicationCard.Body></m:NApplicationCard>
  <m:NInjectJsScript InputElement="[secret]"/>
  <m:NInjectJsScript><m:NInjectJsScript.InputElement>
    <InArgument>[secretElement]</InArgument>
  </m:NInjectJsScript.InputElement></m:NInjectJsScript>
  <m:NInjectJsScript><m:NInjectJsScript.Target>
    <m:TargetAnchorable FuzzySelectorArgument="[secretSelector]"/>
  </m:NInjectJsScript.Target></m:NInjectJsScript>`);
  assert.deepEqual(r.diagnostics.map((d) => d.code), [
    'INJECT_JS_TARGET_MISSING',
    'INJECT_JS_ELEMENT_REQUIRES_RUNTIME',
    'INJECT_JS_ELEMENT_REQUIRES_RUNTIME',
    'INJECT_JS_INPUT_ELEMENT_REQUIRED',
  ]);
  assert.ok(r.browser.targets.every((x) => x.activity === 'NInjectJsScript' && x.family === 'Modern'));
  assert.equal(r.browser.targets[1].role, 'anchor');
  assert.deepEqual(r.activityPackages['UiPath.UIAutomation.Activities'], ['NApplicationCard', 'NInjectJsScript']);
});

test('browser inventory truncation does not suppress late Inject JS diagnostics', (t) => {
  const r = inventory(t, '<c:Click Selector="[secret]"/>'.repeat(128) +
    '<m:NApplicationCard><m:NInjectJsScript ExecutionWorld="Page"/></m:NApplicationCard>');
  assert.equal(r.browser.targets.length, 128);
  assert.equal(r.browser.truncated, true);
  assert.deepEqual(r.diagnostics.map((d) => d.code), ['INJECT_JS_TARGET_MISSING']);
});

test('pinned Chrome probe reads a marker and BODY inside Open Browser before resolving again for enumeration', () => {
  const xml = readFileSync(new URL('../../SelectorProbeChrome23/SelectorProbe.xaml', import.meta.url), 'utf8');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const ui = 'http://schemas.uipath.com/workflow/activities';
  const get = (e, kind) => Array.from(e.getElementsByTagNameNS(ui, kind));
  const target = e => get(e, 'Target')[0];
  const open = get(doc, 'OpenBrowser')[0];
  assert.equal(open.getAttribute('BrowserType'), 'Chrome');
  assert.equal(open.getAttribute('Url'), '[labUrl]');
  const body = get(open, 'OpenBrowser.Body')[0];
  const steps = get(body, '*').filter(e => !e.localName.includes('.') && e.localName !== 'Target');
  assert.deepEqual(steps.map(e => e.localName),
    ['WaitUiElementAppear', 'GetAttribute', 'WaitUiElementAppear', 'GetAttribute']);
  for (const [i, selector, attr, variable] of [
    [0, "<webctrl tag='CODE' id='mode-code' />", 'id', '[marker]'],
    [2, "<webctrl tag='BODY' />", 'tag', '[documentBody]'],
  ]) {
    assert.equal(steps[i].getAttribute('FoundElement'), variable);
    assert.equal(target(steps[i]).getAttribute('Selector'), '["' + selector + '"]');
    assert.equal(steps[i+1].getAttribute('Attribute'), attr);
    assert.equal(target(steps[i+1]).getAttribute('Element'), variable);
    assert.equal(target(steps[i+1]).hasAttribute('Selector'), false);
  }
  assert.equal(steps[2].getAttribute('WaitVisible'), 'False');
  const bound = get(doc, 'BrowserScope').find(e => e.getAttribute('Browser') === '[sessionBrowser]');
  const find = get(bound, 'WaitUiElementAppear').find(e => e.getAttribute('FoundElement') === '[documentBody]');
  assert.match(target(find).getAttribute('Selector'), /framePath .*tag='BODY'/);
  assert.equal(target(get(bound, 'FindChildren')[0]).getAttribute('Element'), '[documentBody]');
  assert.equal(get(doc, 'InjectJsScript').length, 0);
});
