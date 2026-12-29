function Confirm-ProbeLab {
    # No proxy, redirect, credentials or write. Compare the body to this exact lab copy.
    $request = [System.Net.WebRequest]::Create('http://127.0.0.1:18763/?mode=normal')
    $request.Proxy = $null
    $request.Timeout = 1800
    $request.ReadWriteTimeout = 4000
    $request.AllowAutoRedirect = $false
    $request.KeepAlive = $false
    $lab = [System.IO.File]::ReadAllBytes((Join-Path $base 'lab/index.html'))
    try {
        $response = $request.GetResponse()
        try {
            if ([int]$response.StatusCode -ne 200 -or $response.ContentLength -ne $lab.Length) {
                throw 'Unexpected HTTP status or content length.'
            }
            $stream = $response.GetResponseStream()
            $bytes = [byte[]]::new($lab.Length)
            $offset = 0
            while ($offset -lt $lab.Length) {
                $count = $stream.Read($bytes, $offset, $lab.Length - $offset)
                if ($count -eq 0) { throw 'Truncated response.' }
                $offset += $count
            }
            if ([Convert]::ToBase64String($bytes) -cne [Convert]::ToBase64String($lab)) {
                throw 'The server returned a different lab file.'
            }
        } finally {
            $response.Close()
        }
    } catch {
        throw "Start this copy of Start-Lab.cmd on 127.0.0.1:18763, then retry. $($_.Exception.Message)"
    }
    Write-Host '[OK] Loopback server returned this exact lab/index.html.'
}

function Get-ProbeStudioFolders {
    if (-not [string]::IsNullOrWhiteSpace($StudioDir)) {
        # An explicit directory is authoritative. Never fall back silently.
        $dir = Get-Item -LiteralPath $StudioDir
        if (-not $dir.PSIsContainer) { throw '-StudioDir must point to a directory.' }
        $dir.FullName
        return
    }
    foreach ($app in @('UiPath.Studio.exe', 'UiRobot.exe')) {
        foreach ($cmd in @(Get-Command -Name $app -CommandType Application -All -ErrorAction SilentlyContinue)) {
            Split-Path -Parent $cmd.Path
        }
    }
    foreach ($root in @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) {
        if ($root) { Join-Path $root 'UiPath/Studio' }
    }
    if ($env:LOCALAPPDATA) {
        Join-Path $env:LOCALAPPDATA 'Programs/UiPath/Studio'
        $userRoot = Join-Path $env:LOCALAPPDATA 'UiPath'
        if (Test-Path -LiteralPath $userRoot -PathType Container) {
            Get-ChildItem -LiteralPath $userRoot -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
                ForEach-Object { $_.FullName }
        }
    }
}

# One explicit browser and source directory per probe. Never infer a browser
# from user input, a report, the installed toolchain or an open tab.
function Get-ProbeWebProfile([string]$Name) {
    switch -CaseSensitive ($Name) {
        'web23'    { return @{Folder='SelectorProbe'; Browser='Edge'; App='msedge.exe'; Release='2023.10'} }
        'chrome23' { return @{Folder='SelectorProbeChrome23'; Browser='Chrome'; App='chrome.exe'; Release='2023.10'} }
        'web24'    { return @{Folder='SelectorProbe24'; Browser='Edge'; App='msedge.exe'; Release='2024.10'} }
        default    { throw 'Unsupported probe profile.' }
    }
}

# Business project compatibility comes from the staged manifest, never from the
# tool found first on PATH. Probe-only calls keep their 2023.10 defaults.
function Test-BusinessVersion([string]$Version,[hashtable]$Compatibility) {
    if ($Version -cnotmatch '\A(202[1234]\.10)\.([0-9]{1,9})(?:\.[0-9]+)?\z') { return $false }
    return ($Matches[1] -ceq $Compatibility.Release -and [int]$Matches[2] -ge $Compatibility.MinPatch)
}

