import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSpaceMissionTouchControls} from '../../../src/client/engine/player/space-mission-touch-controls';

class Button{
 dataset:Record<string,string>;
 handlers=new Map<string,Function[]>();
 captured=new Set<number>();
 constructor(code:string){this.dataset={spaceCode:code};}
 addEventListener(type:string,fn:Function){this.handlers.set(type,[...(this.handlers.get(type)??[]),fn]);}
 setPointerCapture(id:number){this.captured.add(id);}
 releasePointerCapture(id:number){this.captured.delete(id);this.fire('lostpointercapture',{});}
 fire(type:string,event:Record<string,unknown>){for(const fn of this.handlers.get(type)??[])fn(event);}
 replaceWith(){}
}
const codes=['KeyA','KeyW','KeyS','KeyD','KeyR','KeyF','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyZ','KeyX','Space'];
test('mobile flight buttons hold only while the accepted scene is active and release on cancellation/teardown',()=>{
 const buttons=codes.map(code=>new Button(code));let touch=true;
 const root={hidden:true,querySelectorAll:()=>buttons,remove(){}} as unknown as HTMLElement;
 const sent:string[]=[],released:string[]=[];
 const controls=createSpaceMissionTouchControls(root,{keyDown:code=>(sent.push('down:'+code),true),keyUp:code=>(released.push(code),true)},()=>touch);
 controls.update(true);assert.equal(root.hidden,false);
 const fire=buttons.at(-1)!;
 fire.fire('pointerdown',{isTrusted:true,button:0,pointerId:4,preventDefault(){}});
 assert.deepEqual(sent,['down:Space']);assert.equal(fire.captured.has(4),true);
 fire.fire('pointerup',{pointerId:4});assert.deepEqual(released,['Space']);assert.equal(fire.captured.size,0);
 fire.fire('pointerdown',{isTrusted:true,button:0,pointerId:5,preventDefault(){}});
 controls.update(false);assert.equal(root.hidden,true);assert.deepEqual(released,['Space','Space']);
 touch=false;controls.update(true);assert.equal(root.hidden,true);
 controls.destroy();
});
