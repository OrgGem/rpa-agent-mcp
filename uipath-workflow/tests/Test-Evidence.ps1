#requires -Version 5.1
<#
.SYNOPSIS
Offline regression tests for Assert-Suite. Uses generated reports in a fresh
temporary folder. Never starts a Robot or writes into the Robot report folder.
#>
[CmdletBinding()]
param([ValidateSet('web23','chrome23','web24')][string] $WebProfile='web23')
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$assertor = Join-Path (Split-Path -Parent $PSScriptRoot) 'tools/Assert-Suite.ps1'
$testDir = Join-Path ([IO.Path]::GetTempPath()) ('Synthetic lab ' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($testDir)
$utf8 = [Text.UTF8Encoding]::new($true)
$script:testCount = 0
$app = if ($WebProfile -eq 'chrome23') { 'chrome.exe' } else { 'msedge.exe' }
$otherApp = if ($app -ceq 'chrome.exe') { 'msedge.exe' } else { 'chrome.exe' }

function Write-Sample($File, $Value) {
    [IO.File]::WriteAllText($File, (ConvertTo-Json -InputObject $Value -Depth 12 -Compress), $utf8)
}

function New-Sample([bool]$WithClicks) {
    $id = [guid]::NewGuid().ToString('N')
    $start = [datetime]::UtcNow.AddSeconds(-5)
    $summary = Join-Path $testDir "SelectorProbe-suite-$id.json"
    $modes = @('normal','swapped','duplicate','missing','wrongroot','slow','iframe')
    if ($WithClicks) { $modes += @('normal','normal') }
    $cases = @()
    $ready = 'Sẵn sàng'
    $root = "<webctrl tag='DIV' id='orders-panel' />"
    $negativeStates = @{duplicate='AMBIGUOUS';missing='NOT_FOUND';wrongroot='ROOT_NOT_FOUND'}
    $stepNames = @{duplicate='Capture up to 20 native candidates';missing='Count candidates with Find Children';wrongroot='Find every matching root in document body'}
    for ($i=0; $i -lt $modes.Count; $i++) {
        $mode = $modes[$i]
        $code = if ($i -eq 7) { 'TEST-105' } elseif ($i -eq 8) { 'TEST-404' } else { 'TEST-104' }
        $s = @{'TEST-104'='Đã giao'; 'TEST-105'='Đang xử lý'; 'TEST-404'='Không có bản ghi'}
        $expected = if ($WithClicks) { "$code | " + $s[$code] } else { $ready }
        $negative = $negativeStates.ContainsKey($mode)
        $clicked = $WithClicks -and -not $negative
        $result = if ($negative) { '' } else { $expected }
        $state = if ($negative) { $negativeStates[$mode] } elseif ($clicked) { 'SMOKE_OK' } else { 'VERIFIED' }
        $job = [guid]::NewGuid().ToString('N')
        $path = Join-Path $testDir "SelectorProbe-$job.json"
        $cases += @{jobId=$job; reportPath=$path; code=$code; mode=$mode; expected=$result; actual=$result
                    state=$state; expectedState=$state; passed=$true; verified=(-not $negative)}
        $scope = $root
        if ($mode -eq 'iframe') { $scope = "<webctrl tag='IFRAME' id='orders-frame' />" + $root }
        $data = @{
            schema='selector-probe/v2'; utc=[datetime]::UtcNow.ToString('o'); jobId=$job; profile=$WebProfile.ToLowerInvariant(); mode=$mode
            state=$state; step='Finished'; errorType=$null; passesCompleted=3; lastMatchCount=1
            readOnly=(-not $WithClicks); clickAttempted=$clicked; ordersClicks=[int]$clicked; controlClicks=0
            orderCode=''; check='gettext'; selectedId=''; attribute=''; expected=$expected; result=$result
            browserSelector="<html app='$app' title='SelectorProbe Lab - Orders' url='http://127.0.0.1:18763/?mode=$mode' />"
            root=$root; rootSource='fixture'; verifiedField='selector'; verified=(-not $negative)
            polls=[int]$clicked; candidatesTruncated=$false; observations=@(); checks=@(); candidates=@()
        }
        if ($WithClicks) { $data.orderCode=$code; $data.check='lookup' }
        if ($negative) {
            $data.step = $stepNames[$mode]
            $data.errorType='System.InvalidOperationException'
            $data.passesCompleted=0
            $data.lastMatchCount=0
        }
        if ($mode -eq 'duplicate') {
            $data.lastMatchCount=2
            foreach ($n in 1,2) {
                $data.candidates+=@{tag='BUTTON'; verified=$false; id="action-candidate-$n"; aaname='Tra cứu';nativeSelector='sample'}
            }
        }
        $targets=@('orderCode','search','result')
        $tags=@('INPUT','BUTTON','SPAN')
        $attrs=@("name='order-code'","innertext='Tra cứu'","id='order-result'")
        foreach ($p in 1,2,3) {
            if ($mode -eq 'wrongroot') { break }
            $ids=@("field-$i-$p","action-$i-$p",'order-result')
            foreach ($n in 0,1,2) {
                if ($negative -and $n -eq 1) {
                    $data.observations+=@{pass=1; target='search'; matchCount=$data.lastMatchCount; verified=$false}
                    break
                }
                $data.observations+=@{pass=$p;target=$targets[$n];tag=$tags[$n];matchCount=1;verified=$true
                    currentId=$ids[$n];resolvedId=$ids[$n];nativeSelector='sample'
                    selector=$scope+"<webctrl tag='$($tags[$n])' $($attrs[$n]) />"}
            }
            if ($negative) { break }
            $data.checks+=@{pass=$p;activity='GetText';expected=$ready;actual=$ready;matchCount=1;identityOk=$true
                            ordersClicks=0;controlClicks=0;passed=$true;reason='PASS'}
        }
        if ($clicked) {
            foreach ($item in @(@('TypeInto',$code,0),@('Click','1',1),@('GetText',$result,1))) {
                $data.checks+=@{pass=3;activity=$item[0];expected=$item[1];actual=$item[1];matchCount=1
                                identityOk=$true;ordersClicks=$item[2];controlClicks=0;passed=$true;reason='PASS'}
            }
        }
        Write-Sample $path $data
    }
    Write-Sample $summary @{
        schema='selector-suite/v1';suiteId=$id;utc=[datetime]::UtcNow.ToString('o');exercise=$WithClicks
        passed=$true; planned=$cases.Count; completed=$cases.Count; passedCount=$cases.Count
        step='finished';failure=$null;errorType=$null;cases=$cases
    }
    return @{WebProfile=$WebProfile; SuiteId=$id; StartedUtc=$start; ReportDir=$testDir; Exercise=$WithClicks}
}

function Check-RejectedCall([string]$Name) {
    $failed = $false
    try { $null = & $assertor @opts } catch {
        if ($_.Exception.Message.Contains('private_label')) { throw "Unexpected data in error for $Name" }
        $failed = $true
    }
    if (-not $failed) { throw "Missed rejection for $Name" }
    $script:testCount++
}

function Expect-Rejection([string]$Name,[string]$File,[scriptblock]$Mutation) {
    $saved = [IO.File]::ReadAllBytes($File)
    try {
        $record = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($File))
        & $Mutation $record
        Write-Sample $File $record
        Check-RejectedCall $Name
    } finally { [IO.File]::WriteAllBytes($File,$saved) }
}

