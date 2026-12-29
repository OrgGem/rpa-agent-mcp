#requires -Version 5.1
# Static checks for the SelectorProbe project only. Never load or execute XAML.
[CmdletBinding()]
param(
    [string] $ProjectDir,
    [ValidateSet('web23','chrome23','web24')][string] $WebProfile='web23'
)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Host.ps1')
$WebProfile=$WebProfile.ToLowerInvariant()
$probe=Get-ProbeWebProfile $WebProfile
if ($probe.Release -ceq '2024.10') {
    $studioVersion='24.10.10.0'
    $automation='[24.10.12]'
    $system='[24.10.7]'
} else {
    $studioVersion='23.10.15.0'
    $automation='[23.10.17]'
    $system='[23.10.6]'
}
if (-not $ProjectDir) { $ProjectDir=Join-Path (Split-Path -Parent $PSScriptRoot) $probe.Folder }
$folder = (Get-Item -LiteralPath $ProjectDir).FullName
$meta = Get-Content -LiteralPath (Join-Path $folder 'project.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($meta.name -cne 'SelectorProbe' -or $meta.main -cne 'SelectorProbe.xaml' -or
    $meta.targetFramework -cne 'Windows' -or $meta.expressionLanguage -cne 'VisualBasic' -or
    ($probe.Release -ceq '2024.10' -and $meta.studioVersion -cne $studioVersion) -or
    ($probe.Release -ceq '2023.10' -and $meta.studioVersion -cnotmatch '^(?:20)?23\.10(?:\.\d+){0,2}$') -or
    $meta.projectVersion -cnotmatch '^\d+\.\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?$' -or
    $meta.runtimeOptions.requiresUserInteraction -isnot [bool] -or -not $meta.runtimeOptions.requiresUserInteraction -or
    $meta.designOptions.outputType -cne 'Process') {
    throw "Expected the interactive Windows VB SelectorProbe process for $WebProfile."
}
if (@($meta.dependencies.PSObject.Properties).Count -ne 2 -or
    $meta.dependencies.'UiPath.UIAutomation.Activities' -cne $automation -or
    $meta.dependencies.'UiPath.System.Activities' -cne $system) {
    throw "Dependency mismatch. Expected exactly UIAutomation $automation and System $system."
}
$entries = @($meta.entryPoints | ForEach-Object { $_.filePath })
if ($entries.Count -ne 2 -or $entries -cnotcontains 'SelectorProbe.xaml' -or $entries -cnotcontains 'RunSuite.xaml') {
    throw 'Expected SelectorProbe.xaml and RunSuite.xaml entry points.'
}
# Public arguments are fixed for this tool. Check the types in both directions.
$signatures = @{
    'RunSuite.xaml' = 'in_SuiteId in_Exercise out_Passed out_ReportPath out_ResultJson'
    'SelectorProbe.xaml' = 'in_Mode in_Exercise in_OrderCode in_RunId in_PageSelector in_RootSelector in_Tag in_Check in_Attribute in_Expected in_SelectedId out_State out_ReportPath out_ResultJson out_Actual out_Expected out_CandidatesJson out_Verified'
    'VerifyResult.xaml' = 'in_Activity in_Expected in_Actual in_MatchCount in_IdentityOk in_OrdersClicks in_ControlClicks in_ExpectedClicks out_Passed out_Reason'
}
function Get-ProbeSignature([string] $Key) {
    $kind = if ($Key.StartsWith('in_')) { 'InArgument' } else { 'OutArgument' }
    $type = if ($Key -cin @('in_Exercise','in_IdentityOk','out_Passed','out_Verified')) { 'Boolean' }
        elseif ($Key -cin @('in_MatchCount','in_OrdersClicks','in_ControlClicks','in_ExpectedClicks')) { 'Int32' }
        else { 'String' }
    return "$kind(x:$type)"
}
$files = @(Get-ChildItem -LiteralPath $folder -Recurse -File -Filter '*.xaml')
if ($files.Count -ne $signatures.Count) { throw 'Expected three XAML workflows.' }
$wf = 'http://schemas.microsoft.com/netfx/2009/xaml/activities'
$ui = 'http://schemas.uipath.com/workflow/activities'
$x = 'http://schemas.microsoft.com/winfx/2006/xaml'
$settings = [System.Xml.XmlReaderSettings]::new()
$settings.DtdProcessing = [System.Xml.DtdProcessing]::Prohibit
$settings.XmlResolver = $null
$settings.MaxCharactersInDocument = 8388608
$allowedUi = 'InvokeWorkflowFile WriteTextFile BrowserScope OpenBrowser Target Click CloseTab FindChildren GetAttribute GetValue RefreshBrowser TypeInto WaitUiElementAppear'.Split(' ')
$callCount = 0
foreach ($file in $files) {
    $name = $file.Name
    if ($file.DirectoryName -ne $folder.TrimEnd([char[]]'\/') -or $signatures.Keys -cnotcontains $name) {
        throw 'Unexpected XAML file or directory.'
    }
    $doc = [System.Xml.XmlDocument]::new()
    $doc.XmlResolver = $null
    $reader = [System.Xml.XmlReader]::Create($file.FullName,$settings)
    try { $doc.Load($reader) } finally { $reader.Dispose() }
    $ns = [System.Xml.XmlNamespaceManager]::new($doc.NameTable)
    $ns.AddNamespace('wf',$wf)
    $ns.AddNamespace('ui',$ui)
    $ns.AddNamespace('x',$x)
    if (-not $doc.SelectSingleNode('/wf:Activity',$ns) -or $doc.DocumentElement.GetAttribute('Class',$x) -cne $file.BaseName) {
        throw "Invalid Activity or x:Class in $name."
    }
    if ($doc.OuterXml -match 'Playwright|WebDriver|Selenium|Chromedriver|Puppeteer|InjectJsScript|InvokeCode|InvokePowerShell|StartProcess|RunScript|Process\.Start\s*\(') {
        throw "Unexpected script, process or browser engine in $name."
    }
    foreach ($node in $doc.SelectNodes('//ui:*',$ns)) {
        if ($allowedUi -cnotcontains $node.LocalName.Split('.')[0]) { throw "Unexpected UiPath activity in $name." }
    }
    $declared = @{}
    foreach ($prop in $doc.SelectNodes('/wf:Activity/x:Members/x:Property',$ns)) {
        $key = $prop.GetAttribute('Name')
        if ($declared.ContainsKey($key) -or $signatures[$name].Split(' ') -cnotcontains $key -or
            $prop.GetAttribute('Type') -cne (Get-ProbeSignature $key)) {
            throw "Unexpected, duplicate or mistyped declaration in $name."
        }
        $declared[$key] = $true
    }
    if ($declared.Count -ne $signatures[$name].Split(' ').Count) { throw "Incomplete declaration in $name." }
    $calls = $doc.SelectNodes('//ui:InvokeWorkflowFile',$ns)
    $expectedCalls = switch ($name) { 'RunSuite.xaml' { 1 } 'SelectorProbe.xaml' { 7 } default { 0 } }
    if ($calls.Count -ne $expectedCalls) { throw "Unexpected number of workflow calls in $name." }
    foreach ($call in $calls) {
        $child = $call.GetAttribute('WorkflowFileName')
        $expectedChild = if ($name -ceq 'RunSuite.xaml') { 'SelectorProbe.xaml' } else { 'VerifyResult.xaml' }
        if ($child -cne $expectedChild -or $call.GetAttribute('ContinueOnError') -notin @('','False')) {
            throw "Unexpected child workflow or ignored failure in $name."
        }
        $keys = if ($child -ceq 'VerifyResult.xaml') { $signatures[$child].Split(' ') } else {
            'in_Mode in_Exercise in_OrderCode in_RunId out_State out_ReportPath out_ResultJson out_Actual out_Expected out_Verified'.Split(' ')
        }
        $seen = @{}
        foreach ($arg in $call.SelectNodes('ui:InvokeWorkflowFile.Arguments/*',$ns)) {
            $key = $arg.GetAttribute('Key',$x)
            $type = $arg.LocalName + '(' + $arg.GetAttribute('TypeArguments',$x) + ')'
            if ($arg.NamespaceURI -cne $wf -or $seen.ContainsKey($key) -or $keys -cnotcontains $key -or
                $type -cne (Get-ProbeSignature $key) -or [string]::IsNullOrWhiteSpace($arg.InnerText)) {
                throw "Unexpected, duplicate, empty or mistyped call argument in $name."
            }
            $seen[$key] = $true
        }
        if ($seen.Count -ne $keys.Count) { throw "Incomplete argument mapping in $name." }
        $callCount++
    }
    $isProbe = $name -ceq 'SelectorProbe.xaml'
    foreach ($kind in @('Click','TypeInto')) {
        $actions = $doc.SelectNodes("//ui:$kind",$ns)
        if ($actions.Count -ne [int]$isProbe) { throw "Unexpected $kind count in $name." }
        foreach ($action in $actions) {
            $guarded = $false
            foreach ($guard in $action.SelectNodes('ancestor::wf:If.Then/parent::wf:If',$ns)) {
                if (($guard.GetAttribute('Condition') -replace '\s','') -ceq '[isLabAndAlsoclickRequestedAndAlsoprobePass=3]') { $guarded = $true }
            }
            $target = $action.SelectSingleNode("ui:$kind.Target/ui:Target",$ns)
            if (-not $guarded -or -not $target -or $target.GetAttribute('Element') -cne '[resolvedNode]') {
                throw "$kind must use the checked node in the gated lab pass."
            }
        }
    }
    if ($isProbe) {
        if (-not $doc.DocumentElement.InnerText.Contains('{"profile","' + $WebProfile + '"}')) { throw 'Unexpected selector evidence profile.' }
        $open = $doc.SelectNodes('//ui:OpenBrowser',$ns)
        $scopes = $doc.SelectNodes('//ui:BrowserScope',$ns)
        if ($open.Count -ne 1 -or $open[0].GetAttribute('Url') -cne '[labUrl]' -or
            $scopes.Count -ne 2 -or $scopes[0].GetAttribute('Selector') -cne '[pageSel]' -or
            $scopes[1].GetAttribute('Browser') -cne '[sessionBrowser]') { throw 'Unexpected browser binding.' }
        foreach ($node in $doc.SelectNodes('//ui:OpenBrowser | //ui:BrowserScope',$ns)) {
            if ($node.GetAttribute('BrowserType') -cne $probe.Browser) { throw 'Browser type does not match the profile.' }
        }
        $guard = '[Not System.Text.RegularExpressions.Regex.IsMatch(pageSel,"(?i)\sapp\s*=\s*([''""])' + [regex]::Escape($probe.App) + '\1")]'
        $checks = $doc.SelectNodes("//wf:If[starts-with(@Condition, '[Not System.Text.RegularExpressions.Regex.IsMatch(pageSel,')]",$ns)
        if ($checks.Count -ne 1 -or $checks[0].GetAttribute('Condition') -cne $guard) {
            throw 'Unexpected browser selector guard.'
        }
        foreach ($kind in @('FindChildren','WaitUiElementAppear','GetAttribute','GetValue')) {
            if (-not $doc.SelectSingleNode("//ui:$kind",$ns)) { throw "Missing $kind in $name." }
        }
        $required = @{
            'isLab' = '[String.IsNullOrWhiteSpace(in_PageSelector)]'
            'clickRequested' = '[in_Exercise AndAlso isLab]'
            'labUrl' = '["http://127.0.0.1:18763/?mode=" & modeKey]'
            'pageSel' = '[If(isLab, "<html app=''' + $probe.App + ''' title=''SelectorProbe Lab - Orders'' url=''" & labUrl & "'' />", If(in_PageSelector,String.Empty).Trim())]'
        }
        foreach ($key in $required.Keys) {
            $values = $doc.SelectNodes("//wf:Assign[wf:Assign.To/wf:OutArgument='[$key]']/wf:Assign.Value/wf:InArgument",$ns)
            if ($values.Count -ne 1 -or $values[0].InnerText.Trim() -cne $required[$key]) { throw "Invalid lab guard assignment for $key." }
        }
    }
}
[pscustomobject]@{ WebProfile=$WebProfile; ProjectVersion=$meta.projectVersion; WorkflowCount=$files.Count; Calls=$callCount; Passed=$true }
