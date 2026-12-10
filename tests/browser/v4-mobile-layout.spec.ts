import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import ts from 'typescript';

const haveNoGameCode=(html:string)=>html.replace(/<script type="module"[^<]*<\/script>/g, '');

for (const [width, height] of [[320, 568], [360, 780], [390, 844], [844, 390]] as const) {
  test(`4.0 touch controls do not overlap at ${width}×${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: {width,height}, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      const html = haveNoGameCode(await readFile('v4-slice.html', 'utf8'));
      await page.setContent(html);
      await page.locator('#scene-interact').evaluate(button => {
        (button as HTMLButtonElement).hidden = false;
        button.textContent = 'E · 确认受理抵达 underground/mine-2';
      });
      const jump = await page.locator('#touch-jump').boundingBox();
      const action = await page.locator('#scene-interact').boundingBox();
      expect(jump).not.toBeNull();
      expect(action).not.toBeNull();
      expect(action!.height).toBeGreaterThanOrEqual(44);
      expect(action!.x + action!.width).toBeLessThanOrEqual(jump!.x - 8);
      const target = await page.evaluate(b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id, jump!);
      expect(target).toBe('touch-jump');
      const full = await page.locator('#game-fullscreen').boundingBox();
      expect(full).not.toBeNull();
      expect(full!.height).toBeGreaterThanOrEqual(44);
      const fullscreenHit = await page.evaluate(b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id, full!);
      expect(fullscreenHit).toBe('game-fullscreen');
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

test('fullscreen keeps the canvas and touch controls, and exits on the next click',async ({page})=>{
  await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
  await installFullscreenControl(page);
  const button=page.locator('#game-fullscreen');
  await expect(button).toHaveAttribute('aria-pressed','false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.fullscreenElement===document.documentElement)).toBe(true);
  await expect(page.locator('#touch-jump')).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','false');
  expect(await page.evaluate(()=>document.fullscreenElement)).toBeNull();
});

test('unsupported mobile fullscreen leaves the game playable and shows an explanation',async ({page})=>{
  await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
  await page.evaluate(()=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false});
    Object.defineProperty(document,'webkitFullscreenEnabled',{value:false});
  });
  await installFullscreenControl(page);
  await page.locator('#game-fullscreen').click();
  await expect(page.locator('#game-fullscreen-status')).toContainText('可以继续在浏览器内玩');
  await expect(page.locator('#touch-jump')).toBeVisible();
});

test('mobile presents one contextual action and the real hold progress without desktop key labels',async ({browser})=>{
  const context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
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
    await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
    const {build}=await import('esbuild');
    const bundled=await build({stdin:{contents:`
      import {InputBridge,releaseOnTouchRotation} from './src/client/engine/player/input';
      const input=new InputBridge({canvas:document.getElementById('app-canvas'),stickFeedback:document.getElementById('touch-stick-feedback')});
      const resume=()=>input.resumeFromUserGesture();
      document.getElementById('app-canvas').addEventListener('pointerdown',resume,true);
      window.rotationReleases=0;
      releaseOnTouchRotation(()=>{++window.rotationReleases;input.release()});
      window.resumeTownInput=resume;
      window.readTownInput=()=>{input.update();return input.state};
    `,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser'});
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
    expect(moved.mouse[0],JSON.stringify(await page.evaluate(()=>(window as any).uxTrace))).toBeGreaterThan(20);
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
    await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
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
  await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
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
