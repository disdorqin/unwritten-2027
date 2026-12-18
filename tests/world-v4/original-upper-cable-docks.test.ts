import assert from 'node:assert/strict';
import test from 'node:test';
import {Box3,Group} from 'three';
import {readFileSync} from 'node:fs';
import {createTownD2R30Ropeway} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-ropeway';
import {summitDockFloor,summitDockRail} from '../../src/shared/summit-dock-shape';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {leaseOriginalUpperCableDocks} from '../../src/client/engine/physics/original-upper-cable-docks';

test('the fixed upper cable supports both terminal approaches and blocks original rails without granting a ride',()=>{
  const fixture=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/q1-upper-cable-source.json','utf8'));
  const {worldEastOffset:E,worldNorthOffset:N}=fixture.frame;
  const source=createTownD2R30Ropeway({arrivalHeight:347,controlPointSupports:false});
  const owner=new Group(), index=new SupportIndex(), upper={ready:true as const,ropeway:source};
  const query=(e:number,n:number,h:number,domainId='summit')=>index.query({east:E+e,north:N+n,heightH:h+.01,maxDrop:.02,domainId})?.topH;
  try {
    assert.throws(()=>leaseOriginalUpperCableDocks(index,upper),/mounted dock/);
    owner.add(source.group);
    const release=leaseOriginalUpperCableDocks(index,upper);
    try {
      assert.equal(index.diagnostics.analyticSurfaces,2);
      assert.throws(()=>leaseOriginalUpperCableDocks(index,upper),/already registered/);
      for(const dock of fixture.docks) {
        const actual=source.cable.ropes[dock.cabin]!.dock(dock.station);
        const equipment=source.group.getObjectByName('r30-dock-equipment-'+dock.station+'-'+dock.cabin);
        assert(equipment);
        const b=new Box3().setFromObject(equipment);
        assert(Math.abs(b.min.y-actual.board.height)<1e-5,'equipment foot floats above actual deck: '+dock.station+':'+dock.cabin);
        assert(Math.abs(b.max.y-actual.board.height-2.8)<1e-5,'roof not at 2.8 m above dock');
        for(const name of ['board','approach'] as const) {
          assert.deepEqual(actual[name],dock[name]);
          const {east:e,north:n,height:h}=actual[name];
          assert.equal(query(e,n,h),h); assert.equal(query(e,n,h,'town'),undefined);
          assert.equal(index.bodyBlocked({east:E+e,north:N+n,standH:h,radius:.27,domainId:'summit'}),false);
        }
      }
      let blocked=0,open=0,unsupported=0,supported=0;
      for(const d of source.decks) for(const h of [d.height-.05,d.height+.05,d.height+1.1])
        for(let x=-3;x<=3;x+=.25) for(let z=-3;z<=3;z+=.25) {
          const e=d.east+x*Math.cos(d.yaw)+z*Math.sin(d.yaw);
          const n=d.north+x*Math.sin(d.yaw)-z*Math.cos(d.yaw);
          const oracle=source.blocked(e,n,h,.27,1.8);
          if(summitDockRail(d,e,n,h,.27,1.8))assert(oracle,'fixed public rail not in the 3.6 source');
          const publicFloor=summitDockFloor(d,e,n);if(publicFloor!==undefined)assert.equal(source.supportAt(e,n),publicFloor);
          assert.equal(index.bodyBlocked({east:E+e,north:N+n,standH:h,radius:.27,domainId:'summit'}),oracle);
          if(oracle)blocked++;else open++;
          const support=source.supportAt(e,n);
          assert.equal(query(e,n,d.height),support);
          if(support===undefined)unsupported++;else supported++;
        }
      assert(blocked>0 && open>0 && unsupported>0 && supported>0);
      assert.equal(query(0,500,347),undefined); // no fake floor spanning the rope
      source.group.removeFromParent();
      const p=fixture.docks[0].board;
      assert.equal(query(p.east,p.north,p.height),undefined);
    } finally {release();release();}
    assert.equal(index.diagnostics.analyticSurfaces,0);
  } finally {source.dispose();}
});
