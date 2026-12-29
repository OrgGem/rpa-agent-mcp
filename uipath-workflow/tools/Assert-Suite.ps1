#requires -Version 5.1
<#
.SYNOPSIS
Independently check a local SelectorProbe lab run. Pass the exact suite ID
and the time captured before launching UiRobot. Raw lab evidence stays local.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)] [string] $SuiteId,
    [Parameter(Mandatory=$true)] [datetime] $StartedUtc,
    [switch] $Exercise,
    [string] $ReportDir = [IO.Path]::GetTempPath(),
    [string] $ArchiveDir,
    [ValidateSet('web23','chrome23','web24')][string] $WebProfile='web23'
)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Host.ps1')
$WebProfile=$WebProfile.ToLowerInvariant()
$probe=Get-ProbeWebProfile $WebProfile
if ($SuiteId -cnotmatch '\A[0-9a-f]{32}\z') { throw 'Invalid suite ID format.' }
$start = $StartedUtc.ToUniversalTime()
$end = [datetime]::UtcNow
if ($start -gt $end) { throw 'Suite start is in the future.' }
$base = (Get-Item -LiteralPath $ReportDir -Force).FullName
$utf8 = [Text.UTF8Encoding]::new($false,$true)
$rawFiles = @{}
$seenJobs = @{}
$seenIds = @{}
$total = if ($Exercise) { 9 } else { 7 }
$summaryName = "SelectorProbe-suite-$SuiteId.json"
$summaryPath = Join-Path $base $summaryName

# Check both JSON types and values. Never print values from untrusted reports.
function Assert-Fields($Record, [hashtable]$Fields, [string]$Where) {
    if ($Record -isnot [pscustomobject]) { throw "Expected object at $Where" }
    foreach ($key in $Fields.Keys) {
        $prop = $Record.PSObject.Properties[$key]
        if ($null -eq $prop -or $prop.Name -cne $key) { throw "Missing $Where.$key" }
        $value = $prop.Value
        $expected = $Fields[$key]
        if ($expected -is [bool]) {
            $ok = $value -is [bool] -and $value -eq $expected
        } elseif ($expected -is [int]) {
            $ok = ($value -is [int] -or $value -is [long]) -and $value -eq $expected
        } elseif ($null -eq $expected) {
            $ok = $null -eq $value -or ($value -is [string] -and $value.Length -eq 0)
        } else {
            $ok = $value -is [string] -and $value.Equals($expected,[StringComparison]::Ordinal)
        }
        if (-not $ok) { throw "Invalid $Where.$key" }
    }
}

function Assert-Array($Data,[string]$Name,[int]$Count,[string]$Where) {
    $prop = $Data.PSObject.Properties[$Name]
    if ($null -eq $prop -or $prop.Name -cne $Name -or $prop.Value -isnot [array] -or $prop.Value.Count -ne $Count) {
        throw "Invalid $Where.$Name length or type"
    }
}

