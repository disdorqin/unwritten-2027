import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import type {Entity} from 'playcanvas';
import {clocktowerLanternPosts,createOriginalClocktowerLanterns} from '../../src/client/engine/world/original-clocktower-lanterns';
import type {PinnedHorizonPool} from '../../src/client/engine/world/pinned-horizon-visual';
import {SupportIndex} from '../../src/client/engine/physics/support';
import pin from '../../src/shared/original-clocktower-east-lanterns-pin.json';

test('original lantern payload and both precise pole footprints are pinned',()=>{
 const bytes=readFileSync('public'+pin.uri);
 assert.equal(bytes.length,pin.bytes);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
 const s=new SupportIndex();
 for(const p of clocktowerLanternPosts)s.registerSurface(p);
 for(const p of pin.posts){
  const q={domainId:'town',east:p.east,north:p.north,standH:p.ground,supportHeight:p.ground,radius:.27};
  assert(s.bodyBlocked({...q,east:p.east+.52}));
  assert(!s.bodyBlocked({...q,east:p.east+.54}));
  assert.equal(s.query({domainId:'town',east:p.east,north:p.north,heightH:p.ground+.5,maxDrop:1}),null);
 }
 assert.equal(s.bodyBlocked({domainId:'town',east:251,north:219,standH:12,supportHeight:12,radius:.27}),false);
});

test('lantern art and both original pole blockers appear and retire together',async()=>{
 const art={name:'test',enabled:true},roots=new Set<typeof art>(),s=new SupportIndex(),errors:unknown[]=[];
 const world={addChild:(sibling:typeof art)=>roots.add(sibling)} as unknown as Entity;
 let starts=0,retires=0;
 const pool={
  load:async()=>{starts++;return {instantiate:()=>art};},
  acquire:()=>true,release:()=>{retires++;},disposeInstance:()=>{roots.delete(art);},
 } as unknown as PinnedHorizonPool;
 const h=createOriginalClocktowerLanterns(world,pool,s,e=>errors.push(e));
 const p=pin.posts[0]!,q={domainId:'town',east:p.east,north:p.north,standH:p.ground,supportHeight:p.ground,radius:.27};
 h.update((_,n)=>n===p.north);
 assert.equal(starts,0);
 h.update(()=>true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(starts,1);
 assert.equal(art.enabled,false);
 assert(!s.bodyBlocked(q));
 h.update(()=>true);
 assert(art.enabled&&s.bodyBlocked(q));
 h.update(()=>false);
 assert(!s.bodyBlocked(q));
 assert.equal(roots.size,0);
 assert.equal(retires,1);
 assert.deepEqual(errors,[]);
 h.dispose();
});
