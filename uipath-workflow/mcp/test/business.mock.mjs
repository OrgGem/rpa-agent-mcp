// Run independently with node --test test/business.mock.mjs.
// A temporary Host.ps1 redirects execution exclusively to a synthetic Node fixture.
// No genuine UiPath installation, user package, workflow, desktop or feed is used.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const tools=fileURLToPath(new URL('../../tools/',import.meta.url));
const ps=process.platform==='win32'
  ? join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  : process.env.SELECTORPROBE_PWSH || 'pwsh';
const run=promisify(execFile);
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex').toUpperCase();
const write=(path,text)=>writeFileSync(path,text,{flag:'wx',mode:0o600});
const mk=(base,name)=>{const p=join(base,name);mkdirSync(p,{mode:0o700});return p};
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const secret='PRIVATE_ROBOT_MOCK_DATA';
const filename='Orders.QA.1.0.12345.45678.nupkg';

const wrapper=String.raw`
$ErrorActionPreference='Stop'
$job=$env:TEST_QA_JOB
if ([IO.Path]::GetTempPath().TrimEnd([IO.Path]::DirectorySeparatorChar) -ne $job) { throw 'Temp isolation failed' }
if ($env:TEST_QA_CASE -eq 'init') {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $job 'pkg'),(Join-Path $job 'sample.zip'))
    [IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $job 'legacy'),(Join-Path $job 'legacy.zip'))
    exit 0
}
if ($env:TEST_QA_CASE -eq 'busy') {
    $held=[IO.File]::Open((Join-Path $job 'SelectorProbe-verification.lock'),'OpenOrCreate','Write','None')
}
$seconds=if ($env:TEST_QA_CASE -eq 'timeout') {1} else {30}
& (Join-Path $PSScriptRoot 'Invoke-BusinessRun.ps1') -JobDir $job -JobId $env:TEST_QA_ID -PackageHash $env:TEST_QA_HASH -StudioDir $env:TEST_QA_STUDIO -TimeoutSeconds $seconds
exit $LASTEXITCODE
`;
const robot=String.raw`
import {writeFileSync,utimesSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const job=process.env.TEST_QA_JOB, id=process.env.TEST_QA_ID, name=process.env.TEST_QA_CASE;
if (!existsSync(join(job,'SelectorProbe-robot-uncertain.txt'))) process.exit(8);
const marker='PRIVATE_ROBOT_MOCK_DATA';
console.log(marker);
console.error(marker);
writeFileSync(join(job,'trace.json'),JSON.stringify({args:process.argv.slice(2),cwd:process.cwd()}),{flag:'wx'});
if (name==='timeout') await new Promise(r=>setTimeout(r,10000));
if (name==='failed') process.exit(9);
if (name==='missing') process.exit(0);
const out=join(job,'actual.json');
const actual={jobId:id,outputs:{greeting:'Đã xác nhận',value:marker}};
if (name==='foreign') actual.jobId='z'.repeat(32);
if (name==='casing') {actual.JobId=id;delete actual.jobId}
writeFileSync(out,name==='broken'?'{' : name==='oversize'?' '.repeat(4*1024*1024+1):JSON.stringify(actual),{flag:'wx'});
if (name==='stale') utimesSync(out,1,1);
`;

