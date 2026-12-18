import {test,expect} from '@playwright/test';
import {build} from 'esbuild';
/** Real browser events, same admission helper used by the ordinary v4 host.
 * Isolated input-only test; never acquires pointer lock or desktop fullscreen. */
test('desktop controls use fresh keys and drag only, release on focus and ignore shortcuts',async({page})=>{
 await page.setContent('<canvas id="game" tabindex="0" style="width:800px;height:400px;touch-action:none"></canvas><input id="chat"><button id="menu">Menu</button>');
 const b=await build({stdin:{contents:`
   import {InputBridge,admitWalkKey} from './src/client/engine/player/input';
   import {KeyboardMouseSource} from 'playcanvas';
   const canvas=document.getElementById('game'),input=new InputBridge({canvas});
   window.addEventListener('keydown',e=>admitWalkKey(e,canvas,input,true));
   canvas.addEventListener('pointerdown',e=>{if(e.isTrusted){canvas.focus({preventScroll:true});input.resumeFromUserGesture()}},true);
   window.readInput=()=>{input.update();const s=input.state,k=KeyboardMouseSource.keyCode;return {active:s.active,forward:s.keys[k.W],up:s.keys[k.UP],shift:s.keys[k.SHIFT],jump:s.jump,mouse:s.mouse,locked:!!document.pointerLockElement,release:input.releaseDiagnostic}};
 `,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser'});
 await page.addScriptTag({content:b.outputFiles[0].text});
 const read=()=>page.evaluate(()=>(window as any).readInput());
 await page.locator('#game').click({position:{x:100,y:100}});
 await page.keyboard.down('w');expect((await read()).forward).toBe(1);
 await page.keyboard.down('Shift');expect((await read()).shift).toBe(1);
 await page.keyboard.up('Shift');expect((await read()).shift).toBe(0);
 await page.keyboard.press('Escape');expect((await read()).active).toBe(false);expect((await read()).release.reason).toBe('escape');
 await page.keyboard.press('Shift');expect((await read()).active).toBe(false);
 await page.keyboard.down('w');expect((await read()).forward).toBe(0);expect((await read()).active).toBe(false);
 await page.keyboard.up('w');await page.keyboard.down('ArrowUp');expect((await read()).up).toBe(1);await page.keyboard.up('ArrowUp');
 await page.keyboard.press('Space');expect((await read()).jump).toBe(1);expect((await read()).jump).toBe(0);
 await page.keyboard.down('Control');await page.keyboard.press('w');await page.keyboard.up('Control');expect((await read()).forward).toBe(0);
 await page.keyboard.down('w');expect((await read()).forward).toBe(1);
 await page.locator('#chat').focus();expect((await read()).active).toBe(false);expect((await read()).release.reason).toBe('ui-focus');await page.keyboard.up('w');
 await page.keyboard.type('wasd');expect(await page.locator('#chat').inputValue()).toBe('wasd');expect((await read()).forward).toBe(0);
 await page.locator('#game').click({position:{x:100,y:100}});expect((await read()).active).toBe(true);
 await page.mouse.move(120,120);await page.mouse.down();await page.mouse.move(150,120);
 expect((await read()).mouse[0]).toBeGreaterThan(0);
 await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
 await page.mouse.move(180,120);await page.mouse.up();expect((await read()).mouse).toEqual([0,0]);
 await page.locator('#game').click({position:{x:100,y:100}});
 expect((await read()).mouse).toEqual([0,0]);expect((await read()).locked).toBe(false);
});

test('pointer-lock acquisition cannot send its browser cursor warp into the view',async({page})=>{
 await page.setViewportSize({width:1024,height:640});
 await page.setContent('<canvas id="game" tabindex="0" style="position:fixed;inset:0;width:100%;height:100%"></canvas><button id="enter" style="position:fixed;left:480px;top:560px;width:100px;height:60px">Enter</button>');
 const b=await build({stdin:{contents:`
   import {InputBridge,admitWalkKey} from './src/client/engine/player/input';
   import {KeyboardMouseSource} from 'playcanvas';
   const canvas=document.getElementById('game'),input=new InputBridge({canvas});
   let confirmed=false;
   window.rows=[];
   document.getElementById('enter').onclick=e=>input.enterDesktop(e);
   window.addEventListener('keydown',e=>admitWalkKey(e,canvas,input,true));
   document.addEventListener('pointerlockchange',()=>{confirmed=document.pointerLockElement===canvas;});
   document.addEventListener('mousemove',e=>{
    if(e.isTrusted&&document.pointerLockElement===canvas){
      input.update(); // sample at the native event edge, even before lockchange
      window.rows.push({confirmed,raw:[e.movementX,e.movementY],look:input.state.mouse.slice()});
    }
   });
   window.readInput=()=>{input.update();return {active:input.state.active,forward:input.state.keys[KeyboardMouseSource.keyCode.W],locked:input.pointerLocked};};
 `,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,platform:'browser'});
 await page.addScriptTag({content:b.outputFiles[0].text});
 await page.locator('#enter').click();
 await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.id)).toBe('game');
 await page.mouse.move(660,550,{steps:4});
 const rows=await page.evaluate(()=>(window as any).rows as {confirmed:boolean;raw:number[];look:number[]}[]);
 const early=rows.filter(r=>!r.confirmed);
 for(const sample of early)expect(sample.look).toEqual([0,0]);
 const read=()=>page.evaluate(()=>(window as any).readInput());
 await page.keyboard.down('w');expect((await read()).forward).toBe(1);await page.keyboard.up('w');
 await page.keyboard.press('Escape');await expect.poll(async()=>(await read()).locked).toBe(false);
 expect((await read()).active).toBe(false);
});
