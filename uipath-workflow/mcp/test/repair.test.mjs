import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { assessRepair, applyRepair } from '../dist/repair.js';

const base = fileURLToPath(new URL('../baseline/SelectorProbe', import.meta.url));
const probe = 'SelectorProbe.xaml',
  suite = 'RunSuite.xaml',
  verify = 'VerifyResult.xaml';
const output = 'x:Key="out_Actual" x:TypeArguments="x:String">[actualText]</OutArgument>';
const read = (dir, name) => readFileSync(join(dir, name), 'utf8');
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'selector-repair-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, 'src'),
    dst = join(dir, 'dst');
  cpSync(base, src, { recursive: true });
  return {
    dir,
    src,
    dst,
    plan: () => assessRepair(src, base),
    apply: (hash) => applyRepair(src, base, dst, hash),
    change(name, from, to) {
      const raw = read(src, name);
      assert.ok(raw.includes(from), 'missing fixture fragment in ' + name);
      writeFileSync(join(src, name), raw.replace(from, to));
    },
  };
}

test('baseline needs no changes and cannot spawn a redundant copy', (t) => {
  const f = fixture(t),
    plan = f.plan();
  assert.match(plan.sourceHash, /^[0-9a-f]{64}$/);
  assert.equal(plan.code, 'NO_CHANGES');
  assert.deepEqual(f.apply(plan.sourceHash), plan);
  assert.ok(!existsSync(f.dst));
});

test('corrects only selector, filter, target, timeout and invocation fields in a new project', (t) => {
  const f = fixture(t);
  f.change(probe, 'orders-panel', 'orders-sensitive');
  f.change(probe, 'Filter="[filterXml]"', 'Filter="[wrongFilter]"');
  f.change(probe, ' Element="[resolvedNode]"', ' Element="[otherNode]"');
  f.change(probe, 'TimeoutMS="5000"', 'TimeoutMS="12"');
  f.change(probe, 'Selector="[targetSel]"', 'Selector="[typo]"');
  f.change(suite, 'WorkflowFileName="SelectorProbe.xaml"', 'WorkflowFileName="Typo.xaml"');
  f.change(suite, output, output.replace('[actualText]', '[sensitiveValue]'));
  f.change(suite, 'x:Key="out_ReportPath"', 'x:Key="out_Typo"');
  const p = f.plan();
  assert.equal(p.code, 'REPAIR_AVAILABLE');
  assert.equal(p.eligible, true);
  assert.equal(p.changes.length, 8);
  assert.doesNotMatch(JSON.stringify(p), /sensitive|orders-|Typo|wrongFilter/i);
  const applied = f.apply(p.sourceHash);
  assert.equal(applied.code, 'REPAIRED_COPY');
  assert.equal(applied.eligible, false);
  assert.equal(applied.repairedHash, assessRepair(base, base).sourceHash);
  assert.deepEqual(f.plan(), p, 'source untouched');
  assert.deepEqual(readdirSync(f.dst).sort(), [probe, suite, verify, 'project.json'].sort());
  for (const file of readdirSync(f.dst)) assert.equal(read(f.dst, file), read(base, file));
  assert.equal(assessRepair(f.dst, base).code, 'NO_CHANGES');
  const diff = read(f.dir, 'repair.diff');
  assert.match(diff, /--- a\/RunSuite\.xaml/);
  assert.match(diff, /\+.*orders-panel/);
  assert.doesNotMatch(diff, /VerifyResult\.xaml/);
});

test('restores cleared invocation outputs, including self-closing OutArgument tags', (t) => {
  const f = fixture(t);
  f.change(suite, output, output.replace('>[actualText]</OutArgument>', ' />'));
  const passed = 'x:Key="out_Passed" x:TypeArguments="x:Boolean">[checkOk]</OutArgument>';
  f.change(probe, passed, passed.replace('[checkOk]', ''));
  const p = f.plan();
  assert.equal(p.code, 'REPAIR_AVAILABLE');
  assert.deepEqual(
    p.changes.map((c) => c.field),
    ['out_Passed', 'out_Actual'],
  );
  assert.equal(f.apply(p.sourceHash).code, 'REPAIRED_COPY');
  assert.equal(read(f.dst, suite), read(base, suite));
  assert.equal(read(f.dst, probe), read(base, probe));
});

test('retains BOM, CRLF, comments and attribute order, and respects quoted attribute ranges', (t) => {
  const f = fixture(t);
  const markup =
    '\uFEFF' +
    read(base, probe)
      .replace(/\r?\n/g, '\r\n')
      .replace('  <x:Members>', '  <!-- local note -->\r\n  <x:Members>')
      .replace(
        'TimeoutMS="5000" WaitForReady="INTERACTIVE"',
        'WaitForReady="INTERACTIVE" TimeoutMS=\'5000\'',
      );
  writeFileSync(join(f.src, probe), markup);
  assert.equal(f.plan().code, 'NO_CHANGES');
  f.change(probe, 'orders-panel', 'broken-panel');
  f.change(probe, "TimeoutMS='5000'", "TimeoutMS='0'");
  assert.equal(f.apply(f.plan().sourceHash).code, 'REPAIRED_COPY');
  assert.equal(read(f.dst, probe), markup);
});

