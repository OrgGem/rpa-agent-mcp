#requires -Version 5.1
<#
.SYNOPSIS
Run one SelectorProbe.xaml job from a locally verified build. Only the MCP
host supplies private, absolute paths. An OK transport result still requires
independent activity evidence checks, including for expected negative cases.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$RequestPath,
    [Parameter(Mandatory=$true)][string]$VerificationPath,
    [string]$StudioDir,
    [int]$TimeoutSeconds=180,
    [ValidateSet('web23','chrome23','web24')][string] $WebProfile='web23'
)
Set-StrictMode -Version 2.0
$ErrorActionPreference='Stop'
$base=Split-Path -Parent $PSScriptRoot
$WebProfile=$WebProfile.ToLowerInvariant()
$work=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($RequestPath))
$stageDir=$work
$Mode='Full'; $CliPath=''
$pending=Join-Path ([IO.Path]::GetTempPath()) 'SelectorProbe-robot-uncertain.txt'
$utf8=[Text.UTF8Encoding]::new($false,$true)
$lock=$null; $packageLock=$null; $labProcess=$null; $uncertain=$false; $timedOut=$false
$stage='request'; $status='INVALID_REQUEST'; $code=1
$fields=@('in_RunId','in_Mode','in_Exercise','in_OrderCode','in_PageSelector','in_RootSelector',
    'in_Tag','in_SelectedId','in_Check','in_Attribute','in_Expected')

function Save-JobFile([string]$Name,[byte[]]$Bytes) {
    $temp=Join-Path $work ([Guid]::NewGuid().ToString('N') + '.partial')
    try {
        [IO.File]::WriteAllBytes($temp,$Bytes)
        [IO.File]::Move($temp,(Join-Path $work $Name))
    } finally { [IO.File]::Delete($temp) }
}

