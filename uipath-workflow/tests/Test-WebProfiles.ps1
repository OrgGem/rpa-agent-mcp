#requires -Version 5.1
# Offline browser/profile isolation. Exercise rejected requests only, with
# nonexistent Studio and package paths so a regression cannot start a Robot.
[CmdletBinding()]
param()
Set-StrictMode -Version 2.0
$ErrorActionPreference='Stop'
$base=Split-Path -Parent $PSScriptRoot
$check=Join-Path $base 'tools/Test-Project.ps1'
$invoke=Join-Path $base 'tools/Invoke-Activity.ps1'
$work=Join-Path ([IO.Path]::GetTempPath()) ('Probe profiles ' + [guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($work)

function Assert-ProjectRejected([string]$Name,[string]$Directory,[string]$Message) {
    try { $null=& $check -WebProfile $Name -ProjectDir $Directory }
    catch {
        if ($_.Exception.Message -cne $Message) { throw }
        return
    }
    throw "Unexpected project accepted for $Name"
}

function Assert-RequestRejected([string]$Name,[string]$App) {
    $id=[guid]::NewGuid().ToString('N')
    $dir=Join-Path $work $id
    $null=[IO.Directory]::CreateDirectory($dir)
    $job=@{
        in_RunId=$id; in_Mode='normal'; in_Exercise=$false; in_OrderCode='TEST-104'
        in_PageSelector="<html app='$App' title='Test' />"; in_RootSelector="<webctrl tag='DIV' id='test' />"
        in_Tag='BUTTON'; in_SelectedId=''; in_Check='Identity'; in_Attribute=''; in_Expected=''
    }
    $request=Join-Path $dir 'request.json'
    [IO.File]::WriteAllText($request,($job | ConvertTo-Json -Compress))
    & $invoke -RequestPath $request -VerificationPath (Join-Path $dir 'verification.json') -StudioDir (Join-Path $dir 'absent') -WebProfile $Name
    $status=Get-Content -Raw -LiteralPath (Join-Path $dir 'status.json') | ConvertFrom-Json
    if ($LASTEXITCODE -ne 1 -or $status.stage -cne 'request' -or $status.code -cne 'INVALID_REQUEST') {
        throw "Unexpected request accepted for $Name"
    }
}

try {
    if ((& $check).WebProfile -cne 'web23') { throw 'Changed default probe profile.' }
    $edge=Join-Path $base 'SelectorProbe'
    $chrome=Join-Path $base 'SelectorProbeChrome23'
    Assert-ProjectRejected 'chrome23' $edge 'Unexpected selector evidence profile.'
    Assert-ProjectRejected 'web23' $chrome 'Unexpected selector evidence profile.'
    foreach ($name in 'web23','web24','chrome23') {
        $valid=& $check -WebProfile $name
        if (-not $valid.Passed -or $valid.WebProfile -cne $name) { throw 'Wrong static receipt.' }
        if ($name -ceq 'chrome23') {
            Assert-RequestRejected $name 'msedge.exe'
            Assert-RequestRejected $name 'chromeXexe'
        } else {
            Assert-RequestRejected $name 'chrome.exe'
            Assert-RequestRejected $name 'msedgeXexe'
        }
    }
    $copy=Join-Path $work 'Chrome'
    Copy-Item -LiteralPath $chrome -Destination $copy -Recurse
    $path=Join-Path $copy 'SelectorProbe.xaml'
    $src=[IO.File]::ReadAllText($path)
    [IO.File]::WriteAllText($path,$src.Replace('BrowserType="Chrome"','BrowserType="Edge"'))
    Assert-ProjectRejected 'chrome23' $copy 'Browser type does not match the profile.'
    [IO.File]::WriteAllText($path,$src.Replace('chrome\.exe','msedge\.exe'))
    Assert-ProjectRejected 'chrome23' $copy 'Unexpected browser selector guard.'
    [IO.File]::WriteAllText($path,$src.Replace('chrome.exe','msedge.exe'))
    Assert-ProjectRejected 'chrome23' $copy 'Invalid lab guard assignment for pageSel.'
    Write-Output 'WEB_PROFILES_OK. No Robot run.'
} finally {
    [IO.Directory]::Delete($work,$true)
}
