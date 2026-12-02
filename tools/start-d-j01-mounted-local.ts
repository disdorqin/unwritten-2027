import {createReadStream} from 'node:fs';
import {stat,realpath} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startPresence} from '../src/presence/start';
import {createGoalBMountedPolicy} from './voxel-tavern/town-blockout/goal-b-mounted-policy';
/** Local candidate entry: serves the existing Vite production root and
 * installs real cable geometry into the ONE original Presence server.
 * No public bind, fixture unlock, second room service or browser automation. */
if(process.env.PRESENCE_PERSISTENT_GUESTS!=='on'||process.env.PRESENCE_UNIFIED_DOMAINS!=='on'||process.env.PRESENCE_HOST!=='127.0.0.1')
 throw Error('Explicit local unified persistent configuration required.');
const supplied=process.env.PRESENCE_LOCAL_WEB_DIR;
if(!supplied)throw Error('PRESENCE_LOCAL_WEB_DIR must identify a built town-preview directory.');
const root=await realpath(supplied),index=resolve(root,'town-blockout.html');
// Root public assets are not copied by the nested Vite build. Serve only
// the three approved public subtrees, never the repository or ledger root.
const publicRoot=await realpath(fileURLToPath(new URL('../public/',import.meta.url)));
const publicMounts=await Promise.all(['models','images/goal-world','licenses'].map(async name=>({prefix:'/'+name+'/',root:await realpath(resolve(publicRoot,name))})));
if(publicMounts.some(m=>!m.root.startsWith(publicRoot+sep)))throw Error('Public asset directory escapes the repository public root');
if(!(await stat(index)).isFile())throw Error('Build the ordinary town-preview entry first.');
const media:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.glb':'model/gltf-binary','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8','.b64':'text/plain; charset=utf-8'};
const server=await startPresence((req,res)=>{
 if(!['GET','HEAD'].includes(req.method??'')){res.writeHead(405).end();return;}
 let pathname:string;try{pathname=decodeURIComponent(new URL(req.url??'/','http://127.0.0.1').pathname);}catch{res.writeHead(400).end();return;}
 if(pathname==='/healthz'){
  const release=process.env.TOWN_RELEASE;
  if(!release||!(/^[a-f0-9]{40}$/.test(release))){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});
  res.end(req.method==='HEAD'?undefined:'town-preview '+release);return;
 }
 const mount=publicMounts.find(m=>pathname.startsWith(m.prefix));
 const base=mount?.root??root;
 const path=resolve(base,mount?pathname.slice(mount.prefix.length):pathname==='/'?'town-blockout.html':'.'+pathname);
 if(!path.startsWith(base+sep)){res.writeHead(404).end();return;}
 void realpath(path).then(async file=>{
  if(!file.startsWith(base+sep))throw Error('outside static mount');
  const info=await stat(file);if(!info.isFile())throw Error('not a file');
  res.writeHead(200,{'content-type':media[extname(file)]??'application/octet-stream','content-length':info.size});
  if(req.method==='HEAD')res.end();else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }).catch(()=>{if(!res.headersSent)res.writeHead(404).end();else res.destroy();});
},undefined,{wakeFrontOnStart:process.env.PRESENCE_WAKE_FRONT_ON_START==='on',createCablePolicy:async context=>{
 const mounted=await createGoalBMountedPolicy(context);
 console.log('Mounted cable geometry certification:',JSON.stringify(mounted.certification));
 return mounted;
}});
console.log('Local mounted town entry: http://127.0.0.1:'+server.address().port+'/');
