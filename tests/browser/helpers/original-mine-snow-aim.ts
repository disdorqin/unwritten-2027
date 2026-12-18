import {expect,type Page} from '@playwright/test';

/** Trusted mouse aims at the real animated mesh. No command sets player pose. */
export async function aimAtOriginalMineCreature(page:Page,id:string){
 for(let attempt=0;attempt<7;attempt++){
    const aim=await page.evaluate(id=>{
     const s=(window as any).__uw4Slice,p=s.sim.pose,e=s.host.app.root.findByTag('original-mine-creature:'+id)[0];
     const m=e?.findComponents('render').flatMap((r:any)=>r.meshInstances??[]).filter((m:any)=>m.visible)
      .sort((a:any,b:any)=>b.aabb.halfExtents.lengthSq()-a.aabb.halfExtents.lengthSq())[0];
     const center=m?.aabb.center;if(!center)return;
     const dx=center.x-p.east,dn=-center.z-p.north,yaw=Math.atan2(dx,dn)-p.yaw;
     return {yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch:Math.atan2(center.y-p.height-1.65,Math.hypot(dx,dn))-p.pitch};
    },id);
    expect(aim,'rendered original actor for audiovisual aiming').toBeTruthy();
    if(Math.abs(aim!.yaw)<.019&&Math.abs(aim!.pitch)<.019)break;
    await page.mouse.move(640,400);await page.mouse.down();
    await page.mouse.move(640+Math.max(-400,Math.min(400,Math.round(-aim!.yaw/.002))),
     400+Math.max(-330,Math.min(330,Math.round(aim!.pitch/.002))),{steps:4});
    await page.mouse.up();
   }
}