function Get-BusinessProfile($Meta) {
    if ($Meta.expressionLanguage -cne 'VisualBasic' -or
        $Meta.targetFramework -cnotin @('Legacy','Windows') -or
        $Meta.studioVersion -isnot [string] -or
        $Meta.studioVersion -cnotmatch '\A(?:20)?(2[1234]\.10\.[0-9]{1,9}(?:\.[0-9]+)?)\z') {
        throw 'Unsupported project profile'
    }
    $version='20'+$Matches[1]
    $line=$version.Substring(0,7)
    # The 2024.10 Windows worker targets .NET 8. Legacy and Portable are
    # outside this profile, even when Studio can open the source project.
    if ($line -cin @('2023.10','2024.10') -and $Meta.targetFramework -cne 'Windows') {
        throw "$line profile requires Windows"
    }
    # 2021.10.6 moved Windows from .NET 5 to .NET 6. Never mix these.
    $min=if ($line -ceq '2021.10' -and $Meta.targetFramework -ceq 'Windows') { 6 } else { 0 }
    $preferred=($version.Split('.')[0..2] -join '.')
    $compatibility=@{Release=$line; Framework=$Meta.targetFramework; MinPatch=$min; Preferred=$preferred}
    if (-not (Test-BusinessVersion $version $compatibility)) { throw 'Unsupported project runtime' }
    return $compatibility
}

# Studio can report a two-digit year in product metadata and four
# components in file metadata. Compare normalized release.patch only.
function ConvertTo-ProbeToolVersion([string]$ProductVersion, [string]$FileVersion) {
    foreach ($value in @($ProductVersion, $FileVersion)) {
        if ($value -cmatch '\A\s*(?:20)?([0-9]{2})\.([0-9]+)\.([0-9]{1,9})(?:\.[0-9]+)?(?:\+\S+)?\s*\z') {
            return "20$($Matches[1]).$($Matches[2]).$($Matches[3])"
        }
        # Do not turn a prerelease product into a stable tool by stripping
        # its suffix or falling back to its numeric file version.
        if ($value -cmatch '\A\s*[0-9]{2,4}\.[0-9]+\.[0-9]+') { return 'invalid' }
    }
    return 'unknown'
}

function Get-ProbeVersion([string] $FileName) {
    $info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($FileName)
    return ConvertTo-ProbeToolVersion $info.ProductVersion $info.FileVersion
}

function Resolve-ProbeTools {
    param([hashtable]$BusinessProfile)
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
        throw 'Windows is required for a Windows/VB project, Studio CLI and UiRobot.exe.'
    }
    if ($Mode -in @('Full','ReadOnly')) {
        $session = [Diagnostics.Process]::GetCurrentProcess().SessionId
        if (-not [Environment]::UserInteractive -or $session -eq 0 -or
            (Get-Process -Name LogonUI -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $session })) {
            throw 'Use an unlocked Windows desktop with the UiPath extension for the selected browser.'
        }
    }
    Find-ProbeToolchain @PSBoundParameters
}

