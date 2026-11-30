import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Box3,Vector3,Mesh,Group} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {weiyangArtModelNames,type WeiyangArtKit,type WeiyangArtModelName,placeWeiyangArtModel} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-art-kit.ts';
import {mountWeiyangFinalArt} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-final-art';
import {createGoalBWeiyangLifeBand} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-life-band';
import {createGoalBWeiyangCanonCabins} from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';

const blobs=['2662e373e0176adbf830ab84d368472b4c64483c','3b9f2f2e2d38dcc39647277ea66f8efbe788f47b','460b015bb790f6775728f212bf9b71a9435a637d','a6241ed6a999694933c272cd5a0a60f5b88315b3','64ea6c8e2f4bf0e6ba4f654b81c84e72d7b712ac','96313ee508685903926ff60167a406c1850a16ac','a8f4cb6b1f482513abbf3edd47ae1725f550a5ec','b4c00e9d439616c886744aedd14ff8ecee8a2583'];
test('D-Art01 mounts the eight original GLBs and keeps frozen cabin support and doorway access',async()=>{
 const models=new Map<WeiyangArtModelName,Group>();const loader=new GLTFLoader();
 for(const [i,name] of weiyangArtModelNames.entries()){
   const bytes=Buffer.from(await readFile(new URL('../public/models/goal-world/B/weiyang/quaternius/'+name+'.glb.b64',import.meta.url),'utf8'),'base64');
   const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
   assert.equal(hash,blobs[i],name+' is the unmodified upstream GLB');
   const model=(await loader.parseAsync(Uint8Array.from(bytes).buffer,'')).scene;models.set(name,model);
   let count=0;model.traverse(o=>{if((o as Mesh).isMesh)count++;});assert.ok(count>1,name+' has actual imported multi-part geometry');
 }
 const kit:WeiyangArtKit={models,dispose(){}};
 const legacy=createGoalBWeiyangCanonCabins(),sample=createGoalBWeiyangCanonCabins(undefined,undefined,kit);
 const at=(port:{east:number;north:number;yaw:number},x:number,n:number)=>{
  const t=port.yaw+Math.PI;return [port.east+Math.cos(t)*x-Math.sin(t)*n,port.north+Math.sin(t)*x+Math.cos(t)*n] as const;
 };
 try{
  assert.deepEqual(sample.cabins.map(c=>c.port),legacy.cabins.map(c=>c.port));
  for(const id of ['bridge','reactor'] as const){
   const p=sample.cabins.find(c=>c.id===id)!.port;
   for(let n=.6;n<=4.6;n+=.1){
    const [e,z]=at(p,0,n);assert.equal(sample.floorHeightAt(e,z,id),legacy.floorHeightAt(e,z,id));
    assert.equal(sample.isWalkable(e,z,id,.28),true,id+' central path '+n);
   }
   const [e,z]=at(p,...(id==='bridge'?[3.7,4.96]:[0,6.72]) as [number,number]);
   assert.equal(sample.isWalkable(e,z,id,.28),false,id+' real equipment footprint');
  }
  for(const id of ['broadcast','captain','docking'] as const){
   const port=sample.cabins.find(c=>c.id===id)!.port;
   assert.ok(sample.group.getObjectByName('weiyang-final-art-'+id));
   for(let x=-4.8;x<=4.8;x+=.25)for(let n=-.8;n<=9.8;n+=.25){
    const [e,z]=at(port,x,n);
    assert.equal(sample.floorHeightAt(e,z,id),legacy.floorHeightAt(e,z,id));
    assert.equal(sample.isWalkable(e,z,id,.28),legacy.isWalkable(e,z,id,.28));
   }
  }
  const oldLife=createGoalBWeiyangLifeBand(),newLife=createGoalBWeiyangLifeBand();
  const lifeArt=mountWeiyangFinalArt(kit,[],newLife.group);
  try{
   assert.equal(lifeArt.groups.length,8);
   assert.equal(newLife.group.getObjectByName('life-engine-engine-service-console')?.visible,false);
   assert.ok(newLife.group.getObjectByName('life-engine-real-engine-service-console-0'));
   for(let e=296;e<=348;e+=.5)for(let n=247.5;n<=264.5;n+=.5){
    assert.equal(newLife.floorHeightAt(e,n),oldLife.floorHeightAt(e,n));
    assert.equal(newLife.isWalkable(e,n,.28),oldLife.isWalkable(e,n,.28));
   }
  }finally{lifeArt.dispose();oldLife.dispose();newLife.dispose();}
  const p=sample.cabins.find(c=>c.id==='reactor')!.port;
  assert.equal(sample.isWalkable(...at(p,2,6.72),'reactor',.28),true);
  assert.equal(sample.group.getObjectByName('reactor-core-shell')?.visible,false);
  assert.equal(legacy.group.getObjectByName('reactor-core-shell')?.visible,true);
  assert.ok(sample.group.getObjectByName('bridge-forward-console-3.7'));
  const original=models.get('Props_ComputerSmall')!;
  const geometries=new Set<unknown>();original.traverse(o=>{if((o as Mesh).isMesh)geometries.add((o as Mesh).geometry);});
  let reused=0;sample.group.getObjectByName('bridge-forward-console-3.7')!.traverse(o=>{if((o as Mesh).isMesh&&geometries.has((o as Mesh).geometry))reused++;});
  assert.ok(reused>1,'original GLB mesh geometry is reused, not replaced by primitive proxies');
  const testGroup=new Group(),fitted=placeWeiyangArtModel(kit,'Chair_3',testGroup,'test',[0,.55,0],[.7,1.1,.7],Math.PI);
  const size=new Box3().setFromObject(fitted).getSize(new Vector3());assert.ok(size.distanceTo(new Vector3(.7,1.1,.7))<1e-5);
  let disposed=false;const geometry=[...geometries][0] as Mesh['geometry'];geometry.addEventListener('dispose',()=>{disposed=true;});
  sample.dispose();assert.equal(disposed,false,'caller-owned GLB geometry remains available for other cabins');
 }finally{sample.dispose();legacy.dispose();for(const m of models.values())m.traverse(o=>{const p=o as Mesh;if(p.isMesh){p.geometry.dispose();for(const mat of Array.isArray(p.material)?p.material:[p.material])mat.dispose();}});}
});
