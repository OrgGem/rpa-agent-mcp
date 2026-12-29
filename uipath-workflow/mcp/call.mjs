// Minimal JSON-lines client. Each input line gives one MCP tools/call request.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const p = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {
  stdio: ['pipe', 'pipe', 'inherit'],
  shell: false,
  windowsHide: true,
});
const input = createInterface({ input: process.stdin, terminal: false, crlfDelay: Infinity });
const output = createInterface({ input: p.stdout, crlfDelay: Infinity });
const requests = input[Symbol.asyncIterator]();
const messages = output[Symbol.asyncIterator]();
let seq = 0;
p.stdin.on('error', () => output.close());
p.once('error', () => output.close());
function send(msg) {
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
}
async function ask(method, params) {
  const id = ++seq;
  send({ method, params, id });
  for (;;) {
    const next = await messages.next();
    if (next.done) throw Error();
    const r = JSON.parse(next.value);
    if (r.method?.startsWith('notifications/')) continue;
    if (r.id !== id || r.error || !r.result) throw Error();
    return r.result;
  }
}
try {
  const init = await ask('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'selectorprobe-call', version: '3.2.0' },
  });
  if (!init.capabilities.tools) throw Error();
  send({ method: 'notifications/initialized' });
  for await (const line of requests) {
    if (!line.trim()) continue;
    let req;
    try {
      req = JSON.parse(line.replace(/^\uFEFF/, ''));
      if (typeof req.name !== 'string' || Object.keys(req).some((k) => !['name', 'arguments'].includes(k)))
        throw Error();
    } catch {
      console.log('{"code":"INVALID_JSON_REQUEST"}');
      process.exitCode = 2;
      break;
    }
    const reply = await ask('tools/call', req);
    if (!reply.structuredContent) throw Error();
    console.log(JSON.stringify(reply.structuredContent));
    if (reply.isError && !process.stdin.isTTY) {
      process.exitCode = 1;
      break;
    }
  }
} catch {
  console.error('MCP_DISCONNECTED. Check the job before any retry.');
  process.exitCode = 1;
} finally {
  input.close();
  p.stdin.end();
  output.close();
}
