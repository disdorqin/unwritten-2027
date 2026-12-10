/** Compose byte-pinned original transport content, never a parallel authority. */
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const source=resolve(process.argv[2]||'.'),out=resolve(process.argv[3]||'.'),url='/models/world-v4/legacy/',base='original-tour-r1/',legacy=join(source,'assets-source/world-v4/legacy'),dst=join(out,'public',url,base);
mkdirSync(dst,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex'),bytes=x=>Buffer.from(JSON.stringify(x)+'\n'),json=p=>JSON.parse(read(p)), emit=(name,raw)=>(write(join(dst,name),raw),raw);
const fixed=json(join(out,'assets-source/world-v4/legacy/q1/railway/station-origin/original-station.json'));
const reg={schemaVersion:1,domainId:'legacy-world',sharedAssets:{},sharedAssetDigests:{},sidecarBaseUrl:null,chunks:[]},resources=[];
function row(kind,uri,raw){const p={uri,sha256:sha(raw),bytes:raw.length,kind};resources.push(p);return {uri,sha256:p.sha256,byteLength:p.bytes};}
for(const rail of [true,false]){
 const input=json(join(legacy,rail?'q1/railway/town-rail.chunk.json':'town-landmark.chunk.json'));
 const a=input.assets.find(x=>rail?x.assetId.endsWith('.town-tour-railway.01'):x.assetId===fixed.assetId),id=a.assetId;
 const ci='uw.f1.original-tour.'+(rail?'track':'station'),i=input.instances.find(x=>x.assetId===id);
 const raw=read(join(legacy,rail?'q1/railway':'',a.visual.lods[0].uri));if(sha(raw)!==(rail?'d7230985df55252940b47200159fbb03a98d8bd0ba85aea6a5e14d8d680009c2':fixed.glbSha256))throw Error('original visual changed');
 Object.assign(a.visual.lods[0],row('V',url+(rail?'q1/railway/'+a.visual.lods[0].uri:base+'station.glb'),rail?raw:emit('station.glb',raw)));
 const collision=rail?read(join(legacy,'q1/railway',a.collision.uri)):emit('station.collision.json',bytes(fixed.collision));
 if(rail&&sha(collision)!=='23bb0d3327ab648556d5116109d7533488fa3a1b30f6373aba86598358e02426')throw Error('rail surface changed');
 Object.assign(a.collision,row('S',url+(rail?'q1/railway/'+a.collision.uri:base+'station.collision.json'),collision));
 i.chunkId=ci;if(!rail)i.transform=fixed.correctedTransform;
 const box=Object.fromEntries(['min','max'].map(k=>[k,a.visual.bounds[k].map((v,j)=>v+i.transform.position[j])]));
 reg.sharedAssets[id]=a;reg.sharedAssetDigests[id]=sha(JSON.stringify(a));reg.chunks.push({chunkId:ci,domainId:'town',bounds:box,assetIds:[id],instances:[i]});
}
const buf=emit('registry.json',bytes(reg)),env={schemaVersion:1,selectionId:'f1-original-tour-r1',candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:url+base+'registry.json',registrySha256:sha(buf),registryBytes:buf.length,chunkIds:reg.chunks.map(c=>c.chunkId),domains:['town'],counts:{chunks:2,instances:2,assets:2,resources:4},resources};
console.log(sha(emit('envelope.json',bytes(env))));
