// Maintainer-only step after reviewing a change to trusted files. Never called by build.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const pins={};
for(const dir of ['tools','lab','mcp/baseline/SelectorProbe','mcp/baseline/SelectorProbe24','mcp/baseline/SelectorProbeChrome23']) {
  for (const name of fs.readdirSync('../'+dir).sort()) {
    if(!/\.(ps1|json|html|xaml)$/.test(name)) continue;
    const file=dir+'/'+name;
    pins[file]=createHash('sha256').update(fs.readFileSync('../'+file)).digest('hex').toUpperCase();
  }
}
fs.writeFileSync('src/pins.ts','// Reviewed distribution files. Do not regenerate on client machines.\nexport const pins = '+JSON.stringify(pins,null,2)+' as const;\n');
