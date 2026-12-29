// Optional offline integration suite: node --test test/studio.mock.mjs
// Node + PowerShell only. A temporary fake command-line tool records arguments
// and writes synthetic project/package data. No Studio, Robot, network or NuGet.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const tools = fileURLToPath(new URL('../../tools/', import.meta.url));
const ps = process.platform === 'win32'
  ? join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : process.env.SELECTORPROBE_PWSH || 'pwsh';
const run = promisify(execFile);
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex').toUpperCase();
const write = (file, text) => writeFileSync(file, text, {flag:'wx', mode:0o600});
const mkdir = (base, name) => {
  const dir = join(base, name);
  mkdirSync(dir, {mode:0o700});
  return dir;
};

const cli = String.raw`
$ErrorActionPreference='Stop'
$job=$env:TEST_STUDIO_JOB
$case=$env:TEST_STUDIO_CASE
$src=Join-Path $job 'src'
if ([IO.Directory]::GetCurrentDirectory() -ne $src) { throw 'Expected staged source' }
$project=Join-Path $src 'project.json'
$meta=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($project))
$trace=Join-Path $job 'calls.jsonl'
[IO.File]::AppendAllText($trace, (ConvertTo-Json -InputObject $args -Compress) + [Environment]::NewLine)
function Save-Meta { [IO.File]::WriteAllText($project, ($meta | ConvertTo-Json -Depth 6)) }
switch ($args[0]) {
    'manage' {
        if ($case -eq 'manage-fail') {exit 9}
        if ($case -eq 'timeout') {Start-Sleep -Seconds 12}
        foreach ($ref in $args[4..($args.Count-1)]) {
            $id,$version,$rule=$ref.Split('|')
            if ($rule -cne 'strict') {throw 'Invalid rule'}
            $meta.dependencies | Add-Member NoteProperty $id "[$version]" -Force
        }
        if ($case -eq 'wrong-rule') { $meta.dependencies.'UiPath.System.Activities'='23.10.3' }
        if ($case -eq 'extra-ref') { $meta.dependencies | Add-Member NoteProperty 'Extra.Package' '[1.0.0]' }
        if ($case -eq 'profile-changed') { $meta.expressionLanguage='CSharp' }
        if ($case -eq 'windows24-changed-line') { $meta.studioVersion='23.10.15.0' }
        if ($case -eq 'legacy22-changed-line') { $meta.studioVersion='21.10.10.0' }
        if ($case -eq 'legacy22-changed-framework') { $meta.targetFramework='Windows' }
        Save-Meta
    }
    'analyze' {
        if ($case -eq 'analyze-fail') {exit 8}
        if ($case -eq 'unreadable') {Write-Output 'not JSON'}
        elseif ($case -eq 'severity') {Write-Output '[{"ErrorSeverity":"Error"}]'}
        else {Write-Output '[{"Severity":"Warning"},{"ErrorSeverity":"Warning"}]'}
    }
    'publish' {
        if ($case -eq 'publish-fail') {exit 7}
        if ($case -eq 'no-output') {exit 0}
        $feed=Join-Path $job 'feed'
        $version=$args[8]
        if ($version -cnotmatch '^1\.0\.\d+\.\d+$') {throw 'Invalid version'}
        $out=Join-Path $feed ($meta.name+'.'+$version+'.nupkg')
        $id=if ($case -eq 'wrong-id') {'SelectorProbe'} else {$meta.name}
        if ($case -eq 'wrong-version') {$version='1.0.0.0'}
        $payload=Join-Path $job 'synthetic'
        $lib=Join-Path $payload 'lib'
        $null=[IO.Directory]::CreateDirectory($lib)
        [IO.File]::WriteAllText((Join-Path $payload 'sample.nuspec'),
            "<package><metadata><id>$id</id><version>$version</version></metadata></package>")
        if ($meta.targetFramework -eq 'Legacy') {
            $lib=Join-Path $lib 'net45'
            $null=[IO.Directory]::CreateDirectory($lib)
            [IO.File]::Copy((Join-Path $src 'Main.xaml'),(Join-Path $lib 'Main.xaml'))
        } elseif ($case -ne 'no-payload') { [IO.File]::WriteAllText((Join-Path $lib 'Main.dll'),'Inert') }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::CreateFromDirectory($payload,$out)
        if ($case -eq 'duplicate') {[IO.File]::Copy($out,(Join-Path $feed 'extra.nupkg'))}
        if ($case -eq 'postcheck') {$meta.dependencies.'UiPath.System.Activities'='[1.0.0]'; Save-Meta}
    }
    default { throw 'Unexpected command' }
}
`;