test('repairs one provably missing XML closing token with exact context', (t) => {
  const f = fixture(t);
  f.change(suite, output, output.replace('</OutArgument>', ''));
  const p = f.plan();
  assert.equal(p.code, 'REPAIR_AVAILABLE');
  assert.equal(p.changes[0].reason, 'RESTORE_XML_TOKEN');
  assert.equal(f.apply(p.sourceHash).code, 'REPAIRED_COPY');
  assert.equal(read(f.dst, suite), read(base, suite));
  f.change(suite, 'ContinueOnError="False"', 'ContinueOnError="True"');
  assert.equal(f.plan().code, 'INVALID_XML');
});

test('refuses unknown XML, guard, oracle, code, profile and oversized edits in full', (t) => {
  const f = fixture(t);
  for (const [file, from, to, code = 'UNSUPPORTED_CHANGE'] of [
    [probe, '  <x:Members>', '<!DOCTYPE Activity>  <x:Members>', 'INVALID_XML'],
    [probe, '  <x:Members>', '  <x:Members', 'INVALID_XML'],
    [probe, '  <x:Members>', '  <x:Members><Injected/>'],
    [probe, '[If(isLab, "&lt;webctrl', '[If(True, "&lt;webctrl'],
    [probe, '[If(isLab, "&lt;webctrl', '[If(Foreign(), "&lt;webctrl'],
    [probe, 'Reject unrelated form', 'do something else'],
    [probe, '["Sẵn sàng"]', '["passed"]'],
    [suite, 'ContinueOnError="False"', 'ContinueOnError="True"'],
    [suite, output, output.replace('[actualText]', '[externalCall()]')],
    [suite, 'WorkflowFileName="SelectorProbe.xaml"', 'WorkflowFileName="../another.xaml"'],
    [verify, 'x:Class="VerifyResult"', 'x:Class="Altered"'],
    ['project.json', '[23.10.17]', '[23.10.18]', 'PROFILE_MISMATCH'],
  ]) {
    f.change(file, from, to);
    const plan = f.plan();
    assert.equal(plan.code, code, from);
    assert.deepEqual(plan.changes, []);
    assert.equal(plan.eligible, false);
    writeFileSync(join(f.src, file), read(base, file));
  }
  writeFileSync(join(f.src, probe), read(base, probe).replaceAll('TimeoutMS="5000"', 'TimeoutMS="0"'));
  assert.equal(f.plan().code, 'UNSUPPORTED_CHANGE');
});

test('stale plans, existing outputs and source subdirectories cannot be written', (t) => {
  const f = fixture(t);
  f.change(probe, 'orders-panel', 'orders-typo');
  const p = f.plan();
  f.change(probe, 'orders-typo', 'orders-typo2');
  assert.equal(f.apply(p.sourceHash).code, 'STALE_FILE');
  assert.ok(!existsSync(f.dst));
  const hash = f.plan().sourceHash;
  assert.equal(applyRepair(f.src, base, join(f.src, 'unwanted'), hash).code, 'UNSAFE_PATH');
  writeFileSync(join(f.dir, 'repair.diff'), 'existing patch');
  assert.equal(f.apply(hash).code, 'WRITE_FAILED');
  assert.equal(read(f.dir, 'repair.diff'), 'existing patch');
  assert.ok(!existsSync(f.dst));
  mkdirSync(f.dst);
  writeFileSync(join(f.dst, 'marker'), 'user data');
  assert.equal(f.apply(hash).code, 'WRITE_FAILED');
  assert.equal(read(f.dst, 'marker'), 'user data');
});

test('refuses missing paths, linked inputs, directories masquerading as files and unknown workflows', (t) => {
  const f = fixture(t);
  const path = join(f.src, probe);
  const link = join(f.dir, 'alias');
  symlinkSync(f.src, link, 'junction');
  assert.equal(assessRepair(link, base).code, 'UNSAFE_PATH');
  writeFileSync(join(f.src, 'Untrusted.xaml'), '<Activity/>');
  assert.equal(f.plan().code, 'PROFILE_MISMATCH');
  rmSync(join(f.src, 'Untrusted.xaml'));
  linkSync(path, join(f.dir, 'hardlink'));
  assert.equal(f.plan().code, 'UNSAFE_PATH');
  rmSync(path);
  assert.equal(f.plan().code, 'UNSAFE_PATH');
  if (process.platform !== 'win32') {
    symlinkSync(join(f.dir, 'hardlink'), path);
    assert.equal(f.plan().code, 'UNSAFE_PATH');
    rmSync(path);
  }
  mkdirSync(path);
  assert.equal(f.plan().code, 'UNSAFE_PATH');
});
