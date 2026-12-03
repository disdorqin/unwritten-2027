import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {spawn, execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {productionTurnProfile} from './verify-engine-perf-production-turn.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(process.argv[2] ?? '');
assert.ok(process.argv[2], 'Usage: node --import tsx tools/verify-engine-perf-mounted-turn.mjs <fresh-evidence-directory>');
assert.ok(!existsSync(out), `Evidence path already exists: ${out}`);
await mkdir(out, {recursive: true});
const temp = await mkdtemp(join(out, '.mounted-'));
const ledger = join(temp, 'guest');
await mkdir(ledger);
const arms = (process.env.P_TURN_ARMS ?? 'baseline').split(',');
const tokens = arms.map(() => randomBytes(32).toString('base64url'));
for (const token of tokens) {
  const principal = randomBytes(16).toString('hex');
  const key = createHash('sha256').update(token).digest('hex');
  await writeFile(join(ledger, `${key}.json`), JSON.stringify({
    version: 1, principal, expiresAt: Date.now() + 60 * 60_000, revoked: false,
    checkpoint: {domain: 'town', revision: 0, foot: {east: 2, north: 159, height: 10.855027198791504, yaw: 0}},
  }), {flag: 'wx'});
}

const viewer = join(root, 'tools', 'voxel-tavern');
const viewerRequire = createRequire(join(viewer, 'package.json'));
const vite = join(dirname(viewerRequire.resolve('vite/package.json')), 'bin', 'vite.js');
const web = join(temp, 'web');
const source = {
  commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  tree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {cwd: root, encoding: 'utf8'}).trim(),
  three: JSON.parse(await readFile(join(dirname(viewerRequire.resolve('three')), '..', 'package.json'), 'utf8')).version,
};
await writeFile(join(out, 'source.json'), JSON.stringify(source, null, 2));
const build = spawn(process.execPath, [vite, 'build', '--mode', 'town-preview', '--outDir', web], {
  cwd: viewer, windowsHide: true, stdio: 'inherit', env: {...process.env, VITE_TOWN_RELEASE: source.commit},
});
const buildCode = await new Promise((resolveBuild, reject) => {
  build.once('error', reject);
  build.once('exit', (code, signal) => code === 0 ? resolveBuild(0) : reject(new Error(`Vite exited ${code ?? signal}`)));
});
assert.equal(buildCode, 0);

const childEnv = {...process.env, TOWN_RELEASE: source.commit,
  PRESENCE_HOST: '127.0.0.1', PRESENCE_PORT: '0', PRESENCE_UNIFIED_DOMAINS: 'on',
  PRESENCE_PERSISTENT_GUESTS: 'on', PRESENCE_GUEST_LEDGER_DIR: ledger,
  PRESENCE_LOCAL_WEB_DIR: web, TEST_FIREWORKS: 'off',
  TOWN_NIGHT_SCHEDULE: JSON.stringify({dawnEpoch: Date.now() - 1000,
    beaconOffsetsAfterDusk: Array.from({length: 12}, (_, day) => 50_000 + day * 11_000), cueFreshnessMs: 60_000}),
  TOWN_NIGHT_BEACON_RECEIPT: join(temp, 'beacon.json'),
  TOWN_WEATHER_WARNING_RECEIPT: join(temp, 'weather.json'),
};
for (const key of ['PRESENCE_MOUNTAIN_PORT', 'PRESENCE_WEST_PORT', 'PRESENCE_SUMMIT_PORT', 'PRESENCE_SKY_PORT',
  'PRESENCE_MINE_PORT', 'PRESENCE_MINE2_PORT', 'PRESENCE_SUMMIT_PASSPORT', 'OWNER_KEY']) delete childEnv[key];

const server = spawn(process.execPath, ['--import', 'tsx', 'tools/start-d-j01-mounted-local.ts'], {
  cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: childEnv,
});
let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput = (serverOutput + chunk.toString()).slice(-20000); });
server.stderr.on('data', chunk => { serverOutput = (serverOutput + chunk.toString()).slice(-20000); });
await writeFile(join(out, 'mounted-server.log'), '');
const appendLog = async () => writeFile(join(out, 'mounted-server.log'), serverOutput);
let profileError;
const saved = new Map(['ZA22_HARDWARE', 'P_TURN_THREE', 'P_TURN_PERSISTENT', 'P_TURN_FIXTURE_TOKENS',
  'P_TURN_ARMS', 'P_TURN_STEPS', 'P_TURN_TRACE', 'P_TURN_LIFECYCLE', 'P_TURN_WARM', 'CHROMIUM_PATH']
  .map(key => [key, process.env[key]]));
try {
  // The real mounted town builds terrain and certifies routes on startup.
  const deadline = Date.now() + 210_000;
  let origin;
  while (!origin && Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Mounted Presence exited ${server.exitCode}: ${serverOutput}`);
    origin = serverOutput.match(/Local mounted town entry: (http:\/\/127\.0\.0\.1:\d+\/)/)?.[1];
    if (!origin) await delay(200);
  }
  assert.ok(origin, `Mounted Presence startup timeout: ${serverOutput}`);
  process.env.ZA22_HARDWARE = '1';
  process.env.P_TURN_THREE = source.three;
  process.env.P_TURN_PERSISTENT = '1';
  process.env.P_TURN_FIXTURE_TOKENS = tokens.join(',');
  process.env.P_TURN_ARMS ??= 'baseline';
  process.env.P_TURN_STEPS = process.env.P_TURN_STEPS ?? '36';
  process.env.P_TURN_TRACE ??= '0';
  process.env.P_TURN_LIFECYCLE ??= '0';
  process.env.CHROMIUM_PATH ??= [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].find(existsSync);
  assert.ok(process.env.CHROMIUM_PATH, 'Set CHROMIUM_PATH to the installed Chrome executable.');
  delete process.env.P_TURN_WARM;
  await productionTurnProfile(origin, out);
} catch (error) {
  profileError = error;
} finally {
  await appendLog();
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([new Promise(resolveExit => server.once('exit', resolveExit)), delay(5000)]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  for (const [key, value] of saved) value === undefined ? delete process.env[key] : process.env[key] = value;
  await rm(temp, {recursive: true, force: true, maxRetries: 3, retryDelay: 200});
}
if (profileError) throw profileError;

const report = JSON.parse(await readFile(join(out, 'turn-profile.json'), 'utf8'));
const arm = report.arms[0];
assert.match(arm.gpu.renderer ?? '', /NVIDIA|RTX 4060/i, `Wrong GPU: ${arm.gpu.renderer}`);
assert.ok(arm.join?.persistent && arm.join.domain === 'town', 'Mounted Presence did not accept the seeded town guest');
assert.ok(arm.presenceFrames > 0, 'No mounted Presence frames received');
console.log(JSON.stringify({status: 'PASS', entry: 'town-blockout.html + start-d-j01-mounted-local.ts', source,
  gpu: arm.gpu, presence: arm.join, firstTurn: arm.firstTurn, repeatTurn: arm.repeatTurn, lifecycle: arm.lifecycle,
  evidence: out}, null, 2));
