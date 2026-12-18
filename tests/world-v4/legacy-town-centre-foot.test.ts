import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLegacyTownTerrainSupportFactory} from '../../src/client/engine/physics/legacy-town-terrain';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {BODY_RADIUS,LocalWalkSim} from '../../src/client/engine/player/walk-sim';

test('original town terrain uses the centre foot; surrounding obstacles still block',()=>{
  const surface=createLegacyTownTerrainSupportFactory()({chunkId:'original-town-approach',
    bounds:{west:304,east:308,south:199,north:204,bottomH:4,topH:15},sourceCanonicalIds:[]});
  const index=new SupportIndex();index.registerSurface(surface);
  const origin={east:305.26,north:201.01,height:6.570805339813231,yaw:0,pitch:0,grounded:true};
  const witness={east:305.7433859043976,north:201.4933857777466};
  const centre=surface.sample(witness.east,witness.north)!;
  const rim=surface.sample(witness.east,witness.north-BODY_RADIUS)!;
  assert.ok(rim.heightH-centre.heightH>.44);
  assert.equal(index.query({...witness,north:witness.north-BODY_RADIUS,heightH:8,maxDrop:3,domainId:'town',rim:true}),null);
  const sim=new LocalWalkSim(origin,index);sim.setDomainId('town');
  for(let i=0;i<60;i++){
    const at=sim.update(1/60,{forward:.29,right:.29,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    assert.ok(at.grounded);
    assert.equal(at.height,surface.sample(at.east,at.north)?.heightH);
  }
  index.insert({id:'wall',canonicalId:'wall',domainId:'town',walkable:false,
    footprint:{west:witness.east+.1,east:witness.east+.2,south:witness.north-.1,north:witness.north+.1},
    bottomH:centre.heightH-.05,topH:centre.heightH+1.8});
  assert.ok(index.bodyBlocked({...witness,standH:centre.heightH,supportHeight:centre.heightH,radius:BODY_RADIUS,domainId:'town'}));
});

test('canonical plaza ground retains its actual mounted chunk identity for a protected landing',()=>{
  const index=new SupportIndex(),foot={domainId:'town',east:223,north:180,heightH:12.05,maxDrop:.1};
  const retire=index.registerSurface(createLegacyTownTerrainSupportFactory()({chunkId:'town-street',
    bounds:{west:222,east:224,south:179,north:181,bottomH:11,topH:13},sourceCanonicalIds:[]}));
  const hit=index.query(foot);
  assert.equal(hit?.topH,12);
  assert.equal(hit?.chunkId,'town-street');
  assert.equal(index.bodyBlocked({...foot,standH:12,supportHeight:12,radius:BODY_RADIUS}),false);
  retire();
  assert.equal(index.query(foot),null);
});
