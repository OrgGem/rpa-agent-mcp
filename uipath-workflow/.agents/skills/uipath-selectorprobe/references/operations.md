# SelectorProbe 1.2 operator reference

## Locate the tool

Use the `uipath-workflow/` directory. Keep `tools`, `lab`, `SelectorProbe`, `SelectorProbeChrome23` and `SelectorProbe24` together. Check the `selector-verification/v1` build record separately from `selector-probe/v2` activity evidence. Use matching scripts and reports from the same release. For unrelated projects do not assume the bundled test suite exercises their workflows. For other Studio releases obtain a matching profile before executing.

## Windows commands

Run from `uipath-workflow/`. Default Studio installation paths and PATH are searched. Pass `-StudioDir` when needed. For MCP environment variables and Codex setup, see [the module README](../../../../README.md). Direct PowerShell scripts default to `web23` (Studio 2023.10) independently of MCP. Use `-WebProfile chrome23` for Chrome on 2023.10 and `-WebProfile web24` for [Studio 2024.10](../../../../UIPATH-2024.md). The older verification wrappers use web23. Set `$web` once, then select the command for the requested scope. Full performs local form actions.

```powershell
$web = 'web24'  # 2023.10 uses 'web23' (Edge) or 'chrome23' (Chrome)
.\tools\Invoke-Verification.ps1 -Mode Static -WebProfile $web
.\tools\Invoke-Verification.ps1 -Mode Build -WebProfile $web -StudioDir 'C:\Program Files\UiPath\Studio'
.\tools\Invoke-Verification.ps1 -Mode ReadOnly -WebProfile $web
.\tools\Invoke-Verification.ps1 -Mode Full -WebProfile $web
.\tools\Invoke-Verification.ps1 -Mode Full -WebProfile $web -CliPath 'C:\Tools\UiPathCLI\tools\uipcli.exe'
.\tests\Test-Evidence.ps1 -WebProfile $web
```

`Test-Evidence.ps1` checks synthetic reports only. The optional CliPath must point to UiPath.CLI.Windows 23.10 for web23 and chrome23 or 24.10 for web24. It adds package analyze and uses package pack in place of Studio publish. Studio command-line analysis still runs. CLI pack and analyze alone do not perform Studio Validate Project. All packages and reports are local. `-ResultsDir` changes the output root. `-TimeoutSeconds` applies per process. PowerShell is only the launcher, local fixture server and evidence auditor. All browser automation must run through UiPath.

For direct troubleshooting, the command forms are below. Prefer the wrapper for reproducible tests. Select only a trusted freshly published local package. Use a new 32-character lowercase hexadecimal suite ID. Do not run a Windows project directly via --file project.json or --file Main.xaml.

```powershell
$sid = [guid]::NewGuid().ToString('N')
$start = [datetime]::UtcNow
& $robot execute --file $package --entry RunSuite.xaml --input "{'in_SuiteId':'$sid','in_Exercise':false}"
if ($LASTEXITCODE -ne 0) { throw 'Robot failed' }
.\tools\Assert-Suite.ps1 -SuiteId $sid -StartedUtc $start -WebProfile $web
```

Start the supplied Start-Lab.cmd for direct lab runs. Use the same account and TEMP as Robot. Assert-Suite validates the original TEMP paths and timestamps. Archived files are copies and may not replay at other paths. For action suites set in_Exercise true and pass -Exercise to the auditor. Never edit timestamps, IDs, checks or selector fields to force acceptance.

## Workflow calls

For user-specified Chrome or Edge tabs, invoke SelectorProbe.xaml in Studio or as a workflow with typed arguments. Use actual UI Explorer values from the project and explicit page scope. Avoid putting sensitive strings on a process command line.

- `in_PageSelector` must be an html selector with app `chrome.exe` for chrome23, `msedge.exe` for web23 or web24. Supply `in_RootSelector` as one webctrl and `in_Tag` such as BUTTON. Leave `in_Exercise=False`.
- `in_Check=Identity` verifies re-resolution only. `GetText` compares `in_Expected` with the read text. `GetAttribute` also requires `in_Attribute` from id, name, aaname, role, title or tag. Comparisons trim the outside and are case-sensitive. Empty expectations for extraction return OBSERVED_ONLY.
- On ambiguous matches inspect `out_CandidatesJson` and the full match count. Up to 20 candidates are returned. `in_SelectedId` is a literal DOM ID, never a placeholder, wildcard or selector. Use a new ID from the current page or narrow the root when stale. An ID-less page may require UI Explorer.
- `observations[].nativeSelector` is raw capture. `observations[].selector` is the independently resolved selector relative to BrowserScope. VERIFIED_CURRENT_PAGE only covers the attached page. Review `checks[].reason` for the failing assertion.
- In the lab, the expected result for TEST-104 is “TEST-104 | Đã giao”, TEST-105 “TEST-105 | Đang xử lý”, TEST-404 “TEST-404 | Không có bản ghi”. The negative cases duplicate, missing and wrongroot must stop with AMBIGUOUS, NOT_FOUND and ROOT_NOT_FOUND. They count as successful tests only with zero clicks in both forms and verified false.

## Interpret evidence

Check the expected run directory and `verification.json`, including the matching `webProfile`, source hashes, tool versions, exits, package hash, stages and suite IDs. Where accessible, recompute the package hash and compare the source hash map. Inspect the summary and linked case reports inside the matched run. Reject stale evidence, reused IDs, wrong click counts, mismatched content and hidden errors. Report only the first actionable cause. Never equate static or synthetic checks with live execution.

- STATIC_OK, BUILD_OK and READ_ONLY_OK identify partial scopes. Only FULL_PASS covers both Robot suites. It does not prove a clean new browser profile or a successful third-party deployment.
- BLOCKED indicates a prerequisite is unavailable. FAILED means a check failed. INCONCLUSIVE means a timeout. A client timeout is not proof the service stopped. Check Assistant or authorized job monitoring. Use -ConfirmedIdle only after confirming no prior job remains. Never retry a potentially mutating job blindly.
