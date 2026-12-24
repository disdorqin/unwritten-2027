import assert from 'node:assert/strict';
import { test } from 'node:test';
import {createFirstShaftWinchInput} from '../../src/client/engine/player/first-shaft-winch-input';
import { InputBridge, releaseOnTouchRotation, reloadCachedTouchHost } from '../../src/client/engine/player/input';
import { KeyboardMouseSource } from 'playcanvas';

// Real InputBridge and PlayCanvas desktop input; no renderer or simulated character pose.
test('a hidden page discards both live touch identities, pending drag and jump; only fresh gestures survive', () => {
  const win = Object.assign(new EventTarget(), { innerWidth: 390 });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {}, releasePointerCapture() {} });
  Object.assign(globalThis, { window: win, document: doc });
  const input = new InputBridge({ canvas: canvas as unknown as HTMLCanvasElement });
  const touch = (type: string, id: number, x: number, y: number) => canvas.dispatchEvent(Object.assign(new Event(type), {
    pointerType: 'touch', pointerId: id, clientX: x, clientY: y, screenX: x, screenY: y,
  }));
  try {
    touch('pointerdown',1,80,500); touch('pointermove',1,80,445);
    touch('pointerdown',2,250,300); touch('pointermove',2,280,300);
    input.update();
    assert.ok(input.state.leftStick[1] > .5);
    assert.ok(Math.abs(input.state.mouse[0]! + 30 * 2400 / 390) < 1e-6);
    input.update();
    assert.deepEqual(input.state.mouse,[0,0],'a stationary touch must not keep turning');
    input.setTouchJump(true);
    doc.hidden=true; doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(input.state.active,false);
    touch('pointermove',1,85,440); touch('pointermove',2,285,300);
    doc.hidden=false; doc.dispatchEvent(new Event('visibilitychange'));
    assert.equal(input.state.active,false);
    input.resumeFromUserGesture(); // e.g. a different finger presses a HUD button
    touch('pointermove',1,90,430); touch('pointermove',2,305,300);
    input.update();
    assert.equal(Math.hypot(...input.state.leftStick),0,'old thumb must not restart walking');
    assert.deepEqual(input.state.mouse,[0,0],'old drag must not kick the camera');
    assert.equal(input.state.touchJump,false);
    touch('pointerdown',3,90,510); touch('pointermove',3,90,440);
    touch('pointerdown',4,290,290); touch('pointermove',4,310,290);
    input.update();
    assert.equal(input.state.leftStick[1],1); assert.ok(Math.abs(input.state.mouse[0]! + 20 * 2400 / 390) < 1e-6);
    win.innerWidth=780;
    touch('pointermove',4,330,290);input.update();
    assert.ok(Math.abs(input.state.mouse[0]! + 20 * 2400 / 780) < 1e-6);
    input.update();assert.deepEqual(input.state.mouse,[0,0]);
  } finally {
    input.destroy(); Reflect.deleteProperty(globalThis,'document'); Reflect.deleteProperty(globalThis,'window');
  }
});

test('fresh physical key state survives dual Shift, short Space tap and rejects stale repeat after release', () => {
  const win=Object.assign(new EventTarget(),{innerWidth:1280});
  const doc=Object.assign(new EventTarget(),{hidden:false});
  const canvas=Object.assign(new EventTarget(),{setPointerCapture(){},releasePointerCapture(){}});
  Object.assign(globalThis,{window:win,document:doc});
  const input=new InputBridge({canvas:canvas as unknown as HTMLCanvasElement}),KEY=KeyboardMouseSource.keyCode;
  try{
    assert(input.keyboardDown('KeyW'));assert(input.keyboardDown('ShiftLeft'));assert(input.keyboardDown('ShiftRight'));
    input.keyboardUp('ShiftLeft');input.update();assert.equal(input.keyHeld(KEY.SHIFT),1);assert.equal(input.keyHeld(KEY.W),1);
    input.keyboardUp('ShiftRight');input.update();assert.equal(input.keyHeld(KEY.SHIFT),0);
    input.keyboardDown('Space');input.keyboardUp('Space');input.update();assert.equal(input.state.jump,1);input.update();assert.equal(input.state.jump,0);
    input.release();input.resumeFromUserGesture();assert(!input.keyboardDown('KeyW',true));input.update();assert.equal(input.keyHeld(KEY.W),0);
    // The engine's window keyboard source must not leak unadmitted keys into walking.
    win.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));input.update();assert.equal(input.keyHeld(KEY.W),0);
    assert(input.keyboardDown('ArrowUp'));input.update();assert.equal(input.keyHeld(KEY.UP),1);
    win.dispatchEvent(Object.assign(new Event('keyup'),{code:'ArrowUp'}));input.update();assert.equal(input.keyHeld(KEY.UP),0);
    assert(!input.keyboardDown('KeyE'));input.keyboardDown('KeyA');doc.dispatchEvent(new Event('focusin'));
    assert.equal(input.state.active,false);assert(input.state.keys.every(k=>k===0));
  }finally{input.destroy();Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(globalThis,'document');}
});

