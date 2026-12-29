#requires -Version 5.1
# Offline checks for the actual Host.ps1 functions. No UiPath process is started.
[CmdletBinding()]
param()
Set-StrictMode -Version 2.0
$ErrorActionPreference='Stop'
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'tools/Host.ps1')

function New-ProfileMeta([string]$Version, [string]$Target='Windows', [string]$Language='VisualBasic') {
    return [pscustomobject]@{studioVersion=$Version; targetFramework=$Target; expressionLanguage=$Language}
}

function Assert-RejectedProfile($Meta) {
    try { $null=Get-BusinessProfile $Meta }
    catch {
        if ($_.Exception.Message -cmatch '^(Unsupported project (profile|runtime)|202[34]\.10 profile requires Windows)$') { return }
        throw
    }
    throw "Unexpectedly accepted $($Meta.studioVersion) $($Meta.targetFramework) $($Meta.expressionLanguage)"
}

foreach ($version in '24.10.10.0','2024.10.10','2024.10.10.45','24.10.10') {
    $profile=Get-BusinessProfile (New-ProfileMeta $version)
    if ($profile.Release -cne '2024.10' -or $profile.Preferred -cne '2024.10.10' -or
        $profile.Framework -cne 'Windows') { throw "Wrong 2024 profile for $version" }
}
foreach ($version in '2024.10.1','2024.10.10.0','2024.10.9050.17872') {
    if (-not (Test-BusinessVersion $version $profile)) { throw "Rejected matching tool $version" }
}
foreach ($version in '2023.10.15','2025.10.1','2024.4.10','2024.10.10-preview','24.10.10','unknown') {
    if (Test-BusinessVersion $version $profile) { throw "Accepted wrong tool $version" }
}
foreach ($version in '24.4.10','24.10','2024.10.10-preview','2024.10.10.0.1','25.10.1',' 24.10.10') {
    Assert-RejectedProfile (New-ProfileMeta $version)
}
Assert-RejectedProfile (New-ProfileMeta '24.10.10.0' 'Legacy')
Assert-RejectedProfile (New-ProfileMeta '24.10.10.0' 'Portable')
Assert-RejectedProfile (New-ProfileMeta '24.10.10.0' 'Windows' 'CSharp')
Assert-RejectedProfile (New-ProfileMeta '23.10.15' 'Legacy')
Assert-RejectedProfile (New-ProfileMeta '21.10.5')
if ((Get-BusinessProfile (New-ProfileMeta '21.10.5' 'Legacy')).Framework -cne 'Legacy' -or
    (Get-BusinessProfile (New-ProfileMeta '21.10.6')).MinPatch -ne 6 -or
    (Get-BusinessProfile (New-ProfileMeta '22.10.18' 'Legacy')).Release -cne '2022.10' -or
    (Get-BusinessProfile (New-ProfileMeta '23.10.15')).Release -cne '2023.10') {
    throw 'Earlier profile compatibility changed'
}
if ((ConvertTo-ProbeToolVersion '24.10.10+build.12' '24.10.1.2') -cne '2024.10.10' -or
    (ConvertTo-ProbeToolVersion '' '24.10.9050.17872') -cne '2024.10.9050' -or
    (ConvertTo-ProbeToolVersion '2024.10.10.0' '') -cne '2024.10.10' -or
    (ConvertTo-ProbeToolVersion '24.10.10-preview.1' '24.10.10.0') -cne 'invalid') {
    throw 'Unexpected tool metadata normalization'
}
Write-Output 'HOST_PROFILES_OK'

# The Windows gate stays in Resolve-ProbeTools. Test matching separately
# using inert files in one explicit folder and synthetic version metadata.
& {
    $Mode='Build'
    $StudioDir=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
    $CliPath=Join-Path $StudioDir 'uipcli.exe'
    $versions=@{
        'UiPath.Studio.exe'='2024.10.10'
        'UiPath.Studio.CommandLine.exe'='2024.10.10'
        'uipcli.exe'='2024.10.9050'
    }
    function Get-ProbeVersion([string]$FileName) {
        if ((Split-Path -Parent $FileName) -cne $StudioDir) { throw 'Unexpected folder' }
        return $versions[(Split-Path -Leaf $FileName)]
    }
    function Assert-MismatchedTool {
        try { $null=Find-ProbeToolchain -BusinessProfile $profile }
        catch {
            if ($_.Exception.Message -cmatch '^(Studio 2024\.10 with |UiPath\.CLI\.Windows version is )') { return }
            throw
        }
        throw 'Accepted mismatched toolchain'
    }
    $null=[IO.Directory]::CreateDirectory($StudioDir)
    try {
        foreach ($name in $versions.Keys) { [IO.File]::WriteAllText((Join-Path $StudioDir $name),'inert') }
        $tools=Find-ProbeToolchain -BusinessProfile $profile
        if ($tools.Studio -cne '2024.10.10' -or $tools.CliVersion -cne '2024.10.9050') {
            throw 'Wrong Studio or packaging CLI'
        }
        # Build may proceed without a Robot. A run must find one matching
        # the project's Studio line even if Studio and both CLIs are valid.
        $Mode='Full'
        Assert-MismatchedTool
        $versions['UiRobot.exe']='2024.10.9'
        [IO.File]::WriteAllText((Join-Path $StudioDir 'UiRobot.exe'),'inert')
        if ((Find-ProbeToolchain -BusinessProfile $profile).Robot -cne '2024.10.9') {
            throw 'Matching Robot not selected'
        }
        foreach ($name in @($versions.Keys)) {
            $original=$versions[$name]
            $versions[$name]='2023.10.15'
            Assert-MismatchedTool
            $versions[$name]=$original
        }
        foreach ($name in @($versions.Keys)) { $versions[$name]='2023.10.15' }
        if ((Find-ProbeToolchain).Studio -cne '2023.10.15') { throw 'Web23 default changed' }
        $versions['UiPath.Studio.CommandLine.exe']=ConvertTo-ProbeToolVersion '' ''
        if ((Find-ProbeToolchain).StudioCli -cne 'unknown') { throw 'Web23 fallback changed' }
        $versions['UiPath.Studio.CommandLine.exe']=ConvertTo-ProbeToolVersion '24.10.10-preview' '23.10.15.0'
        try { $null=Find-ProbeToolchain; throw 'Web23 accepted prerelease CLI' }
        catch { if ($_.Exception.Message -notlike 'Studio 2023.10 with *') { throw } }
    } finally { [IO.Directory]::Delete($StudioDir,$true) }
    Write-Output 'HOST_TOOLCHAIN_MOCK_OK'
}
