// Strip build-machine absolute paths from shipped artefacts, minimally.
//
// Two shipped files embed the machine that built them. Both are debug metadata, not behavior:
//   - codec.worker-*.js: Emscripten assertion message strings naming the libopus source tree
//   - models/world-v4/terrain/cosmos-*.wasm: Rust panic location strings (rustup/cargo paths)
//
// Neither is loaded as code. But shipping them leaks an internal home directory, so they are
// rewritten in place. The rules are deliberately conservative:
//   - only the prefix is replaced, never surrounding code;
//   - .wasm is binary with fixed-length string data, so the replacement must be the SAME length;
//   - every rewrite is counted and reported, and a zero-match file is left byte-identical;
// then the result is re-scanned so a partial replacement cannot pass silently.
//
// Usage: node tools/q2-release-qa/strip-build-paths.mjs --root dist/client [--check]
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const root = resolve(arg('root', 'dist/client'));
const checkOnly = args.includes('--check');

// Equal-length for binary, shorter for text. The text ones are plain JS strings.
const RULES = [
  { match: '/Users/steipete/Projects/libopus-wasm/.cache/opus-1.6.1', replace: 'libopus-src/opus-1.6.1'.padEnd(55, '_'), binary: false, why: 'codec.worker assertion strings' },
  // One prefix covers both wasm hits (rustup and cargo panic paths) and stays the same length.
  { match: '/home/barth', replace: '/q2buildsrc', binary: true, why: 'cosmos.wasm panic paths' },
];

for (const rule of RULES) {
  if (rule.binary && rule.match.length !== rule.replace.length) {
    throw new Error(`binary rewrite must be same length: ${rule.match} -> ${rule.replace}`);
  }
}

/** Directories worth scanning: only build output and model assets ever embed these. */
function collect(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) { if (entry !== 'node_modules') collect(full, out); continue; }
    if (/\.(m?js|wasm)$/.test(entry)) out.push(full);
  }
  return out;
}

const files = collect(root);
const report = { root, checkOnly, files: files.length, rewrites: [], leaksAfter: [] };

for (const file of files) {
  const bytes = readFileSync(file);
  const binary = file.endsWith('.wasm');
  let text = bytes.toString('latin1');
  let changed = false;
  for (const rule of RULES) {
    const hits = text.split(rule.match).length - 1;
    if (!hits) continue;
    if (binary && /^cosmos-.*\.wasm$/.test(file.split(/[\\/]/).at(-1))) {
      console.error('Refusing to rewrite a digest-pinned Cosmos binary; rebuild with compile-cosmos-runtime.mjs.');
      process.exitCode = 1;
      continue;
    }
    report.rewrites.push({ file: file.slice(root.length + 1), rule: rule.why, hits });
    text = text.split(rule.match).join(rule.replace);
    changed = true;
  }
  if (changed && !checkOnly) writeFileSync(file, Buffer.from(text, 'latin1'));
}

// Re-scan regardless, so "check" mode and a real run report the same truth.
for (const file of files) {
  const text = readFileSync(file).toString('latin1');
  for (const rule of RULES) {
    const hits = text.split(rule.match).length - 1;
    if (hits) report.leaksAfter.push({ file: file.slice(root.length + 1), rule: rule.why, hits });
  }
}

console.log(JSON.stringify(report, null, 2));
if (checkOnly && report.rewrites.length) { console.error('build-machine paths still present'); process.exitCode = 1; }
if (report.leaksAfter.length) { console.error('rewrite incomplete: leaks remain'); process.exitCode = 1; }
