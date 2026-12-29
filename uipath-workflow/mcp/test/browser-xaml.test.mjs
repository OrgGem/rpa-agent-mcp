import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectWorkflow } from '../dist/workflow.js';

const baseline = fileURLToPath(new URL('../baseline/SelectorProbe', import.meta.url));
function inspect(t, body) {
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
  assert.equal(result.code, 'WORKFLOW_OK');
  const b = result.browser;
  assert.equal(b.staticOnly, true);
  assert.equal(b.verified, false);
  assert.doesNotMatch(JSON.stringify(b), /confidential|internal\.invalid|webctrl|&lt;|\[secret/i);
  return b;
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
