import {expect,type Page} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalFirstShaftManifestPin,verifyOriginalFirstShaftManifest} from '../../src/client/engine/world/original-first-shaft';
import {createOriginalMineReturnLink} from '../../src/client/engine/physics/original-mine-return-link';
import {verifyOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
import {execFileSync} from 'node:child_process';
type Aim={east:number;north:number;height:number};
export function prepareDeepMineAims():Aim[]{
  const script="import {surveyOriginalMineRoutes,compactSurveyChain} from './tests/world-v4/original-mine-route-survey.ts';const s=await surveyOriginalMineRoutes();try{const r=s.rows.find(x=>x.name==='secondShaft');if(!r||r.closestMetres>=.2)throw Error('second shaft route not certified');console.log(JSON.stringify(compactSurveyChain(r.chain)));}finally{s.release();}";
  const chain=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:60_000,maxBuffer:4*1024*1024}).trim()) as Aim[];
  if(!Array.isArray(chain)||chain.length<2||!chain.every(p=>Number.isFinite(p.east)&&Number.isFinite(p.north)&&Number.isFinite(p.height)))throw Error('invalid deep route aims');
  return chain;
}

type Walk=(east:number,north:number,tolerance:number)=>Promise<void>;
export async function visitFirstMine(page:Page,walk:Walk,dir:string,floor:{east:number;north:number},face:(yaw:number)=>Promise<void>,deepAims?:Aim[]){
  const button=page.locator('#scene-interact');
  const read=()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice,p=s.sim.pose,c=s.presence,d=c.currentDomain;
    const hit=s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24});
    return {domain:d,revision:c.domainRevisionValue,connected:c.currentStatus==='connected',pose:{...p},
      winchShown:!document.getElementById('shaft-winch')?.hidden,support:hit?.canonicalId,h:hit?.topH,blocked:s.sim.blockedCount,
      ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12)&&p.grounded&&!s.sim.needsEscape,
      open:c.firstShaftPresentation?.coverOpen,turns:c.firstShaftWinchOffer?.turns,
      offers:c.undergroundDepartureOffers.map((a:any)=>({kind:a.kind,mode:a.mode,target:a.targetDomain})),
      trip:c.undergroundProtectedTrip?.kind,receipt:c.protectedArrival?.receipt?.kind,
      target:c.protectedArrival?.targetDomain,locked:c.legacyTransportLocked,
      label:document.getElementById('scene-interact')?.textContent,inputActive:s.input.state.active,
      pointerLock:document.pointerLockElement?.id??null,activeElement:(document.activeElement as HTMLElement|null)?.id??null,
      shaftButton:{hidden:!!document.getElementById('shaft-winch')?.hidden,disabled:!!(document.getElementById('shaft-winch') as HTMLButtonElement|null)?.disabled},
      recentLogs:s.log.slice(-12)};
  });
  const steps:Record<string,unknown>={};
  const mark=async(name:string)=>{
    steps[name]=await read();
    await writeFile(resolve(dir,'first-mine.json'),JSON.stringify(steps,null,2));
    console.log('FIRST_MINE',name,JSON.stringify(steps[name]));
  };
  // Plan on the live floor only. A graph edge merely aims the keyboard walk.
  async function acrossFloor(east:number,north:number){
    const path=await page.evaluate(goal=>{
      const s=(window as any).__uw4Slice,start=s.sim.pose,domainId='west';
      type Point={east:number;north:number};
      const clear=(a:Point,b:Point)=>{
        const count=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.14));
        for(let i=1;i<=count;i++){
          const east=a.east+(b.east-a.east)*i/count,north=a.north+(b.north-a.north)*i/count;
          if(Math.hypot(east+120,north-185)<2.85)return false;
          const p=s.support.query({domainId,east,north,heightH:start.height+.25,maxDrop:.5});
          if(!p||s.support.bodyBlocked({domainId,east,north,standH:p.topH,supportHeight:p.topH,radius:.48}))return false;
        }
        return true;
      };
      const frontier:Point[]=[start],parent=new Map<Point,Point>(),seen=new Set<string>();
      const dist=(p:Point)=>Math.hypot(p.east-goal.east,p.north-goal.north);
      while(frontier.length&&seen.size<5000){
        frontier.sort((a,b)=>dist(b)-dist(a));
        const p=frontier.pop()!;
        if(dist(p)<5&&clear(p,goal)){
          const route:Point[]=[goal];
          for(let q:Point|undefined=p;q;q=parent.get(q))route.unshift(q);
          const out:Point[]=[];
          for(let i=0;i<route.length-1;){
            let j=route.length-1;
            while(j>i+1&&!clear(route[i],route[j]))j--;
            out.push(route[j]);i=j;
          }
          return out;
        }
        for(const dx of [-.5,0,.5])for(const dn of [-.5,0,.5]){
          const q={east:p.east+dx,north:p.north+dn},key=q.east+','+q.north;
          if(seen.has(key)||(!dx&&!dn)||!clear(p,q))continue;
          seen.add(key);parent.set(q,p);frontier.push(q);
        }
      }
      return [];
    },{east,north});
    console.log('FLOOR_WALK',path);
    expect(path.length,'continuous support around floor obstacles').toBeGreaterThan(0);
    for(const p of path)await walk(p.east,p.north,.14);
  }
  const ride=async(kind:string,target:string,rev:number,h:number,label=kind)=>{
    const offer=async()=>(await read()).offers.find((o:any)=>o.kind===kind&&o.target===target)?.mode;
    await expect.poll(offer,{timeout:20000}).toMatch(/^(call|board)$/);
    if(await offer()==='call'){await expect(button).toContainText('呼叫升降笼');await button.click();}
    await expect.poll(offer,{timeout:40000}).toBe('board');
    await expect(button).toContainText('乘坐升降笼',{timeout:30000});
    await mark(label+'-board');
    const started=Date.now();
    await button.click();
    await expect.poll(async()=>(await read()).trip,{timeout:15000}).toBe(kind);
    await expect.poll(async()=>{const x=await read();return x.locked&&x.target===target&&x.receipt===kind;},{timeout:45000}).toBe(true);
    await mark(label+'-receipt');
    expect(Date.now()-started).toBeGreaterThanOrEqual(24500);
    await expect(button).toContainText('确认受理抵达');
    await button.click();
    await expect.poll(async()=>{
      const x=await read();
      return x.connected&&x.domain===target&&x.revision===rev&&!x.locked&&x.ready&&Math.abs(x.h-h)<.025;
    },{timeout:45000}).toBe(true);
    if(kind==='first-shaft'){
      await expect.poll(()=>page.evaluate(()=>{
        const app=(window as any).__uw4Slice.host.app;
        return app.root.findByName('original-town-directional-key')?.enabled;
      }),{timeout:8000}).toBe(true);
      steps.mineLight=await page.evaluate(()=>{
        const app=(window as any).__uw4Slice.host.app;
        return {ambient:app.scene.ambientLight.toString(),key:app.root.findByName('original-town-directional-key').light.intensity};
      });
    }
    await mark(label+'-land');
    if(kind==='first-shaft')expect(await page.evaluate(()=>
      (window as any).__uw4Slice.loader.getSlot('original-lower-return-mine-cut')?.state)).toBe('mounted');
    await page.screenshot({path:resolve(dir,label+'-land.png')});
  };
  try{
    await mark('floor');
    // Approach around the west of the well. Wait through a real server night cycle.

    const manifest=await readFile('public'+originalFirstShaftManifestPin.uri);
    const {geometry}=await verifyOriginalFirstShaftManifest(Uint8Array.from(manifest).buffer);
    await acrossFloor(geometry.winch.east,geometry.winch.north);
    await mark('handle');
    // The server may already offer zero turns while the mounted handle is
    // still hidden. A keydown at that point is deliberately ignored.
    await expect(page.locator('#shaft-winch')).toBeVisible({timeout:620000});
    await page.locator('#app-canvas').click({position:{x:640,y:400}});
    await page.keyboard.down('e');
    try{await expect.poll(async()=>(await read()).open,{timeout:18000}).toBe(true);}
    finally{await page.keyboard.up('e');}
    await mark('open');
    // The south side of the lip leaves clearance for the full capsule.
    await walk(geometry.shaft.east,geometry.shaft.north-2.30,.145);
    await ride('first-shaft',geometry.pool.domainId,2,geometry.bed.floor);
    const bytes=await readFile('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json');
    const policy=await verifyOriginalReturnRoom(Uint8Array.from(bytes).buffer);
    const initial=await read(),route=createOriginalMineReturnLink(policy,'survey').waypoints;
    const exit=route[1]!;
    const expectedYaw=Math.atan2(exit.east-initial.pose.east,exit.north-initial.pose.north);
    const angle=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
    expect(Math.abs(angle(initial.pose.yaw-expectedYaw)),'fresh descent faces the original gallery, not the surface shaft heading').toBeLessThan(.025);
    // Real mouse input only. Keep the same accepted bed and capture both sides
    // of the entrance for visual review, without mutating sim or planting a checkpoint.
    for(const [name,delta] of [['left',-.65],['right',.65],['forward',0]] as const){
      await face(expectedYaw+delta);
      const view=await read();
      expect(Math.abs(angle(view.pose.yaw-expectedYaw-delta))).toBeLessThan(.025);
      expect(view.domain).toBe(initial.domain);expect(view.revision).toBe(initial.revision);
      expect(Math.hypot(view.pose.east-initial.pose.east,view.pose.north-initial.pose.north)).toBeLessThan(.01);
      expect(view.ready).toBe(true);await mark('first-shaft-view-'+name);
      await page.screenshot({path:resolve(dir,'first-shaft-view-'+name+'.png')});
    }
    if(process.env.UW4_MINE_OWNER_PROBE==='1'){
      const inventory=await page.evaluate(()=>{
        const s=(window as any).__uw4Slice, app=s.host.app;
        return app.root.findComponents('render').flatMap((r:any)=>{
          if(!r.enabled||!r.entity.enabled)return [];
          const ancestry:string[]=[];
          for(let e=r.entity;e;e=e.parent){
            if(!e.enabled)return [];
            ancestry.unshift(e.name);
          }
          return [{ancestry,meshes:r.meshInstances.filter((m:any)=>m.visible).map((m:any)=>({
            material:m.material.name, type:m.material.constructor.name,
            center:[m.aabb.center.x,m.aabb.center.y,m.aabb.center.z],
            extent:[m.aabb.halfExtents.x,m.aabb.halfExtents.y,m.aabb.halfExtents.z]
          }))}];
        });
      });
      await writeFile(resolve(dir,'first-shaft-render-owners.json'),JSON.stringify(inventory,null,2));
      for(const [label,name] of [['mine-cut','original-lower-return-mine-cut.scene'],['room','original-lower-return-receiving-room.scene']] as const){
        const changed=await page.evaluate(name=>{
          const app=(window as any).__uw4Slice.host.app;
          const owner=app.root.findByName(name);
          if(!owner?.enabled)return false;
          (window as any).__uw4MineOwnerProbe=owner;
          owner.enabled=false;
          return true;
        },name);
        if(!changed)continue;
        try{
          await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
          await page.screenshot({path:resolve(dir,'first-shaft-without-'+label+'.png')});
        }finally{
          await page.evaluate(()=>{
            const w=window as any;
            w.__uw4MineOwnerProbe.enabled=true;
            delete w.__uw4MineOwnerProbe;
          });
        }
      }
      const after=await read();
      expect(after.domain).toBe(initial.domain);
      expect(after.revision).toBe(initial.revision);
      expect(Math.hypot(after.pose.east-initial.pose.east,after.pose.north-initial.pose.north)).toBeLessThan(.01);
      expect(Math.abs(after.pose.height-initial.pose.height)).toBeLessThan(.025);
    }
    const deep=process.env.UW4_FRIEND_MINE_DEEP==='1';
    if(deep){
      expect(deepAims?.length??0).toBeGreaterThan(1);
      const chain=deepAims!;
      {
        await writeFile(resolve(dir,'first-mine-deep-aims.json'),JSON.stringify(chain,null,2));
        // The graph only supplies keyboard aim points; no server seed or pose mutation.
        // The authored survey lattice is 0.2 m; requiring a 9 cm stop at
        // every corner is below one browser simulation step and makes a
        // keyboard-only walker oscillate across valid points indefinitely.
        // Keep the real capsule/support solver in charge and use the same
        // sub-lattice tolerance as the independently traversed floor route.
        for(const p of chain.slice(1))await walk(p.east,p.north,.14);
        await mark('natural-second-shaft-upper');
        await ride('lift','underground/mine-2',3,-140,'second-shaft-down');
        await ride('lift','underground/mine',4,-91,'second-shaft-up');
        // Return traversal has the same 20 cm survey lattice and browser
        // integration step as the outbound leg; keep both direction stops at
        // the same 14 cm tolerance so a reachable point cannot oscillate
        // forever below one simulation step.
        for(const p of chain.slice(0,-1).reverse())await walk(p.east,p.north,.14);
        await mark('natural-second-shaft-return');
      }
    }
    for(const p of route.slice(1))await walk(p.east,p.north,.14);
    await ride('return-shaft',geometry.shaft.domainId,deep?5:3,geometry.shaft.height);

    await acrossFloor(floor.east,floor.north);
  }finally{await mark('last');}
}
