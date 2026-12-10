/** Offline provenance replay only. The checkout and all historical envelopes remain read-only.
 * Run from the repository root: node tools/asset-pipeline/export-legacy/replay-original-upper-tile.mjs
 * Rebuilds Q1 V with its original 64m tiler/LOD kernel, and C S from the same original cut.
 * Does not write production data or grant traversal. Requires installed project dependencies. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,cpSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const root=process.cwd(),tmp=mkdtempSync(join(tmpdir(),'uw4-upper-return-')),sha=x=>createHash('sha256').update(x).digest('hex');
const rd=(base,path)=>readFileSync(join(base,path));
const script='tools/asset-pipeline/export-legacy/',q=script+'q1/q1-crater-capture.mjs',c=script+'c-crater-compile.mjs';
const donor='tools/voxel-tavern/town-blockout/',lamp=donor+'town-c2-crater-warm-light-chain.ts',kernel=donor+'town-c-r30-return-shaft-trial.ts';
const model='public/models/world-v4/legacy/',upper='original-upper-tile-r1/',q1='q1/crater/',side='c/crater-r1/0.-1.collision.json';
const trusted=[[q,'5a4e70b7670b57792f937ecfdc5ddeb8a6e8dd25a69993638cc0731ae8c86d29'],[c,'f17a82141e5c50892655d3c7e38566fd391eac162a674c6aafae6eb3bb16ea5f'],[lamp,'5506cb97aaf4f4ed0bf33d1a44d46c399bc702e0a73afadc4f021ddebf8da7e6'],[kernel,'2dac8b9be44d7fc2600c73bead30005cfd9cf0102daea97f2a64acb3284f04a2']];
const clean=p=>rd(root,p).toString().replaceAll('\r\n','\n');
const write=(p,content)=>{const dest=join(tmp,p);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,content);};
const patch=(s,find,replacement)=>{assert.equal(s.split(find).length,2,'unexpected source arrangement: '+find);return s.replace(find,replacement)};
const sideData=raw=>JSON.parse(gunzipSync(Buffer.from(JSON.parse(raw).data,'base64')));
try{
 for(const [p,h] of trusted)assert.equal(sha(clean(p)),h,'source identity changed '+p);
 cpSync(join(root,'tools/voxel-tavern'),join(tmp,'tools/voxel-tavern'),{recursive:true,dereference:true});
 // Only installed dependencies are shared. Every source, fixture and output
 // path is private, so the donor's --write cannot traverse into the checkout.
 for(const d of ['src','docs','assets-source/world-v4/legacy/q1/collision'])
  cpSync(join(root,d),join(tmp,d),{recursive:true,dereference:true});
 for(const n of ['uw.crater.meteor-crater.floor-worklight.01.glb','uw.crater.meteor-crater.interior-dressing.01.glb']){
  const p='assets-source/world-v4/legacy/glb/'+n;write(p,rd(root,p));}
 symlinkSync(resolve(root,'node_modules'),join(tmp,'node_modules'),process.platform==='win32'?'junction':'dir');
 write('LICENSE',rd(root,'LICENSE'));
 write(lamp,patch(clean(lamp),'floorPoint(6.6, 5.8)','floorPoint(9.6, 5.8)')); // same complete fixture and runtime emitter
 const geom=JSON.parse(rd(root,model+'original-return-r1/manifest.json')).geometry;
 const cut="const ret=road.group.getObjectByName('meteor-crater-walk-mesh');\nconst cut=cutR30ReturnSurface(ret,"+JSON.stringify(geom.axis)+","+geom.yaw+"); if(cut.changed!==145||Math.abs(cut.removed-4.84)>1e-8)throw Error('unexpected original aperture');ret.geometry=cut.geometry;\n";
 const srcImport=(up)=>"import {cutR30ReturnSurface} from '"+up+"/voxel-tavern/town-blockout/town-c-r30-return-shaft-trial.ts';\n";
 const pathFix=clean(q).replaceAll('ROOT.pathname.slice(1)','fileURLToPath(ROOT)');
 write(q,"import {fileURLToPath} from 'node:url';\n"+srcImport('../../..')+patch(pathFix,'const surfaceGroup = ',cut+'const surfaceGroup = '));
 write(c,srcImport('../..')+patch(patch(clean(c),'const anchor=road.anchor',cut+'const anchor=road.anchor'),
  '2e205406e2fd42e51459bda56c6e27eac65e2dc78087f84d035864c83ef29a93','4fa90279037d6aed919421cd33ee30434f34c14cc9773e786883cf4669ff84c2'));
 const run=(script,args)=>execFileSync(process.execPath,['--import','tsx',script,...args],{cwd:tmp,maxBuffer:20*1024*1024,encoding:'utf8'});
 run(q,['--write']);
 const outputs=run(c,['all']).trim().split('\n').map(JSON.parse);
 for(let lod=0;lod<3;lod++){const name='q1-crater.0.-1.lod'+lod+'.glb';assert(rd(tmp,model+q1+name).equals(rd(root,model+upper+name)),'rebake differs: '+name);}
 const row=outputs.find(x=>x.uri==='/models/world-v4/legacy/'+side),baked=sideData(row.raw);
 const physical=sideData(rd(root,model+upper+'0.-1.collision.json'));
 const original=JSON.parse(rd(root,model+'original-return-r1/upper-support-r1.json'));const {east:e,north:n,height:h}=original.axis,a=original.apertureSide/2;
 baked.colliders.push(...original.worldBoxes.map(b=>({min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]})),
  {min:[e-a,n-a,geom.bottom.height],max:[e+a,n+a,h+3],yawRadians:original.yaw});
 assert.deepEqual(physical,baked,'C lower/upper exact support receipt drift');
 for(const r of outputs.filter(x=>x.uri.endsWith('.collision.json')&&x!==row))
  assert.deepEqual(sideData(r.raw),sideData(rd(root,'public'+r.uri)),'unrelated C collision changed: '+r.uri);
 console.log('Original upper return replay: 3/3 historical-kernel visuals byte-identical; target C contents identical, 49/49 remaining C tiles unchanged.');
}finally{rmSync(tmp,{recursive:true,force:true});}