function createFixture(base) {
  const worker = join(base, 'Invoke-StudioProject.ps1');
  copyFileSync(join(tools, 'Invoke-StudioProject.ps1'), worker);
  const studio = mkdir(base, 'mock Studio');
  const alternate = mkdir(base, 'other Studio');
  for (const folder of [studio,alternate]) {
    for (const name of ['UiPath.Studio.exe','UiPath.Studio.CommandLine.exe']) write(join(folder,name), 'placeholder');
  }
  const mock = join(base, 'fake command.ps1');
  write(mock, cli);
  const raw = readFileSync(join(tools, 'Host.ps1'), 'utf8');
  const block = (from, until) => {
    const i = raw.indexOf(from), j = until ? raw.indexOf(until) : raw.length;
    assert.ok(i >= 0 && j > i, 'Review mock for new Host.ps1 layout');
    return raw.slice(i,j);
  };
  // Use real package checks, CLI argument quoting, exit capture and timeout
  // handling. Replace OS gate, version metadata and target executable only.
  const command = block('function Invoke-ProbeCommand')
    .replace('$settings.FileName=$Program', `
      if ($Program -ne (Join-Path $env:TEST_STUDIO_DIR 'UiPath.Studio.CommandLine.exe')) {throw 'Unexpected CLI'}
      $settings.FileName=(Get-Process -Id $PID).Path
      if ($env:TEST_STUDIO_CASE -eq 'timeout') {$Seconds=1}`)
    .replace('$proc=[Diagnostics.Process]::new()', `
      $settings.Arguments='-NoLogo -NonInteractive -NoProfile -File "' + $env:TEST_STUDIO_CLI + '" ' + $settings.Arguments
      $proc=[Diagnostics.Process]::new()`);
  assert.ok(command.includes('$settings.FileName=(Get-Process -Id $PID).Path') &&
    command.includes('$env:TEST_STUDIO_CLI') && !command.includes('$settings.FileName=$Program'));
  write(join(base, 'Host.ps1'),
    block('function Get-ProbeStudioFolders', 'function Get-ProbeVersion')
      .replace('    foreach ($app in', `
    if ($env:TEST_STUDIO_CASE -like '*-prefer') {
        $env:TEST_STUDIO_ALTERNATE
        $env:TEST_STUDIO_DIR
        return
    }
    throw 'Only mock folders supported'
    foreach ($app in`) + `
function Get-ProbeVersion([string]$FileName) {
    if ((Split-Path -Parent $FileName) -eq $env:TEST_STUDIO_ALTERNATE) {
        return $env:TEST_STUDIO_VERSION.Substring(0,7)+'.15'
    }
    if ($env:TEST_STUDIO_CASE -eq 'wrong-studio') {return '2022.10.5'}
    if ($FileName.EndsWith('CommandLine.exe')) {
        if ($env:TEST_STUDIO_CASE -in @('legacy22-mismatched-cli','windows24-mismatched-cli')) {return '2023.10.15'}
        if ($env:TEST_STUDIO_CASE -in @('legacy22-unknown-cli','windows24-unknown-cli')) {return 'unknown'}
        if ($env:TEST_STUDIO_CASE -eq 'windows21-old-cli') {return '2021.10.5'}
    }
    if ($env:TEST_STUDIO_CASE -eq 'windows21-old-studio') {return '2021.10.5'}
    return $env:TEST_STUDIO_VERSION
}
function Resolve-ProbeTools {
    param([hashtable]$BusinessProfile)
    if (($StudioDir -ne $env:TEST_STUDIO_DIR -and $env:TEST_STUDIO_CASE -notlike '*-prefer') -or $Mode -ne 'Build') {throw 'Mock directory required'}
    Find-ProbeToolchain @PSBoundParameters
}
` + block('function Find-ProbeToolchain', 'function Start-ProbeFixture') + command);
  return {worker, studio, mock, alternate};
}

