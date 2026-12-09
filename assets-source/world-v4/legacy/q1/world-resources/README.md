# Q1 existing-world scoped resource preparation

This package reuses the existing 94 underground chunks and the exact D13
704-chunk / 2537-placement / 813-asset frozen selection. It creates no models,
terrain, doors, permissions or second Host. The old source documents stay sealed.

`index.json` pins 22 explicit scopes: five underground domains, sky, fleet,
orbital scenery, two Weiyang domains, and separate **near / far** scopes for
each of the six landing domains. Near children and their far parent cannot be
selected together. Across the scopes there are 798 unique family/chunk pairs.

Each scope supplies a compiled registry usable by the existing DomainLoader,
exact V/S resource pins, complete GLB image/buffer dependencies, original
provider source references, license attribution and notices, disabled dynamic
bindings, station room groups and closed portals, and entry/return source pins.
Raw exact-provider/BSP references remain provider inputs: having their bytes
does not certify an operative support provider or grant player admission.

## Underground semantics (real C sources, not inferred)

The five underground scopes now carry the exact partition and door sources:

- `rooms` — 209 real rooms from `c-full-closed-r2.partition-v3.json`
  (crystal 5, mine 52, mine-2 23, palace 43, warrior-city 86), with origin,
  axes, size, bounds and aliases.
- `portals` — 178 real portals, 180 rows across scopes because two crossing
  portals are listed in both endpoint domains with `crossDomain:true`;
  `authority:'none'`, `prefetchOnly:true`, `transferAllowed:false` retained.
- `doors` — all **25 door source rows** from
  `c-full-closed-r2.door-states.json` (mine 4, warrior-city 21) with open and
  closed poses, hinge, `portalPoint`, outside/inside, source visual/collision
  hashes and the original transform. The 25 leaves are present in the same
  scope's resources; no door state, opening or authority is granted here.
- `entryReturnSources` — the original underground entry
  `{east:-119,north:189,height:-90}` and the original return authority
  `src/presence/underground-return-transport.ts`, carried by the mine scope.
- Both source files are pinned in `semanticSources` with LF hashes.

## Landings and ship room streaming

- `landings` — the six original landing rows (`candidate-x01..x06`, present in
  both near and far scopes) with old entry/return, new landing/return
  candidate, frame and height difference; `portalAuthority:null` retained.
- `stationStreaming` — the Weiyang room-streaming candidate: 39 groups with
  deck, instance count, near budget bytes and `mountAllowed:false`, the four
  ship route assemblies, the five shared interior GLB URIs (already selected
  resources) and the original one-hop prewarm rules. Candidate data only: no
  room admission, route activation or second authority is granted.

The Node module is
`tools/asset-pipeline/export-legacy/q1/world-resource-selection.mjs`:

```js
import { selectWorldResourceScope, readScopedResource } from './world-resource-selection.mjs';

const prepared = selectWorldResourceScope({family: 'd13', domainId: 'sky'});
// Or request exact chunk IDs. Empty, duplicate, foreign and implicit scopes fail.
const near = selectWorldResourceScope({family: 'd13', domainId: 'candidate-x01', visualTier: 'near'});
// C/D retain the sole loader lifecycle and authority:
// loader.index(prepared.registry); loader.stageWorkset(theExplicitApprovedIds).
// Supply prepared.visualDependencies as the existing verified V dependency map.
// Serve only an approved prepared.envelope.resources URI using:
const raw = readScopedResource(prepared, prepared.envelope.resources[0].uri);
```

`sourceFiles` maps existing runtime sidecar URLs to exact path/encoding
descriptors; `readScopedResource` rechecks the byte length and SHA on every
read. Some historical JSON pins cover CRLF and others cover LF. The package
selects the byte stream required by each **compiled** pin and retains the
original source pin when canonical LF equivalence is needed. It does not edit
source files or weaken hash checks. Missing LFS content fails preparation.

No scope has `entryAllowed=true`, and no workset is mounted by this module.
C must select the actual S/provider implementation; D must retain original
source leases, room/portal admission, closed dynamic state, legal entry and
return, and sole accepted player foot. Scope artifacts are detached resource
preparation, not a real gameplay or performance certificate.

Reproduce from the Q1 worktree:

```powershell
node --import tsx tools/asset-pipeline/export-legacy/q1/world-resource-selection.mjs
node --test tests/world-v4/q1/world-resource-selection.test.mjs
```

The default command verifies existing outputs; add `--write` only after
reviewing changed source definitions/pins. D13 is reconstructed entirely in
memory from reviewed D06/D10 deltas and must match the frozen selection digest.
The existing compiler is called directly; old test scripts that write temporary
evidence directories are not imported.
