# D-F3 space simulation candidate

Pure computational package. Apache-2.0 InertialRef subset (pinned Git commit; LICENSE, NOTICE, UPSTREAM.json). The authored adapter is independent of Cosmos Journeyer and Blocks Beyond The Stars; no AGPL runtime code included. No C terrain algorithm copied.

`system.ts`: authored compact playable star system (not astronomical measurements), actual Kepler orbit functions, rotating surface frames, separate docking frame, 12 distinct site frames (6 original + 6 candidates), original landing/return ENH values pinned from D6 evidence. The old return point and candidate ground height remain distinct. Planet proxies reference the three existing asset IDs. Shared exterior snapshot is data, not a renderer. `flight.ts`: 20 Hz simulation, six-axis RCS + main thrust, angular integration, gravity, fuel, swept primary collision, moving rendezvous guidance, launch, landing/capture and reboard. Surface and walking checks require an injected selected provider. Tests use a narrow pad fixture; this is not a real surface host, multiplayer or completed playable scene. All new actions PC-only and offline-candidate permit only; no authorization/rewards/wire domain changes. Existing mobile path untouched.

Test: node --import tsx --test tests/world-v4/space/df3-flight.test.ts
Three full roundtrips via integrated ticks: X01 9025 + 8307, X03 8909 + 13880, X05 13306 + 15534. No remote teleport; final local capture at <=0.15 m. Six legacy return anchors remain unchanged.

## D-F4 battle core

`combat.ts` is an independently authored 20 Hz PvE candidate: actual four fleet role names (interceptor, escort, expedition, transport-engineering), six-axis acceleration, finite projectile travel with relative swept-sphere hit resolution, cooldowns, shield-first damage and regeneration, seeded wave spawning, threat-directed raider AI, convoy and station objective, three waves, terminal failure/success, port-capture precondition and idempotent campaign unlock intent. No AGPL code copied. Offline permit and port-capture argument are test inputs, not authoritative claims. Default balance is provisional; the assisted heavy transport wins both reference missions in 609 and 623 ticks while an exposed objective loses in 140 ticks. The initial interceptor replay lost; no claim of final balance or all-role victories. Tests exercise both outcomes and duplicate-return rejection.

Test: node --import tsx --test tests/world-v4/space/df4-combat.test.ts
