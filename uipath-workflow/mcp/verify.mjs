// Single-session CLI client for an authorized case. Never retries or edits the original project.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const [file, flag, extra] = process.argv.slice(2);
if (!file || extra || !['--run', '--build', '--plan', undefined].includes(flag)) {
  console.error('node mcp/verify.mjs examples/ref-batch.json [--plan | --build | --run]');
  process.exit(2);
}
let spec;
try {
  if (statSync(file).size > 1048576) throw Error();
  spec = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (
    !spec ||
    !spec.project ||
    !spec.file ||
    Object.keys(spec).some(
      (k) => !['project', 'file', 'inputs', 'expected', 'expectedException', 'changes'].includes(k),
    ) ||
    (spec.changes !== undefined && (!Array.isArray(spec.changes) || spec.changes.length > 20))
  )
    throw Error();
} catch {
  console.error('INVALID_CASE');
  process.exit(2);
}
const p = spawn(process.execPath, [fileURLToPath(new URL('./call.mjs', import.meta.url))], {
  shell: false,
  windowsHide: true,
  stdio: ['pipe', 'pipe', 'inherit'],
});
const lines = createInterface({ input: p.stdout, crlfDelay: Infinity });
const stream = lines[Symbol.asyncIterator]();
p.stdin.on('error', () => lines.close());
p.on('error', () => lines.close());
async function call(name, args, code) {
  p.stdin.write(JSON.stringify({ name, arguments: args }) + '\n');
  const { value, done } = await stream.next();
  if (done) throw Error();
  const r = JSON.parse(value);
  const { jobId, revision, buildJob, stage, verified, robotRun, planHash, packageHash, robotEnabled } = r;
  const checks = r.checks?.map(({ argument, passed, reason }) => ({ argument, passed, reason }));
  console.log(
    JSON.stringify({
      name,
      code: r.code,
      stage,
      next: r.next,
      targetDiagnostics: r.targetDiagnostics,
      jobId,
      revision,
      buildJob,
      verified,
      robotRun,
      robotEnabled,
      planHash,
      packageHash,
      checks,
      fields: r.fields,
    }),
  );
  if (r.code !== code) throw Error();
  return r;
}
try {
  const { project, file: target, inputs, expected, expectedException } = spec;
  const open = await call('workflow_open', { project, lines: 1 }, 'OPENED');
  let baseHash = open.baseHash,
    revision;
  for (const change of spec.changes ?? []) {
    const r = await call('workflow_write', { ...change, project, revision, baseHash }, 'REVISION_CREATED');
    baseHash = r.baseHash;
    revision = r.revision;
  }
  const args = { project, revision, baseHash, file: target, inputs, expected, expectedException };
  const plan = await call('workflow_verify', { ...args, mode: 'Plan' }, 'TEST_PLAN_READY');
  if (flag === '--run' && !plan.robotEnabled) {
    console.error('ROBOT_NOT_ENABLED');
    throw Error();
  }
  if (flag === '--build' || flag === '--run') {
    const b = await call(
      'workflow_verify',
      { ...args, mode: 'Build', planHash: plan.planHash },
      'TEST_BUILT',
    );
    if (flag === '--run') {
      const r = await call(
        'workflow_run',
        { project, buildJob: b.buildJob, packageHash: b.packageHash },
        'ACTIVITY_VERIFIED',
      );
      if (r.verified !== true || r.robotRun !== true) throw Error();
    }
  }
} catch {
  console.error('STOPPED. Check the last job before any retry.');
  process.exitCode = 1;
} finally {
  p.stdin.end();
  lines.close();
}
