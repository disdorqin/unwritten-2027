import {BoxGeometry,Group,Mesh,MeshLambertMaterial,MeshBasicMaterial,RingGeometry,DoubleSide} from 'three';
import {guardianBody,guardianTargets,type GuardianView} from '../../../src/shared/vault-guardian-protocol.js';
/** Palace-local geometry, reused by browser and server ray caster. */
export function mountR30VaultGuardian(parent:Group,read:()=>GuardianView|undefined,readOpen:()=>boolean){
 const root=new Group();root.name='vault-guardian';parent.add(root);
 const body=new Group();root.add(body);
 const geo=new BoxGeometry(),stone=new MeshLambertMaterial({color:0x596570}),dark=new MeshLambertMaterial({color:0x343c45}),trim=new MeshLambertMaterial({color:0x8997a2}),ice=new MeshLambertMaterial({color:0x69adcd,emissive:0x145479,emissiveIntensity:.55}),gold=new MeshLambertMaterial({color:0xaa9a72,emissive:0x6c4d1b,emissiveIntensity:.5});
 function block(name:string,e:number,y:number,n:number,w:number,h:number,d:number,mat=stone,parent:Group=body){
  const b=new Mesh(geo,mat);b.name=name;b.position.set(e,y,-n);b.scale.set(w,h,d);parent.add(b);return b;
 }
 for(const side of [-1,1]){
  block('guardian/foot',side*1.05,.35,-.3,1.46,.7,1.96,dark);
  block('guardian/shin',side*1.05,1.07,0,1.25,1.45,1.48);
  block('guardian/thigh',side*1.05,2.55,.12,1.45,1.72,1.5);
  for(let i=0;i<3;i++)block('guardian/leg-band',side*1.05,.65+i*.44,-.8,1.27,.09,.16,trim);
 }
 block('guardian/hip',0,3.25,.12,3.25,1.18,2.05,dark);
 block('guardian/torso',0,4.65,0,3.45,2.1,2.45);
 block('guardian/neck',0,5.95,0,.93,.8,1,trim);
 block('guardian/head',0,6.75,-.03,1.85,1.3,1.64);
 block('guardian/brow',0,7.28,-.72,1.98,.25,.4,dark);
 for(const side of [-1,1])block('guardian/eye',side*.43,6.8,-.88,.45,.19,.08,ice);
 const arms=[-1,1].map(side=>{
  const arm=new Group();arm.position.set(side*2.03,5.2,0);body.add(arm);
  block('guardian/shoulder',side*.42,.1,0,1.7,1.42,1.9,trim,arm);
  block('guardian/arm',side*.58,-1.05,-.05,1.3,1.65,1.42,stone,arm);
  block('guardian/fist',side*.63,-2.16,-.08,1.58,1.2,1.58,dark,arm);
  return arm;
 });
 // Lower-front exposed joints and core channels are genuine intersectable
 // surfaces; their coordinates are shared with the host, not client markers.
 const targets=guardianTargets.map(t=>{
  const m=block(t.id,t.east,t.height-guardianBody.height,t.north-guardianBody.north,.62,.54,.25,t.kind==='joint'?gold:ice);
  return {t,m};
 });
 const warningMaterial=new MeshBasicMaterial({color:0xe0aa66,transparent:true,opacity:.38,depthWrite:false,side:DoubleSide});
 const sweepGeo=new RingGeometry(.8,9,48,1,-Math.PI*5/12,Math.PI*5/6);
 const sweep=new Mesh(sweepGeo,warningMaterial);sweep.name='guardian/sweep-warning';sweep.rotation.x=-Math.PI/2;sweep.rotation.z=-Math.PI/2;sweep.position.set(0,guardianBody.height+.055,-guardianBody.north);root.add(sweep);
 const throwGeo=new RingGeometry(1.7,2,40),throwRing=new Mesh(throwGeo,warningMaterial);throwRing.name='guardian/throw-warning';throwRing.rotation.x=-Math.PI/2;root.add(throwRing);
 // Original forecourt fire reserve (-2.6,100.8,-2.4). The stand
 // 1.3m to its east stays clear and has the same registered radius.
 const fire=new Group();fire.name='vault-recovery-fire';fire.position.set(-2.6,-2.4,-100.8);parent.add(fire);
 for(let i=0;i<8;i++){const a=i*Math.PI/4;block('fire-ring-stone',Math.cos(a)*.45,.12,Math.sin(a)*.45,.25,.24,.25,dark,fire);}
 const fireMat=new MeshLambertMaterial({color:0xd98b40,emissive:0xfc9d29,emissiveIntensity:1.4});
 for(let i=0;i<5;i++)block('fire-coal',Math.sin(i*2)*.18,.17+i*.08,Math.cos(i*2)*.17,.17,.32,.17,fireMat,fire);
 function sync(){
  const v=read(),open=readOpen(),yielded=open||v?.pose==='yielded'||v?.pose==='yielding';
  root.visible=!!v||open;
  body.position.set(yielded?5:0,guardianBody.height,-guardianBody.north);
  body.scale.set(1,(yielded||v?.pose==='kneeling') ? .68 : 1,1);
  body.rotation.y=yielded?-.36:0;
  const stage=v?.stage??1;stone.color.setHex(stage===1?0x596570:stage===2?0x728e9d:0x4d5863);
  for(const {t,m} of targets){
   m.visible=!yielded&&v?.pose==='fighting'&&(stage===1?t.kind==='joint':stage===2?t.kind==='armour':t.kind==='stone-core'||t.kind==='ice-core');
   m.material=t.kind==='joint'||t.kind==='stone-core'?gold:ice;
   const lit=stage!==3||v?.coreWindow==='both'||v?.coreWindow===(t.kind==='stone-core'?'stone':'ice');
   if(stage===3&&m.visible&&!lit)m.material=dark;
  }
  arms.forEach((a,i)=>{a.rotation.z=v?.warning?.kind==='sweep'?(i===0?-.85:.85):0;});
  sweep.visible=!yielded&&v?.warning?.kind==='sweep';
  const impact=v?.warning?.kind==='throw'?v.warning.impact:undefined;throwRing.visible=!yielded&&!!impact;
  if(impact)throwRing.position.set(impact[0],impact[2]+.06,-impact[1]);
 }
 sync();
 // Static trunk footprint; the yielded guardian visibly vacates the doorway.
 function blocks(e:number,n:number,r:number){if(!root.visible)return false;return Math.hypot(Math.max(0,Math.abs(e-body.position.x)-1.8),Math.max(0,Math.abs(n-123)-1.25))<r;}
 return {root,sync,blocks,dispose(){root.removeFromParent();fire.removeFromParent();fireMat.dispose();geo.dispose();sweepGeo.dispose();throwGeo.dispose();for(const m of [stone,dark,trim,ice,gold,warningMaterial])m.dispose();}};
}
