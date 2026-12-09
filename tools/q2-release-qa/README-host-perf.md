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
