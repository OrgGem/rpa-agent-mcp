# Basic activities, imports and Studio CLI

Use this for any new UiPath component, including non-UI workflows. Always use [CLI and compatibility rules](compatibility.md) before authoring. The following snippets illustrate 2023.10 Windows/VB. For [2024.10 Windows/VB](../../../../UIPATH-2024.md), check the installed Studio CLI help and request the schema on the target revision. Read ACTIVITIES.md in `uipath-workflow/` for known XAML excerpts, and MCP.md for configuring a project. Preserve an existing project's profile. Do not impose the probe's two pinned versions on another project.

## Select an activity

| Need | Choose and verify |
|---|---|
| Sequence, Assign | Use a Sequence for ordered work. Declare a variable in the smallest containing scope. Match the variable, Assign, To and Value types. VB example for a String variable `clean` is `If(in_Text, String.Empty).Trim()`. Declare the input as String. |
| If, Switch, While | Use a Boolean condition with AndAlso or OrElse. Use the same case and expression type for Switch. Advance a counter and stop at a bound in every loop. Test both branches, empty values and the limit. |
| For Each, Add To Collection | Match item TypeArgument, delegate argument and generic collection item type. Initialize the collection once before iterating. Use `For Each Row in Data Table` for tabular data and guard against DBNull or missing columns. Verify row count and output type. |
| Invoke Workflow File | Use a project-relative child. Inspect its x:Members. Use Import Arguments in Studio and check the name, direction and type of each binding. Supply a writable variable for Out and InOut. Test output with a known input. |
| Try Catch, Throw, Rethrow | Catch specific exception types. Record a sanitized stage. Use Rethrow inside Catch to preserve context. Isolate cleanup in Finally. Never swallow failed assertions with ContinueOnError. |
| Log Message, Write Line, files | Use Log Message with a purpose and level for operational logs. Write Line is useful during development. Use Read Text File and Write Text File with a controlled folder and encoding. Assert existence or content, handle duplicates and missing files. Keep private values out of logs. |
| Data tables, Excel, mail, HTTP | Choose a compatible activity from installed packages. Read Range should produce the expected DataTable columns and row count. Use the enclosing Excel or mail scope required by that exact version. Check response status and shape for HTTP. Inspect package metadata before naming a tag. Do not send messages or change remote systems during a read-only test. |
| UI Automation | Preserve Classic versus Modern scopes. Choose BrowserScope or Use Application/Browser according to the existing activity. Use native UiPath identity and output checks. Verify state before repeating a potentially mutating action. |

## Resolve each layer separately

1. Start with `project_inspect` to discover registered project aliases. Its required profile and repair status describe the probe. Use `workflow_inspect {"project":"orders-qa","file":"Main.xaml"}` for a registered target, or inspect its actual project.json and XAML files locally. Compare compatibility, expressionLanguage, studioVersion, main and entryPoints. Record direct package IDs, exact versions, resolution rules and dependency sources.
2. Determine the component's real package and version from Studio's installed activity list and a valid sample. A UI display name, namespace prefix or assembly name does not uniquely identify the NuGet package. Ordinary WF statements like Assign need no extra activity pack. An Excel activity may require an Excel package in addition to System. Reuse existing dependencies if sufficient.
3. The project-level `dependencies` record tells Studio which packages to resolve. `[23.10.6]` is an exact pin. In `ref-2024` the exact pins are System `[24.10.7]` and Excel `[2.24.4]`. The `web24` probe pairs System `[24.10.7]` with UIAutomation `[24.10.12]`. Treat a bare version or a range according to its existing rule. Preserve unrelated packages, custom feed policy and transitive dependencies. Verify the resolved package under Project > Dependencies. Do not copy a DLL, invent a .nuspec or copy .local caches.
4. XML `xmlns` resolves element and type names. Example `xmlns:ui="http://schemas.uipath.com/workflow/activities"` does not install a NuGet package. Check default WF, x, ui, scg and every prefix used in x:TypeArguments, type expressions or arguments. Use a mapping exported by the same Studio profile.
5. VB expressions use imports such as System.Collections.Generic, System.Linq and System.Data. Check each workflow's TextExpression.NamespacesForImplementation and TextExpression.ReferencesForImplementation or its actual Studio equivalents. Import through Data Manager > Namespaces or Imports. For a package, use Project > dependency > Import Namespaces. A fully qualified name can resolve a naming collision if the assembly is already referenced. Keep actual assembly identities from Studio. Preserve x:Class, x:Members, generated designer data, arguments, project metadata, .objects and resources.
6. If a component's serialized shape is unknown, use Activities > right-click the class > Create Test Bench in a matching development project. Configure the required parent scope, properties, types and inputs. Save As inside the project before closing. Inspect the saved file and its project changes. Pick Branch needs a normal designer workflow. Avoid guessed XML, copied duplicate IdRef values, unrelated package upgrades and cross-profile snippets. For an existing invocation, re-import its arguments when the child signature changes.