# Version matching only. Resolve-ProbeTools is the worker entry point and
# always enforces the Windows and interactive desktop checks before discovery.
function Find-ProbeToolchain {
    param([hashtable]$BusinessProfile)
    $candidate = $null
    $business=$PSBoundParameters.ContainsKey('BusinessProfile')
    if ($business) { $required=$PSBoundParameters['BusinessProfile'] }
    else { $required=@{Release='2023.10'; MinPatch=0; Preferred='2023.10.15'} }
    $best=-1
    foreach ($dir in @(Get-ProbeStudioFolders | Select-Object -Unique)) {
        $studio = Join-Path $dir 'UiPath.Studio.exe'
        $command = Join-Path $dir 'UiPath.Studio.CommandLine.exe'
        $robot = Join-Path $dir 'UiRobot.exe'
        if (-not (Test-Path -LiteralPath $studio -PathType Leaf) -or
            -not (Test-Path -LiteralPath $command -PathType Leaf)) { continue }
        $sv = Get-ProbeVersion $studio
        $cv = Get-ProbeVersion $command
        $rv = if (Test-Path -LiteralPath $robot -PathType Leaf) { Get-ProbeVersion $robot } else { 'missing' }
        if (-not (Test-BusinessVersion $sv $required)) { continue }
        if (($business -or $cv -ne 'unknown') -and -not (Test-BusinessVersion $cv $required)) { continue }
        if ($Mode -ne 'Build' -and -not (Test-BusinessVersion $rv $required)) { continue }
        $item = [ordered]@{Studio=$sv; StudioCli=$cv; Robot=$rv; Analyzer=$command; Executor=$robot; Cli=''; CliVersion=''}
        # An explicit StudioDir always yields a single candidate. Otherwise
        # prefer the requested Studio patch, using Robot and CLI as tie-breakers.
        $score=0
        if ($sv -ceq $required.Preferred) { $score+=4 }
        if ($rv -ceq $required.Preferred) { $score+=2 }
        if ($cv -ceq $required.Preferred) { $score+=1 }
        if ($score -gt $best) { $candidate=$item; $best=$score }
        if ($score -eq 7) { break }
    }
    if (-not $candidate) { throw "Studio $($required.Release) with Studio.CommandLine and matching Robot required. Set -StudioDir to the installation directory." }
    if ($CliPath) {
        $tool=Get-Item -LiteralPath $CliPath -ErrorAction Stop
        if ($tool.PSIsContainer -or $tool.Name -ine 'uipcli.exe') {
            throw "Supply tools\uipcli.exe from UiPath.CLI.Windows for $($required.Release)."
        }
        $v=Get-ProbeVersion $tool.FullName
        if (-not (Test-BusinessVersion $v $required)) {
            throw "UiPath.CLI.Windows version is $v. Expected $($required.Release)."
        }
        $candidate.Cli=$tool.FullName
        $candidate.CliVersion=$v
    }
    return $candidate
}

function Start-ProbeFixture {
    $test = [Net.Sockets.TcpClient]::new()
    try { $test.Connect('127.0.0.1',18763); $exists=$true } catch { $exists=$false } finally { $test.Dispose() }
    if ($exists) { Confirm-ProbeLab; return }
    $shell=(Get-Process -Id $PID).Path
    $scriptPath=Join-Path $PSScriptRoot 'Start-Lab.ps1'
    $params = @{FilePath=$shell;ArgumentList=('-NoLogo -NoProfile -File "' + $scriptPath + '"');PassThru=$true
        RedirectStandardOutput=(Join-Path $work 'lab.out.log'); RedirectStandardError=(Join-Path $work 'lab.err.log')}
    if ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT) { $params.WindowStyle='Hidden' }
    $script:labProcess=Start-Process @params
    for($i=0;$i -lt 40;$i++) {
        Start-Sleep -Milliseconds 250
        if ($script:labProcess.HasExited) { throw 'Could not start the local fixture. See lab.err.log.' }
        try { Confirm-ProbeLab; return } catch { if ($i -eq 39) { throw } }
    }
}

