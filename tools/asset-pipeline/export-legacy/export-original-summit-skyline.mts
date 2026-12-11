/** Export only the 3.6 already-authored town-facing, visual-only horizon. */
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Box3,BoxGeometry,Group,Mesh,MeshLambertMaterial} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {buildR31PublicSkyline} from '../../voxel-tavern/town-blockout/town-r31-public-skyline';
import {mainSummitSpec} from '../../voxel-tavern/town-blockout/main-summit-block';
import {worldBounds} from '../../voxel-tavern/town-blockout/town-extension';
import {townD2R30Spec} from '../../voxel-tavern/town-blockout/town-d2-r30-domain';

// GLTFExporter only needs the binary FileReader operation for this untextured asset.
class BinaryReader {
  result?: ArrayBuffer;
  onloadend?: () => void;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});
  }
}
Object.defineProperty(globalThis,'FileReader',{value:BinaryReader,configurable:true});
const root=new Group();root.name='main-summit-world-skyline';
const terrain=new Mesh(buildR31PublicSkyline(worldBounds.depth),new MeshLambertMaterial({fog:true,vertexColors:true}));
terrain.name='town-r31-public-grounded-horizon';root.add(terrain);
const plume=new Group();plume.name='summit-banner-cloud';
const cloud=new MeshLambertMaterial({color:'#eef2f5',fog:true});
for(let i=0;i<11;i++){
 const t=i/10,segment=new Mesh(new BoxGeometry(68,30*(1-t*.55),92*(1-t*.4)),cloud);
 segment.position.set(50+t*620,mainSummitSpec.summitHeight-6-t*46-Math.sin(t*9)*7,-1000+Math.sin(t*5)*16);
 plume.add(segment);
}
root.add(plume);
const bounds=new Box3().setFromObject(root);
const local={min:[bounds.min.x,-bounds.max.z,bounds.min.y],max:[bounds.max.x,-bounds.min.z,bounds.max.y]};
const position=[townD2R30Spec.worldAnchor.east,townD2R30Spec.worldAnchor.north,0];
const bytes=Buffer.from(await new GLTFExporter().parseAsync(root,{binary:true}) as ArrayBuffer);
const sha256=createHash('sha256').update(bytes).digest('hex');
const dest='assets-source/world-v4/legacy',chunkId='town-skyline',domainId='town';
const assetId='uw.town.town-skyline.original-r31-summit.01',uri='glb/'+assetId+'.glb';
const sourceRevision='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
writeFileSync(dest+'/'+uri,bytes);
writeFileSync(dest+'/'+chunkId+'.chunk.json',JSON.stringify({
 schemaVersion:1,chunkId,domainId,
 bounds:{min:local.min.map((val,i)=>val+position[i]!),max:local.max.map((val,i)=>val+position[i]!)},
 assets:[{schemaVersion:1,assetId,owner:'P0/original-town-skyline',revision:sha256.slice(0,16),kind:'fixed-static',
  source:{path:'tools/voxel-tavern/town-blockout/town-r31-public-skyline.ts',licenseId:'MIT',sourceRevision},
  visual:{lods:[{level:0,uri}],materialFamily:'original-r31-skyline',bounds:local},
  collision:{uri:'unresolved://original-r31-visual-only',supportRequired:false},anchors:[],dependencies:[]}],
 instances:[{instanceId:assetId+'.i01',assetId,chunkId,domainId,transform:{position,rotation:[0,0,0,1],scale:[1,1,1]}}],
},null,2)+'\n');
console.log({sha256,bytes:bytes.length,local,position,vertices:terrain.geometry.attributes.position!.count});