## Prefer Studio CLI for package work

Operate on a clean, approved project copy with Studio closed. Check installed version and `manage --help`. The documented mass update feature requires Studio Enterprise and implies package license acceptance. Only install approved packages and versions for which the operator accepts the terms. If unavailable, use Studio Manage Packages and Save. Do not substitute an unverified package manager.

For a registered work project approved by the operator, ask MCP `studio_prepare` for a Plan. Use actual approved package IDs, not the example unless it applies. Review changes. Repeat the same arguments with mode Analyze or Build and the planHash. Build runs analyze and local publish. Inspect the job's src/project.json, affected workflow and studio.json. Use workflow_inspect with the same project and preparedJob equal to the successful jobId in this session to inspect the staged workflow. Use revision and baseHash returned from Analyze or Build on subsequent operations. Only register a fresh trusted copy after external Studio edits outside MCP. A successful plan is offline and changes nothing.

```json
{"project":"orders-qa","packages":["UiPath.System.Activities"],"mode":"Plan"}
```

For an approved manual Studio CLI operation, set $studioDir, $projectCopy, $packageId and $exactVersion from real evidence. Use a fresh empty local $feed. Omit manage when no update is needed. Do not run all steps blindly. Pause after dependency resolution to configure the component in Studio, save, validate and close it before analysis.

```powershell
$cli = Join-Path $studioDir 'UiPath.Studio.CommandLine.exe'
$manifest = Join-Path $projectCopy 'project.json'
& $cli --version
& $cli manage --help
& $cli manage --project-path $manifest --add-ref "${packageId}|${exactVersion}|strict"
if ($LASTEXITCODE -ne 0) { throw 'Manage failed' }
(Get-Content -Raw -Encoding UTF8 -LiteralPath $manifest | ConvertFrom-Json).dependencies
```

When the project is saved, use the relevant file and the full project. Inspect analyzer JSON for errors. Stop on a failed check.

```powershell
& $cli analyze-file -p $workflowPath
if ($LASTEXITCODE -ne 0) { throw 'File analysis failed' }
& $cli analyze -p $manifest
if ($LASTEXITCODE -ne 0) { throw 'Project analysis failed' }
& $cli publish --project-path $manifest --target Custom --feed $feed
if ($LASTEXITCODE -ne 0) { throw 'Local publish failed' }
```

Studio CLI manage edits references. It does not guarantee a successful feed restore, insert arbitrary activities, generate Designer metadata or import expression namespaces. Do not invent verbs such as add-activity, import-namespace or restore. The separate CI/CD uipcli is not required here. Use Studio Validate File (F8) or Validate Project (Shift+F8) to check variables, arguments, expressions and imports. Verify package identity and version. Run an authorized test of the specific workflow with independent assertions before claiming runtime success. Probe Full does not validate other projects.

## Troubleshooting

- Activity type missing or cannot create unknown type — check package resolution, profile, version, XML prefix and parent scope before editing XML.
- BC30002 or BC30451 — check spelling, scope, missing assembly, VB namespace and package availability. BC30561 calls for disambiguation. A type mismatch requires checking In, Out and TypeArgument.
- Broken dependency — inspect feed and exact version. Repair Dependencies may change a version. Review the diff before accepting. Never weaken a strict pin to make an error disappear.
- Missing resource or validation failure — check project-relative paths, entry points, designer-generated files and child signatures. Return the first actionable diagnostic. Do not present an offline inventory or CLI analysis alone as a clean Designer or Robot run.

## Official Studio references

For 2024.10 see [Manage packages by CLI](https://docs.uipath.com/studio/standalone/2024.10/user-guide/mass-update-command-line-parameters) and [2024.10.10 installer versions](https://docs.uipath.com/studio/standalone/2024.10/release-notes/2024-10-10).

### Studio 2023.10

[Manage packages by CLI](https://docs.uipath.com/studio/standalone/2023.10/user-guide/mass-update-command-line-parameters) · [Dependencies](https://docs.uipath.com/studio/standalone/2023.10/user-guide/managing-dependencies) · [Imports](https://docs.uipath.com/studio/standalone/2023.10/user-guide/managing-namespaces) · [Test Bench](https://docs.uipath.com/studio/standalone/2023.10/user-guide/test-activities) · [Analyze and validate](https://docs.uipath.com/studio/standalone/2023.10/user-guide/about-workflow-analyzer) · [Local publish](https://docs.uipath.com/studio/standalone/2023.10/user-guide/about-publishing-automation-projects)
