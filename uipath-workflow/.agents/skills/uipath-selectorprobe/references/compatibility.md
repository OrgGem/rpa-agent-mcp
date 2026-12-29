# Select the project version and obtain activity XAML

## Trusted inputs

Use the repository's `uipath-workflow/` module. Read project.json, project_compatibility and workflow_inspect before changing anything. Match the requested Studio line, existing targetFramework, VisualBasic, approved exact dependency pins and the relevant XAML scope. A version string alone cannot justify a migration. The Chrome lab supports 2023.10 (`chrome23`). The Edge lab supports 2023.10 (`web23`) and 2024.10 (`web24`). Treat the lab version and the target business project version independently. Never copy probe XML into a different project as a version reference.

| Line | Targets in MCP | Example Studio | System / UIAutomation / Excel / Testing / Mail in this installer |
|---|---|---|---|
| 2021.10 | Legacy or Windows from .6 | 2021.10.10 | 21.10.6 / 21.10.8 / 2.11.4 / 1.4.6 / 1.12.3 |
| 2022.10 | Legacy or Windows | 2022.10.18 | 22.10.8 / 22.10.11 / 2.16.4 / 22.10.4 / 1.20.3 |
| 2023.10 | Windows | 2023.10.15 | 23.10.6 / 23.10.17 / 2.22.4 / 23.10.1 / 1.21.1 |
| 2024.10 | Windows | 2024.10.10 | 24.10.7 / 24.10.12 / 2.24.4 / 24.10.4 / 1.24.2 |

For [2024.10](../../../../UIPATH-2024.md), select Windows VisualBasic (.NET 8) with matching Studio CLI and Robot 2024.10. The module accepts stable `24.10.x` or `2024.10.x` manifests with an optional fourth numeric component. For the 2024 target, stop on 2024.4, C#, Windows-Legacy, cross-platform or preview builds. Use `UIPATH_STUDIO_DIR_2024_10` if multiple versions are installed. A NuGet package's target group may differ from the project runtime. Require restore and analysis in the chosen Studio installation.

These are reference sets from specific installers. Keep an existing, approved earlier patch. Do not import the entire row. Check the Workflow Foundation, VB and DataTable assemblies for each project's actual target. Legacy usually has mscorlib, Microsoft.VisualBasic and System.Data. Windows commonly has System.Private.CoreLib, Microsoft.VisualBasic.Core and System.Data.Common. Leave mixed BCL aliases in original child files intact when they represent the same type. 2021.10.5 and earlier Windows require a separate .NET 5 environment. Never bypass the version check.

## Decision sequence

1. On a registered copy call project_compatibility with project and optionally release (e.g. 2021.10) and revision. Handle the report's status and diagnostics. REFramework requires inspecting Main, Framework, Tests, error paths and cleanup. Read Range Workbook in InitAllSettings requires Excel. Check System for queues, status and retry, UIAutomation for screenshots and browser scopes, Testing for assertions, Mail only for actual email activities. Warnings about indirect packages require Studio resolution. Never add transitive packages merely because they appear in a report. See REFRAMEWORK-DEPENDENCIES.md in `uipath-workflow/`.
2. For missing or explicitly requested dependencies use studio_prepare Plan then Analyze on a copy via the correct Studio CLI. Open the resulting revision. Keep the latest baseHash for every call. Use project-approved versions. Re-run the audit. Preserve the State Machine. Do not run production transactions.
3. For a new activity, identify its exact CLR type from installed Studio or official discovery. Call activity_schema with project, revision when present, baseHash, className, mode Plan. When configured with the operator's official uip executable, repeat using Fetch and the planHash. This uses a disposable project copy. Windows uses uip rpa activities get-default-xaml. Legacy uses uip rpa-legacy find-activities with an exact search. The newer CLI can use a separate backend. A snippet is a candidate, never proof of compatibility with an older Designer. Do not install, sign in or change operator settings just to force a candidate.
4. For CLI_SNIPPET_READY, use workflow_write.compose with activityJob set to its jobId, and idRef set to the actual destination Sequence's sap2010:WorkflowViewState.IdRef. Supply only supported simple properties and use the same project revision. The tool appends the single activity. For a new file set template to a matching relative workflow in the same project. Use a scoped template when setup, complex properties, anchors or child collections are required. Never guess an unknown property or namespace. Values can be executable code.
5. When the CLI is unavailable or unsuitable, reuse a matching project workflow or an export from Studio Create Test Bench then Save As. For existing activities, compose can directly modify existing XML attributes by idRef. Preserve imports and Designer metadata. For Invoke Code use an existing InvokeCode node with Code and typed bindings and update only Code. Check language, argument directions and code effects. No untrusted data interpolation.
6. Raw recipe, edits or full xaml are last resorts and require fallback set to no_matching_tool. Use only after checking both official tooling and matching templates. Explain the missing capability, work on the smallest safe copy and preserve the original. Never use this flag merely to suppress TOOL_FIRST. Avoid guessing activity schema even in fallback. If the schema remains unclear obtain a matching Studio export.
7. Inspect the diff and resulting XAML, audit the revision again, check imports/arguments and run target Studio Analyze and Build. Test the real postcondition with workflow_verify and workflow_run when authorized. Distinguish candidate, revision, plan, native build, Robot and human Designer acceptance. Report available studio/robot versions, missing runtime steps and evidence.

## Example without raw XAML

For the 2021 workbook child, plan a duplicate in a private revision using the existing test sample. Supply the current hash. Inspect the actual idRef before editing.

```json
{"project":"ref-2021","baseHash":"<baseHash>","file":"Tests/CheckSettings.xaml","compose":{"template":"Framework/InitAllSettings.xaml","idRef":"ReadRange_1","properties":{"SheetName":"Settings","DisplayName":"Read test configuration"}}}
```

Use the new revision and baseHash with workflow_verify Plan and expected outputs out_QueueName = Orders_QA and out_MaxRetries = 1. Alternatively use node mcp/verify.mjs examples/ref-template-2021.json --plan. For 2022 or 2024 use the corresponding alias and year suffix. The file is intentionally outside the default Robot targets. For example, `node mcp/verify.mjs examples/ref-config-2024.json --plan` prepares the unchanged workbook child and `node mcp/verify.mjs examples/ref-batch-2024.json --plan` prepares the complete batch. No registration enables Robot by default.

## Browser context

workflow_inspect.browser is a static inventory of Classic and Modern scopes, nested selector strategy and frame hints. It is not element evidence. Use authorized native UiPath checks with a real page and repeat after navigation. In OrgGem/rpa-agent-mcp, browser_capabilities covers a separate Chrome extension bridge. Check the actual driver, version and live receipt independently. A string match, a tab ID or evidence from another release cannot verify the target activity. Use no Playwright.
