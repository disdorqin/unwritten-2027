import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Application, Entity, NullGraphicsDevice } from 'playcanvas';
import { Group, InstancedMesh, Matrix4, Vector3 } from 'three';
import { mountZa29GuardPost } from '../../tools/voxel-tavern/town-blockout/town-za29-guard-scenes';
import { createGuardStaging, guardStageMesh, guardStageOwners } from '../../src/client/engine/world/original-guard-staging';
import captured from '../../src/client/engine/world/original-guard-staging.json';
import { originalCraterLightOwner } from '../../src/client/engine/world/original-crater-floor-worklights';
import type { DomainLoader } from '../../src/client/engine/world/domain-loader';

const domains = ['west', 'mountain'] as const;
test('permanent staging matches both original posts, every corner, RGB and grain, independent of duty', () => {
  for (const domain of domains) {
    const site = captured[domain];
    const post = mountZa29GuardPost(new Group(), domain === 'west' ? 'crater' : 'mountain', () => site.height);
    try {
      assert.deepEqual(post.anchors.emptyPost, { east: site.east, north: site.north, height: site.height });
      const stage = post.group.getObjectByName(site.name);
      assert(stage instanceof InstancedMesh && stage.instanceColor && stage.count === 8);
      for (const guardPresent of [false, true]) {
        post.setDuty({ guardPresent, showNightSigns: !guardPresent });
        assert(stage.visible);
      }
      assert.equal(Buffer.from(stage.material.map.image.data).toString('base64'), captured.grainRGBA);
      const data = guardStageMesh(domain);
      const unit = stage.geometry, matrix = new Matrix4(), point = new Vector3();
      for (let i = 0; i < stage.count; i++) {
        stage.getMatrixAt(i, matrix);
        for (let k = 0; k < unit.attributes.position.count; k++) {
          const offset = i * unit.attributes.position.count + k;
          point.fromBufferAttribute(unit.attributes.position, k).applyMatrix4(matrix);
          assert.deepEqual(data.positions.slice(offset * 3, offset * 3 + 3), point.toArray());
          assert.deepEqual(data.colors.slice(offset * 4, offset * 4 + 3), [...stage.instanceColor.array.slice(i * 3, i * 3 + 3)]);
        }
      }
      assert.equal(data.indices.length, 8 * 12 * 3);
    } finally { post.dispose(); }
  }
});

test('neither selected near GLB contains the missing staging geometry in its original footprint', () => {
  const base = 'public/models/world-v4/legacy/';
  const json = (file: string) => JSON.parse(readFileSync(base + file, 'utf8'));
  const west = json('original-crater-workshop-split-r1/manifest.json').cells.find((c: any) => c.chunkId === guardStageOwners.west.id);
  const ridge = json('original-front-ridge-connector-r2/review.json').tiles.find((t: any) => 'front-r2/mountain/' + t.id === guardStageOwners.mountain.id);
  const anchor = json('c/crater-r1/registry.json').chunks.find((c: any) => 'original-west/' + c.chunkId === west.chunkId).instances[0].transform;
  assert.equal(originalCraterLightOwner(captured.west.east, captured.west.north), west.chunkId);
  const yaw = -2 * Math.atan2(anchor.rotation[2], anchor.rotation[3]);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const domain of domains) {
    const site = captured[domain], pin = (domain === 'west' ? west.asset.visual : ridge).lods[0];
    const raw = readFileSync('public' + pin.uri);
    assert.equal(createHash('sha256').update(raw).digest('hex'), guardStageOwners[domain].sha256);
    const n = raw.readUInt32LE(12), glb = JSON.parse(raw.subarray(20, 20 + n).toString());
    assert.equal(glb.meshes.length, 1);
    const a = glb.accessors[glb.meshes[0].primitives[0].attributes.POSITION], view = glb.bufferViews[a.bufferView];
    assert.equal(a.componentType, 5126);
    const start = 28 + n + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    let overlaps = 0, nearby = 0;
    for (let i = 0; i < a.count; i++) {
      const off = start + i * (view.byteStride ?? 12);
      const x = raw.readFloatLE(off), y = raw.readFloatLE(off + 4), z = raw.readFloatLE(off + 8);
      const east = domain === 'west' ? anchor.position[0] + c * x + s * y : x;
      const north = domain === 'west' ? anchor.position[1] + c * y - s * x : -z;
      const height = domain === 'west' ? anchor.position[2] + z : y;
      const de = Math.abs(east - site.east), dn = north - site.north, dh = height - site.height;
      if (de < 3 && Math.abs(dn) < 3 && Math.abs(dh) < .2) nearby++;
      if (de < .315 && dn > -.27 && dn < .71 && dh > .001 && dh < .39) overlaps++;
    }
    assert(nearby > 0, 'expected actual terrain under ' + site.name);
    assert.equal(overlaps, 0, site.name);
  }
});

test('single native mesh follows a verified near tier, domain change, unload, return and disposal', () => {
  const canvas = { id: 'za29', width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { width: 64, height: 64, left: 0, top: 0 }; } } as unknown as HTMLCanvasElement;
  const device = new NullGraphicsDevice(canvas), app = new Application(canvas, { graphicsDevice: device });
  const callbacks = new Map<string, () => void>();
  const initial = new Set(device.buffers);
  const slots = new Map(domains.map(d => [guardStageOwners[d].id as string, {
    state: 'mounted', chunk: { domainId: d },
    mounted: { lod: 0, loads: [{ key: { contentHash: guardStageOwners[d].sha256 as string, level: 0 }, visual: new Entity(d) }] },
  }]));
  const loader = {
    getSlot: id => slots.get(id) as ReturnType<DomainLoader['getSlot']>,
    trackScopedCompanion(id, off) { assert(!callbacks.has(id)); callbacks.set(id, off); return () => callbacks.delete(id); },
  } satisfies Pick<DomainLoader, 'getSlot' | 'trackScopedCompanion'>;
  const lease = createGuardStaging(app, loader, error => { throw error; });
  try {
    for (const domain of domains) {
      const owner = guardStageOwners[domain], site = captured[domain];
      const slot = slots.get(owner.id)!;
      slot.mounted.lod = 1;
      lease.sync(true, domain);
      assert.equal(callbacks.size, 0);
      slot.mounted.lod = 0;
      slot.mounted.loads[0].key.contentHash = 'rejected';
      lease.sync(true, domain);
      assert.equal(callbacks.size, 0);
      slot.mounted.loads[0].key.contentHash = owner.sha256;
      for (let i = 0; i < 2; i++) {
        lease.sync(true, domain);
        lease.sync(true, domain);
        const node = app.root.findByName(site.name) as Entity;
        assert.deepEqual(node.getPosition().toArray(), [site.east, site.height, -site.north].map(Math.fround));
        assert.equal(node.render!.meshInstances.length, 1);
        assert.equal(node.render!.meshInstances[0].mesh!.primitive[0].count, 288);
        assert.deepEqual([...callbacks.keys()], [owner.id]);
        if (i === 0) callbacks.get(owner.id)!();
        else lease.sync(true, 'summit');
        assert(!app.root.findByName(site.name));
        assert.deepEqual(new Set(device.buffers), initial);
      }
    }
    lease.sync(true, 'west');
    lease.sync(true, 'mountain');
    assert.deepEqual([...callbacks.keys()], [guardStageOwners.mountain.id]);
    lease.dispose();
    lease.sync(true, 'west');
    assert.equal(callbacks.size, 0);
    assert.deepEqual(new Set(device.buffers), initial);
  } finally { lease.dispose(); app.destroy(); }
});