async function fixture(base){
  const studio=mk(base,'mock studio');
  for(const file of ['UiPath.Studio.exe','UiPath.Studio.CommandLine.exe','UiRobot.exe']) write(join(studio,file),'placeholder');
  const pkg=mk(base,'pkg');
  write(join(pkg,'Orders.QA.nuspec'),'<package><metadata><id>Orders.QA</id><version>1.0.12345.45678</version></metadata></package>');
  write(join(mk(pkg,'lib'),'Orders.QA.dll'),'inert mock');
  const legacy=mk(base,'legacy');
  copyFileSync(join(pkg,'Orders.QA.nuspec'),join(legacy,'Orders.QA.nuspec'));
  write(join(mk(mk(legacy,'lib'),'net45'),'McpVerify.xaml'),'<synthetic />');
  copyFileSync(join(tools,'Invoke-BusinessRun.ps1'),join(base,'Invoke-BusinessRun.ps1'));
  const original=readFileSync(join(tools,'Host.ps1'),'utf8');
  const block=(a,b)=>{
    const start=original.indexOf(a),end=original.indexOf(b);
    assert.ok(start>=0 && end>start,'Check mock against current Host.ps1');
    return original.slice(start,end);
  };
  const processBlock=block('function Invoke-ProbeCommand','function Confirm-AnalyzerJson')
    .replace('$settings.FileName=$Program',`
      if ($Program -cne (Join-Path $env:TEST_QA_STUDIO 'UiRobot.exe')) { throw 'Unexpected tool' }
      $settings.FileName=$env:TEST_QA_NODE`)
    .replace('$proc=[Diagnostics.Process]::new()',`
      $settings.Arguments='"' + $env:TEST_QA_FIXTURE + '" ' + $settings.Arguments
      $proc=[Diagnostics.Process]::new()`);
  assert.ok(processBlock.includes('$settings.FileName=$env:TEST_QA_NODE') &&
    processBlock.includes('$env:TEST_QA_FIXTURE') && !processBlock.includes('$settings.FileName=$Program'));
  const host=block('function Get-ProbeStudioFolders','function Get-ProbeVersion')+`
function Get-ProbeVersion([string]$FileName) {
    if ($env:TEST_QA_CASE -eq 'wrong-runtime') {return '2024.10.1'}
    if ($FileName.EndsWith('UiRobot.exe')) {
        if ($env:TEST_QA_CASE -eq 'legacy22-other-patch') {return '2022.10.19'}
        if ($env:TEST_QA_CASE -eq 'windows24-other-patch') {return '2024.10.9'}
        if ($env:TEST_QA_CASE -in @('legacy22-wrong-robot','windows24-wrong-robot')) {return '2023.10.15'}
        if ($env:TEST_QA_CASE -eq 'windows21-old-robot') {return '2021.10.5'}
    }
    if ($env:TEST_QA_CASE -match '^(legacy|windows)24') {return '2024.10.10'}
    if ($env:TEST_QA_CASE -match '^(legacy|windows)21') {return '2021.10.10'}
    if ($env:TEST_QA_CASE -match '^(legacy|windows)22') {return '2022.10.18'}
    return '2023.10.15'
}
function Resolve-ProbeTools {
    param([hashtable]$BusinessProfile)
    if ($StudioDir -cne $env:TEST_QA_STUDIO) {throw 'Only mock folder supported'}
    Find-ProbeToolchain @PSBoundParameters
}
`+block('function Find-ProbeToolchain','function Start-ProbeFixture')+processBlock+original.slice(original.indexOf('function Confirm-Package'));
  write(join(base,'Host.ps1'),host);
  write(join(base,'runner.ps1'),wrapper);
  write(join(base,'fixture.mjs'),robot);
  const spawn=async(job,name,id='',digest='')=>{
    let got;
    try {
      got=await run(ps,['-NoLogo','-NonInteractive','-NoProfile','-File',join(base,'runner.ps1')],{
        shell:false,cwd:base,timeout:45000,windowsHide:true,env:{...process.env,
          TMPDIR:job,TEMP:job,TMP:job,TEST_QA_JOB:job,TEST_QA_CASE:name,TEST_QA_ID:id,
          TEST_QA_HASH:digest,TEST_QA_STUDIO:studio, TEST_QA_NODE:process.execPath,
          TEST_QA_FIXTURE:join(base,'fixture.mjs')}
      });
    } catch(e){
      if (typeof e.code!=='number') throw e;
      got=e;
    }
    assert.ok(!(got.stdout+got.stderr).includes(secret));
    assert.equal(got.stderr,'');
    return got.code??0;
  };
  assert.equal(await spawn(base,'init'),0);
  return async(name,code,exit=1,hasRobot=false,quarantine=false)=>{
    const targetFramework=name.startsWith('legacy')?'Legacy':'Windows';
    const release=/^(?:legacy|windows)(21|22|23|24)/.exec(name)?.[1] ?? '23';
    const version={21:'2021.10.10',22:'2022.10.18',23:'2023.10.15',24:'2024.10.10'}[release];
    const sample=join(base,targetFramework==='Legacy'?'legacy.zip':'sample.zip');
    const sha=hash(sample);
    const job=mk(base,name),dir=mk(job,'src'),feed=mk(job,'feed');
    const id=randomBytes(16).toString('hex');
    const plan={planHash:'c'.repeat(64),mode:'Build',name:'Orders.QA',main:'Main.xaml',changes:[],
      expected:{'UiPath.System.Activities':{21:'[21.10.6]',22:'[22.10.8]',23:'[23.10.6]',24:'[24.10.7]'}[release]}};
    const project={name:plan.name,main:plan.main,entryPoints:[{filePath:'Main.xaml'},{filePath:'McpVerify.xaml'}],
      targetFramework,expressionLanguage:'VisualBasic',studioVersion:version+'.0',dependencies:{...plan.expected}};
    const build={code:'STUDIO_BUILD_OK',stage:'done',version,cliVersion:version,targetFramework,planHash:plan.planHash,
      exits:{'studio-analyze':0,'studio-publish':0},package:{version:'1.0.12345.45678',sha256:sha}};
    copyFileSync(sample,join(feed,filename));
    const sentinel=join(job,'SelectorProbe-robot-uncertain.txt');
    if (name==='blocked') write(sentinel,'earlier uncertain job');
    if (name==='existing') write(join(job,'actual.json'),'{}');
    if (name==='extra') copyFileSync(sample,join(feed,'extra.nupkg'));
    if (name==='failed-build') build.code='FAILED';
    if (name==='missing-entry') project.entryPoints.pop();
    if (name==='duplicate-entry') project.entryPoints.push({filePath:'mcpverify.xaml'});
    if (name==='wrong-target') project.targetFramework='Portable';
    if (name==='legacy22-changed-build' || name==='windows24-changed-build') build.version='2023.10.15';
    if (name==='legacy22-changed-cli' || name==='windows24-changed-cli') build.cliVersion='2023.10.15';
    if (name==='windows24-changed-framework') build.targetFramework='Legacy';
    if (name==='legacy22-changed-framework') build.targetFramework='Windows';
    if (name==='windows21-net5') project.studioVersion='21.10.5.0';
    if (name==='stale-plan') build.planHash='0'.repeat(64);
    if (name==='wrong-hash') build.package.sha256='0'.repeat(64);
    if (name==='tampered-package') writeFileSync(join(feed,filename),'damaged');
    if (name==='dependency') project.dependencies.other='[1.0.0]';
    if (name==='manage') plan.changes.push({id:'UiPath.System.Activities',version:'23.10.6'});
    if (name==='publish') build.exits['studio-publish']=1;
    if (name==='analyze') build.exits['studio-analyze']='0';
    write(join(dir,'Main.xaml'),'<synthetic />');
    if(name!=='missing-harness') write(join(dir,'McpVerify.xaml'),'<synthetic />');
    write(join(dir,'project.json'),JSON.stringify(project));
    write(join(job,'plan.json'),JSON.stringify(plan));
    write(join(job,'studio.json'),JSON.stringify(build));
    const got=await spawn(job,name,id,sha);
    const row=read(join(job,'robot.json'));
    assert.equal(got,exit,JSON.stringify(row));
    assert.equal(row.code,code,JSON.stringify(row));
    assert.equal(row.jobId,id);
    assert.equal(row.packageHash,sha);
    assert.ok(!JSON.stringify(row).includes(secret));
    assert.equal(readdirSync(job).some(f=>/\.(log|partial)$/.test(f)),false);
    assert.equal(existsSync(sentinel),quarantine);
    assert.equal(existsSync(join(job,'robot.claim')),true);
    const trace=join(job,'trace.json');
    if (name!=='timeout') assert.equal(existsSync(trace),hasRobot);
    if (existsSync(trace))assert.deepEqual(read(trace),{cwd:dir,args:['execute','--file',join(feed,filename),'--entry','McpVerify.xaml']});
    if (exit===0) {
      const otherPatch={'legacy22-other-patch':'2022.10.19','windows24-other-patch':'2024.10.9'};
      assert.equal(row.robotVersion,otherPatch[name] ?? version);
      assert.equal(row.actualHash,hash(join(job,'actual.json')));
      assert.ok(Date.parse(row.finishedUtc)>=Date.parse(row.startedUtc));
      assert.equal(row.stage,'done');
      const before=hash(join(job,'robot.json'));
      assert.equal(await spawn(job,name,id,sha),1);
      assert.equal(hash(join(job,'robot.json')),before);
      rmSync(join(job,'robot.json'));rmSync(join(job,'actual.json'));
      assert.equal(await spawn(job,name,id,sha),1);
      assert.equal(existsSync(join(job,'robot.json')),false);
      assert.equal(existsSync(sentinel),false);
    } else assert.equal(row.actualHash,null);
  };
}

