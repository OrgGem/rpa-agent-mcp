# UiPath Workflow MCP 3.2 and SelectorProbe

Read [compatibility](compatibility.md) for business project versions. The built-in `probe` alias selects one browser project for the lifetime of the server.

## Start and inspect

Use `uipath-workflow/` containing mcp/server.mjs, tools/, lab/, SelectorProbe/, SelectorProbeChrome23/ and SelectorProbe24/. Node 20.19+ runs the bundled server without package installation. For the current npm `uip` CLI use Node 22+ for both the server and CLI. See MCP.md for local stdio client configuration. The server, PowerShell worker and Robot need the same Windows user and desktop. Keep one MCP session for a sequence of dependent calls. Only an operator configures approved test pages in mcp/scopes.json.

Chrome on Studio 2023.10 uses `SELECTORPROBE_PROFILE=chrome23` and requires `"browser":"Chrome"` on each approved external scope. The local lab is built in. Use `uia_inspect` with scope `lab` and labMode `normal` to exercise Chrome BODY lookup and reading. This does not verify Inject JS. For Edge, before starting the client, choose `SELECTORPROBE_PROFILE=web24` for [Studio 2024.10](../../../../UIPATH-2024.md), or leave it unset for `web23` on 2023.10. For an existing local TOML, compare `node mcp/config.mjs --toml` and ensure `env_vars` forwards `SELECTORPROBE_PROFILE` and `UIPATH_STUDIO_DIR_2024_10`. Restart the client after a change. Verify `project_inspect.required.profile` before web actions. Do not send a profile field in a tool call. Registered business aliases such as `ref-2024` retain their manifest release in every session.

Run these examples individually from the module directory. The first checks the MCP handshake and trusted project. The second calls the PowerShell static contract. The third runs the Full regression suite plus an additional MCP lab scenario with local clicks. Use it only for that requested scope.

```powershell
node mcp/smoke.mjs
node mcp/smoke.mjs --static
node mcp/smoke.mjs --full
```

For specific calls without a registered client, run `node mcp/call.mjs` and send one JSON object per line on standard input, using the key `name` and optional `arguments`. Read each structured reply, keep the same process, and never pipe raw page data to logs. Use only registered aliases and relative XAML paths with forward slashes for workflow_inspect. For inspection, use only the documented input fields. Keep absolute paths, shell commands, raw XML, URLs and credentials out of inspection requests.

## Activity design and package tools

Use `workflow_inspect` for a static inventory of the default probe or a registered project. Example input is `{"project":"probe","file":"RunSuite.xaml"}`. WORKFLOW_OK does not establish that dependencies resolved. For basic activities, new imports and versioned dependencies, read [the activity guide](activities.md). Use `studio_prepare` with mode Plan, then pass the same packages and project with the planHash in Analyze or Build. The approved IDs and versions come from the operator's local configuration. Stop if the tool rejects an unapproved dependency. STUDIO_BUILD_OK applies to the named project copy only. For business workflows use [workflow_verify and workflow_run](business.md) on an approved test project. The tools below apply to the bundled probe.

## Tool sequence