function Confirm-LocalFile([string]$Path,[string]$Name,[int]$MaxBytes) {
    $file=[IO.FileInfo]::new($Path)
    if (-not $file.Exists -or $file.FullName -cne $Path -or $Path.StartsWith('\\') -or
        $file.Name -cne $Name -or $file.Length -gt $MaxBytes -or
        ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ($file.Directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid file' }
}

function Read-ObjectJson([byte[]]$Bytes,[switch]$Flat) {
    $text=$utf8.GetString($Bytes).TrimStart([char]0xfeff).Trim()
    if (-not $text.StartsWith('{') -or -not $text.EndsWith('}')) { throw 'Expected JSON object' }
    if ($Flat) {
        # Reject duplicate keys, nested objects, JSON.NET comments and trailing commas.
        $pair='"in_[A-Za-z]+"\s*:\s*(?:true|false|"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*")'
        if ($text -cnotmatch ('\A\{\s*'+$pair+'(?:\s*,\s*'+$pair+'){10}\s*\}\z')) { throw 'Invalid field list' }
    }
    $options=@{InputObject=$text}
    if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) { $options.DateKind='String' }
    $value=ConvertFrom-Json @options
    if ($value -isnot [pscustomobject]) { throw 'Expected object' }
    return $value
}

function Confirm-Request($Job) {
    foreach ($key in $fields) {
        $prop=$Job.PSObject.Properties[$key]
        if ($null -eq $prop -or $prop.Name -cne $key) { throw 'Missing field' }
        if ($key -ceq 'in_Exercise') {
            if ($prop.Value -isnot [bool]) { throw 'Invalid exercise flag' }
        } elseif ($prop.Value -isnot [string] -or $prop.Value -match '[\x00-\x1f\x7f]' -or
                  $prop.Value -cne $prop.Value.Trim()) { throw 'Invalid string' }
    }
    if ($Job.in_RunId -cnotmatch '\A[0-9a-f]{32}\z' -or
        $Job.in_Mode -cnotin @('normal','swapped','slow','duplicate','missing','wrongroot','iframe') -or
        $Job.in_OrderCode -cnotin @('TEST-104','TEST-105','TEST-404') -or
        $Job.in_Tag -cnotmatch '\A[A-Z][A-Z0-9-]{0,24}\z') { throw 'Invalid parameters' }
    if (-not $Job.in_PageSelector) {
        if ($Job.in_RootSelector -or $Job.in_SelectedId -or $Job.in_Expected -or
            $Job.in_Check -cne 'Identity' -or $Job.in_Attribute) { throw 'Invalid lab scope' }
        return
    }
    if ($Job.in_Exercise -or $Job.in_Mode -cne 'normal' -or
        $Job.in_PageSelector -cnotmatch "\A<html app='$([regex]::Escape($probe.App))' title='[\p{L}\p{M}\p{N}_ .:(),/|+-]{1,120}' />\z" -or
        $Job.in_RootSelector -cnotmatch "\A<webctrl tag='[A-Z][A-Z0-9-]{0,24}' id='[\p{L}\p{M}\p{N}_.:-]{1,80}' />\z" -or
        $Job.in_Expected -cnotmatch '\A[\p{L}\p{M}\p{N}_ .:(),/|+-]{0,120}\z' -or
        $Job.in_SelectedId -cnotmatch '\A[\p{L}\p{M}\p{N}_.:-]{0,80}\z' -or
        $Job.in_Check -cnotin @('Identity','GetText','GetAttribute') -or
        ($Job.in_Check -ceq 'Identity' -and $Job.in_Expected) -or
        ($Job.in_Check -ceq 'GetAttribute' -and $Job.in_Attribute -cnotin @('id','name','aaname','role','title','tag')) -or
        ($Job.in_Check -cne 'GetAttribute' -and $Job.in_Attribute)) { throw 'Invalid read-only scope' }
}

function ConvertTo-RobotInput($Job) {
    # UiRobot's single-quoted JSON.NET --input, sent as ONE argument without a shell.
    # Escaping UTF-16 units keeps quotes, backslashes and non-ASCII text unambiguous.
    $parts=foreach ($key in $fields) {
        if ($key -ceq 'in_Exercise') { "'in_Exercise':" + $Job.in_Exercise.ToString().ToLowerInvariant() }
        else {
            $escaped=[regex]::Replace($Job.$key,'[^a-zA-Z0-9 ._:-]',{param($m) '\u{0:x4}' -f [int][char]$m.Value})
            "'$key':'$escaped'"
        }
    }
    $json='{'+($parts -join ',')+'}'
    if ($json.Length -gt 30000) { throw 'Command too long' }
    return $json
}

function Confirm-Source($Build) {
    foreach ($name in @('project.json','SelectorProbe.xaml','VerifyResult.xaml','RunSuite.xaml')) {
        $file=Join-Path $projectDir $name
        if ($Build.source.$name -isnot [string] -or
            (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -cne $Build.source.$name) { throw 'Source changed' }
    }
}

function Confirm-Build($Build) {
    $run=[IO.Path]::GetDirectoryName($VerificationPath)
    $verdicts=@{Build='BUILD_OK';ReadOnly='READ_ONLY_OK';Full='FULL_PASS'}
    if ($Build.webProfile -cne $WebProfile -or $Build.schema -cne 'selector-verification/v1' -or $Build.runId -cnotmatch '\A[a-f0-9]{32}\z' -or
        [IO.Path]::GetFileName($run) -cne $Build.runId -or $Build.stage -cne 'done' -or
        $Build.mode -cnotin $verdicts.Keys -or $Build.verdict -cne $verdicts[$Build.mode] -or
        $Build.studioAnalysis -cne 'PASS' -or $Build.exits.'studio-analyze' -ne 0 -or
        $Build.cliAnalysis -cnotin @('PASS','NOT_REQUESTED') -or
        ($Build.cliAnalysis -ceq 'PASS' -and ($Build.exits.'uipcli-analyze' -ne 0 -or $Build.exits.'uipcli-pack' -ne 0)) -or
        ($Build.cliAnalysis -ceq 'NOT_REQUESTED' -and $Build.exits.'studio-publish' -ne 0)) { throw 'Unverified build' }
    $legacyCli=($probe.Release -ceq '2023.10' -and $Build.tools.StudioCli -ceq 'unknown')
    if (-not (Test-BusinessVersion $Build.tools.Studio $required) -or
        (-not $legacyCli -and -not (Test-BusinessVersion $Build.tools.StudioCli $required)) -or
        ($Build.cliAnalysis -ceq 'PASS' -and -not (Test-BusinessVersion $Build.tools.CliVersion $required)) -or
        ($Build.mode -cne 'Build' -and -not (Test-BusinessVersion $Build.tools.Robot $required))) {
        throw 'Wrong build tool release'
    }
    $pkg=$Build.package
    if ($pkg.version -cnotmatch '\A[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+\z' -or $pkg.sha256 -cnotmatch '\A[A-F0-9]{64}\z') {
        throw 'Invalid package record'
    }
    $name="SelectorProbe.$($pkg.version).nupkg"
    $path=Join-Path (Join-Path $run 'feed') $name
    if ($pkg.path -isnot [string] -or -not $path.Equals($pkg.path,[StringComparison]::OrdinalIgnoreCase)) { throw 'Different feed' }
    Confirm-LocalFile $path $name 512MB
    $script:packageLock=[IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    if ((Confirm-Package $path $pkg.version) -cne $pkg.sha256) { throw 'Package changed' }
    return $path
}

function Confirm-Report($Report,$Job,[datetime]$Start,[datetime]$End) {
    $stamp=$Report.utc
    if ($stamp -is [string]) {
        $stamp=[datetime]::ParseExact($stamp,'o',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind)
    }
    if ($stamp -isnot [datetime] -or $stamp.Kind -ne [DateTimeKind]::Utc -or $stamp -lt $Start -or $stamp -gt $End) {
        throw 'Out of window'
    }
    $expected=@{schema='selector-probe/v2';profile=$WebProfile;jobId=$Job.in_RunId;attribute=$Job.in_Attribute
        selectedId=$Job.in_SelectedId;verifiedField='selector';orderCode=''}
    if ($Job.in_PageSelector) {
        $expected.mode='attach'
        $expected.rootSource='supplied'
        $expected.browserSelector=$Job.in_PageSelector
        $expected.root=$Job.in_RootSelector
        $expected.check=$Job.in_Check.ToLowerInvariant()
        if ($Job.in_Check -cne 'Identity') { $expected.expected=$Job.in_Expected }
    } else {
        $expected.mode=$Job.in_Mode
        $expected.rootSource='fixture'
        $expected.browserSelector="<html app='$($probe.App)' title='SelectorProbe Lab - Orders' url='http://127.0.0.1:18763/?mode=$($Job.in_Mode)' />"
        $expected.root="<webctrl tag='DIV' id='orders-panel' />"
        $expected.check='gettext'
        if ($Job.in_Exercise) { $expected.orderCode=$Job.in_OrderCode; $expected.check='lookup' }
    }
    foreach ($key in $expected.Keys) {
        if ($Report.$key -isnot [string] -or -not $Report.$key.Equals($expected[$key],[StringComparison]::Ordinal)) {
            throw 'Mismatched report'
        }
    }
    foreach ($key in @('ordersClicks','controlClicks')) {
        if ($Report.$key -isnot [int] -and $Report.$key -isnot [long]) { throw 'Invalid count' }
    }
    if ($Report.readOnly -isnot [bool] -or $Report.readOnly -eq $Job.in_Exercise -or
        $Report.clickAttempted -isnot [bool] -or ($Report.clickAttempted -and -not $Job.in_Exercise) -or
        $Report.controlClicks -notin @(-1,0) -or $Report.ordersClicks -notin @(-1,0,1) -or
        ($Report.ordersClicks -eq 1 -and -not $Report.clickAttempted) -or
        ($Job.in_PageSelector -and ($Report.ordersClicks -ne -1 -or $Report.controlClicks -ne -1))) {
        throw 'Action outside budget'
    }
    if ($Report.state -isnot [string] -or $Report.state -cnotmatch '\A[A-Z_]{2,48}\z' -or
        $Report.verified -isnot [bool] -or $Report.observations -isnot [array] -or
        $Report.checks -isnot [array] -or $Report.candidates -isnot [array]) { throw 'Incomplete report' }
    if ($Report.verified -and -not $Job.in_PageSelector -and
        ($Report.clickAttempted -ne $Job.in_Exercise -or $Report.ordersClicks -ne [int]$Job.in_Exercise -or
         $Report.controlClicks -ne 0)) { throw 'Missing click evidence' }
}

try {
    . (Join-Path $PSScriptRoot 'Host.ps1')
    $probe=Get-ProbeWebProfile $WebProfile
    $projectDir=Join-Path $base $probe.Folder
    Confirm-LocalFile $RequestPath 'request.json' 64KB
    if ($TimeoutSeconds -lt 1 -or $TimeoutSeconds -gt 7200 -or
        (Test-Path -LiteralPath (Join-Path $work 'result.json')) -or
        (Test-Path -LiteralPath (Join-Path $work 'status.json'))) { throw 'Fresh job directory required' }
    $job=Read-ObjectJson ([IO.File]::ReadAllBytes($RequestPath)) -Flat
    Confirm-Request $job
    $json=ConvertTo-RobotInput $job
    $stage='environment'; $status='BLOCKED'; $code=2
    if ($probe.Release -ceq '2024.10') {
        $meta=Get-Content -LiteralPath (Join-Path $projectDir 'project.json') -Encoding UTF8 -Raw | ConvertFrom-Json
        $required=Get-BusinessProfile $meta
        if ($required.Release -cne '2024.10') { throw 'Wrong project release' }
        $tools=Resolve-ProbeTools -BusinessProfile $required
    } else {
        $required=@{Release='2023.10'; MinPatch=0}
        $tools=Resolve-ProbeTools
    }
    $guard=Join-Path ([IO.Path]::GetTempPath()) 'SelectorProbe-verification.lock'
    $stage='lock'; $status='BUSY'; $code=4
    $lock=[IO.File]::Open($guard,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::Write,[IO.FileShare]::None)
    $stage='quarantine'; $status='BLOCKED'; $code=2
    if (Test-Path -LiteralPath $pending) { throw 'Prior job not confirmed idle' }
    $stage='build'; $status='INVALID_BUILD'; $code=1
    Confirm-LocalFile $VerificationPath 'verification.json' 4MB
    $build=Read-ObjectJson ([IO.File]::ReadAllBytes($VerificationPath))
    $nupkg=Confirm-Build $build
    if (-not $job.in_PageSelector) {
        $stage='fixture'; $status='BLOCKED'; $code=2
        Start-ProbeFixture
    }
    $stage='source'; $status='SOURCE_CHANGED'; $code=1
    Confirm-Source $build
    $name="SelectorProbe-$($job.in_RunId).json"
    $reportPath=Join-Path ([IO.Path]::GetTempPath()) $name
    $stage='report-path'; $status='RUN_ID_EXISTS'
    if (Test-Path -LiteralPath $reportPath) { throw 'Existing report' }
    $params=@('execute','--file',$nupkg,'--entry','SelectorProbe.xaml','--input',$json)
    $stage='robot'; $status='ROBOT_FAILED'
    $start=[DateTime]::UtcNow
    # A disconnected CLI does not prove the Robot job stopped. Preserve quarantine on failure.
    [IO.File]::WriteAllText($pending,$work)
    Invoke-ProbeCommand $tools.Executor $params 'robot-activity' $TimeoutSeconds -DiscardOutput
    [IO.File]::Delete($pending)
    $end=[DateTime]::UtcNow
    $stage='evidence'; $status='INVALID_REPORT'
    Confirm-LocalFile $reportPath $name 4MB
    $lastWrite=[IO.File]::GetLastWriteTimeUtc($reportPath)
    if ($lastWrite -lt $start -or $lastWrite -gt $end) { throw 'Stale report' }
    $raw=[IO.File]::ReadAllBytes($reportPath)
    $report=Read-ObjectJson $raw
    Confirm-Report $report $job $start $end
    $stage='source'; $status='SOURCE_CHANGED'
    Confirm-Source $build
    if ((Get-FileHash -LiteralPath $nupkg -Algorithm SHA256).Hash -cne $build.package.sha256) { throw 'Changed package' }
    $stage='archive'; $status='ARCHIVE_FAILED'
    Save-JobFile 'result.json' $raw
    [IO.File]::Delete($reportPath)
    $stage='done'; $status='OK'; $code=0
} catch {
    if ($timedOut) { $status='TIMEOUT'; $code=3 }
} finally {
    if ($labProcess -and -not $labProcess.HasExited -and -not $uncertain) {
        try { $labProcess.Kill(); $null=$labProcess.WaitForExit(3000) } catch {}
    }
    if ($packageLock) { $packageLock.Dispose() }
    if ($lock) { $lock.Dispose() }
    $summary=@{code=$status;stage=$stage} | ConvertTo-Json -Compress
    Save-JobFile 'status.json' ($utf8.GetBytes($summary))
}
exit $code
