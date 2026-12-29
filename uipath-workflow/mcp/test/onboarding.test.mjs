// Offline only. Exercise the checked-in client exactly as a fresh clone would.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../../', import.meta.url));
const skill = '.agents/skills/uipath-selectorprobe';
const setup = ['mcp/setup-codex.mjs', '--install'];
const read = (file) => readFileSync(file, 'utf8');

function checkout(t) {
  const temp = mkdtempSync(join(tmpdir(), 'UiPath setup '));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, 'uipath-workflow');
  // Never copy private registrations, data or settings into the test project.
  for (const item of [
    skill, 'mcp/config.mjs', 'mcp/setup-codex.mjs', 'mcp/server.mjs', 'mcp/baseline',
    'mcp/call.mjs', 'mcp/verify.mjs', 'mcp/projects.first-run.json',
    'examples/ref-order.json', 'studio-work/ref-demo', 'lab', 'SelectorProbe', 'tools',
  ]) cpSync(join(source, item), join(root, item), { recursive: true });
  const run = (args, status = 0) => {
    const p = spawnSync(process.execPath, args, {
      cwd: root, encoding: 'utf8', timeout: 30000,
      env: { ...process.env, LOCALAPPDATA: temp, UIPATH_UIP_PATH: 'DO_NOT_WRITE_THIS_VALUE' },
    });
    assert.equal(p.status, status, p.error?.message ?? p.stderr);
    return p.stdout + p.stderr;
  };
  return { root, temp, run, config: join(root, '.codex/config.toml') };
}

test('Codex setup is opt-in, local and repeatable without leaking env values or granting Robot access', (t) => {
  const { root, config, run } = checkout(t);
  const preview = run(['mcp/config.mjs', '--toml']);
  assert.match(preview, /^\[mcp_servers\.uipath_selectorprobe\]/);
  assert.match(preview, /UIPATH_UIP_PATH/);
  assert.doesNotMatch(preview, /DO_NOT_WRITE_THIS_VALUE/);
  const json = JSON.parse(run(['mcp/config.mjs'])).mcpServers.uipath_selectorprobe;
  assert.equal(json.command, process.execPath);
  assert.deepEqual(json.args, [join(root, 'mcp', 'server.mjs')]);
  assert.ok(preview.includes('args = ' + JSON.stringify(json.args)));
  run([setup[0]], 2);
  assert.ok(!existsSync(config));
  assert.match(run(setup), /CONFIG_CREATED/);
  assert.equal(read(config), preview);
  assert.match(run(setup), /CONFIG_UNCHANGED/);
  assert.ok(!existsSync(join(root, 'mcp/projects.json')));
  assert.ok(!existsSync(join(root, 'mcp/scopes.json')));
  const custom = '# local overrides\n' + preview;
  writeFileSync(config, custom);
  assert.match(run(setup, 1), /CONFIG_EXISTS/);
  assert.equal(read(config), custom);
});

test('Codex setup refuses redirected configuration directories', (t) => {
  const { root, temp, run } = checkout(t);
  const outside = join(temp, 'other');
  mkdirSync(outside);
  symlinkSync(outside, join(root, '.codex'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.match(run(setup, 1), /SETUP_FAILED/);
  assert.ok(!existsSync(join(outside, 'config.toml')));
});

test('first-run permissions only allow Process.xaml and Plan never executes it', (t) => {
  const { root, run } = checkout(t);
  const plan = () => JSON.parse(run(['mcp/verify.mjs', 'examples/ref-order.json', '--plan']).trim().split('\n').at(-1));
  assert.equal(plan().robotEnabled, false);
  const example = join(root, 'mcp/projects.first-run.json');
  const policy = JSON.parse(read(example));
  assert.deepEqual(policy.map(p => [p.name, p.robotTargets]), [['ref-demo', ['Process.xaml']]]);
  cpSync(example, join(root, 'mcp/projects.json'));
  const answer = plan();
  assert.equal(answer.code, 'TEST_PLAN_READY');
  assert.equal(answer.robotEnabled, true);
  assert.equal(answer.robotRun, false);
  assert.equal(answer.verified, false);
});

test('onboarding documents and skill references resolve inside the checkout', () => {
  const entry = skill + '/SKILL.md';
  const body = read(join(source, entry));
  assert.match(body, /^---\r?\nname: uipath-selectorprobe\r?\ndescription: .+\r?\n---/);
  const refs = [...body.matchAll(/\]\((references\/[^)]+\.md)\)/g)].map(m => skill + '/' + m[1]);
  assert.equal(new Set(refs).size, 6);
  for (const rel of ['README.md', 'PROMPTS.md', 'SELECTORPROBE.md', 'AGENTS.md', 'MCP.md',
    'AUTHORING.md', 'BUSINESS.md', 'KIEM_THU.md', entry, ...refs]) {
    const file = join(source, rel);
    for (const [, link] of read(file).matchAll(/\]\(([^)\n]+)\)/g)) {
      if (/^https?:|^#/.test(link)) continue;
      const path = resolve(file, '..', link.split('#')[0]);
      assert.ok(path.startsWith(source) && existsSync(path), rel + ' -> ' + link);
    }
  }
});
