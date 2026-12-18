import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Application,Entity,NullGraphicsDevice,type RenderComponent} from 'playcanvas';
import {clocktowerLanternPosts,createOriginalClocktowerLanterns} from '../../src/client/engine/world/original-clocktower-lanterns';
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

test('the real native renderer contains both original batches before acquiring either blocker',async()=>{
 const canvas={id:'clocktower-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},
  getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const support=new SupportIndex(),errors:unknown[]=[];
 const h=createOriginalClocktowerLanterns(app,support,e=>errors.push(e));
 const initial=new Set(device.buffers);
 const p=pin.posts[0]!,q={domainId:'town',east:p.east,north:p.north,standH:p.ground,supportHeight:p.ground,radius:.27};
 const root=()=>app.root.findByName('original-clocktower-east-lanterns');
 const waitFrame=()=>new Promise<void>(resolve=>setTimeout(resolve,10));
 try {
  h.update((_,n)=>n===p.north);
  assert(!root());assert(!support.bodyBlocked(q));
  h.update(()=>true);h.update(()=>false);
  await waitFrame();
  assert(!root());assert(!support.bodyBlocked(q));
  h.update(()=>true);
  for(let i=0;i<150&&!root()&&!errors.length;i++)await waitFrame();
  assert.deepEqual(errors,[]);
  const mounted=root();
  assert(mounted instanceof Entity&&mounted.enabled);
  const renders=mounted.findComponents('render') as RenderComponent[];
  assert.deepEqual(renders.map(r=>r.meshInstances?.[0]?.mesh?.primitive[0]?.count),[2880,1152]);
  assert.equal(support.diagnostics.analyticSurfaces,2);
  assert(support.bodyBlocked(q));
  h.update(()=>false);
  assert(!root());assert(!support.bodyBlocked(q));assert.deepEqual(new Set(device.buffers),initial);
 }finally{h.dispose();app.destroy();}
});
