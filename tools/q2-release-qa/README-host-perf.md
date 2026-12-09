# Real-host performance capture (v4-slice, the one formal 4.0 entry)

`host-perf.mjs` drives the actual PlayCanvas host through `tools/start-j-a02-v4-slice.ts`
and reads the host's own FrameSampler, so draws and frame times are the numbers the host
reports, not a proxy.

```
node tools/q2-release-qa/host-perf.mjs --url http://127.0.0.1:<port>/ \
  [--prewarm covered] [--backend webgl2] [--steady-ms 60000] [--turns 120] [--label x]
```

Two things the script does deliberately, because getting them wrong produced false results:

1. It waits for a chunk to actually mount. The loading cover clears before the first chunk is
   mounted, so measuring from the cover alone records an empty scene as gameplay — draws 0 and
   a clean 60 FPS that means nothing.
2. It reports `coverToContentMs` separately from `coverClearedMs`. That gap is what the player
   sees as "loading finished but the screen is empty", and it is the number this change moves.

Scope: one machine, one browser, one resolution; OS and driver shader caches are not cleared
between runs. It is not a production FPS gate and not a mobile measurement.

## Correction (same day): the covered-prewarm arm never ran

The table above compares two arms, but the `prewarm=covered` arm did not actually prewarm.
The host reports its terminal state, and it is failure:

```
status: failed  steps: 0  wallMs: 47.9
error: "prewarm draw set changed; retry with current workset"
```

`covered-prewarm.ts` guards every step with `sameScene()`, which throws as soon as the draw
set differs from the set captured at entry. During real startup chunks mount progressively, so
the set is never stable and the guard fires on the first step. Nothing is warmed.

So the earlier reading — that prewarm shortened cover -> content from 1720 ms to 78 ms — was
wrong. That 78 ms came from the failure path returning fast and the cover closing early, while
the scene kept mounting behind it. The measurement was real; the attribution was not.

The turn stress result is the consequence, measured with the scene actually mounted at
186 draws / 6 chunks in both arms:

| arm | first turn max | later turns |
|---|---|---|
| prewarm=covered (fails, 47.9 ms) | 417.0 ms, 1 frame >100 ms | 18.9-19.6 ms |
| no prewarm | 98.0 ms, 1 frame >50 ms | 19.0-19.6 ms |

The failing arm is worse, because it delays the cover by about 1.1 s and then warms nothing.

What this means for the host: covered prewarm is not wired effectively on the real entry. It
needs the draw set to be stable before it starts, or a guard that tolerates growth, or a retry
against the current workset. Q2 does not own that file.
