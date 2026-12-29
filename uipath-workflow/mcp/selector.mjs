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

async function main() {
  const [scope, tag, mode, alias, extra] = process.argv.slice(2);
  if (!scope || scope === 'lab' || !tag || !['--check', '--verify'].includes(mode) ||
      extra !== undefined || (alias !== undefined && (!alias.trim() || mode !== '--verify'))) {
    console.error('node mcp/selector.mjs <scope> <TAG> --check | --verify [configured-alias]');
    process.exitCode = 2;
    return;
  }
  const child = spawn(process.execPath, [fileURLToPath(new URL('./call.mjs', import.meta.url))],
    { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const stream = lines[Symbol.asyncIterator]();
  child.stdin.on('error', () => lines.close());
  child.on('error', () => lines.close());
  try {
    const result = await probeSelector(async (name, args) => {
      child.stdin.write(JSON.stringify({ name, arguments: args }) + '\n');
      const { value, done } = await stream.next();
      if (done) throw Error();
      return JSON.parse(value);
    }, scope, tag, mode === '--verify', alias);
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
