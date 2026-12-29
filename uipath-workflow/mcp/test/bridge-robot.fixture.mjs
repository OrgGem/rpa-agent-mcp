// Synthetic CLI used only inside bridge.mock.mjs's private temporary directory.
import assert from 'node:assert/strict';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {makeReport} from './samples.mjs';

const dir = process.env.TEST_BRIDGE_JOB;
assert.equal(process.cwd(), dir);
const scenario = process.env.TEST_BRIDGE_CASE;
const profile = process.env.SELECTORPROBE_PROFILE;
assert.ok(['web23','web24','chrome23'].includes(profile));
assert.equal(process.env.TEST_BRIDGE_VERSION, profile === 'web24' ? '2024.10.10' : '2023.10.15');
const args = process.argv.slice(2);
assert.deepEqual(args.slice(0, 2), ['execute', '--file']);
assert.ok(existsSync(args[2]));
assert.deepEqual(args.slice(3, 6), ['--entry', 'SelectorProbe.xaml', '--input']);
assert.equal(args.length, 7);
const req = JSON.parse(args[6].replaceAll("'", '"'));
assert.deepEqual(req, JSON.parse(readFileSync(join(dir, 'request.json'), 'utf8')));
assert.equal(existsSync(join(dir, 'fixture.marker')), !req.in_PageSelector);
console.log('SYNTHETIC_PRIVATE_VALUE');
console.error('SYNTHETIC_PRIVATE_VALUE');
if (scenario === 'robotfail') process.exit(19);
if (scenario === 'timeout') await new Promise(resolve => setTimeout(resolve, 10_000));
if (scenario === 'noreport') process.exit(0);

const report = makeReport(req, {web: profile});
const changes = {
  wrongreceipt: {browserSelector: report.browserSelector.replace(/(?:chrome|msedge)\.exe/, profile === 'chrome23' ? 'msedge.exe' : 'chrome.exe')},
  reportprofile: {profile: profile === 'web24' ? 'web23' : 'web24'},
  mismatch: {jobId: 'a'.repeat(32)}, scope: {root: "<webctrl tag='DIV' />"},
  mode: {mode: 'swapped'}, expected: {expected: 'wrong'},
  badtime: {utc: '2022-01-01T01:02:03.0000000Z'}, click: {clickAttempted: true},
  control: {controlClicks: 1},
};
Object.assign(report, changes[scenario]);
const out = join(dir, 'SelectorProbe-' + req.in_RunId + '.json');
const bytes = '\uFEFF' + JSON.stringify(report, null, 4);
writeFileSync(out, bytes);
writeFileSync(join(dir, 'original.json'), bytes);
if (scenario === 'mtime') {
  const {utimesSync} = await import('node:fs');
  utimesSync(out, 0, 0);
}
