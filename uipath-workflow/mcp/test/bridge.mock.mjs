// Run all profiles with node --test test/bridge.mock.mjs.
// Set SELECTORPROBE_PROFILE to web23, web24 or chrome23 to test just that profile.
// Uses only Node and PowerShell. Mock Studio/Robot, no UI, no network.
// Only the temporary copy of Host.ps1 below may run in this harness.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeRequest} from './samples.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const profiles = {
  web23: {folder:'SelectorProbe', version:'2023.10.15'},
  chrome23: {folder:'SelectorProbeChrome23', version:'2023.10.15'},
  web24: {folder:'SelectorProbe24', version:'2024.10.10'},
};
const selected = process.env.SELECTORPROBE_PROFILE;
if (selected !== undefined && !Object.hasOwn(profiles, selected)) {
  throw new Error('Expected SELECTORPROBE_PROFILE=web23, web24 or chrome23');
}
const ps = process.platform === 'win32'
  ? join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : process.env.SELECTORPROBE_PWSH || 'pwsh';
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex').toUpperCase();
const write = (file, text) => writeFileSync(file, text, {flag:'wx', mode:0o600});
const dir = (parent, name) => {
  const path = join(parent, name);
  mkdirSync(path, {mode:0o700});
  return path;
};

function createFixture(base, webProfile) {
  const {folder, version} = profiles[webProfile];
  const other = webProfile === 'web24' ? 'web23' : 'web24';
  const app = dir(base, 'repair copy');
  const tools = dir(app, 'tools');
  const studio = dir(base, 'mock studio');
  const project = join(app, folder);
  cpSync(join(root, 'mcp/baseline', folder), project, {recursive:true});
  const meta = JSON.parse(readFileSync(join(project, 'project.json'), 'utf8'));
  assert.equal(meta.studioVersion, version.slice(2) + '.0');
  cpSync(join(root, 'lab'), join(app, 'lab'), {recursive:true});
  for (const file of ['UiPath.Studio.exe', 'UiPath.Studio.CommandLine.exe', 'UiRobot.exe']) {
    write(join(studio, file), 'placeholder'); // never executed
  }
  copyFileSync(join(root, 'tools/Invoke-Activity.ps1'), join(tools, 'Invoke-Activity.ps1'));
  for (const file of ['samples.mjs', 'bridge-robot.fixture.mjs']) {
    copyFileSync(join(root, 'mcp/test', file), join(base, file));
  }
  const original = readFileSync(join(root, 'tools/Host.ps1'), 'utf8');
  const block = (from, to) => {
    const start = original.indexOf(from), end = original.indexOf(to);
    assert.ok(start >= 0 && end > start, 'Host.ps1 changed, review test fixture');
    return original.slice(start, end);
  };
  // Preserve the real folder choice, release filter, ZIP validation,
  // process argument quoting and timeouts. Replace desktop and network access.
  const command = block('function Invoke-ProbeCommand', 'function Confirm-AnalyzerJson')
    .replace('$settings.FileName=$Program', `
      if ($Program -ne (Join-Path $env:TEST_BRIDGE_STUDIO 'UiRobot.exe')) { throw 'Wrong executor' }
      $settings.FileName=$env:TEST_BRIDGE_NODE`)
    .replace('$proc=[Diagnostics.Process]::new()', `
      $settings.Arguments='"' + $env:TEST_BRIDGE_FIXTURE + '" ' + $settings.Arguments
      $proc=[Diagnostics.Process]::new()`);
  assert.ok(command.includes('$settings.FileName=$env:TEST_BRIDGE_NODE') &&
    command.includes('$env:TEST_BRIDGE_FIXTURE') && !command.includes('$settings.FileName=$Program'));
  const patched = block('function Get-ProbeStudioFolders', 'function Get-ProbeVersion') + `
function Get-ProbeVersion([string]$FileName) { return $env:TEST_BRIDGE_VERSION }
function Resolve-ProbeTools {
    param([hashtable]$BusinessProfile)
    if ($StudioDir -ne $env:TEST_BRIDGE_STUDIO) { throw 'Mock folder required' }
    Find-ProbeToolchain @PSBoundParameters
}
` + block('function Find-ProbeToolchain', 'function Start-ProbeFixture') + `
function Start-ProbeFixture {
    if (-not (Test-Path -LiteralPath (Join-Path $base 'lab/index.html'))) { throw 'Missing lab' }
    [IO.File]::WriteAllText((Join-Path $work 'fixture.marker'),'synthetic')
}
` + command + original.slice(original.indexOf('function Confirm-Package'));
  write(join(tools, 'Host.ps1'), patched);
  // Generate a benign package with a correctly structured manifest.
  const pkg = dir(base, 'pkg');
  write(join(pkg, 'SelectorProbe.nuspec'), '<package><metadata><id>SelectorProbe</id><version>1.2.3.4</version></metadata></package>');
  write(join(dir(pkg, 'lib'), 'sample.xaml'), '<synthetic />');
  write(join(base, 'run.ps1'), `
$ErrorActionPreference='Stop'
$here=$env:TEST_BRIDGE_JOB
if ([IO.Path]::GetTempPath().TrimEnd([IO.Path]::DirectorySeparatorChar) -ne $here) { throw 'Temp isolation failed' }
if ($env:TEST_BRIDGE_CASE -eq 'package-init') {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PSScriptRoot 'pkg'),(Join-Path $PSScriptRoot 'sample.zip'))
    exit 0
}
if ($env:TEST_BRIDGE_CASE -eq 'busy') {
    $held=[IO.File]::Open((Join-Path $here 'SelectorProbe-verification.lock'),'OpenOrCreate','Write','None')
}
$seconds=if ($env:TEST_BRIDGE_CASE -eq 'timeout') {1} else {30}
& (Join-Path $PSScriptRoot 'repair copy/tools/Invoke-Activity.ps1') -WebProfile $env:SELECTORPROBE_PROFILE -RequestPath (Join-Path $here 'request.json') -VerificationPath $env:TEST_BRIDGE_REPORT -StudioDir $env:TEST_BRIDGE_STUDIO -TimeoutSeconds $seconds
exit $LASTEXITCODE
`);
  const launch = (name, job, report) => {
    const result = spawnSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', join(base, 'run.ps1')], {
      cwd:base, encoding:'utf8', timeout:45_000, shell:false, windowsHide:true,
      env:{...process.env, TMPDIR:job, TEMP:job, TMP:job, TEST_BRIDGE_JOB:job, TEST_BRIDGE_CASE:name,
        SELECTORPROBE_PROFILE:webProfile, TEST_BRIDGE_VERSION:name === 'toolchain' ? profiles[other].version : version,
        TEST_BRIDGE_REPORT:report, TEST_BRIDGE_STUDIO:studio, TEST_BRIDGE_NODE:process.execPath,
        TEST_BRIDGE_FIXTURE:join(base, 'bridge-robot.fixture.mjs')},
    });
    if (result.error) throw result.error;
    assert.doesNotMatch(result.stdout + result.stderr, /SYNTHETIC_PRIVATE_VALUE/);
    return result;
  };
  const init = launch('package-init', base, '');
  assert.equal(init.status, 0, init.stderr);
  const source = Object.fromEntries(readdirSync(project).map(f => [f, sha(join(project, f))]));
  const hash = sha(join(base, 'sample.zip'));
  return (name, exit, code) => {
    const job = dir(base, name);
    const runId = 'b'.repeat(32);
    const run = dir(job, runId);
    const report = join(run, 'verification.json');
    const packagePath = join(dir(run, 'feed'), 'SelectorProbe.1.2.3.4.nupkg');
    copyFileSync(join(base, 'sample.zip'), packagePath);
    const build = {
      schema:'selector-verification/v1', webProfile, runId, stage:'done', mode:'Build', verdict:'BUILD_OK',
      tools:{Studio:version, StudioCli:version, Robot:version},
      studioAnalysis:'PASS', cliAnalysis:'NOT_REQUESTED', exits:{'studio-analyze':0, 'studio-publish':0},
      source:{...source}, package:{path:packagePath, version:'1.2.3.4', sha256:hash},
    };
    if (name === 'package') build.package.sha256 = '0'.repeat(64);
    if (name === 'feed') build.package.path = join(base, 'sample.zip');
    if (name === 'source') build.source['SelectorProbe.xaml'] = '0'.repeat(64);
    if (name === 'build') build.verdict = 'FAILED';
    if (name === 'buildprofile') build.webProfile = other;
    if (name === 'buildstudio') build.tools.Studio = profiles[other].version;
    if (name === 'buildcli') build.tools.StudioCli = profiles[other].version;
    if (name === 'buildpack') {
      build.cliAnalysis = 'PASS';
      build.exits = {'studio-analyze':0, 'uipcli-analyze':0, 'uipcli-pack':0};
      build.tools.CliVersion = profiles[other].version;
    }
    if (name === 'buildrobot') {
      build.mode = 'Full';
      build.verdict = 'FULL_PASS';
      build.tools.Robot = profiles[other].version;
    }
    write(report, JSON.stringify(build));
    const useChrome = (webProfile === 'chrome23') !== (name === 'wrongbrowser');
    const req = name.startsWith('lab') ? makeRequest({
      in_Mode:({labmissing:'missing', labambig:'duplicate', labroot:'wrongroot'})[name] ?? 'normal',
      in_Exercise:name === 'labclick',
    }) : makeRequest({
      in_PageSelector:"<html app='" + (useChrome ? 'chrome.exe' : 'msedge.exe') + "' title='Tìm kiếm đơn hàng 01/10 (A+B)' />",
      in_RootSelector:"<webctrl tag='DIV' id='đơn-hàng' />", in_SelectedId:'id_đăng-ký',
      in_Check:'GetText', in_Expected:'Đã giao | Sẵn sàng',
    });
    if (name === 'attr') Object.assign(req, {in_Check:'GetAttribute', in_Attribute:'aaname'});
    if (name === 'identity') Object.assign(req, {in_Check:'Identity', in_Expected:''});
    if (name === 'exercise') req.in_Exercise = true;
    if (name === 'exerciseType') req.in_Exercise = 'false';
    if (name === 'quote') req.in_Expected = '" bad value';
    if (name === 'extra') req.extra = true;
    if (name === 'nocheck') delete req.in_Check;
    if (name === 'wrongroot') req.in_RootSelector = '';
    const raw = JSON.stringify(req);
    write(join(job, 'request.json'), name === 'dup' ? raw.slice(0,-1) + ',"in_Mode":"normal"}' : raw);
    const marker = join(job, 'SelectorProbe-robot-uncertain.txt');
    if (name === 'pending') write(marker, 'previous');
    if (name === 'exists') write(join(job, 'SelectorProbe-' + req.in_RunId + '.json'), '{}');
    const result = launch(name, job, report);
    const status = JSON.parse(readFileSync(join(job, 'status.json'), 'utf8'));
    assert.equal(result.status, exit, status.stage + ' ' + status.code + ' ' + result.stderr);
    assert.deepEqual(Object.keys(status).sort(), ['code', 'stage']);
    assert.equal(status.code, code, status.stage);
    assert.ok(!readdirSync(job).some(f => f.endsWith('.log') || f.endsWith('.partial')));
    const output = join(job, 'result.json');
    if (exit === 0) assert.deepEqual(readFileSync(output), readFileSync(join(job, 'original.json')));
    else assert.equal(existsSync(output), false);
    if (exit === 3 || name === 'robotfail') assert.ok(existsSync(marker));
  };
}

for (const profile of selected ? [selected] : Object.keys(profiles)) {
  test('PowerShell transport with offline fixtures only: ' + profile, async t => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'probe mock ')));
    t.after(() => rmSync(base, {recursive:true, force:true, maxRetries:3}));
    const run = createFixture(base, profile);
    for (const [code, exit, scenarios] of [
      ['OK',0,'text attr identity labread labclick labmissing labambig labroot'],
      ['INVALID_REQUEST',1,'extra nocheck exercise exerciseType wrongroot wrongbrowser quote dup'],
      ['INVALID_BUILD',1,'package feed build buildprofile buildstudio buildcli buildpack buildrobot'],
      ['INVALID_REPORT',1,'noreport mismatch reportprofile wrongreceipt scope mode expected badtime mtime click control'],
      ['ROBOT_FAILED',1,'robotfail'], ['SOURCE_CHANGED',1,'source'],
      ['BLOCKED',2,'pending toolchain'], ['RUN_ID_EXISTS',1,'exists'], ['BUSY',4,'busy'], ['TIMEOUT',3,'timeout'],
    ]) {
      for (const name of scenarios.split(' ')) {
        await t.test(name + ' -> ' + code, () => run(name, exit, code));
      }
    }
  });
}
