# Design REFramework for Studio 2021.10–2024.10

Read [compatibility](compatibility.md) and REFRAMEWORK-DEPENDENCIES.md first. Use `ref-2021`, `ref-2022` or [ref-2024](../../../../studio-work/ref-2024/README.vi.md) for the workbook examples. In historical templates, follow Framework/Process.xaml when invoked. Read REFramework-UiPath-2023.10.md in `uipath-workflow/` for the Vietnamese implementation guide. For a new production project start with Studio's Robotic Enterprise Framework template under the selected Windows/VB profile. If the user supplies a customized template, preserve its states, transition expressions, configuration file and version-specific bindings. Keep ref-demo as a small teaching example. It simulates apps and transaction counters and does not contact Orchestrator.

## First model the transaction

Identify the source, end-of-data signal, stable business key, required inputs, side effect, success evidence, duplicate check, retry owner, limits and final status sink. Ask only for business decisions not already present in the supplied materials. Choose one transaction per unit that can be reconciled independently. A single deterministic action may remain a child Sequence. For a transaction process, keep Main.xaml as the State Machine.

Use workflow_open to examine the initial state, states, final flag, transitions, unresolved or unreachable nodes when authorized. Use workflow_inspect on Main and direct children. Follow actual workflow paths and inspect the root config, often Data/Config.xlsx in older templates. Inspect configuration keys, never extract passwords or asset values. The static graph is advisory and cannot prove that guards are mutually exclusive, exhaustive or live. Inspect transition conditions directly and test paths.

## Four states and invariants

| State | Responsibility and transitions |
|---|---|
| Init | Load settings and constants once when the config is absent. Resolve approved assets on the execution account. Initialize owned apps on every entry. Preserve the transaction cursor, attempt count, and history across technical recovery. Success goes to Get Transaction Data. Fatal errors go to End Process after recording the cause. |
| Get Transaction Data | Handle stop requests before claiming new work. Retrieve one QueueItem or one DataRow. Use Nothing for exhausted data. Keep source failures separate from an empty source. Continue to Process Transaction only with a valid item. |
| Process Transaction | Reset item-level errors. Invoke domain workflows for validation, duplicate lookup, the action and an independently observed outcome. Catch UiPath.Core.BusinessRuleException ahead of System.Exception. Call the existing status workflow once per completed attempt. Success and business rejection advance. On technical errors, recover the session through Init and let the configured retry owner decide what is next. |
| End Process | Close owned resources, flush outputs, record totals and release locks. Preserve the initial failure if cleanup also fails. Follow the template's policy for rethrowing fatal errors after cleanup. Never terminate unrelated user applications. |

Map actual calls to InitAllSettings, InitAllApplications, GetTransactionData, Process, SetTransactionStatus, RetryCurrentTransaction where present, and CloseAllApplications. Some versions keep Process.xaml in the project root. Before changing a child signature update every affected caller and its In, Out or InOut binding. Avoid duplicate status writes to both a child and its caller.

## Source-specific strategy

- Queue mode — use Get Transaction Item and QueueItem.SpecificContent. Let the original SetTransactionStatus workflow update the claimed item. Orchestrator Auto Retry may retry application failures. Do not retry the same item locally as well. Separate a producer from the performer where batching and scale require it. Do not infer that the next item after Init is the failed item.
- DataTable or file — load once, pass DataRow through every matching binding and use the framework's actual index base. A one-based transaction number maps to Rows(number - 1). Retry a technical failure at the same row and retain the counter across Init. When complete, business-rejected or exhausted, persist status and advance once. Reset attempts only on advance. Replace queue-specific status calls with a durable result keyed by business ID.
- Any source — a validation failure such as a missing required order reference is a business rejection if that is the agreed rule. A dropped connection after a submit has an unknown outcome. Reconcile via the destination key or escalate for review before resubmitting. Do not classify every technical failure as safe to replay.

## Test in layers

Use an isolated adapter with synthetic scalar inputs to exercise Process.xaml or a selected unit without claiming live work. Assert outputs or exact expected exception. Test Main separately with an empty source, a happy item, business rejection, transient technical failure, retry exhaustion, init failure, stop request, ambiguous commit and cleanup. Check calls per key and the status store, as well as returned values. Do not count retries as completed transactions.

For ref-demo use examples/ref-batch.json. It contains OK, REJECT, TRANSIENT and FAIL. With one local retry the expected totals are two successes, one business rejection, one final technical failure and two retries. Four items cause six processing attempts. Verify cleanup=True. Also see examples/ref-empty.json, ref-order.json, ref-reject.json and ref-system.json. Use the actual execution stages described in business.md. Never run a live producer, queue consumer or a production write as part of an unapproved test.

For `ref-2024` inspect `Framework/InitAllSettings.xaml` and `Data/Config.xlsx`. Validate the `Settings` sheet with [ref-config-2024.json](../../../../examples/ref-config-2024.json) before [ref-batch-2024.json](../../../../examples/ref-batch-2024.json). The expected queue name is `Orders_QA` and the retry limit is 1. The batch expects `success=2|business=1|system=1|retries=2|cleanup=True`. This sample simulates transactions locally. Its sample Robot policy covers only `Process.xaml`. Verify the other targets separately when authorized.

## Sources

[Studio 2024.10 template](https://docs.uipath.com/studio/standalone/2024.10/user-guide/robotic-enterprise-framework) · [Studio 2023.10 template](https://docs.uipath.com/studio/standalone/2023.10/user-guide/robotic-enterprise-framework) · [UiPath framework example](https://github.com/UiPath/ReFrameWork) · [UiPath transaction guide](https://github.com/UiPath/skills/blob/main/skills/uipath-rpa/references/reframework-guide.md) · [Orchestrator 2023.10 exceptions](https://docs.uipath.com/orchestrator/standalone/2023.10/user-guide/business-exception-vs-application-exception)
