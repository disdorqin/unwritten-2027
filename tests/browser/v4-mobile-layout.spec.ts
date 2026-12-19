import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import ts from 'typescript';

const haveNoGameCode=(html:string)=>html.replace(/<script type="module"[^<]*<\/script>/g, '');

// A layout fixture strips the game modules, so explicitly select its life-cycle
// state. Releasing it here tests hit targets, not the host's admission gate.
async function showLayout(page:Page,phase:'before-boot'|'after-release'){
  await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
  const cover=page.locator('#loading-cover');
  await expect(cover).toBeVisible();
  if(phase==='after-release')await cover.evaluate(el=>(el as HTMLElement).hidden=true);
}

for (const [width, height] of [[320, 568], [360, 780], [390, 844], [844, 390]] as const) {
  test(`4.0 touch controls do not overlap at ${width}×${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: {width,height}, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await showLayout(page,'before-boot');
      const cover=page.locator('#loading-cover');
      const hit=(id:string)=>page.locator('#'+id).evaluate(el=>{const b=el.getBoundingClientRect();return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id;});
      expect(await hit('game-fullscreen')).toBe('game-fullscreen');
      expect(await hit('touch-jump')).toBe('loading-cover');
      await cover.evaluate(el=>(el as HTMLElement).hidden=true); // emulate the host's completed release
      await page.locator('#scene-interact').evaluate(button => {
        (button as HTMLButtonElement).hidden = false;
        button.textContent = 'E · 确认受理抵达 underground/mine-2';
      });
      const jump = await page.locator('#touch-jump').boundingBox();
      const action = await page.locator('#scene-interact').boundingBox();
      expect(jump).not.toBeNull();
      expect(action).not.toBeNull();
      expect(action!.height).toBeGreaterThanOrEqual(48);
      expect(action!.x + action!.width).toBeLessThanOrEqual(jump!.x - 8);
      const target = await page.evaluate(b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id, jump!);
      expect(target).toBe('touch-jump');
      const full = await page.locator('#game-fullscreen').boundingBox();
      expect(full).not.toBeNull();
      expect(full!.height).toBeGreaterThanOrEqual(48);
      const fullscreenHit = await page.evaluate(b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id, full!);
      expect(fullscreenHit).toBe('game-fullscreen');
      await expect(page.locator('#town-brand')).toBeVisible();
      await expect(page.locator('#desktop-enter')).toBeHidden();
      await expect(page.locator('#help .desktop-hint')).toBeHidden();
      await expect(page.locator('#help .touch-hint')).toBeVisible();
    } finally {
      await context.close();
    }
  });
}


async function installFullscreenControl(page:Page){
  const content=ts.transpileModule(await readFile('src/client/engine/player/game-fullscreen.ts','utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
  }).outputText;
  await page.addScriptTag({type:'module',content});
}

test('fullscreen keeps the canvas and desktop UI, and exits on the next click',async ({page})=>{
  await showLayout(page,'after-release');
  await installFullscreenControl(page);
  const button=page.locator('#game-fullscreen');
  await expect(button).toHaveAttribute('aria-pressed','false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.fullscreenElement===document.documentElement)).toBe(true);
  await expect(page.locator('#touch-jump')).toBeHidden();
  await expect(page.locator('#app-canvas')).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','false');
  expect(await page.evaluate(()=>document.fullscreenElement)).toBeNull();
});

test('unsupported mobile fullscreen leaves the game playable and shows an explanation',async ({page})=>{
  await showLayout(page,'after-release');
  await page.evaluate(()=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false});
    Object.defineProperty(document,'webkitFullscreenEnabled',{value:false});
  });
  await installFullscreenControl(page);
  await page.locator('#game-fullscreen').click();
  await expect(page.locator('#game-fullscreen-status')).toContainText('可以继续在浏览器内玩');
  await expect(page.locator('#app-canvas')).toBeVisible();
});

test('mobile presents one contextual action and the real hold progress without desktop key labels',async ({browser})=>{
  const context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await showLayout(page,'after-release');
    const source=await readFile('src/client/engine/player/scene-interaction-hud.ts','utf8');
    const js=ts.transpileModule(source+`
      window.paintInteraction=createSceneInteractionHud(
        document.getElementById('scene-interact'),document.getElementById('shaft-winch'),
        document.getElementById('touch-reticle'),()=>matchMedia('(pointer: coarse)').matches);
    `,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
    await page.addScriptTag({type:'module',content:js});
    const update=async(label:string,turns?:number)=>page.evaluate(
      ([l,t])=>(window as any).paintInteraction(l,t),[label,turns] as const);
    await update('');
    await expect(page.locator('#touch-reticle')).toBeHidden();
    await update('E · 登乘1号车厢');
    await expect(page.locator('#scene-interact')).toHaveText('登乘1号车厢');
    await expect(page.locator('#touch-reticle')).toBeVisible();
    await update('E · 登乘1号车厢',1.5);
    await expect(page.locator('#scene-interact')).toBeHidden();
    await expect(page.locator('#shaft-winch')).toHaveText('按住绞盘');
    await expect(page.locator('#shaft-winch')).toHaveAttribute('aria-label',/50%/);
    expect(await page.locator('#shaft-winch').evaluate(el=>el.style.getPropertyValue('--hold-progress'))).toBe('50%');
    const jump=await page.locator('#touch-jump').boundingBox(),winch=await page.locator('#shaft-winch').boundingBox();
    expect(winch!.x+winch!.width).toBeLessThan(jump!.x);
    await update('');
    await expect(page.locator('#shaft-winch')).toBeHidden();
    await expect(page.locator('#touch-reticle')).toBeHidden();
  }finally{await context.close()}
});

test('real touch moves forward, looks without drift, and discards old fingers on blur or rotation', async ({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await showLayout(page,'after-release');
    const {build}=await import('esbuild');
    const bundled=await build({stdin:{contents:`
      import {InputBridge,releaseOnTouchRotation} from './src/client/engine/player/input';
      import {LocalWalkSim,applyWalkCamera,walkInputFrom} from './src/client/engine/player/walk-sim';
      import {SupportIndex} from './src/client/engine/physics/support';
      import {Entity} from 'playcanvas';
      const direction=new LocalWalkSim({east:0,north:0,height:0},new SupportIndex()),camera=new Entity();
      window.townLookEast=mouse=>{
        direction.restoreHeading(0);
        const state={mouse,leftStick:[0,0],rightStick:[0,0],keys:[]};
        applyWalkCamera(camera,direction.update(1/60,walkInputFrom(state,1/60)));
        return camera.forward.x;
      };
      const input=new InputBridge({canvas:document.getElementById('app-canvas'),stickFeedback:document.getElementById('touch-stick-feedback')});
      const resume=()=>input.resumeFromUserGesture();
      document.getElementById('app-canvas').addEventListener('pointerdown',resume,true);
      window.rotationReleases=0;
      releaseOnTouchRotation(()=>{++window.rotationReleases;input.release()});
      window.resumeTownInput=resume;
      window.readTownInput=()=>{input.update();return input.state};
    `,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser'});
    // This headless launcher reports zero screen coordinates for CDP touch.
    // Supply viewport coordinates in the fixture only; keep native trusted
    // touch events and the unchanged PlayCanvas input/actual camera pipeline.
    await page.evaluate(()=>{
      for(const [screen,client] of [['screenX','clientX'],['screenY','clientY']] as const){
        const getter=Object.getOwnPropertyDescriptor(MouseEvent.prototype,screen)!.get!;
        Object.defineProperty(PointerEvent.prototype,screen,{configurable:true,get(this:PointerEvent){
          const value=getter.call(this);return this.pointerType==='touch'&&value===0?this[client]:value;
        }});
      }
    });
    await page.addScriptTag({content:bundled.outputFiles[0]!.text});
    await page.evaluate(()=>{(window as any).uxTrace=[];for(const event of ['pointerdown','pointermove','pointerup','pointercancel','pointerleave'])document.addEventListener(event,e=>{const p=e as PointerEvent;(window as any).uxTrace.push([event,p.pointerId,p.clientX,p.screenX,(p.target as HTMLElement).id]);},true);});
    const tap=await context.newCDPSession(page);
    const touch=(type:'touchStart'|'touchMove'|'touchEnd',points:{x:number;y:number;id:number}[])=>tap.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    const read=()=>page.evaluate(()=>(window as any).readTownInput());
    const l={x:90,y:630,id:1},up={...l,y:590},r={x:282,y:420,id:2};
    await touch('touchStart',[l]);
    await touch('touchMove',[up]);
    expect((await read()).leftStick[1]).toBeGreaterThan(.4);
    await expect(page.locator('#touch-stick-feedback')).toBeVisible();
    await touch('touchStart',[up,r]);
    await touch('touchMove',[up,{...r,x:324}]);
    await page.waitForFunction(()=>(window as any).uxTrace.some((row:any[])=>row[0]==='pointermove'&&row[2]>310),{},{timeout:3500});
    const moved=await read();
    expect(moved.leftStick[1]).toBeGreaterThan(.4);
    const nativeTrace=JSON.stringify(await page.evaluate(()=>(window as any).uxTrace));
    expect(moved.mouse[0],nativeTrace).toBeGreaterThan(-270);
    expect(moved.mouse[0],nativeTrace).toBeLessThan(-235);
    expect(await page.evaluate(mouse=>(window as any).townLookEast(mouse),moved.mouse)).toBeGreaterThan(.4);
    expect((await read()).mouse[0]).toBe(0);
    await touch('touchMove',[up,{...r,x:282}]);
    await page.waitForFunction(()=>(window as any).uxTrace.some((row:any[])=>row[0]==='pointermove'&&row[2]===282));
    const swipedLeft=await read();
    expect(swipedLeft.mouse[0]).toBeGreaterThan(235);
    expect(await page.evaluate(mouse=>(window as any).townLookEast(mouse),swipedLeft.mouse)).toBeLessThan(-.4);
    expect((await read()).mouse[0]).toBe(0);
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    expect((await read()).active).toBe(false);
    // A fresh HUD press may resume while the old canvas thumbs have not lifted.
    await page.evaluate(()=>(window as any).resumeTownInput());
    await touch('touchMove',[{...up,y:560},{...r,x:335}]);
    await page.waitForFunction(()=>(window as any).uxTrace.some((row:any[])=>row[0]==='pointermove'&&row[2]===335));
    const afterBlur=await read();
    expect(Math.hypot(...afterBlur.leftStick)).toBe(0);
    expect(afterBlur.mouse).toEqual([0,0]);
    await touch('touchEnd',[]);
    // A first fresh thumb must work on the same press that resumes the canvas.
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await touch('touchStart',[{...l,id:3}]);
    await touch('touchMove',[{...up,id:3,y:550}]);
    await page.waitForFunction(()=>(window as any).readTownInput().leftStick[1]>.4);
    expect((await read()).leftStick[1]).toBeGreaterThan(.4);
    // Android Chromium can maintain a live pointer ID across rotation, without a pointercancel.
    await tap.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,screenWidth:844,screenHeight:390,
      deviceScaleFactor:1,mobile:true,screenOrientation:{type:'landscapePrimary',angle:90}});
    await page.waitForFunction(()=>(window as any).rotationReleases===1);
    await page.evaluate(()=>screen.orientation.dispatchEvent(new Event('change')));
    expect(await page.evaluate(()=>(window as any).rotationReleases)).toBe(1);
    await touch('touchMove',[{x:110,y:200,id:3}]);
    expect((await read()).active).toBe(false);
    expect(Math.hypot(...(await read()).leftStick)).toBe(0);
    await touch('touchEnd',[]);
    await touch('touchStart',[{x:110,y:280,id:4}]);
    await touch('touchMove',[{x:110,y:210,id:4}]);
    await page.waitForFunction(()=>(window as any).readTownInput().leftStick[1]>.4);
    await touch('touchEnd',[]);
    await expect(page.locator('#touch-stick-feedback')).toBeHidden();
    const released=await read();
    expect(Math.hypot(...released.leftStick)).toBe(0);
    expect(released.active).toBe(true);
  }finally{await context.close()}
});

test('rotating a notched viewport keeps fullscreen, jump, actions and flight buttons inside the safe area',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await showLayout(page,'after-release');
    await page.evaluate(()=>{
      document.getElementById('legacy-pilot-controls')!.hidden=false;
      document.getElementById('scene-interact')!.hidden=false;
      document.getElementById('scene-interact')!.textContent='交互';
    });
    const cdp=await context.newCDPSession(page);
    for(const [width,height,left,right,top,bottom] of [[390,844,0,0,47,34],[844,390,47,47,0,21],[390,844,0,0,47,34]]){
      await page.setViewportSize({width,height});
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left,right,top,bottom}});
      for(const selector of ['#game-fullscreen','#town-chat-toggle','#touch-jump','#scene-interact','#legacy-pilot-controls button:visible']){
        for(const el of await page.locator(selector).all()){
          const box=(await el.boundingBox())!;
          expect(box.x,selector).toBeGreaterThanOrEqual(left);
          expect(box.x+box.width,selector).toBeLessThanOrEqual(width-right);
          expect(box.y,selector).toBeGreaterThanOrEqual(top);
          expect(box.y+box.height,selector).toBeLessThanOrEqual(height-bottom);
          expect(box.height,selector).toBeGreaterThanOrEqual(44);
          expect(await el.evaluate(e=>{
            const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          }),selector).toBe(true);
        }
      }
    }
  }finally{await context.close()}
});

test('idle pilot HUD creates no DOM mutations across 600 frames and still follows each lease change',async({page})=>{
  await showLayout(page,'after-release');
  const source=await readFile('src/client/engine/player/scene-interaction-hud.ts','utf8');
  await page.addScriptTag({type:'module',content:ts.transpileModule(source+
    "\nwindow.makePilotHud=createPilotHud;",{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText});
  const r=await page.evaluate(()=>{
    const panel=document.getElementById('legacy-pilot-controls')!;
    const buttons=[...panel.querySelectorAll<HTMLButtonElement>('button')];
    const watch=new MutationObserver(()=>{});
    watch.observe(panel,{attributes:true,attributeFilter:['hidden'],subtree:true});
    // Exact prior paint, with no pilot (the normal walking state).
    const old=()=>{panel.hidden=true;for(const btn of panel.querySelectorAll<HTMLButtonElement>('button[data-throttle]'))btn.hidden=true;};
    old();watch.takeRecords();
    for(let i=0;i<600;i++)old();
    const before=watch.takeRecords().length;
    const paint=(window as any).makePilotHud(panel);paint(undefined);watch.takeRecords();
    for(let i=0;i<600;i++)paint(undefined);
    const after=watch.takeRecords().length;
    const states=[];
    for(const mode of ['flight','sky-wing',undefined,'flight']){
      paint(mode);
      states.push([panel.hidden,...buttons.map(b=>b.hidden)]);
    }
    watch.disconnect();
    return {before,after,states};
  });
  console.log('MOBILE_PILOT_HUD_IDLE',r.before,r.after);
  expect(r.before).toBeGreaterThan(0);expect(r.after).toBe(0);
  expect(r.states).toEqual([[false,false,false,false],[false,true,true,true],[true,true,true,true],[false,false,false,false]]);
});

// Unlike the stripped layout fixtures, this one must use the ordinary built
// Presence host. No test toggles hidden, accepts a mock pose, or injects input.
test('ordinary touch entrance releases its own cover on a grounded rendered town frame', async({browser})=>{
  test.skip(!process.env.JA02_BASE_URL,'requires an isolated normal Presence host');
  const userAgent=browser.browserType().name()==='webkit'
    ?'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
    :'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36';
  const ctx=await browser.newContext({viewport:{width:854,height:393},isMobile:true,hasTouch:true,deviceScaleFactor:1,userAgent});
  try{
    const page=await ctx.newPage();
    await page.addInitScript(()=>{
      let seen=false;
      const observer=new MutationObserver(()=>{
        const c=document.getElementById('loading-cover');if(!c)return;
        if(!c.hidden){seen=true;return;}
        const s=(window as any).__uw4Slice;if(!seen||!s)return;
        const f=s.sampler.latestFrame,domain=s.presence.currentDomain,pose=s.sim.pose;
        const chunks=(s.report?.chunks??[]).filter((r:any)=>r.domainId===domain&&r.state==='mounted'&&r.runtime.sceneEntities>0);
        const roots=new Set(chunks.flatMap((r:any)=>s.loader.getSlot(r.chunkId)?.mounted?.roots??[]));
        const culled=s.host.app.scene.layers.getLayerById(0)?.getCulledInstances(s.camera.camera.camera);
        const visible=!!culled&&[culled.opaque,culled.transparent].some(b=>b.some((mesh:any)=>{for(let n=mesh.node;n;n=n.parent)if(roots.has(n))return true;return false;}));
        (window as any).__townFirstRelease={link:s.presence.currentStatus,domain,grounded:pose.grounded,rendered:f?.rendered,draws:f?.draws,visible,coveredWarm:s.startupPrewarm!==undefined};observer.disconnect();
      });
      observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
    });
    await page.goto(new URL('/?name=FirstTouch',process.env.JA02_BASE_URL!).href);
    await page.waitForFunction(()=>(window as any).__townFirstRelease);
    const actual=await page.evaluate(()=>(window as any).__townFirstRelease);
    expect(actual).toMatchObject({domain:'town',grounded:true,rendered:true,visible:true,coveredWarm:false});
    expect(['connected','polling']).toContain(actual.link);expect(actual.draws).toBeGreaterThan(0);
    for(const id of ['touch-jump','game-fullscreen']){
      expect(await page.locator('#'+id).evaluate(el=>{const b=el.getBoundingClientRect();return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id;})).toBe(id);
    }
    const start=await page.evaluate(()=>(window as any).__uw4Slice.sim.pose.height);
    await page.evaluate(()=>{
      (window as any).__webKitJump={max:(window as any).__uw4Slice.sim.pose.height,air:false};
      const collect=()=>{const q=(window as any).__uw4Slice.sim.pose,j=(window as any).__webKitJump;
        j.max=Math.max(j.max,q.height);j.air||=!q.grounded;requestAnimationFrame(collect);};requestAnimationFrame(collect);
    });
    await page.locator('#touch-jump').tap();
    await expect.poll(()=>page.evaluate(()=>(window as any).__webKitJump.air)).toBe(true);
    await page.waitForFunction(h=>{const p=(window as any).__uw4Slice.sim.pose;return p.grounded&&Math.abs(p.height-h)<.08;},start);
    const jump=await page.evaluate(()=>(window as any).__webKitJump);
    expect(jump.max-start).toBeGreaterThan(.18);
    await page.locator('#game-fullscreen').tap();
    await page.waitForFunction(()=>!!(document.fullscreenElement||(document as any).webkitFullscreenElement)
      ||!(document.getElementById('game-fullscreen-status') as HTMLElement).hidden);
    const screen=await page.evaluate(()=>({native:!!(document.fullscreenElement||(document as any).webkitFullscreenElement), explanation:!(document.getElementById('game-fullscreen-status') as HTMLElement).hidden}));
    expect(screen.native||screen.explanation).toBe(true);
    await expect(page.locator('#touch-jump')).toBeVisible();
    console.log('ORDINARY_MOBILE_TAP '+JSON.stringify({start,max:jump.max,landed:true,screen}));
    if(process.env.DAOT_FORMAL_TOUCH_JOURNEY==='1'&&browser.browserType().name()==='chromium'){
      // Ordinary game + actual Chromium touch events, not a DOM-only HUD
      // fixture. This measures the emulator/desktop GPU, not a phone.
      if(screen.native)await page.evaluate(async()=>{if(document.fullscreenElement)await document.exitFullscreen();});
      const cdp=await ctx.newCDPSession(page),outDir=resolve(process.env.JA02_EVIDENCE_DIR!);
      await mkdir(outDir,{recursive:true});
      const point=(x:number,y:number,id:number)=>({x,y,id});
      const touch=(type:'touchStart'|'touchMove'|'touchEnd',touchPoints:ReturnType<typeof point>[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const read=()=>page.evaluate(()=>{
        const s=(window as any).__uw4Slice,gd=s.host.app.graphicsDevice,gl=gd.gl,ext=gl?.getExtension('WEBGL_debug_renderer_info');
        return {pose:s.sim.pose,ready:s.worldGroundReady,domain:s.presence.currentDomain,draws:s.sampler.latestFrame?.draws??0,
          renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gd.renderer,backend:s.host.backend};
      });
      const first=await read(),errors:string[]=[];
      page.on('pageerror',e=>errors.push(String(e)));
      await page.evaluate(()=>{
        const g=window as any;g.__uw4RealTouchFrames={active:true,times:[]};
        let t=performance.now();
        const frame=(n:number)=>{const s=g.__uw4Slice;if(!g.__uw4RealTouchFrames.active)return;
          g.__uw4RealTouchFrames.times.push({gap:n-t,draws:s.sampler.latestFrame?.draws??0,ready:s.worldGroundReady});t=n;requestAnimationFrame(frame);};
        requestAnimationFrame(frame);
      });
      const left=point(150,270,1);
      await touch('touchStart',[left]);await touch('touchMove',[point(150,207,1)]);
      try{await expect.poll(async()=>{const p=(await read()).pose;return Math.hypot(p.east-first.pose.east,p.north-first.pose.north);},{timeout:3000,intervals:[25,50]}).toBeGreaterThan(.7);}
      finally{await touch('touchEnd',[]);}
      const moved=await read();let yaw=moved.pose.yaw,turned=0;
      for(let k=0;k<16&&Math.abs(turned)<2*Math.PI;k++){
        const right=point(586,162,10+k);await touch('touchStart',[right]);
        try{
          for(let i=1;i<=6;i++){await touch('touchMove',[point(586+i*17,162,right.id)]);await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())));}
        }finally{await touch('touchEnd',[]);}
        const current=(await read()).pose.yaw;turned+=Math.atan2(Math.sin(current-yaw),Math.cos(current-yaw));yaw=current;
      }
      const final=await read();
      // The lazily loaded ceremony audio panel used to cover this hit target
      // after the early first-frame taps had already passed.
      await expect(page.locator('[data-luna-audio]')).toBeVisible();
      const overlap=await page.evaluate(()=>{
        const box=document.querySelector('[data-luna-audio]')!.getBoundingClientRect();
        const jump=document.getElementById('touch-jump')!,j=jump.getBoundingClientRect();
        return {jumpOccluded:!(box.right<=j.left||box.left>=j.right||box.bottom<=j.top||box.top>=j.bottom),
         hit:jump.contains(document.elementFromPoint(j.x+j.width/2,j.y+j.height/2)),
         volumeVisible:!!document.querySelector('[data-luna-audio] input[type=range]'),
         volumeFits:box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight};
      });
      const raw=await page.evaluate(()=>{const f=(window as any).__uw4RealTouchFrames;f.active=false;return f.times;});
      const usable=raw.filter((f:any)=>f.ready&&f.draws>0).map((f:any)=>f.gap).sort((a:number,b:number)=>a-b);
      expect(usable.length,'actual rendered mobile-viewport frames').toBeGreaterThan(20);
      const report={scope:'formal loopback game; Chromium touch emulation on desktop GPU, not handset performance',viewport:{width:854,height:393},
        first,moved,final,turnedRadians:turned,firstRelease:actual,realJumpMax:jump.max,screen,
        jumpAndVolume:overlap,frames:usable.length,readyFrames:raw.filter((f:any)=>f.ready).length,nonDrawFrames:raw.filter((f:any)=>f.ready&&f.draws===0).length,p50Ms:usable[Math.floor(usable.length*.5)],p95Ms:usable[Math.floor(usable.length*.95)],
        p99Ms:usable[Math.floor(usable.length*.99)],over50Ms:usable.filter((ms:number)=>ms>50).length,errors};
      await writeFile(resolve(outDir,'ordinary-mobile-touch-journey.json'),JSON.stringify(report,null,2));
      await page.screenshot({path:resolve(outDir,'formal-mobile-landscape-tour.png')});
      console.log('FORMAL_MOBILE_JOURNEY '+JSON.stringify(report));
      expect(Math.abs(turned)).toBeGreaterThanOrEqual(2*Math.PI);expect(final.ready&&final.pose.grounded).toBe(true);
      expect(final.domain).toBe('town');expect(final.draws).toBeGreaterThan(0);expect(errors).toEqual([]);
      expect(overlap).toEqual({jumpOccluded:false,hit:true,volumeVisible:true,volumeFits:true});
    }
  }finally{await ctx.close();}
});

test('desktop entry does not intercept actions in a narrow no-primary-pointer viewport', async ({page})=>{
 await page.setViewportSize({width:704,height:448});
 await showLayout(page,'after-release');
 const entry=page.locator('#desktop-enter'),action=page.locator('#scene-interact'),winch=page.locator('#shaft-winch');
 await entry.evaluate(button=>{(button as HTMLButtonElement).hidden=false;(button as HTMLButtonElement).disabled=false;});
 await action.evaluate(button=>{(button as HTMLButtonElement).hidden=false;button.textContent='E · 挥镐击退骷髅矿工';});
 await winch.evaluate(button=>{(button as HTMLButtonElement).hidden=false;button.textContent='长按 E · 绞盘';});
 for(const compactEntryOffset of [undefined,'110px']){
  if(compactEntryOffset)await page.evaluate(b=>document.documentElement.style.setProperty('--desktop-entry-bottom',b),compactEntryOffset);
  const [enter,interact,hold]=await Promise.all([entry.boundingBox(),action.boundingBox(),winch.boundingBox()]);
  expect(enter).not.toBeNull();expect(interact).not.toBeNull();expect(hold).not.toBeNull();
  expect(interact!.y+interact!.height).toBeLessThanOrEqual(enter!.y-8);
  expect(hold!.y+hold!.height).toBeLessThanOrEqual(interact!.y-6);
  const hit=await action.evaluate(el=>{const b=el.getBoundingClientRect();return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id;});
  expect(hit).toBe('scene-interact');
 }
 await entry.evaluate(button=>(button as HTMLButtonElement).hidden=true);
 expect(await action.evaluate(el=>getComputedStyle(el).bottom)).toBe('28px');
});