try {
    foreach ($active in $false,$true) {
        $opts = New-Sample $active
        $archive = Join-Path $testDir "archive-$active"
        $result = & $assertor @opts -ArchiveDir $archive
        $count = if ($active) {9} else {7}
        if (-not $result.Passed -or $result.PassedCount -ne $count -or $result.SuiteId -ne $opts.SuiteId -or
            [IO.Directory]::GetFiles($archive).Length -ne ($count+1)) { throw 'Valid run not accepted or incorrectly archived' }
        $script:testCount++
        $summary = $result.ReportPath
        $cases = (ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($summary))).cases
        $first = $cases[0].reportPath
        $saved = [IO.File]::ReadAllBytes($summary)
        try {
            [IO.File]::SetLastWriteTimeUtc($summary,[datetime]::UtcNow.AddDays(-1))
            Check-RejectedCall 'stale file time'
            [IO.File]::WriteAllText($summary,'{"secret":"private_label"', $utf8)
            Check-RejectedCall 'malformed JSON'
            [IO.File]::Delete($summary)
            Check-RejectedCall 'missing summary'
        } finally { [IO.File]::WriteAllBytes($summary,$saved) }
        $opts['ArchiveDir'] = $archive
        try { Check-RejectedCall 'archive collision' } finally { $opts.Remove('ArchiveDir') }
        foreach ($other in 'web23','chrome23','web24') {
            if ($other -ne $WebProfile) {
                Expect-Rejection 'other web profile' $first {param($r) $r.profile=$other}
            }
        }
        Expect-Rejection 'other browser, same profile' $first {param($r) $r.browserSelector=$r.browserSelector.Replace($app,$otherApp)}
        Expect-Rejection 'false result' $summary {param($r) $r.passed=$false}
        Expect-Rejection 'string boolean' $summary {param($r) $r.passed='true'}
        Expect-Rejection 'suite mismatch' $summary {param($r) $r.suiteId=[guid]::NewGuid().ToString('N')}
        Expect-Rejection 'wrong mode' $summary {param($r) $r.exercise=-not $r.exercise}
        Expect-Rejection 'incomplete' $summary {param($r) $r.completed=1}
        Expect-Rejection 'duplicate job' $summary {param($r) $r.cases[1]=$r.cases[0]}
        Expect-Rejection 'redirected path' $summary {param($r) $r.cases[0].reportPath='private_label'}
        Expect-Rejection 'fresh file old data' $first {param($r) $r.utc=[datetime]::UtcNow.AddDays(-1).ToString('o')}
        Expect-Rejection 'reused id' $first {param($r) $r.observations[3]=$r.observations[0];$r.observations[3].pass=2}
        Expect-Rejection 'wrong browser' $first {param($r) $r.browserSelector='private_label'}
        Expect-Rejection 'wrong selector' $first {param($r) $r.observations[1].selector='private_label'}
        Expect-Rejection 'missing raw selector' $first {param($r) $r.observations[5].nativeSelector=''}
        Expect-Rejection 'identity mismatch' $first {param($r) $r.observations[7].resolvedId='private_label'}
        Expect-Rejection 'wrong check' $first {param($r) $r.checks[0].activity='Click'}
        Expect-Rejection 'false positive' $first {param($r) $r.checks[2].passed=$false}
        Expect-Rejection 'wrong data type' $first {param($r) $r.controlClicks='0'}
        Expect-Rejection 'observations missing' $first {param($r) $r.observations=@()}
        Expect-Rejection 'unverified ID' $first {param($r) $r.checks[2].identityOk=$false}
        Expect-Rejection 'click on duplicate' $cases[2].reportPath {param($r) $r.clickAttempted=$true}
        Expect-Rejection 'wrong duplicate count' $cases[2].reportPath {param($r) $r.candidates=@()}
        Expect-Rejection 'wrong missing count' $cases[3].reportPath {param($r) $r.lastMatchCount=1}
        Expect-Rejection 'wrong root click' $cases[4].reportPath {param($r) $r.controlClicks=1}
        Expect-Rejection 'iframe bypass' $cases[6].reportPath {param($r) $r.observations[3].selector='private_label'}
        if ($active) {
            Expect-Rejection 'wrong input' $first {param($r) $r.checks[3].actual='TEST-105'}
            Expect-Rejection 'extra click' $first {param($r) $r.checks[4].ordersClicks=2}
            Expect-Rejection 'missing poll' $first {param($r) $r.polls=0}
            Expect-Rejection 'wrong response' $cases[8].reportPath {param($r) $r.result='private_label'}
        }
    }
    Write-Output "PASS $script:testCount synthetic evidence checks. No Robot run."
} finally {
    if ([IO.Directory]::Exists($testDir)) { [IO.Directory]::Delete($testDir,$true) }
}