test('legacy touch orientation releases a held winch once; resizing or rotating a fine-pointer screen does not', () => {
  let coarse=true,releases=0;
  const win=Object.assign(new EventTarget(),{orientation:0,matchMedia:()=>({matches:coarse})});
  Object.assign(globalThis,{window:win});
  const point={east:0,north:0,height:0,yaw:0};
  const hold=createFirstShaftWinchInput({offer:()=>({sourceFoot:point,handle:point,revision:0,busy:false,turns:0}),
    send:()=>true,release:()=>{++releases;return true},now:()=>100});
  const off=releaseOnTouchRotation(()=>hold.stop());
  try {
    assert(hold.begin());
    win.dispatchEvent(new Event('resize'));assert(hold.active());
    win.orientation=90;win.dispatchEvent(new Event('orientationchange'));assert(!hold.active());assert.equal(releases,1);
    assert(hold.begin());win.dispatchEvent(new Event('orientationchange'));assert(hold.active());
    coarse=false;win.orientation=180;win.dispatchEvent(new Event('orientationchange'));assert(hold.active());
    off();coarse=true;win.orientation=0;win.dispatchEvent(new Event('orientationchange'));assert(hold.active());
  } finally {off();Reflect.deleteProperty(globalThis,'window')}
});


test('a destroyed cached touch host reboots exactly once on history restore, never on simple focus or fresh navigation', () => {
  let reloads=0, coarse=true;
  const win=Object.assign(new EventTarget(),{matchMedia:()=>({matches:coarse}),location:{reload:()=>{++reloads}}});
  Object.assign(globalThis,{window:win});
  const transition=(name:string,persisted:boolean)=>Object.assign(new Event(name),{persisted}) as PageTransitionEvent;
  try {
    for(const [cached,pointer,restored] of [[false,true,true],[true,false,true],[true,true,false]]) {
      coarse=pointer; reloadCachedTouchHost(transition('pagehide',cached));
      win.dispatchEvent(transition('pageshow',restored)); assert.equal(reloads,0);
    }
    coarse=true; reloadCachedTouchHost(transition('pagehide',true));
    win.dispatchEvent(new Event('focus')); assert.equal(reloads,0);
    win.dispatchEvent(transition('pageshow',true)); win.dispatchEvent(transition('pageshow',true));
    assert.equal(reloads,1);
  } finally { Reflect.deleteProperty(globalThis,'window'); }
});

test('desktop entry still focuses and resumes drag and physical keys without Pointer Lock', () => {
  const win = Object.assign(new EventTarget(), { innerWidth: 448 });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  let focused = 0;
  const canvas = Object.assign(new EventTarget(), { focus(){++focused;} });
  Object.assign(globalThis,{window:win,document:doc});
  const input=new InputBridge({canvas:canvas as unknown as HTMLCanvasElement});
  try {
    input.release('startup-cover-closed');
    assert.equal(input.supportsPointerLock,false);
    input.enterDesktop({isTrusted:false} as Event);
    assert.equal(input.state.active,false);
    input.enterDesktop({isTrusted:true} as Event);
    assert.equal(focused,1);
    assert.equal(input.state.active,true);
    assert.equal(input.pointerLocked,false);
    assert.equal(input.keyboardDown('KeyW'),true);
  } finally {
    input.destroy();
    Reflect.deleteProperty(globalThis,'window');
    Reflect.deleteProperty(globalThis,'document');
  }
});

test('first finger owns each side; rejected same-side touches and lost captures cannot steal the other side',()=>{
 const win=Object.assign(new EventTarget(),{innerWidth:400});
 const doc=Object.assign(new EventTarget(),{hidden:false});
 const captures=new Set<number>();
 const canvas=Object.assign(new EventTarget(),{setPointerCapture:(id:number)=>captures.add(id),hasPointerCapture:(id:number)=>captures.has(id),releasePointerCapture:(id:number)=>captures.delete(id)});
 Object.assign(globalThis,{window:win,document:doc});
 const input=new InputBridge({canvas:canvas as unknown as HTMLCanvasElement});
 const touch=(type:string,id:number,x:number,y:number)=>canvas.dispatchEvent(Object.assign(new Event(type),{pointerType:'touch',pointerId:id,clientX:x,clientY:y,screenX:x,screenY:y}));
 try{
  touch('pointerdown',1,80,300);touch('pointermove',1,80,230);input.update();assert.equal(input.state.leftStick[1],1);
  touch('pointerdown',2,130,280);touch('pointermove',2,130,400);touch('pointerup',2,130,400);input.update();assert.equal(input.state.leftStick[1],1);assert(!captures.has(2));
  touch('pointerdown',3,280,220);touch('pointermove',3,310,220);input.update();assert.equal(input.state.leftStick[1],1);assert.equal(input.state.mouse[0],-180);
  touch('pointerdown',4,350,220);touch('pointermove',4,370,220);touch('pointerup',4,370,220);input.update();assert.deepEqual(input.state.mouse,[0,0]);
  captures.delete(1);touch('lostpointercapture',1,80,230);touch('pointermove',3,320,220);input.update();assert.equal(Math.hypot(...input.state.leftStick),0);assert.equal(input.state.mouse[0],-60);assert(captures.has(3));
  touch('pointermove',1,80,200);touch('pointermove',2,130,200);input.update();assert.equal(Math.hypot(...input.state.leftStick),0);
  touch('pointerdown',5,80,300);touch('pointermove',5,80,265);input.update();assert.equal(input.state.leftStick[1],.5);
  touch('pointermove',3,340,220);captures.delete(3);touch('lostpointercapture',3,340,220);input.update();assert.deepEqual(input.state.mouse,[0,0]);assert.equal(input.state.leftStick[1],.5);
 }finally{input.destroy();Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(globalThis,'document');}
});
