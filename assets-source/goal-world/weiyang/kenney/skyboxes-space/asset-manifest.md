# Goal-B Weiyang bridge panorama asset

## Registration

- Asset: `Skyboxes/skybox-space-band.png` from Kenney Skyboxes Space 1.0.
- Catalog: https://kenney.nl/assets/skyboxes-space
- License: CC0 1.0; exact upstream `License.txt` is preserved beside the editable source and copied to `public/licenses/goal-world/kenney-skyboxes-space-License.txt`.
- Package cache SHA-256: `F7520BA92D3505CB560B8CCB5D19212AF7B38C4C4B43A088C15F3F344B3A60C6`.
- Original file: 4096×2048, palette PNG; SHA-256 `54CE0B10C02762D983E47DA823EABAF471E93427D58F92526B86A4909DBBDD4A`.
- Published derivative: `public/images/goal-world/B/weiyang/skybox-space/skybox-space-band-2048.png`, 2048×1024 RGB PNG; SHA-256 `A55A67B05E10B08D061555703D17AC8FF4A42FD0D1B156D4B7276F7B5723AC81`.
- Derivation: Pillow Lanczos downsample from 4096×2048 to 2048×1024; no recoloring or compositing. Original remains under `assets-source/goal-world/weiyang/kenney/skyboxes-space/Skyboxes/`.

## Use/configuration

`tools/voxel-tavern/town-blockout/goal-b-weiyang-window-sky.ts` registers the shared URL and loads the texture as sRGB. Inject it through `createGoalBWeiyangScene({ windowSkyTexture })`; the bridge's existing `observation-window-night` visual plane receives the map. The injected texture stays caller-owned and is not disposed by the scene.

Chosen for the Weiyang orbital observation window only: a subdued indigo star field with a pale-gold nebula band complements the station's dark metal and warm trim. The image was visually reviewed at original and published resolution. It is a single flat window panorama, not a six-face cubemap or a simulated reachable celestial body. It adds no geometry, collision, support, raycast behavior, transfer authority, or production viewer wiring. No other regions load it automatically.
