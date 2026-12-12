import {expect, test} from '@playwright/test';
import {createHash} from 'node:crypto';
import type {VerifiedVisualPin} from '../../src/client/engine/assets/verified-texture-pool';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {exactPortalLanding} from '../../src/client/engine/world/domain-portal-transfer';
import {originalOrbitalDoor} from '../../src/client/engine/world/original-orbital-door';
import {loadOriginalSkyCore, originalSkyPolicy, originalSkyVisual} from '../../src/client/engine/world/original-sky-core-intake';
import {originalWeiyangRingChunk, originalWeiyangRingSelection} from '../../src/client/engine/world/original-weiyang-ring';
import {originalWeiyangDecks, originalWeiyangRingPins} from '../../src/shared/original-weiyang-ring-pins';

// HTTP and authored landing geometry only. No guest session, story grant or transfer.
test('formal sky and Weiyang assets support both ends of the S1 door', async ({request, baseURL}) => {
  expect(baseURL).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/?$/);
  const health = await request.get('/healthz', {maxRedirects: 0});
  expect(health.status()).toBe(200);
  expect(await health.text()).toMatch(/^v4-slice ja02 /);
  const assets: VerifiedVisualPin[] = [];
  async function fetchPin(pin: VerifiedVisualPin, url = pin.uri) {
    const response = await request.get(url, {maxRedirects: 0});
    expect(response.status(), pin.uri).toBe(200);
    const data = await response.body();
    const sha256 = createHash('sha256').update(data).digest('hex');
    expect(data.length, pin.uri).toBe(pin.bytes);
    expect(sha256, pin.uri).toBe(pin.sha256);
    assets.push({uri: pin.uri, bytes: data.length, sha256});
    return data;
  }

  const sky = await loadOriginalSkyCore({fetchBytes: async url => {
    expect(url).toBe(originalSkyPolicy.uri + '?v=' + originalSkyPolicy.sha256);
    return Uint8Array.from(await fetchPin(originalSkyPolicy, url)).buffer;
  }});
  await fetchPin(originalSkyVisual);
  const ring = originalWeiyangRingSelection();
  const support = new SupportIndex();
  const release = [...sky.sourceGridSurfaces.values(), ...sky.extraSurfaces].map(s => support.registerSurface(s));
  type Point = Readonly<{east: number; north: number; height: number}>;
  const clear = (domainId: string, {east, north, height}: Point) => {
    const at = {domainId, east, north};
    return exactPortalLanding(height,
      (heightH, maxDrop) => support.query({...at, heightH, maxDrop}),
      standH => !support.bodyBlocked({...at, standH, supportHeight: standH, radius: .27})) === height;
  };
  try {
    expect(support.diagnostics.analyticSurfaces).toBe(6);
    const tower = {east: 0, north: 34.65, height: 763.8};
    const dock = {east: 256, north: 295.2, height: 0};
    expect(clear('sky', {east: -13, north: -12, height: 750})).toBe(true);
    expect(clear('sky', tower)).toBe(true);
    expect(clear('sky', {...tower, north: 36.75})).toBe(false);
    expect(originalWeiyangDecks).toHaveLength(3);
    for (const [name, height] of originalWeiyangDecks) {
      const pin = originalWeiyangRingPins.find(p => p.name === name)!;
      const surface = ring.sourceGridSurfaces.get(originalWeiyangRingChunk(name))!;
      expect(surface.sourceResource).toEqual({uri: pin.uri, bytes: pin.bytes, sha256: pin.sha256});
      await fetchPin(pin);
      release.push(support.registerSurface(surface));
      const at = {...dock, height};
      expect(clear('weiyang-hub', at)).toBe(true);
      expect(clear('weiyang-hub', {...at, north: 256})).toBe(false);
      if (height !== dock.height) expect(originalOrbitalDoor('weiyang-hub', at, true, clear)).toBeUndefined();
    }
    const entry = originalOrbitalDoor('sky', tower, true, clear);
    const back = originalOrbitalDoor('weiyang-hub', dock, true, clear);
    expect(entry).toMatchObject({portalId: 'original-s1-to-docking', toDomain: 'weiyang-hub', targetFoot: dock});
    expect(back).toMatchObject({portalId: 'original-docking-to-s1', toDomain: 'sky', targetFoot: tower});
    expect(originalOrbitalDoor('sky', tower, false, clear)).toBeUndefined();
    console.log('D_FRIEND_SKY_RESOURCES ' + JSON.stringify({assets, entry, back, transferAttempted: false}));
  } finally {
    for (const dispose of release.reverse()) dispose();
    expect(support.diagnostics.analyticSurfaces).toBe(0);
  }
});
