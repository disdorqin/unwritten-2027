import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Application,NullGraphicsDevice} from 'playcanvas';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadMountedFrontRidge} from '../../src/client/engine/world/mounted-mountain-route';
import {createRidgeTreeLeases,forestTiles} from '../../src/client/engine/world/original-front-forest-runtime';
import {originalFrontForestPlacements as source} from '../../src/client/engine/world/original-front-forest-placements';
import {forestMeshData} from '../../src/client/engine/world/original-front-forest';

test('verbatim source prototypes and parent-local branch rotation',()=>{
  const block=(path:string)=>readFileSync(path,'utf8').replaceAll('\r','').match(/type Part=[\s\S]*?return a;\n}/)![0];
  assert.equal(block('src/client/engine/world/original-front-forest-parts.ts'),block('tools/voxel-tavern/town-blockout/town-d-r30-forest.ts'));
  const p={...source[0],east:0,north:0,height:.14,scale:1,yaw:0};
  const mesh=forestMeshData([p],()=>[{center:[4,2,0],size:[2,2,2],shade:'#808080',yaw:Math.PI/2,roll:Math.PI/2}],true);
  assert.deepEqual([...mesh.positions.slice(0,3)],[3,3,-1]);
  assert(Math.abs(mesh.normals[1]-1)<1e-6);
});

test('real R2 surfaces: reversible single-owner town / mountain, LOD hysteresis and full retirement',async()=>{
  const {surfaces}=await loadMountedFrontRidge({fetchBytes:async u=>Uint8Array.from(readFileSync('public'+u.split('?')[0])).buffer});
  const groups=forestTiles(surfaces);
  assert.equal(new Set(groups.flatMap(g=>g.trees)).size,source.length);
  const canvas={id:'c-ridge',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},
    getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
  const device=new NullGraphicsDevice(canvas), app=new Application(canvas,{graphicsDevice:device});
  const initial=new Set(device.buffers), support=new SupportIndex(), lease=createRidgeTreeLeases(app,support,surfaces);
  const ids=new Set(surfaces.keys()), centre={east:480,north:416};
  const active=()=>app.root.find(e=>e.name.startsWith('original-front-forest:')&&e.enabled).map(e=>e.name);
  try {
    lease.sync(ids);
    for(const d of ['town','mountain','summit','mountain','town']){
      lease.update(d,centre); lease.sync(ids); lease.update(d,centre);
      const expected=groups.filter(g=>g.domain===d);
      assert.equal(active().length,expected.length);
      const trees=new Set(expected.flatMap(g=>g.trees));
      for(const p of source){
        const hits=support.bodyBlockingSurfaces({...p,radius:.27,standH:p.height});
        assert.equal(hits.length,trees.has(p)&&p.kind!=='shrub'?1:0);
        if(hits.length)assert.equal(hits[0].domainId,d);
      }
    }
    for(const [distance,tier] of [[113,'near'],[114,'far'],[90,'far'],[89,'near']] as const){
      lease.update('town',{...centre,north:416-distance});
      assert.deepEqual(active().filter(n=>n.endsWith('448-398/7,6')),['original-front-forest:'+tier+':front-r2/town/d-r30-ridge-448-398/7,6']);
    }
    lease.sync(new Set());
    assert.equal(active().length,0);
    assert.deepEqual(new Set(device.buffers),initial);
    lease.sync(ids);lease.update('town',centre);
    assert(active().length>0);
    lease.destroy();lease.destroy();
    assert.deepEqual(new Set(device.buffers),initial);
  }finally{lease.destroy();app.destroy()}
});
