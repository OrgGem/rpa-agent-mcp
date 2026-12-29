// Read-only client. A zero exit code means the report has no blocking static issue.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const [project, release, extra] = process.argv.slice(2);
if (!project || extra) {
  console.error('node mcp/compat.mjs <project> [2021.10|2022.10|2023.10|2024.10]');
  process.exit(2);
}
const r = spawnSync(process.execPath, [fileURLToPath(new URL('./call.mjs', import.meta.url))], {
  shell: false,
  encoding: 'utf8',
  windowsHide: true,
  timeout: 180000,
  maxBuffer: 4194304,
  input: JSON.stringify({ name: 'project_compatibility', arguments: { project, release } }) + '\n',
});
try {
  const report = JSON.parse(r.stdout);
  console.log(JSON.stringify(report, null, 2));
  if (r.status !== 0 || report.code !== 'COMPATIBILITY_REPORT' || report.status === 'BLOCKED')
    process.exitCode = 1;
} catch {
  console.error('REPORT_FAILED');
  process.exitCode = 2;
}
