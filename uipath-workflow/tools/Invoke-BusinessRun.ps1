#requires -Version 5.1
# Private worker for one verified local build. No arbitrary entry point, inputs,
# project path, package path or command is accepted from an MCP tool argument.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$JobDir,
    [Parameter(Mandatory=$true)][string]$JobId,
    [Parameter(Mandatory=$true)][string]$PackageHash,
    [string]$StudioDir,
    [int]$TimeoutSeconds=300
)
Set-StrictMode -Version 2.0
$ErrorActionPreference='Stop'
$Mode='Full'; $CliPath=''; $timedOut=$false; $uncertain=$false
$lock=$null; $packageLock=$null; $claim=$null
$utf8=[Text.UTF8Encoding]::new($false,$true)
$temp=[IO.Path]::GetTempPath()
$pending=Join-Path $temp 'SelectorProbe-robot-uncertain.txt'
$stage='request'; $status='INVALID_REQUEST'; $code=1
$actualHash=$null; $startedUtc=$null; $canSave=$false; $robotVersion=$null

function Confirm-Directory([string]$Folder) {
    $d=[IO.DirectoryInfo]::new($Folder)
    while ($d) {
        if (-not $d.Exists -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Expected a plain local directory'
        }
        $d=$d.Parent
    }
}

function Confirm-File([string]$Path,[int]$Limit) {
    $f=[IO.FileInfo]::new($Path)
    if (-not $f.Exists -or $f.Length -lt 1 -or $f.Length -gt $Limit -or
        ($f.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid file' }
}

function Read-Record([string]$Path) {
    Confirm-File $Path 4MB
    $text=$utf8.GetString([IO.File]::ReadAllBytes($Path)).TrimStart([char]0xfeff).Trim()
    if (-not $text.StartsWith('{') -or -not $text.EndsWith('}')) { throw 'Expected an object' }
    $result=ConvertFrom-Json -InputObject $text
    if ($result -isnot [pscustomobject]) { throw 'Expected a record' }
    return $result
}

function Confirm-NativeExit($Build,[string]$Label) {
    $v=$Build.exits.PSObject.Properties[$Label]
    if ($null -eq $v -or $v.Name -cne $Label -or
        ($v.Value -isnot [int] -and $v.Value -isnot [long]) -or $v.Value -ne 0) { throw 'Missing success exit' }
}

function Confirm-BusinessBuild {
    Confirm-Directory $stageDir
    $feed=Join-Path $work 'feed'
    Confirm-Directory $feed
    $plan=Read-Record (Join-Path $work 'plan.json')
    $build=Read-Record (Join-Path $work 'studio.json')
    $project=Read-Record (Join-Path $stageDir 'project.json')
    $after=Get-BusinessProfile $project
    Confirm-File (Join-Path $stageDir 'McpVerify.xaml') 4MB
    if ($plan.mode -cne 'Build' -or $plan.planHash -isnot [string] -or $plan.planHash -cnotmatch '\A[0-9a-f]{64}\z' -or
        $plan.name -isnot [string] -or $plan.name -cnotmatch '\A[A-Za-z0-9_.-]{1,100}\z' -or
        $build.planHash -cne $plan.planHash -or $build.code -cne 'STUDIO_BUILD_OK' -or
        $build.stage -cne 'done' -or $build.targetFramework -cne $compatibility.Framework -or
        -not (Test-BusinessVersion $build.version $compatibility) -or
        -not (Test-BusinessVersion $build.cliVersion $compatibility) -or
        $build.package.version -cnotmatch '\A1\.0\.\d+\.\d+\z' -or
        $build.package.sha256 -cne $PackageHash -or $plan.changes -isnot [array]) {
        throw 'Incomplete Studio build'
    }
    Confirm-NativeExit $build 'studio-analyze'
    Confirm-NativeExit $build 'studio-publish'
    if ($plan.changes.Count -gt 0) { Confirm-NativeExit $build 'studio-manage' }
    $entry=@($project.entryPoints | Where-Object { $_.filePath -ieq 'McpVerify.xaml' })
    if ($entry.Count -ne 1 -or $entry[0].filePath -cne 'McpVerify.xaml' -or
        $project.name -cne $plan.name -or $project.main -cne $plan.main -or
        $after.Framework -cne $compatibility.Framework -or
        $after.Release -cne $compatibility.Release) { throw 'Different project' }
    $wanted=@($plan.expected.PSObject.Properties)
    if (@($project.dependencies.PSObject.Properties).Count -ne $wanted.Count) { throw 'Dependency count' }
    foreach ($d in $wanted) {
        $got=$project.dependencies.PSObject.Properties[$d.Name]
        if ($null -eq $got -or $got.Value -cne $d.Value) { throw 'Dependency changed' }
    }
    $name=$plan.name+'.'+$build.package.version+'.nupkg'
    $files=@(Get-ChildItem -LiteralPath $feed -Filter '*.nupkg' -Force -File)
    if ($files.Count -ne 1 -or $files[0].Name -cne $name) { throw 'Unexpected local feed' }
    $pkg=Join-Path $feed $name
    Confirm-File $pkg 512MB
    $script:packageLock=[IO.File]::Open($pkg,'Open','Read','Read')
    if ((Confirm-Package $pkg $build.package.version $plan.name) -cne $PackageHash) { throw 'Changed package' }
    return $pkg
}

try {
    . (Join-Path $PSScriptRoot 'Host.ps1')
    if (-not [IO.Path]::IsPathRooted($JobDir) -or $JobDir.StartsWith('\\') -or
        [IO.Path]::GetFullPath($JobDir) -cne $JobDir -or $JobId -cnotmatch '\A[a-f0-9]{32}\z' -or
        $PackageHash -cnotmatch '\A[0-9A-F]{64}\z') { throw 'Invalid request' }
    $work=$JobDir
    Confirm-Directory $work
    $stageDir=Join-Path $work 'src'
    $summary=Join-Path $work 'robot.json'
    $actual=Join-Path $work 'actual.json'
    if (Test-Path -LiteralPath $summary) { throw 'Already completed' }
    # A reserved directory remains consumed even if the shell dies mid-run.
    $claim=[IO.File]::Open((Join-Path $work 'robot.claim'),'CreateNew','Write','None')
    $canSave=$true
    if ($TimeoutSeconds -lt 1 -or $TimeoutSeconds -gt 7200) { throw 'Invalid time limit' }
    $stage='build'; $status='INVALID_BUILD'
    Confirm-Directory $stageDir
    $compatibility=Get-BusinessProfile (Read-Record (Join-Path $stageDir 'project.json'))
    $stage='environment'; $status='BLOCKED'; $code=2
    $native=Resolve-ProbeTools -BusinessProfile $compatibility
    $robotVersion=$native.Robot
    $stage='lock'; $status='BUSY'; $code=4
    $lock=[IO.File]::Open((Join-Path $temp 'SelectorProbe-verification.lock'),'OpenOrCreate','Write','None')
    $stage='quarantine'; $status='BLOCKED'; $code=2
    if (Test-Path -LiteralPath $pending) { throw 'Confirm prior job is idle' }
    $stage='build'; $status='INVALID_BUILD'; $code=1
    $pkg=Confirm-BusinessBuild
    $stage='before-run'; $status='INVALID_EVIDENCE'
    if (Test-Path -LiteralPath $actual) { throw 'Existing evidence' }
    $stage='robot'; $status='ROBOT_FAILED'
    # Keep the marker on error, interruption, timeout or unverified output.
    # A disconnected CLI does not imply the actual job has stopped.
    $guard=[IO.File]::Open($pending,'CreateNew','Write','None')
    try {
        $bytes=$utf8.GetBytes($work)
        $guard.Write($bytes,0,$bytes.Length)
    } finally { $guard.Dispose() }
    $startedUtc=[DateTime]::UtcNow
    Invoke-ProbeCommand $native.Executor @('execute','--file',$pkg,'--entry','McpVerify.xaml') 'robot-business' $TimeoutSeconds -DiscardOutput
    $returnedUtc=[DateTime]::UtcNow
    $stage='evidence'; $status='INVALID_EVIDENCE'
    Confirm-File $actual 4MB
    $held=[IO.File]::Open($actual,'Open','Read','Read')
    try {
        $stamp=[IO.File]::GetLastWriteTimeUtc($actual)
        if ($stamp -lt $startedUtc -or $stamp -gt $returnedUtc) { throw 'Out-of-window evidence' }
        $result=Read-Record $actual
        $id=$result.PSObject.Properties['jobId']
        if ($null -eq $id -or $id.Name -cne 'jobId' -or $id.Value -isnot [string] -or
            $id.Value -cne $JobId) { throw 'Different run' }
        $actualHash=(Get-FileHash -Algorithm SHA256 -LiteralPath $actual).Hash
    } finally { $held.Dispose() }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $pkg).Hash -cne $PackageHash) { throw 'Package changed' }
    [IO.File]::Delete($pending)
    $stage='done'; $status='OK'; $code=0
} catch {
    if ($timedOut) { $status='TIMEOUT'; $code=3 }
} finally {
    if ($packageLock) { $packageLock.Dispose() }
    if ($lock) { $lock.Dispose() }
    if ($claim) { $claim.Dispose() }
    if ($canSave) {
        $row=[ordered]@{jobId=$JobId;code=$status;stage=$stage;packageHash=$PackageHash;actualHash=$actualHash;robotVersion=$robotVersion
            startedUtc=$(if ($startedUtc) {$startedUtc.ToString('o')});finishedUtc=[DateTime]::UtcNow.ToString('o')}
        $tmp=Join-Path $work ([Guid]::NewGuid().ToString('N')+'.partial')
        try {
            [IO.File]::WriteAllText($tmp,($row|ConvertTo-Json -Compress),$utf8)
            [IO.File]::Move($tmp,$summary)
        } catch { $code=1 }
        finally { [IO.File]::Delete($tmp) }
    }
}
exit $code
