import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');
const legacy = resolve(repoRoot, 'assets-source/world-v4/legacy');
const args = process.argv.slice(2);
function arg(name, fallback) {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  if (hit.includes('=')) return hit.slice(hit.indexOf('=') + 1);
  const next = args[args.indexOf(hit) + 1];
  return next && !next.startsWith('--') ? next : fallback;
}

const mapPath = resolve(repoRoot, arg('map', 'assets-source/world-v4/legacy/runtime/b-activity-port-map.json'));
const outPath = resolve(repoRoot, arg('out', 'assets-source/world-v4/legacy/q1/activities/q1-activity-bindings.json'));
const viewerRel = 'tools/voxel-tavern/town-blockout/viewer.ts';
const viewerPath = resolve(repoRoot, viewerRel);
const map = JSON.parse(readFileSync(mapPath, 'utf8'));
const viewerLines = existsSync(viewerPath) ? readFileSync(viewerPath, 'utf8').split(/\r?\n/) : [];
const townAnchorsRel = 'assets-source/world-v4/legacy/q1/tavern/tavern-anchors.json';

const DOMAIN_HINT = {
  'cable.': 'mountain/front-ridge',
  'underground.': 'underground',
  'weiyang.': 'weiyang',
  'goalB.': 'sky',
  'world.': 'cross-domain',
  'zodiac.': 'town/underground',
  'mirror.': 'mirror-lake',
  'tavern.': 'town/town-core',
};

function domainHint(semanticId) {
  const hit = Object.entries(DOMAIN_HINT).find(([prefix]) => semanticId.startsWith(prefix));
  return hit ? hit[1] : 'unknown';
}

function parseSource(source) {
  const lineHints = [...source.matchAll(/viewer\.ts:(\d+)/g)].map((m) => Number(m[1]));
  const firstHint = lineHints[0] ?? null;
  const tail = source.replace(/^viewer\.ts:\d+(?:\/\d+)*\s*/, '').trim();
  const symbol = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(tail) ? tail : null;
  return { lineHints, firstHint, symbol, tail };
}

