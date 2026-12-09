# C-A02 actual five-domain closed-candidate texture sharing
Frozen full closed-r2 envelope unchanged, SHA256 9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8; partition-v2 unchanged. Offline closure check 899 GLB V variants, 32 external PNG, all image URI references listed, zero embedded or unlisted image occurrences. Browser mounts each actual LOD0 chunk in batches of at most six, exact DomainLoader V/S, Q2 instancing enabled and verified immutable texture pool. Draw each chunk from actual mounted mesh AABB oblique camera; verify frame differs from empty baseline and actual draw count positive. No simultaneous full map mounting, no route or art parity claim for these views.
Actual Chromium WebGL2 SwiftShader run-becb31be24054bfc91ea5878750d49cd PASS, scratch_removed=true. Initial R15 attempt refused UNVERIFIED_SCRATCH_INVENTORY; read-only status then normal retry succeeded, no bypass/deletion.
| Domain | Chunks | V | S | Nonempty actual frames | Peak container GPU estimate B | Peak texture count |
|---|---:|---:|---:|---:|---:|---:|
| crystal | 1 | 31 | 72 | 1 | 12723204 | 9 |
| mine | 25 | 1716 | 2602 | 25 | 30203952 | 21 |
| mine-2 | 14 | 754 | 1645 | 14 | 22077492 | 15 |
| palace | 18 | 392 | 1184 | 18 | 21660576 | 15 |
| warrior-city | 36 | 640 | 3514 | 36 | 30898140 | 21 |
| total | 94 | 3533 | 9017 | 94 | 30898140 max | 21 max |
3152 texture sharing hits, 275 adopted across sequential batches, 4420 verified fetches, no incomplete decoded container in measured batches. All container estimates, pool references, S, instance matrix allocations and new actual device buffer/texture identities zero after every batch. 62.64s harness elapsed including local HTTP, integrity verification, real decode, draw, retirement; not FPS or player cold start. Post-adoption estimate only, not instantaneous GPU peak/driver VRAM. Actual host/gameplay/authority remains D ownership; no changed map source or production settings. tsc PASS.
Reproduce managed_temp.py run --disposable --max-gib 1 -- node --import tsx --test --test-name-pattern "all 94 closed" tests/world-v4/underground/instancing-pixels.test.mjs.
