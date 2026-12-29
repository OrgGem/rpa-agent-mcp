#requires -Version 5.1
# Private MCP worker. Only receives a generated plan and operates on its staged copy.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$PlanPath,[string]$StudioDir)
Set-StrictMode -Version 2.0
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Host.ps1')
$work=Split-Path -Parent $PlanPath
$stageDir=Join-Path $work 'src'
$project=Join-Path $stageDir 'project.json'
$Mode='Build'; $CliPath=''; $timedOut=$false; $uncertain=$false
$record=[ordered]@{code='FAILED';stage='plan';exits=[ordered]@{};warnings=0;version='';package=$null}
$status=Join-Path $work 'studio.json'
if (Test-Path -LiteralPath $status) {throw 'New job required'}
$exitCode=1
function Get-Meta { return (ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($project))) }
function Confirm-Refs($Plan) {
    $meta=Get-Meta
    $after=Get-BusinessProfile $meta
    if ($meta.name -cne $Plan.name -or $meta.main -cne $Plan.main -or
        $after.Framework -cne $compatibility.Framework -or
        $after.Release -cne $compatibility.Release) { throw 'Unexpected project profile' }
    $wanted=@($Plan.expected.PSObject.Properties)
    if (@($meta.dependencies.PSObject.Properties).Count -ne $wanted.Count) { throw 'Dependency count' }
    foreach ($item in $wanted) {
        $got=$meta.dependencies.PSObject.Properties[$item.Name]
        if (-not $got -or $got.Value -cne $item.Value) { throw 'Unexpected dependency rule' }
    }
}
try {
    $plan=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($PlanPath))
    if ($plan.mode -cnotin @('Analyze','Build') -or $plan.name -cnotmatch '^[a-zA-Z0-9_.-]{1,100}$' -or
        $plan.planHash -cnotmatch '^[a-f0-9]{64}$' -or
        (Get-FileHash -Algorithm SHA256 -LiteralPath $project).Hash -cne $plan.manifest) { throw 'Invalid staged input' }
    $record.planHash=$plan.planHash
    $source=Get-Meta
    if ($source.name -cne $plan.name -or $source.main -cne $plan.main) { throw 'Staged metadata changed' }
    $compatibility=Get-BusinessProfile $source
    $record.targetFramework=$compatibility.Framework
    $record.stage='environment'
    $native=Resolve-ProbeTools -BusinessProfile $compatibility
    $record.cliVersion=$native.StudioCli
    $cli=$native.Analyzer
    $record.version=$native.Studio
    $record.stage='studio-manage'
    $refs=@()
    foreach ($change in $plan.changes) {
        if ($change.id -cnotmatch '^[A-Za-z][A-Za-z0-9._-]{0,99}$' -or
            $change.version -cnotmatch '^\d+(\.\d+){2,3}$') { throw 'Invalid dependency' }
        $refs+=($change.id+'|'+$change.version+'|strict')
    }
    if ($refs.Count -gt 0) {
        $argsManage=@('manage','--project-path',$project,'--add-ref')+$refs
        $null=Invoke-ProbeCommand $cli $argsManage 'studio-manage' 600
    }
    $record.stage='verify-dependencies'
    Confirm-Refs $plan
    $record.stage='studio-analyze'
    $raw=Invoke-ProbeCommand $cli @('analyze','-p',$project) 'studio-analyze' 600
    $record.warnings=Confirm-AnalyzerJson $raw
    if ($plan.mode -ceq 'Build') {
        $record.stage='studio-publish'
        $feed=Join-Path $work 'feed'
        if (Test-Path -LiteralPath $feed) {throw 'New feed required'}
        $null=[IO.Directory]::CreateDirectory($feed)
        $version='1.0.'+(Get-Random -Minimum 10000 -Maximum 65000)+'.'+(Get-Random -Minimum 10000 -Maximum 65000)
        $null=Invoke-ProbeCommand $cli @('publish','--project-path',$project,'--target','Custom','--feed',$feed,'--new-version',$version) 'studio-publish' 600
        $record.stage='package'
        $packages=@(Get-ChildItem -LiteralPath $feed -Filter '*.nupkg' -File)
        if ($packages.Count -ne 1 -or $packages[0].Name -cne ($plan.name+'.'+$version+'.nupkg')) {throw 'Expected one package'}
        $digest=Confirm-Package $packages[0].FullName $version $plan.name
        $record.package=@{version=$version;sha256=$digest}
    }
    $record.stage='postcheck'
    Confirm-Refs $plan
    $record.code=if ($plan.mode -ceq 'Build') {'STUDIO_BUILD_OK'} else {'STUDIO_ANALYSIS_OK'}
    $record.stage='done'
    $exitCode=0
} catch {
    if ($timedOut) {$record.code='INCONCLUSIVE'; $exitCode=3}
    elseif ($record.stage -ceq 'environment') {$record.code='BLOCKED'; $exitCode=2}
} finally {
    [IO.File]::WriteAllText(($status+'.tmp'),($record|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))
    [IO.File]::Move(($status+'.tmp'),$status)
}
exit $exitCode
