/* B-R03: persist the real CanvasTexture pixels captured from the live 3.x consumer.
   Texture provenance is explicit: source scene node paths, size, color space and pixel hash. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const catalog = JSON.parse(readFileSync('.evidence/world-v4/legacy/runtime/scene-catalog.json', 'utf8'));
const textureDir = resolve('assets-source/world-v4/legacy/runtime/textures');
mkdirSync(textureDir, { recursive: true });

const manifest = {
  schemaVersion: 1,
  adapter: 'b-runtime-materials',
  capturedAt: catalog.capturedAt,
  sourceUrl: catalog.url,
  renderer: catalog.renderer,
  honestyNote: 'Pixels are read from the real mounted scene in headless Chrome. No offline shader or texture synthesis is substituted.',
  textures: [],
};

for (const texture of catalog.textures ?? []) {
  if (!texture.dataURL) continue;
  const bytes = Buffer.from(texture.dataURL.slice(texture.dataURL.indexOf(',') + 1), 'base64');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const filename = `${sha256.slice(0, 16)}.png`;
  writeFileSync(resolve(textureDir, filename), bytes);
  manifest.textures.push({
    uuid: texture.uuid,
    name: texture.name,
    canvas: texture.canvas,
    width: texture.width,
    height: texture.height,
    colorSpace: texture.colorSpace,
    file: `assets-source/world-v4/legacy/runtime/textures/${filename}`,
    bytes: bytes.length,
    sha256,
    usedBy: texture.usedBy,
  });
}

writeFileSync('assets-source/world-v4/legacy/runtime/texture-manifest.json', JSON.stringify(manifest, null, 2));
console.log('B_RUNTIME_MATERIALS', JSON.stringify({
  textures: manifest.textures.length,
  bytes: manifest.textures.reduce((sum, item) => sum + item.bytes, 0),
  dir: textureDir,
}));
