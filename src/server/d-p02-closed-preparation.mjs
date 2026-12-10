/** D's partial station resource intake. Explicitly NOT an entry-ready world.
 * Source manifest is frozen, compiled by the shared C compiler at startup.
 * Twelve missing mesh placements remain missing, not visual-only substitutes.
 */
import {readFileSync,realpathSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {buildCompiledRegistry} from '../../tools/asset-pipeline/export-legacy/compile-legacy-world.mjs';
import {exactPinnedJson} from './c-p01-pinned-json.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const path='assets-source/world-v4/space/d-p02-aperture-runtime-v1/closed-resource-selection.json';
export const dP02RegistryPin='383117ef03361be7b9694ea718ec4759e1420b767c5552bf4ae753ef4df77bde';
export function createDP02ClosedPreparation(root=process.cwd()){
 root=realpathSync(root);
 const pinned=exactPinnedJson(readFileSync(resolve(root,path)),'c707efa7a079479461e1999d422fe861214012bc7417b57fe508c827a78b9856');
 const s=JSON.parse(pinned);
 const count=s.chunks.reduce((n,c)=>n+c.instances.length,0);
 const ids=s.chunks.flatMap(c=>c.instances.map(i=>i.instanceId));
 if(s.id!=='d-p02-station-closed-resources'||s.entryAllowed!==false||s.authority!=='none'||s.chunks.length!==8||
    count!==33||new Set(ids).size!==33||s.missingPlacements.length!==12||s.missingPlacements.some(i=>ids.includes(i))||
    s.chunks.some(c=>!['candidate-weiyang-service','candidate-weiyang-tremor'].includes(c.domainId)||c.portals?.length))
    throw Error('D-P02 incomplete/invalid resource scope');
 // Checkout newline restoration is accepted only if the entire independently
 // frozen compiled registry reproduces its original SHA and exact length.
 const compile=readCollisionBytes=>buildCompiledRegistry(s.chunks,{assetRoot:root,publicRoot:resolve(root,'public/models'),sidecarRoot:root,sidecarBaseUrl:'/d-p02-source',includeCollisionIntegrity:true,readCollisionBytes});
 let registry=compile(undefined);
 if(sha(Buffer.from(JSON.stringify(registry)))!==dP02RegistryPin){
   registry=compile(file=>Buffer.from(readFileSync(file).toString('utf8').replaceAll('\r\n','\n')));
 }
 const bytes=Buffer.from(JSON.stringify(registry));
 if(sha(bytes)!==dP02RegistryPin||bytes.length!==36171||Object.keys(registry.sharedAssets).length!==24)
    throw Error('D-P02 compiled registry pin mismatch');
 const sourceFiles=new Map(),sourceBytes=new Map(),visualFiles=new Set();
 for(const a of Object.values(registry.sharedAssets)){
    const uri=a.collision.uri;
    if(!/^assets-source\/world-v4\/(?:space|review-d6-pre\/collision-v2)\/[a-zA-Z0-9_./-]+\.json$/.test(uri)||uri.split('/').some(x=>x==='.'||x==='..')||
        !a.collision.sha256||!a.collision.byteLength)throw Error('unapproved D-P02 S route: '+uri);
    const file=realpathSync(resolve(root,uri));
    if(!file.startsWith(root+sep))throw Error('D-P02 source escape');
    const b=exactPinnedJson(readFileSync(file),a.collision.sha256,a.collision.byteLength);
    sourceFiles.set('/d-p02-source/'+uri,file);
    sourceBytes.set('/d-p02-source/'+uri,b);
    for(const lod of a.visual.lods){
      if(!lod.uri.startsWith('/models/world-v4/space/')||!lod.sha256||!lod.byteLength||lod.uri.split('/').some(x=>x==='.'||x==='..'))
        throw Error('unapproved D-P02 V route: '+lod.uri);
      visualFiles.add(lod.uri);
    }
 }
 if(sourceFiles.size!==24)throw Error('D-P02 source closure count changed');
 return Object.freeze({bytes,sourceFiles,sourceBytes,visualFiles,registry,entryAllowed:false,authority:'none',missingPlacements:Object.freeze(s.missingPlacements)});
}