function Invoke-ProbeCommand {
    param([string]$Program,[string[]]$Arguments,[string]$Label,[int]$Seconds,[switch]$DiscardOutput)
    $settings=[Diagnostics.ProcessStartInfo]::new()
    $settings.FileName=$Program
    $settings.WorkingDirectory=$stageDir
    $settings.UseShellExecute=$false
    $settings.RedirectStandardOutput=$true
    $settings.RedirectStandardError=$true
    $settings.CreateNoWindow=$true
    # No shell. Arguments here contain no double quotes or trailing path separators.
    $settings.Arguments=(@(foreach($part in $Arguments) {
        if ($part.Contains('"') -or $part.EndsWith('\') -or $part -match '[\r\n]') { throw 'Invalid command argument.' }
        '"' + $part + '"'
    }) -join ' ')
    $proc=[Diagnostics.Process]::new()
    $proc.StartInfo=$settings
    $prefix=Join-Path $work $Label
    try {
        if (-not $proc.Start()) { throw "Failed to launch $Label." }
        # UiRobot can print activity output arguments containing page data.
        if ($DiscardOutput) {
            $output=$proc.StandardOutput.BaseStream.CopyToAsync([IO.Stream]::Null)
            $errors=$proc.StandardError.BaseStream.CopyToAsync([IO.Stream]::Null)
        } else {
            $output=$proc.StandardOutput.ReadToEndAsync()
            $errors=$proc.StandardError.ReadToEndAsync()
        }
        if (-not $proc.WaitForExit($Seconds*1000)) {
            try { $proc.Kill() } catch {}
            $script:timedOut=$true
            if ($Label -like 'robot-*') {
                $script:uncertain=$true
                [IO.File]::WriteAllText($pending, $work)
            }
            throw "Timeout in $Label. Check that the process/job has ended before any new run."
        }
        if (-not $output.Wait(10000) -or -not $errors.Wait(10000)) { throw "Incomplete process logs for $Label." }
        if ($DiscardOutput) {
            if ($proc.ExitCode -ne 0) { throw "Robot returned an error." }
            return
        }
        [IO.File]::WriteAllText("$prefix.out.log", $output.Result)
        [IO.File]::WriteAllText("$prefix.err.log", $errors.Result)
        $record.exits[$Label]=$proc.ExitCode
        if ($proc.ExitCode -ne 0) { throw "$Label exited $($proc.ExitCode). See $Label.err.log and $Label.out.log in the run directory." }
        return $output.Result
    } finally { $proc.Dispose() }
}

function Confirm-AnalyzerJson([string]$Raw) {
    if ([string]::IsNullOrWhiteSpace($Raw)) { throw 'Missing analyzer output. Cannot verify the analysis.' }
    $raw=$raw.Trim().TrimStart([char]0xfeff)
    if (-not ($raw.StartsWith('{') -or $raw.StartsWith('['))) { throw 'Unexpected analyzer output. Inspect the raw log.' }
    $analysis=ConvertFrom-Json -InputObject $raw -ErrorAction Stop
    if ($raw -match '(?i)"(?:ErrorSeverity|Severity)"\s*:\s*"Error"') { throw 'Analyzer reported Error severity.' }
    return ([regex]::Matches($raw,'(?i)"(?:ErrorSeverity|Severity)"\s*:\s*"Warning"')).Count
}

function Confirm-Package([string]$PackageFile,[string]$Version,[string]$PackageName='SelectorProbe') {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip=[IO.Compression.ZipFile]::OpenRead($PackageFile)
    try {
        $manifests=@($zip.Entries | Where-Object { $_.FullName -match '^[^/\\]+\.nuspec$' })
        if ($manifests.Count -ne 1 -or $manifests[0].Length -gt 2097152) { throw 'Package manifest missing or malformed.' }
        $settings=[Xml.XmlReaderSettings]::new()
        $settings.DtdProcessing=[Xml.DtdProcessing]::Prohibit
        $settings.XmlResolver=$null
        $reader=[Xml.XmlReader]::Create($manifests[0].Open(),$settings)
        try { $doc=[Xml.XmlDocument]::new(); $doc.XmlResolver=$null; $doc.Load($reader) } finally { $reader.Dispose() }
        $meta=$doc.SelectSingleNode("/*[local-name()='package']/*[local-name()='metadata']")
        if ($meta.id -cne $PackageName -or $meta.version -cne $Version) { throw 'Package ID/version does not match this build.' }
        if (-not ($zip.Entries | Where-Object { $_.FullName -match '^lib[/\\].+\.(dll|xaml)$' -and $_.Length -gt 0 })) { throw 'Missing compiled workflow payload.' }
    } finally { $zip.Dispose() }
    return (Get-FileHash -Algorithm SHA256 -LiteralPath $PackageFile).Hash
}
