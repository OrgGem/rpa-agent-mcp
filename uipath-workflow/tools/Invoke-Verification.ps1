#requires -Version 5.1
<#
.SYNOPSIS
Verify the bundled SelectorProbe Windows/VB project in a fresh local build.
.DESCRIPTION
Static = local file contract. Build = Studio analysis + package. ReadOnly =
Build + 7 native cases. Full = ReadOnly + 9 native cases including lab clicks.
Default packager: Studio CLI, local Custom feed. -CliPath also runs UiPath
CLI analysis and selects its pack command instead of Studio publish.
#>
[CmdletBinding()]
param(
    [ValidateSet('Static','Build','ReadOnly','Full')] [string] $Mode='Full',
    [string] $StudioDir, [string] $CliPath,
    [string] $ResultsDir, [ValidateRange(30,7200)] [int] $TimeoutSeconds=900,
    [switch] $ConfirmedIdle,
    [ValidateSet('web23','web24')][string] $WebProfile='web23'
)
Set-StrictMode -Version 2.0
$ErrorActionPreference='Stop'
$Mode = switch ($Mode) {'Full' {'Full'} 'ReadOnly' {'ReadOnly'} 'Build' {'Build'} 'Static' {'Static'}}
$base=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'Host.ps1')
$id=[Guid]::NewGuid().ToString('N')
if (-not $ResultsDir) {
    $local=[Environment]::GetFolderPath('LocalApplicationData')
    if (-not $local) { $local=[IO.Path]::GetTempPath() }
    $ResultsDir=Join-Path $local 'SelectorProbe/runs'
}
$root=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ResultsDir)
if ($root.StartsWith('\\')) { throw 'Choose a local results folder.' }
$work=Join-Path $root $id
$null=[IO.Directory]::CreateDirectory($work)
$stageDir=Join-Path $work 'src'
$WebProfile=$WebProfile.ToLowerInvariant()
$folder=if ($WebProfile -ceq 'web24') { 'SelectorProbe24' } else { 'SelectorProbe' }
$source=Join-Path $base $folder
$statusFile=Join-Path $work 'verification.json'
$pending=Join-Path ([IO.Path]::GetTempPath()) 'SelectorProbe-robot-uncertain.txt'
$labProcess=$null; $lock=$null; $timedOut=$false; $uncertain=$false; $code=1
$record=[ordered]@{
    schema='selector-verification/v1'; webProfile=$WebProfile; runId=$id; mode=$Mode; startedUtc=[DateTime]::UtcNow.ToString('o')
    verdict='RUNNING'; fullVerified=$false; stage='project'; message=''; source=@{}; tools=$null
    project=$null; studioAnalysis='NOT_RUN'; studioWarnings=$null; cliAnalysis='NOT_REQUESTED'
    package=$null; exits=[ordered]@{}; suites=@(); finishedUtc=$null; robotState='NOT_RUN'
}
function Save-State {
    $tmp="$statusFile.partial"
    [IO.File]::WriteAllText($tmp,($record | ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
    if ([IO.File]::Exists($statusFile)) { [IO.File]::Replace($tmp,$statusFile,"$statusFile.prev") }
    else { [IO.File]::Move($tmp,$statusFile) }
}
function Set-Stage([string]$Name) {
    $record.stage=$Name
    Save-State
    Write-Host "[$Name]"
}
function Test-SourceUnchanged {
    foreach($name in $record.source.Keys) {
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $source $name)).Hash -cne $record.source[$name]) {
            throw "Source changed during verification: $name"
        }
    }
}
function Invoke-LabSuite([bool]$Exercise) {
    $label=if ($Exercise) {'robot-exercise'} else {'robot-readonly'}
    Set-Stage $label
    Confirm-ProbeLab
    Test-SourceUnchanged
    if ((Get-FileHash -LiteralPath $nupkg -Algorithm SHA256).Hash -cne $record.package.sha256) { throw 'Package changed.' }
    $sid=[Guid]::NewGuid().ToString('N')
    $path=Join-Path ([IO.Path]::GetTempPath()) "SelectorProbe-suite-$sid.json"
    if (Test-Path -LiteralPath $path) { throw 'Suite ID collision.' }
    $start=[DateTime]::UtcNow
    $row=[ordered]@{suiteId=$sid; exercise=$Exercise; startedUtc=$start.ToString('o'); report=$path; verified=$false; evidence=$null}
    $record.suites+=@($row)
    $record.robotState='STARTING'
    Save-State
    $flag=if ($Exercise) {'true'} else {'false'}
    $json="{'in_SuiteId':'$sid','in_Exercise':$flag}"
    $params=@('execute','--file',$nupkg,'--entry','RunSuite.xaml','--input',$json)
    # Survive a lost shell. A disconnected CLI does not necessarily stop its Robot job.
    [IO.File]::WriteAllText($pending, $work)
    $null=Invoke-ProbeCommand $hostTools.Executor $params $label $TimeoutSeconds
    [IO.File]::Delete($pending)
    $record.robotState='RETURNED'
    Set-Stage "$label-evidence"
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Expected suite report missing for $sid. Check Robot account, entry point and TEMP." }
    $row.evidence = & (Join-Path $PSScriptRoot 'Assert-Suite.ps1') -SuiteId $sid -WebProfile $WebProfile -Exercise:$Exercise -StartedUtc $start -ArchiveDir (Join-Path $work $label)
    $expected=if ($Exercise) {9} else {7}
    if ($row.evidence.Passed -ne $true -or $row.evidence.PassedCount -ne $expected -or $row.evidence.SuiteId -cne $sid) {
        throw 'Evidence mismatch.'
    }
    if ((Get-FileHash -LiteralPath $nupkg -Algorithm SHA256).Hash -cne $record.package.sha256) { throw 'Package changed during execution.' }
    $row.verified=$true
    $record.robotState='EVIDENCE_OK'
    Save-State
    Write-Host "Verified $expected/$expected  suite=$sid"
}
Write-Host "Report: $statusFile"
try {
    Set-Stage 'project'
    $record.project=& (Join-Path $PSScriptRoot 'Test-Project.ps1') -ProjectDir $source -WebProfile $WebProfile
    if (-not $record.project.Passed) { throw 'Project contract failed.' }
    foreach($name in 'project.json','SelectorProbe.xaml','RunSuite.xaml','VerifyResult.xaml') {
        $record.source[$name]=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $source $name)).Hash
    }
    $record.verdict='RUNNING'
    if ($Mode -ne 'Static') {
        Set-Stage 'environment'
        if ($WebProfile -ceq 'web24') {
            $meta=Get-Content -LiteralPath (Join-Path $source 'project.json') -Encoding UTF8 -Raw | ConvertFrom-Json
            $hostTools=Resolve-ProbeTools -BusinessProfile (Get-BusinessProfile $meta)
        } else { $hostTools=Resolve-ProbeTools }
        $record.tools=$hostTools
        if ($Mode -ne 'Build') {
            $guard=Join-Path ([IO.Path]::GetTempPath()) 'SelectorProbe-verification.lock'
            $lock=[IO.File]::Open($guard,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::Write,[IO.FileShare]::None)
            if (Test-Path -LiteralPath $pending) {
                if (-not $ConfirmedIdle) { throw 'An earlier Robot job is uncertain. Verify it stopped before using -ConfirmedIdle.' }
                [IO.File]::Delete($pending)
            }
        }
        Set-Stage 'stage-copy'
        $feed=Join-Path $work 'feed'
        $null=[IO.Directory]::CreateDirectory($feed)
        $null=[IO.Directory]::CreateDirectory($stageDir)
        foreach ($name in $record.source.Keys) {
            $dst=Join-Path $stageDir $name
            [IO.File]::Copy((Join-Path $source $name),$dst,$false)
            if ((Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash -cne $record.source[$name]) { throw 'Source copy mismatch.' }
        }
        $project=Join-Path $stageDir 'project.json'
        Set-Stage 'studio-analyze'
        $record.studioAnalysis='RUNNING'
        $analysis=Invoke-ProbeCommand $hostTools.Analyzer @('analyze','-p',$project) 'studio-analyze' $TimeoutSeconds
        $record.studioWarnings=Confirm-AnalyzerJson $analysis
        $record.studioAnalysis='PASS' 
        # Fresh numeric version per build prevents reuse of a previous package from the Robot cache.
        $version='1.2.' + (Get-Random -Minimum 1 -Maximum 65000) + '.' + (Get-Random -Minimum 1 -Maximum 65000)
        if ($CliPath) {
            Set-Stage 'uipcli-analyze'
            $record.cliAnalysis='RUNNING'
            $cliResult=Join-Path $work 'cli-analysis.json'
            $null=Invoke-ProbeCommand $hostTools.Cli @('package','analyze',$project,'--analyzerTraceLevel','Error','--stopOnRuleViolation','--resultPath',$cliResult,'--disableTelemetry') 'uipcli-analyze' $TimeoutSeconds
            $null=Confirm-AnalyzerJson ([IO.File]::ReadAllText($cliResult))
            $record.cliAnalysis='PASS'
            Set-Stage 'uipcli-pack'
            $null=Invoke-ProbeCommand $hostTools.Cli @('package','pack',$project,'-o',$feed,'-v',$version,'--outputType','Process','--disableTelemetry') 'uipcli-pack' $TimeoutSeconds
        } else {
            Set-Stage 'studio-publish-local'
            $null=Invoke-ProbeCommand $hostTools.Analyzer @('publish','--project-path',$project,'--target','Custom','--feed',$feed,'--new-version',$version) 'studio-publish' $TimeoutSeconds
        }
        Set-Stage 'package'
        $all=@(Get-ChildItem -LiteralPath $feed -File -Filter '*.nupkg')
        if ($all.Count -ne 1 -or $all[0].Name -ine "SelectorProbe.$version.nupkg") { throw 'Expected exactly one new SelectorProbe package with the requested version.' }
        $nupkg=$all[0].FullName
        $digest=Confirm-Package $nupkg $version
        $record.package=[ordered]@{path=$nupkg; sha256=$digest; version=$version}
        Test-SourceUnchanged
        if ($Mode -ne 'Build') {
            Set-Stage 'fixture'
            Start-ProbeFixture
            Invoke-LabSuite $false
            if ($Mode -eq 'Full') { Invoke-LabSuite $true }
        }
    }
    Test-SourceUnchanged
    $record.stage='done'
    $record.verdict=switch($Mode){'Static' {'STATIC_OK'} 'Build' {'BUILD_OK'} 'ReadOnly' {'READ_ONLY_OK'} 'Full' {'FULL_PASS'}}
    $record.fullVerified=($Mode -eq 'Full' -and $record.suites.Count -eq 2 -and $record.suites[0].verified -and $record.suites[1].verified)
    if ($Mode -eq 'Full' -and -not $record.fullVerified) { throw 'Incomplete full run.' }
    $code=0
} catch {
    $record.message=$_.Exception.Message
    $record.fullVerified=$false
    if ($record.studioAnalysis -eq 'RUNNING') { $record.studioAnalysis='FAILED' }
    if ($record.cliAnalysis -eq 'RUNNING') { $record.cliAnalysis='FAILED' }
    if ($record.robotState -eq 'STARTING') {
        $record.robotState='NO_CONFIRMED_RESULT'
        $record.message += ' Check Robot job status before another run.'
    }
    if ($timedOut) { $record.verdict='INCONCLUSIVE'; $code=3 }
    elseif ($record.stage -in @('environment','fixture')) { $record.verdict='BLOCKED'; $code=2 }
    else { $record.verdict='FAILED'; $code=1 }
    Write-Host $record.message
} finally {
    if ($labProcess -and -not $labProcess.HasExited -and -not $uncertain) {
        try { $labProcess.Kill(); $null=$labProcess.WaitForExit(3000) } catch { Write-Warning 'Check the local lab server.' }
    }
    if ($lock) { $lock.Dispose() }
    $record.finishedUtc=[DateTime]::UtcNow.ToString('o')
    Save-State
    Write-Host "$($record.verdict) | $($record.stage) | $statusFile"
}
exit $code
