import { build } from 'esbuild';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const result = await build({
  entryPoints: ['dist/server.js'],
  outfile: 'server.mjs',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  legalComments: 'inline',
  metafile: true,
  minify: true,
  banner: {
    js: '// SelectorProbe MCP 3.2.1. See THIRD_PARTY_NOTICES.txt and src/.\nimport {createRequire as makeRequire} from "node:module"; const require=makeRequire(import.meta.url);',
  },
});
const dirs = new Set();
for (const path of Object.keys(result.metafile.inputs)) {
  const match = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (match) dirs.add(match[1]);
}
let notices = 'Third-party code included in server.mjs\n';
for (const dir of [...dirs].sort()) {
  const meta = JSON.parse(readFileSync(dir + '/package.json', 'utf8'));
  notices += '\n--------------------\n' + meta.name + ' ' + meta.version + ' (' + meta.license + ')\n';
  const licenses = readdirSync(dir).filter((s) => /^(licen[sc]e|notice|copying)(\..*)?$/i.test(s));
  if (!licenses.length) throw Error('Missing license text for ' + meta.name);
  for (const f of licenses) notices += readFileSync(dir + '/' + f, 'utf8') + '\n';
}
writeFileSync('THIRD_PARTY_NOTICES.txt', notices);
