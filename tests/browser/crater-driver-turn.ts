import {expect,type Page} from '@playwright/test';
/** Native drag-look through one exact rotation. Only the machine witnesses
 * are read; this does not set pose or claim actual mobile hardware. */
export async function cradleCraterTurnWindows(page:Page,expectedDomain:string,two=true){
  const mark=()=>page.evaluate(()=>{
   const w=window as any,app=w.__uw4Slice.host.app;
   if(w.__reviewTurnObserver)app.off('frameend',w.__reviewTurnObserver);
   const read=()=>w.__uw4Slice.sim.pose.yaw,active={last:read(),rotation:0};
   w.__reviewTurn=active;
   w.__reviewTurnObserver=()=>{const y=read();active.rotation+=Math.atan2(Math.sin(y-active.last),Math.cos(y-active.last));active.last=y;};
   app.on('frameend',w.__reviewTurnObserver);w.__uw4Perf.reset();return performance.now();
  });
  const measure=()=>page.evaluate(()=>{
   const w=window as any,s=w.__uw4Slice;
   s.host.app.off('frameend',w.__reviewTurnObserver);delete w.__reviewTurnObserver;
   const endMs=performance.now();
   const startup=s.startupPrewarm;
   return {endMs,rotation:w.__reviewTurn.rotation,pose:s.sim.pose,domain:s.presence.currentDomain,
    warmup:startup?{status:startup.status,steps:startup.steps,wallMs:startup.wallMs,error:startup.error}:null,perf:w.__uw4Perf.summary()};
  });
  const turn=async()=>{
   const startMs=await mark();
   for(let i=0;i<7;i++){
    await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(191,400,{steps:8});await page.mouse.up();
    await page.waitForTimeout(50);
   }
   await page.waitForTimeout(1000);
   const result=await measure();
   expect(result.domain).toBe(expectedDomain);expect(result.pose.grounded).toBe(true);
   expect(Math.abs(result.rotation)).toBeGreaterThan(6.1);
   expect(result.perf.q2.frame.active.frames).toBeGreaterThan(24);
   return {startMs,...result};
  };
  const first=await turn(),repeat=two?await turn():undefined;
  const startMs=await mark();await page.waitForTimeout(two?3500:1800);const idle={startMs,...await measure()};
 return {first,repeat,idle};
}
