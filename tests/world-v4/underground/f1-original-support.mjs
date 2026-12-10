// Tests use the exact reviewed historical collision code on every clean checkout.
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const ab='fb73264e8ae0e297b3fe50337d66d9ed42459059';
const support='src/client/engine/physics/support.ts',sidecar='src/client/engine/physics/collision-sidecar.ts';
const tempRoot=resolve('.evidence');
mkdirSync(tempRoot,{recursive:true});
const pin=mkdtempSync(join(tempRoot,'f1-support-'));
process.once('exit',()=>rmSync(pin,{recursive:true,force:true}));
writeFileSync(join(pin,'package.json'),'{"type":"module"}');
for(const file of [support,sidecar,'src/shared/world-v4/coordinates.ts','src/shared/world-v4/schema.ts','tools/voxel-tavern/town-blockout/engine-perf/physics/collision-index.ts']){
 const f=join(pin,file);mkdirSync(dirname(f),{recursive:true});
 writeFileSync(f,execFileSync('git',['show',ab+':'+file]));
}
export const {SupportIndex}=await import(pathToFileURL(join(pin,support)).href);
export const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(join(pin,sidecar)).href);
