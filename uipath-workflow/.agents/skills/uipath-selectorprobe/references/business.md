# Business workflow operations

The 3.2 server is local to the Windows execution account. See BUSINESS.md and mcp/RECIPES.md in `uipath-workflow/`. Use source control or a copy. The source may be a registered VB process on a supported target from [version and CLI decision rules](compatibility.md) with compatible approved dependencies. Keep the user's project alias throughout the session.

## Open and stage

- Register a clean authorized copy under studio-work/<alias>/ with its own project.json. Use mcp/projects.example.json as the local projects.json format. Preserve every existing registration. Review all direct package IDs and versions. Never enable unreviewed execution, expand robotTargets, expose sensitive source or expose raw results just to bypass a denial.
- Call `project_inspect {}` then `project_compatibility` and `workflow_open {"project":"orders-qa","file":"Main.xaml"}`. The latter returns baseHash for the full revision, file list, static inspection, optionally graph and a source window. Use line and lines for focused reads. File paths are project-relative with forward slashes. Source text requires the operator's shareSource option. If unavailable, work from supplied XAML or already-authorized project files. Use workflow_inspect to examine invoked workflows and types individually. It does not follow dynamic targets.
- When a package is missing, call studio_prepare Plan with the exact approved package IDs, then Analyze or Build with that planHash. Use a successful response's revision and baseHash for subsequent edits. Prefer Analyze before adding new activities, and Build on the finished project. For unresolved compilation errors see the local log files and Studio Output. Do not assume Studio CLI creates designer metadata.

## 2024.10 example

On the bundled `ref-2024` sample run `node mcp/compat.mjs ref-2024 2024.10` and `node mcp/verify.mjs examples/ref-order-2024.json --plan` from the module directory. In MCP, use `workflow_open {"project":"ref-2024","file":"Process.xaml"}` and supply its `baseHash` with the [sample inputs and expected output](../../../../examples/ref-order-2024.json). Require `TEST_PLAN_READY` and `verified=false`. For a live test follow [2024.10 setup](../../../../UIPATH-2024.md). The operator's optional [example policy](../../../../mcp/projects.2024.json) enables only `Process.xaml`. It does not authorize Main, the configuration child or generated files. The Edge profile does not select this project's release.

## Write a private revision

Supply project, baseHash, file and one method to workflow_write. Supply revision for all operations on a previously created copy. Each successful write returns a new revision, baseHash, inspection, path to src/project.json and changes.diff. The registered source remains unchanged.

Read [version and CLI decision rules](compatibility.md) first. Prefer the native activity_schema Plan and Fetch path. Use compose to attach a CLI candidate or to edit an existing property by its unique Designer id. For a new file supply an appropriate same-project workflow as compose.template. Keep scopes and typed arguments intact. If CLI and templates cannot perform the task, document why before using raw methods with fallback set to no_matching_tool. Use autoFix only for recognized missing prefixes or binding case errors. Inspect the diff, imports and callers. Re-open changed files on stale evidence. Never replace an existing State Machine with a generated Sequence.

## Verify a specific workflow

1. Define one synthetic test with independent expected outputs. Require UiPath.System.Activities for the harness. On a registered revision, call workflow_verify with mode Plan using the actual latest revision and baseHash. Omit revision when testing the registered original. Example below.
2. Inspect TEST_PLAN_READY and the temporary fixture/src/McpVerify.xaml. It calls the target once. Expected values stay outside the harness. Build with the same arguments, mode Build and the returned planHash. Check TEST_BUILT, packageHash and buildJob. Use studio_prepare Build separately when verifying the unchanged release package. The instrumented test package includes an extra temporary entry. Never deploy it.
3. With permission to run the reviewed test and a locally enabled target, call workflow_run with project, buildJob and packageHash. The executable XAML may send messages, change applications, run external commands or consume queues. Use an isolated test account, safe test resources and non-production effects. No user-controlled content may be inserted as VB code. A workflow file allowlist does not sandbox its children.
4. Require ACTIVITY_VERIFIED, verified true, robotRun true and every check passed. Inspect the local build job's robot.json and actual.json when appropriate, not arbitrary reported paths. Use the separate job_status ID for the invocation summary. Check if an exception was deliberately expected. TEST_PLAN_READY, STUDIO_BUILD_OK, TEST_BUILT and a zero process exit alone are not runtime acceptance.
5. For ASSERTION_FAILED or ACTIVITY_FAILED compare the failed argument, classification, signature, business rule and logs with the original contract. Repair the responsible activity via workflow_write and repeat Plan and Build. Re-run only an explicitly safe, repeatable test. Do not change expected to match a failure. Stop after two unsuccessful targeted repairs or on unclear side effects. For interrupted jobs, no result, TIMEOUT or INCONCLUSIVE, establish the previous outcome before any new test. Never automatically clear a quarantine or bypass a consumed build.

```json
{"project":"orders-qa","revision":"<current revision>","baseHash":"<current hash>","file":"Logic/NormalizeOrder.xaml","mode":"Plan","inputs":{"in_Text":"  vn-2046  "},"expected":{"out_Text":"VN-2046"}}
```

Bind exact argument names. Supported test values are String, Boolean, Int32, safe Int64, Double and Decimal within JS number precision. Compare money or identifiers exactly through a normalized String. InOut requires input. Use expectedException instead of expected to assert an explicit supported exception. Never use a general exception as evidence of correct rejection. For QueueItem, DataTable, assets, credentials or custom types create an approved adapter workflow that builds its typed fixture locally, invokes the target and exposes scalar outcomes. For no outputs, observe a real postcondition such as a test record count. Do not claim a pass based only on reaching the last line.

Without a registered client, use the JSON-lines client from `uipath-workflow/`. Example `{"name":"workflow_open","arguments":{"project":"ref-demo"}}`. The case runner `node mcp/verify.mjs examples/ref-template-2022.json --plan` demonstrates reuse of a matching workflow and planning. Use --build only on Windows with Studio. --run includes building and one Robot call. It is an active test. Review the entire case file and target first. Do not repeat after a timeout.

Job folders default to %LOCALAPPDATA%\SelectorProbe\mcp-jobs\<jobId>. Keep revisions in the same session. Job history is bounded to the latest 100 jobs. Keep the final clean project copy of a revision, not the harness directory. Copy back to a user's working tree only when requested and after reviewing source changes.
