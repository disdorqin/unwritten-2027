import {startPresence} from '../src/presence/start';
import {createGoalBMountedPolicy} from './voxel-tavern/town-blockout/goal-b-mounted-policy';

// Production candidate only: a trusted TLS reverse proxy shares this
// network namespace. The authority never binds a public interface.
if(process.env.PRESENCE_PERSISTENT_GUESTS!=='on'||process.env.PRESENCE_UNIFIED_DOMAINS!=='on'||process.env.PRESENCE_HOST!=='127.0.0.1')
 throw Error('Mounted release requires explicit unified loopback and durable guest configuration');
const release=process.env.TOWN_RELEASE;
if(!release||!(/^[a-f0-9]{40}$/.test(release)))throw Error('Mounted release requires an exact source SHA');
const server=await startPresence((req,res)=>{
 if((req.method==='GET'||req.method==='HEAD')&&req.url==='/healthz'){
  res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});
  res.end(req.method==='HEAD'?undefined:'town-preview '+release);
 }else res.writeHead(404).end();
},undefined,{
 secureGuestCookie:true,
 wakeFrontOnStart:process.env.PRESENCE_WAKE_FRONT_ON_START==='on',
 createCablePolicy:async context=>{
  const mounted=await createGoalBMountedPolicy(context);
  if(!mounted.certification.front||!mounted.certification.rear||!mounted.certification.seam){
   mounted.dispose?.();throw Error('Mounted release requires actual certified two-line services and common seam');
  }
  console.log('Mounted release geometry:',JSON.stringify(mounted.certification));
  return mounted;
 }
});
console.log('Mounted release ready: '+server.address().port);