test('Business Robot worker, synthetic package and isolated command fixture',{concurrency:3},async t=>{
  const base=realpathSync(mkdtempSync(join(tmpdir(),'MCP business mock ')));
  t.after(()=>rmSync(base,{recursive:true,force:true,maxRetries:3}));
  const exercise=await fixture(base);
  const cases=[
    ...['legacy21','windows21','legacy22','windows22','legacy22-other-patch','windows24','windows24-other-patch'].map(n=>[n,'OK',0,true]),
    ...['legacy22-wrong-robot','windows21-old-robot','windows24-wrong-robot'].map(n=>[n,'BLOCKED',2]),
    ...['legacy22-changed-build','legacy22-changed-cli','legacy22-changed-framework','windows21-net5'].map(n=>[n,'INVALID_BUILD']),
    ...['legacy24','windows24-changed-build','windows24-changed-cli','windows24-changed-framework'].map(n=>[n,'INVALID_BUILD']),
    ['normal','OK',0,true],['wrong-runtime','BLOCKED',2],['blocked','BLOCKED',2,false,true],['busy','BUSY',4],
    ...['extra','failed-build','missing-entry','duplicate-entry','missing-harness','wrong-target','stale-plan','wrong-hash',
      'tampered-package','dependency','manage','publish','analyze'].map(n=>[n,'INVALID_BUILD']),
    ['existing','INVALID_EVIDENCE'],['failed','ROBOT_FAILED',1,true,true],['timeout','TIMEOUT',3,true,true],
    ...['missing','foreign','casing','broken','oversize','stale'].map(n=>[n,'INVALID_EVIDENCE',1,true,true]),
  ];
  await Promise.all(cases.map(c=>t.test(c[0],()=>exercise(...c))));
});
