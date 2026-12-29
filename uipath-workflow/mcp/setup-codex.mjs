// Explicit opt-in for a new checkout only. No edits to existing TOML or Robot permissions.
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const settings = join(root, '.codex');
const config = join(settings, 'config.toml');

function setup(args) {
  if (args.length !== 1 || args[0] !== '--install') {
    console.error('Preview: node mcp/config.mjs --toml\nCreate local .codex/config.toml: node mcp/setup-codex.mjs --install');
    return 2;
  }
  const skill = join(root, '.agents', 'skills', 'uipath-selectorprobe', 'SKILL.md');
  if (!lstatSync(skill).isFile()) throw Error('Missing repository skill');
  const toml = execFileSync(process.execPath, [join(root, 'mcp', 'config.mjs'), '--toml'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  mkdirSync(settings, { recursive: true, mode: 0o700 });
  // Reject directory symlinks and Windows junctions.
  if (!lstatSync(settings).isDirectory()) throw Error('Expected a local .codex directory');
  try {
    writeFileSync(config, toml, { flag: 'wx', mode: 0o600 });
    console.log('CONFIG_CREATED', config);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = lstatSync(config);
    if (existing.isFile() && existing.size === Buffer.byteLength(toml) && readFileSync(config, 'utf8') === toml) {
      console.log('CONFIG_UNCHANGED', config);
      return 0;
    }
    console.error('CONFIG_EXISTS: no changes. Review and merge the output of node mcp/config.mjs --toml manually.');
    return 1;
  }
  return 0;
}

try {
  process.exitCode = setup(process.argv.slice(2));
} catch (error) {
  console.error('SETUP_FAILED', error.message);
  process.exitCode = 1;
}