1. `project_inspect {}` reports the required profile, exact match, repair assessment, allowed scopes and current copy. If PROFILE_MISMATCH stop and identify the incompatible profile. For a changed project use `xaml_plan {}`. An ineligible change needs manual review. Do not refresh pins.
2. `project_check {"mode":"Static","autoRepair":false}` diagnoses without fixing. The default autoRepair true performs one bounded correction before the requested check. Alternatively call `xaml_repair {"sourceHash":"<current plan hash>","mode":"Build"}`. The current hash must still match. Only known element, selector, timeout, workflow link, output binding or unique XML closing-token faults in the bundled workflow qualify. No arbitrary patch input. See the job's `repair/repair.diff` and the selected project copy in `repair/SelectorProbe/` or `repair/SelectorProbe24/`. Use the new copy in this session only after the requested check passes. For STALE_FILE read a fresh plan. Never treat REPAIRED_COPY by itself as verification.
3. `project_check {"mode":"Full"}` runs the native suite. Static only validates source. Build analyzes and packages locally. ReadOnly runs seven read-only lab cases. Full includes nine additional lab cases with actions. A user asking only for safe discovery does not need a Full run.
4. `uia_inspect {"scope":"lab","labMode":"normal"}` builds if necessary and returns orderCode, search and result. Other lab modes are swapped, iframe, slow, duplicate, missing and wrongroot. Duplicate, missing and wrongroot must stop before clicking. For an approved, unique open tab use the configured name, e.g. `uia_inspect {"scope":"orders-qa","tag":"BUTTON"}`. Select IDs from this run only.
5. `uia_verify {"candidateId":"<fresh ID>"}` re-resolves using UiPath. Every new probe replaces the candidate set. IDs last 180 seconds at most. Use `uia_invalidate {}` after external navigation, refresh or a tab switch. STALE_TARGET or STALE_SELECTION requires a fresh inspection. If AMBIGUOUS, identify the intended alias or ask the user and re-verify the fresh choice. If no usable ID, narrow the root with UI Explorer. Never use undocumented selectors.
6. For a lab test only, use `activity_run {"candidateId":"<new search ID>","activity":"Lookup","orderCode":"TEST-104"}`. Require SMOKE_OK, verified true and the independent status plus the input and click checks. Lab GetText on result starts a new probe of the initial page. Read the post-click status from Lookup itself. On an attached page use GetText with expected, or `activity_run {"candidateId":"<new verified ID>","activity":"GetAttribute","attribute":"role","expected":"button"}`. Permitted attributes are id, name, aaname, role, title and tag. Omit expected only for an observation. The server can intentionally withhold selector text or values. Do not enable disclosure as a workaround.
7. `job_status {"jobId":"<job ID>"}` returns one of the last 100 session summaries. Windows evidence is under `%LOCALAPPDATA%\SelectorProbe\mcp-jobs\<jobId>`. Use job.json, runs/<runId>/verification.json and the local result.json as applicable. Check `verification.json.webProfile` and the case report `profile` against the selected lab. Reject mismatched tool versions or evidence from the other lab. For a reused build use buildJob. For an active copy use repairJob. Keep raw files local.

## Missing selector or Inject JS binding

- Start with `project_inspect` and the authorized scope. The CLI fallback `node mcp/selector.mjs orders-qa BUTTON --check` tests local registration only. If authorized, `--verify` uses Robot and a fresh ID within one session. A final optional argument must be an exact operator-configured alias. On ambiguity show alternatives or ask. Never choose by position.
- Read `selectorStatus` per candidate. Respect `HIDDEN_BY_SCOPE`. Use `uia_verify` for `VERIFY_FIRST`. For `NEEDS_INDICATION` obtain a Studio indication. `VERIFIED_RELATIVE` returns a selector inside the attached browser. CLI template generation does not capture a live element.
- Check `workflow_inspect.diagnostics` for the Inject JS activity's own binding, and `workflow_verify.targetDiagnostics` before Build. The JS world is independent. For an empty Studio slot, use `workflow_write.compose.targetElement` with the visible UiElement variable name alone, without brackets or other property changes. Review the revision and confirm that Find Element populates it in the same job and document. A missing slot requires a matching Studio template. See [the walkthrough](../../../../INJECT-JS.md).
- If `next=CHECK_UI_TARGET`, inspect the actual failing activity. `robotDiagnostic` is only a sanitized failure hint for a probe. Preserve the failure and reconcile any uncertain Robot job.

## Stop conditions

- BUSY means another worker holds the session. Wait for it to finish. For INCONCLUSIVE, TIMEOUT, ROBOT_FAILED, missing evidence, interrupted communication or quarantine, check the local Robot job before any further action. Never automatically clear the uncertain marker, pass ConfirmedIdle, or resubmit a write.
- BLOCKED with windows_required means the native stage did not run. A successful handshake alone is insufficient. For missing dependencies, invalid profiles or unsafe files, surface that condition.
- ASSERTION_FAILED means investigate the actual activity and expected business outcome. A different value is not evidence that the expected value should be changed. No automatic live action follows a failed assertion.
