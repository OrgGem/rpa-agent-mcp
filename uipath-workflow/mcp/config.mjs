// Print configuration only. Never alter a user's agent settings.
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
const server = fileURLToPath(new URL('./server.mjs', import.meta.url));
const args = [server];
if (!existsSync(server)) throw new Error('Missing bundled MCP server');
if (process.argv[2] === '--toml') {
  console.log('[mcp_servers.uipath_selectorprobe]');
  console.log('command = ' + JSON.stringify(process.execPath));
  console.log('args = ' + JSON.stringify(args));
  // Forward variable names only. The operator supplies values on the machine running Codex.
  const env = [
    'LOCALAPPDATA', 'APPDATA', 'ProgramFiles', 'ProgramW6432', 'TEMP', 'TMP',
    'UIPATH_STUDIO_DIR_2021_10', 'UIPATH_STUDIO_DIR_2022_10', 'UIPATH_STUDIO_DIR_2023_10',
    'UIPATH_STUDIO_DIR_2024_10', 'SELECTORPROBE_PROFILE', 'UIPATH_UIP_PATH', 'SELECTORPROBE_STUDIO_DIR', 'SELECTORPROBE_CLI', 'SELECTORPROBE_PWSH',
  ];
  console.log('env_vars = ' + JSON.stringify(env));
  console.log('startup_timeout_sec = 30');
  console.log('tool_timeout_sec = 3900');
} else {
  console.log(
    JSON.stringify({ mcpServers: { uipath_selectorprobe: { command: process.execPath, args } } }, null, 2),
  );
}