async function exercise(base, {worker, studio, mock, alternate}, [name, stage, flow, exit = 1]) {
  const job = mkdir(base, name);
  const src = mkdir(job, 'src');
  const project = join(src,'project.json');
  const nameOfProject = 'Demo.Basic.Activities';
  const refs = [
    {id:'UiPath.System.Activities',version:'23.10.3'},
    {id:'UiPath.UIAutomation.Activities',version:'23.10.17'},
  ];
  const release = /^(?:legacy|windows)(21|22|23|24)/.exec(name)?.[1] ?? '23';
  const version = name === 'windows23-prefer'?'23.10.14':{21:'21.10.10',22:'22.10.18',23:'23.10.15',24:'24.10.10'}[release];
  if (release === '21') [refs[0].version,refs[1].version] = ['21.10.6','21.10.8'];
  if (release === '22') [refs[0].version,refs[1].version] = ['22.10.8','22.10.11'];
  if (release === '24') [refs[0].version,refs[1].version] = ['24.10.7','24.10.12'];
  const expected = Object.fromEntries(refs.map(r => [r.id, '['+r.version+']']));
  const analyze = name === 'analyze' || name === 'windows24-analyze';
  const metadata = {
    name:nameOfProject, main:'Main.xaml', expressionLanguage:'VisualBasic', targetFramework:name.startsWith('legacy')?'Legacy':'Windows',
    studioVersion:name === 'windows21-net5'?'21.10.5.0':version+'.0',
    dependencies:analyze ? expected : {'UiPath.System.Activities':'['+release+'.10.1]'},
  };
  write(project, JSON.stringify(metadata));
  write(join(src,'Main.xaml'), '<synthetic />');
  const planPath = join(job,'plan.json');
  const plan = {
    name:nameOfProject, main:metadata.main, planHash:'a'.repeat(64), manifest:hash(project),
    changes:analyze ? [] : refs, expected, mode:analyze || name === 'manage' ? 'Analyze' : 'Build',
  };
  if (name === 'manifest') plan.manifest='0'.repeat(64);
  if (name === 'invalid-mode') plan.mode='Run';
  if (name === 'invalid-id') refs[0].id='Not|a.package';
  if (name === 'invalid-version') refs[0].version='latest';
  if (name === 'existing-feed') mkdir(job,'feed');
  write(planPath, JSON.stringify(plan));
  let actualExit=0;
  try {
    const dirArgs=name.endsWith('-prefer') ? [] : ['-StudioDir',studio];
    await run(ps, ['-NoLogo','-NonInteractive','-NoProfile','-File',worker,...dirArgs,'-PlanPath',planPath], {
      cwd:base, shell:false, windowsHide:true, timeout:45_000, env:{
        ...process.env, TMPDIR:job, TEMP:job, TMP:job, TEST_STUDIO_CASE:name,
        TEST_STUDIO_ALTERNATE:alternate, TEST_STUDIO_JOB:job, TEST_STUDIO_DIR:studio, TEST_STUDIO_CLI:mock, TEST_STUDIO_VERSION:'20'+version,
      },
    });
  } catch (err) {
    if (typeof err.code !== 'number') throw err;
    actualExit=err.code;
  }
  const record=JSON.parse(readFileSync(join(job,'studio.json'),'utf8'));
  assert.equal(actualExit, exit, JSON.stringify(record));
  assert.equal(record.stage,stage,JSON.stringify(record));
  assert.equal(record.code,exit === 0 ? (plan.mode === 'Analyze' ? 'STUDIO_ANALYSIS_OK' : 'STUDIO_BUILD_OK')
    : ({1:'FAILED',2:'BLOCKED',3:'INCONCLUSIVE'})[exit]);
  assert.equal(existsSync(join(job,'studio.json.tmp')),false);
  const trace=join(job,'calls.jsonl');
  const calls=existsSync(trace) ? readFileSync(trace,'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line)) : [];
  if (name === 'timeout') {
    // Process startup can exceed one second on Windows. It may never write the trace.
    assert.ok(calls.length <= 1);
    assert.ok(calls.every(c => c[0] === 'manage'));
    return;
  }
  assert.equal(calls.map(c => c[0][0]).join(''),flow,JSON.stringify(calls));
  for (const args of calls) {
    if (args[0] === 'manage') assert.deepEqual(args,['manage','--project-path',project,'--add-ref',
      ...refs.map(r => r.id+'|'+r.version+'|strict')]);
    else if (args[0] === 'analyze') assert.deepEqual(args,['analyze','-p',project]);
    else {
      assert.deepEqual(args,['publish','--project-path',project,'--target','Custom','--feed',join(job,'feed'),'--new-version',args[8]]);
      assert.match(args[8],/^1\.0\.\d+\.\d+$/);
    }
    const expectedExit=({'manage-fail':9,'analyze-fail':8,'publish-fail':7})[args[0]+'-fail'];
    assert.equal(record.exits['studio-'+args[0]],name === args[0]+'-fail' ? expectedExit : 0);
  }
  if (exit !== 0) return;
  assert.equal(record.version,'20'+version);
  assert.equal(record.cliVersion,'20'+version);
  assert.equal(record.targetFramework,metadata.targetFramework);
  assert.equal(record.planHash,plan.planHash);
  assert.equal(record.warnings,2);
  assert.deepEqual(JSON.parse(readFileSync(project,'utf8')).dependencies,expected);
  if (plan.mode === 'Build') {
    const version=calls.at(-1)[8];
    assert.deepEqual(record.package,{version,sha256:hash(join(job,'feed',nameOfProject+'.'+version+'.nupkg'))});
  } else {
    assert.equal(record.package,null);
    assert.equal(existsSync(join(job,'feed')),false);
  }
}

// Trace abbreviations: m = manage, a = analyze, p = publish.
const scenarios = [
  ...['legacy21','windows21','legacy22','windows22','legacy21-prefer','windows22-prefer','windows23-prefer','windows24','windows24-prefer'].map(n=>[n,'done','map',0]),
  ...['legacy22-unknown-cli','legacy22-mismatched-cli','windows21-old-cli','windows21-old-studio','windows24-unknown-cli','windows24-mismatched-cli'].map(n=>[n,'environment','',2]),
  ...['legacy22-changed-line','legacy22-changed-framework','windows24-changed-line'].map(n=>[n,'verify-dependencies','m']),
  ['windows21-net5','plan',''], ['legacy24','plan',''], ['windows24-analyze','done','a',0],
  ['analyze','done','a',0], ['manage','done','ma',0], ['build','done','map',0],
  ['manifest','plan',''], ['invalid-mode','plan',''], ['wrong-studio','environment','',2],
  ['invalid-id','studio-manage',''], ['invalid-version','studio-manage',''],
  ['manage-fail','studio-manage','m'], ['timeout','studio-manage','m',3],
  ...['extra-ref','wrong-rule','profile-changed'].map(n => [n,'verify-dependencies','m']),
  ...['analyze-fail','unreadable','severity'].map(n => [n,'studio-analyze','ma']),
  ['existing-feed','studio-publish','ma'], ['publish-fail','studio-publish','map'],
  ...['no-output','duplicate','wrong-id','wrong-version','no-payload'].map(n => [n,'package','map']),
  ['postcheck','postcheck','map'],
];

test('Studio worker with offline PowerShell fixture only', {concurrency:3}, async t => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'Studio mock ')));
  t.after(() => rmSync(base, {recursive:true, force:true, maxRetries:3}));
  const fixture = createFixture(base);
  await Promise.all(scenarios.map(s => t.test(s[0], () => exercise(base, fixture, s))));
});
