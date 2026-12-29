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
  console.log('startup_timeout_sec = 30');
  console.log('tool_timeout_sec = 3900');
} else {
  console.log(
    JSON.stringify({ mcpServers: { uipath_selectorprobe: { command: process.execPath, args } } }, null, 2),
  );
}