function findLines(needle, limit = 4) {
  if (!needle) return [];
  const hits = [];
  const re = new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  for (let i = 0; i < viewerLines.length; i += 1) {
    if (re.test(viewerLines[i])) {
      hits.push(i + 1);
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

function excerptAt(anchor) {
  const from = Math.max(1, anchor - 4);
  const to = Math.min(viewerLines.length, anchor + 10);
  const excerpt = [];
  for (let i = from; i <= to; i += 1) {
    const text = viewerLines[i - 1].trim();
    if (text) excerpt.push({ line: i, text });
  }
  return excerpt;
}

function resolveEvidence(binding) {
  if (!binding.source.startsWith('viewer.ts')) {
    if (binding.semanticId === 'tavern.interiorVisibility') {
      return {
        resolution: 'q1-anchor-file',
        file: townAnchorsRel,
        lines: [],
        excerpt: null,
      };
    }
    return {
      resolution: 'chunk-anchors',
      file: 'assets-source/world-v4/legacy/mirror-lake-core.chunk.json',
      lines: [],
      excerpt: null,
    };
  }
  const parsed = parseSource(binding.source);
  const symbolLines = parsed.symbol ? findLines(parsed.symbol) : [];
  const actionLines = binding.actionId ? findLines(binding.actionId) : [];
  const hintLine = parsed.firstHint && parsed.firstHint <= viewerLines.length ? parsed.firstHint : null;
  const looksRight = (line) => {
    if (!line) return false;
    const text = excerptAt(line).map((l) => l.text).join('\n');
    return (parsed.symbol && text.includes(parsed.symbol))
      || (binding.actionId && text.includes(binding.actionId))
      || /\bpresence\.|\brequest\(|\bsend\(|\bsnapshot\(/.test(text);
  };
  let anchor = hintLine && looksRight(hintLine) ? hintLine : null;
  let resolution = 'hint-line';
  if (!anchor && symbolLines.length) { anchor = symbolLines[0]; resolution = 'symbol'; }
  if (!anchor && actionLines.length) { anchor = actionLines[0]; resolution = 'action-id'; }
  if (!anchor && hintLine) { anchor = hintLine; resolution = 'hint-line'; }
  if (!anchor) return { resolution: 'unresolved', file: viewerRel, lines: [], hintLines: parsed.lineHints, lineDrift: null, excerpt: [] };
  const lines = uniq([anchor, ...symbolLines, ...actionLines]).slice(0, 4);
  const excerpt = excerptAt(anchor);
  const drift = parsed.firstHint ? anchor - parsed.firstHint : null;
  return { resolution, file: viewerRel, lines, hintLines: parsed.lineHints, lineDrift: drift, excerpt };
}

function uniq(values) {
  return [...new Set(values.filter(Boolean))];
}

function deriveInterface(binding, evidence) {
  const text = (evidence.excerpt || []).map((l) => l.text).join('\n');
  const stateFields = uniq([...text.matchAll(/\b(?:goalB[A-Za-z]+|skyWing\.[A-Za-z]+|zodiac(?:Stars)?[A-Za-z]*|cable(?:Ride)?[A-Za-z]*|returnShaft[A-Za-z]*|firstShaft[A-Za-z]*|interlayer[A-Za-z]*|assembly\.[A-Za-z.]+|car\.frame\.[a-z]+|launchReady|installed|accepted[A-Za-z]*|seam[A-Za-z]*|snapshot[A-Za-z]*)\b/g)].map((m) => m[0]));
  const revisionFields = uniq([...text.matchAll(/\b(expectedRevision|revision|requestId|transactionId|nonce|acceptedRevision)\b/g)].map((m) => m[1]));
  const payloadFields = uniq([...text.matchAll(/\b(expectedRevision|target|domainId|domain|stoneId|role|requestId|seat|slot|destination)\b/g)].map((m) => m[1]));
  const denySignals = uniq([...text.matchAll(/\b(deny|denied|reject|rejected|closed|blocked|refuse|refused|requires|unauthor\w*|not\s+ready|not\s+allowed|canEnter)\b/gi)].map((m) => m[0]));
  const guardSignals = uniq([...text.matchAll(/\b(locked\(\)|pending|!ready|!eligible|!host|!accepted|!f\b|!s\b|supportsDeparture|supportsWinch|actionReady|launchReady|complete)\b/g)].map((m) => m[0]));
  const returnSignals = uniq([...text.matchAll(/\b(return|home|exit|arrive|arrived|depart|departure|restore|restored)\b/gi)].map((m) => m[0]));
  return {
    request: {
      actionId: binding.actionId,
      radius: binding.radius,
      payloadFields,
    },
    accept: {
      stateSource: binding.stateSource,
      revisionField: revisionFields[0] ?? null,
      revisionRequired: revisionFields.length > 0,
      revisionFields,
      stateFields,
    },
    deny: {
      signals: denySignals,
      guardSignals,
      behavior: 'server refuses the state transition; client keeps the closed door and never teleports to hide a defect',
    },
    return: {
      signals: returnSignals,
      behavior: 'restore the prior anchor and accepted revision from the snapshot; no client-side teleport',
    },
    anchor: {
      start: null,
      end: null,
      note: 'exact start/end anchors are owned by the AB runtime; not guessed here',
    },
  };
}

const bindings = map.bindings.map((binding) => {
  const evidence = resolveEvidence(binding);
  const sourceExists = evidence.file === townAnchorsRel
    ? existsSync(resolve(repoRoot, townAnchorsRel))
    : existsSync(resolve(repoRoot, evidence.file));
  const anchorEvidence = binding.semanticId === 'tavern.interiorVisibility'
    ? { file: townAnchorsRel, keys: ['door', 'interior', 'stairs'], resolution: 'q1-derived' }
    : binding.semanticId.startsWith('mirror.')
      ? { file: 'assets-source/world-v4/legacy/mirror-lake-core.chunk.json', keys: ['anchors'], resolution: 'chunk-anchors' }
      : null;
  return {
    semanticId: binding.semanticId,
    domainHint: domainHint(binding.semanticId),
    port: binding.port,
    actionId: binding.actionId,
    radius: binding.radius,
    stateSource: binding.stateSource,
    source: binding.source,
    evidence: {
      resolution: evidence.resolution,
      file: evidence.file,
      sourceExists,
      lines: evidence.lines,
      hintLines: evidence.hintLines ?? [],
      lineDrift: evidence.lineDrift ?? null,
      excerpt: evidence.excerpt,
    },
    anchorEvidence,
    interface: deriveInterface(binding, evidence),
    wired: false,
    owner: 'AB',
    status: 'prepared-only',
  };
});

const ids = bindings.map((b) => b.semanticId);
const uniqueIds = new Set(ids);
if (uniqueIds.size !== ids.length) throw new Error('duplicate semanticId in bindings');

const output = {
  schemaVersion: 1,
  generatedBy: 'tools/asset-pipeline/export-legacy/q1/q1-activity-bindings.mjs',
  line: 'Q1',
  task: 'Q1-06',
  frozenAt: new Date().toISOString(),
  adapter: map.adapter,
  aFixedSHA: map.aFixedSHA,
  honestyNote: map.honestyNote,
  summary: {
    bindings: bindings.length,
    expected: 15,
    resolvedFromViewer: bindings.filter((b) => b.evidence.resolution === 'symbol' || b.evidence.resolution === 'action-id' || b.evidence.resolution === 'hint-line').length,
    wired: bindings.filter((b) => b.wired).length,
    withRevisionField: bindings.filter((b) => b.interface.accept.revisionField).length,
    withGuardSignals: bindings.filter((b) => b.interface.deny.guardSignals.length > 0).length,
  },
  blockedForWiring: map.blockedForWiring,
  bindings,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ out: outPath.replace(`${repoRoot}\\`, '').replaceAll('\\', '/'), ...output.summary, resolutions: bindings.map((b) => `${b.semanticId}:${b.evidence.resolution}`) }, null, 2));