function Read-Evidence([string]$File,[string]$Where) {
    # File names are constructed from validated GUIDs, never from reportPath.
    $path = Join-Path $base $File
    if (-not [IO.File]::Exists($path)) { throw "Missing $Where file" }
    $info = [IO.FileInfo]::new($path)
    if (($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $info.Length -gt 4MB -or $info.LastWriteTimeUtc -lt $start -or $info.LastWriteTimeUtc -gt $end) {
        throw "Stale, redirected or oversized $Where file"
    }
    try {
        $bytes = [IO.File]::ReadAllBytes($path)
        $text = $utf8.GetString($bytes).TrimStart([char]0xfeff)
        if (-not $text.TrimStart().StartsWith('{')) { throw 'Not an object' }
        $record = ConvertFrom-Json -InputObject $text
    } catch { throw "Unreadable UTF-8 JSON at $Where" }
    $rawFiles.Add($File,$bytes)
    return $record
}

function Get-EvidenceTime($Record,[string]$Where) {
    # PowerShell versions differ on ISO timestamp conversion.
    $utc = $Record.utc
    if ($utc -is [string]) {
        try { $utc = [datetime]::ParseExact($utc,'o',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind) }
        catch { throw "Invalid timestamp at $Where" }
    }
    if ($utc -isnot [datetime] -or $utc.Kind -ne [DateTimeKind]::Utc -or $utc -lt $start -or $utc -gt $end) {
        throw "Missing or stale UTC timestamp at $Where"
    }
    return $utc
}

function Assert-LabId($Value,[int]$Target,[string]$Where) {
    $patterns = @('\Afield-[a-z0-9]+-[a-z0-9]+\z','\Aaction-[a-z0-9]+-[a-z0-9]+\z','\Aorder-result\z')
    if ($Value -isnot [string] -or $Value -cnotmatch $patterns[$Target]) { throw "Invalid element ID at $Where" }
    if ($Target -ne 2) {
        if ($seenIds.ContainsKey($Value)) { throw "Replayed dynamic ID at $Where" }
        $seenIds.Add($Value,$true)
    }
}

$summary = Read-Evidence $summaryName 'suite'
Assert-Fields $summary @{
    schema='selector-suite/v1'; suiteId=$SuiteId; exercise=$Exercise.IsPresent; passed=$true
    planned=$total; completed=$total; passedCount=$total; step='finished'; failure=$null; errorType=$null
} 'suite'
Assert-Array $summary cases $total 'suite'
$suiteUtc = Get-EvidenceTime $summary 'suite'
$lastUtc = $start
$modes = @('normal','swapped','duplicate','missing','wrongroot','slow','iframe','normal','normal')
$stopStates = @{ duplicate='AMBIGUOUS'; missing='NOT_FOUND'; wrongroot='ROOT_NOT_FOUND' }
$steps = @{ duplicate='Capture up to 20 native candidates'; missing='Count candidates with Find Children'; wrongroot='Find every matching root in document body' }
$ready = 'Sẵn sàng'
$root = "<webctrl tag='DIV' id='orders-panel' />"
$targets = @('orderCode','search','result')
$tags = @('INPUT','BUTTON','SPAN')
$attrs = @("name='order-code'","innertext='Tra cứu'","id='order-result'")
$observationTotal = 0
$checkTotal = 0
for ($i = 0; $i -lt $total; $i++) {
    $where = "cases[$i]"
    $row = $summary.cases[$i]
    $job = $row.jobId
    if ($job -isnot [string] -or $job -cnotmatch '\A[0-9a-f]{32}\z' -or $job -eq $SuiteId -or $seenJobs.ContainsKey($job)) {
        throw "Invalid or reused $where.jobId"
    }
    $seenJobs.Add($job,$true)
    $name = "SelectorProbe-$job.json"
    $expectedPath = Join-Path $base $name
    $comparison = if ([IO.Path]::DirectorySeparatorChar -eq '\') { [StringComparison]::OrdinalIgnoreCase } else { [StringComparison]::Ordinal }
    # A Windows user TEMP value can contain an 8.3 alias. Accept the literal
    # absolute directory provided to the runner as well as its resolved form.
    $literalPath = [IO.Path]::Combine($ReportDir,$name)
    if ($row.reportPath -isnot [string] -or
        (-not $expectedPath.Equals($row.reportPath,$comparison) -and
         (-not [IO.Path]::IsPathRooted($ReportDir) -or -not $literalPath.Equals($row.reportPath,$comparison)))) {
        throw "Unexpected $where.reportPath"
    }
    $mode = $modes[$i]
    $code = if ($i -eq 7) { 'TEST-105' } elseif ($i -eq 8) { 'TEST-404' } else { 'TEST-104' }
    $status = if ($i -eq 7) { 'Đang xử lý' } elseif ($i -eq 8) { 'Không có bản ghi' } else { 'Đã giao' }
    $negative = $stopStates.ContainsKey($mode)
    $clicked = $Exercise.IsPresent -and -not $negative
    $state = if ($negative) { $stopStates[$mode] } elseif ($clicked) { 'SMOKE_OK' } else { 'VERIFIED' }
    $wanted = if ($Exercise) { "$code | $status" } else { $ready }
    $actual = if ($negative) { '' } else { $wanted }
    Assert-Fields $row @{
        mode=$mode; code=$code; expectedState=$state; state=$state; verified=(-not $negative)
        actual=$actual; expected=$actual; passed=$true
    } $where
    $case = Read-Evidence $name $where
    $stamp = Get-EvidenceTime $case $where
    if ($stamp -lt $lastUtc -or $stamp -gt $suiteUtc) { throw "Out-of-order timestamp at $where" }
    $lastUtc = $stamp
    $order = if ($Exercise) { $code } else { '' }
    $action = if ($Exercise) { 'lookup' } else { 'gettext' }
    $lastCount = if ($mode -eq 'duplicate') { 2 } elseif ($negative) { 0 } else { 1 }
    $passes = if ($negative) { 0 } else { 3 }
    $n = if ($mode -eq 'wrongroot') { 0 } elseif ($negative) { 2 } else { 9 }
    $candidateCount = if ($mode -eq 'duplicate') { 2 } else { 0 }
    $checkCount = if ($negative) { 0 } elseif ($clicked) { 6 } else { 3 }
    $step = if ($negative) { $steps[$mode] } else { 'Finished' }
    $errorType = if ($negative) { 'System.InvalidOperationException' } else { $null }
    $url = "http://127.0.0.1:18763/?mode=$mode"
    Assert-Fields $case @{
        schema='selector-probe/v2'; jobId=$job; profile=$WebProfile; mode=$mode; state=$state
        step=$step; errorType=$errorType; passesCompleted=$passes; lastMatchCount=$lastCount
        readOnly=(-not $Exercise); clickAttempted=$clicked; ordersClicks=[int]$clicked; controlClicks=0
        check=$action; selectedId=''; attribute=''; orderCode=$order; expected=$wanted; result=$actual
        browserSelector="<html app='$($probe.App)' title='SelectorProbe Lab - Orders' url='$url' />"
        root=$root; rootSource='fixture'; verifiedField='selector'; verified=(-not $negative); candidatesTruncated=$false
    } $where
    if (($case.polls -isnot [int] -and $case.polls -isnot [long]) -or
        ($clicked -and ($case.polls -lt 1 -or $case.polls -gt 20)) -or
        (-not $clicked -and $case.polls -ne 0)) { throw "Invalid $where.polls" }
    Assert-Array $case observations $n $where
    Assert-Array $case candidates $candidateCount $where
    Assert-Array $case checks $checkCount $where
    $scope = $root
    if ($mode -eq 'iframe') { $scope = "<webctrl tag='IFRAME' id='orders-frame' />" + $root }
    for ($j = 0; $j -lt $n; $j++) {
        $item = $case.observations[$j]
        $context = "$where.observations[$j]"
        $target = $j % 3
        $pass = 1 + [int][math]::Floor($j / 3)
        Assert-Fields $item @{ pass=$pass; target=$targets[$target] } $context
        if ($negative -and $target -eq 1) {
            Assert-Fields $item @{ verified=$false; matchCount=$lastCount } $context
            continue
        }
        Assert-LabId $item.currentId $target $context
        $selector = $scope + "<webctrl tag='$($tags[$target])' $($attrs[$target]) />"
        Assert-Fields $item @{
            verified=$true; matchCount=1; tag=$tags[$target]; selector=$selector; resolvedId=$item.currentId
        } $context
        if ($item.nativeSelector -isnot [string] -or [string]::IsNullOrWhiteSpace($item.nativeSelector)) {
            throw "Missing $context.nativeSelector"
        }
    }
    foreach ($candidate in $case.candidates) {
        Assert-Fields $candidate @{ tag='BUTTON'; verified=$false } "$where.candidates"
        Assert-LabId $candidate.id 1 "$where.candidates"
        if ($candidate.aaname -isnot [string] -or $candidate.aaname.Length -gt 120 -or
            $candidate.nativeSelector -isnot [string] -or [string]::IsNullOrWhiteSpace($candidate.nativeSelector)) {
            throw "Incomplete $where.candidates"
        }
    }
    $activities = @('GetText','GetText','GetText','TypeInto','Click','GetText')
    $values = @($ready,$ready,$ready,$code,'1',$wanted)
    for ($j = 0; $j -lt $checkCount; $j++) {
        $check = $case.checks[$j]
        Assert-Fields $check @{
            pass=[math]::Min(3,($j+1)); activity=$activities[$j]; expected=$values[$j]; actual=$values[$j]
            matchCount=1; identityOk=$true; ordersClicks=[int]($j -ge 4); controlClicks=0; passed=$true; reason='PASS'
        } "$where.checks[$j]"
    }
    $observationTotal += $n
    $checkTotal += $checkCount
}

# Archive only bytes already inspected, never follow an embedded file path.
if ($ArchiveDir) {
    $folder = [IO.Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ArchiveDir))
    if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Archive directory is redirected.' }
    foreach ($key in $rawFiles.Keys) {
        if ([IO.File]::Exists((Join-Path $folder.FullName $key))) { throw 'Archive already contains a report with this ID.' }
    }
    foreach ($key in $rawFiles.Keys) {
        $stream = [IO.File]::Open((Join-Path $folder.FullName $key),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
        try { $stream.Write($rawFiles[$key],0,$rawFiles[$key].Length) } finally { $stream.Dispose() }
    }
}

[pscustomobject]@{
    Passed=$true; PassedCount=$total; SuiteId=$SuiteId; Exercise=$Exercise.IsPresent
    ReportPath=$summaryPath; Observations=$observationTotal; ActivityChecks=$checkTotal
}
