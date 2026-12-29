// One MCP session. No browser driver, arbitrary selectors, page scripts or retries.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export async function probeSelector(call, scope, tag, verify, alias) {
  const project = await call('project_inspect', {});
  if (project.code !== 'PROFILE_OK' || !project.exact)
    return { code: project.code === 'PROFILE_OK' ? 'PROFILE_MISMATCH' : project.code, stage: 'profile' };
  const entry = project.scopes.find(s => s.readOnly && s.name === scope);
  const info = { webProfile: project.required.profile, windows: project.windows, shareSelectors: entry?.shareSelectors };
  if (!entry || !entry.tags.includes(tag)) return { ...info, code: 'SCOPE_DENIED', stage: 'scope' };
  if (!verify) return { ...info, code: 'SCOPE_OK', robotRun: false };
  if (!project.windows) return { ...info, code: 'BLOCKED', stage: 'windows_required' };
  // The child exits after this invocation. Its one-use tokens must never leave this session.
  const summary = r => ({
    ...info, code: r.code, stage: r.stage, jobId: r.jobId, next: r.next, matchCount: r.matchCount,
    robotDiagnostic: r.robotDiagnostic, verified: false,
    candidates: r.candidates?.map(({ alias, usable, selectorStatus }) => ({ alias, usable, selectorStatus })),
  });
  const first = await call('uia_inspect', { scope, tag });
  if (!['VERIFIED_CURRENT_PAGE', 'AMBIGUOUS'].includes(first.code)) return summary(first);
  if (first.code === 'AMBIGUOUS' && !alias) return summary(first);
  // Never select by list position, browser-provided labels, or a possibly truncated shortlist.
  const choices = first.candidates.filter(c => !alias || c.alias === alias);
  if (first.matchCount !== first.candidates.length || choices.length !== 1 ||
      !choices[0].usable || !choices[0].candidateId) {
    return { ...summary(first), code: 'NO_UNIQUE_CANDIDATE', next: 'NARROW_SCOPE' };
  }
  const final = await call('uia_verify', { candidateId: choices[0].candidateId });
  const detail = { ...summary(final), inspectJob: first.jobId };
  if (final.code !== 'VERIFIED_CURRENT_PAGE') return detail;
  const c = final.candidates?.[0];
  if (!final.verified || final.matchCount !== 1 || final.candidates?.length !== 1 ||
      !c?.verified || (alias && c.alias !== alias) || final.scope !== scope || final.webProfile !== info.webProfile)
    return { ...detail, code: 'STALE_TARGET' };
  const selector = entry.shareSelectors && c.selectorStatus === 'VERIFIED_RELATIVE' ? c.selector : undefined;
  return { ...detail, verified: true, selectorStatus: c.selectorStatus, selector };
}

// One read-only execution against the pinned loopback lab. No arbitrary URL or JavaScript.
export async function probeChromeBody(call) {
  const info = { webProfile: 'chrome23', injectJsTested: false, verified: false };
  const p = await call('project_inspect', {});
  if (p.code !== 'PROFILE_OK' || !p.exact || p.required?.profile !== info.webProfile)
    return { ...info, code: p.code === 'PROFILE_OK' ? 'PROFILE_MISMATCH' : p.code, stage: 'profile' };
  if (!p.windows) return { ...info, code: 'BLOCKED', stage: 'windows_required' };
  const r = await call('uia_inspect', { scope: 'lab', labMode: 'normal' });
  const status = { ...info, code: r.code, stage: r.stage, jobId: r.jobId, robotDiagnostic: r.robotDiagnostic, next: r.next };
  if (r.code !== 'VERIFIED') return status;
  if (r.webProfile !== info.webProfile || r.source !== 'UiPath' || r.scope !== 'lab' || r.labMode !== 'normal' ||
      r.readOnly !== true || r.verified !== true || r.matchCount !== 1 || r.check !== 'GetText' ||
      r.expected !== 'Sẵn sàng' || r.actual !== r.expected || !/^[a-f0-9]{32}$/.test(r.jobId) ||
      r.checks?.length !== 3 || !r.checks.every(c => c.activity === 'GetText' && c.passed === true && c.reason === 'PASS'))
    return { ...status, code: 'INVALID_EVIDENCE', stage: 'chrome_lab' };
  return { ...status, code: 'BODY_VERIFIED', verified: true };
}

async function main() {
  const [scope, tag, mode, alias, extra] = process.argv.slice(2);
  const body = scope === '--chrome23-body' && tag === undefined;
  if (!body && (!scope || scope.startsWith('--') || scope === 'lab' || !tag || !['--check', '--verify'].includes(mode) ||
      extra !== undefined || (alias !== undefined && (!alias.trim() || mode !== '--verify')))) {
    console.error('node mcp/selector.mjs --chrome23-body');
    console.error('node mcp/selector.mjs <scope> <TAG> --check | --verify [configured-alias]');
    process.exitCode = 2;
    return;
  }
  const child = spawn(process.execPath, [fileURLToPath(new URL('./call.mjs', import.meta.url))],
    { env: body ? { ...process.env, SELECTORPROBE_PROFILE: 'chrome23' } : process.env,
      shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const stream = lines[Symbol.asyncIterator]();
  child.stdin.on('error', () => lines.close());
  child.on('error', () => lines.close());
  try {
    const call = async (name, args) => {
      child.stdin.write(JSON.stringify({ name, arguments: args }) + '\n');
      const { value, done } = await stream.next();
      if (done) throw Error();
      return JSON.parse(value);
    };
    const result = body ? await probeChromeBody(call) : await probeSelector(call, scope, tag, mode === '--verify', alias);
    console.log(JSON.stringify(result));
    if (result.code !== 'SCOPE_OK' && !result.verified) process.exitCode = 1;
  } catch {
    console.error('MCP_DISCONNECTED. Check the previous Robot job before retrying.');
    process.exitCode = 1;
  } finally {
    child.stdin.end();
    lines.close();
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
