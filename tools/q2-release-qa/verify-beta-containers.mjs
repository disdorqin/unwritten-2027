// Read-only post-start gate for a distinct, same-Docker-host 3.x and 4.x pair.
// Never print complete inspect output, credentials, or guest data.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const envKeys=['TOWN_RELEASE','JA02_TAG','UW4_MOUNTED_RELEASE','PRESENCE_GUEST_LEDGER_DIR','TOWN_NIGHT_BEACON_RECEIPT','TOWN_WEATHER_WARNING_RECEIPT','PRESENCE_SECURE_GUEST_COOKIE','PRESENCE_PERSISTENT_GUESTS'];
export const fmt='{"id":{{json .Id}},"image":{{json .Image}},"state":{{json .State.Status}},"running":{{json .State.Running}},"healthy":{{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}},"revision":{{json (index .Config.Labels "org.opencontainers.image.revision")}},"mounts":[{{range $i,$m:=.Mounts}}{{if $i}},{{end}}{"type":{{json .Type}},"name":{{json .Name}},"dst":{{json .Destination}},"rw":{{json .RW}}}{{end}}],"env":{ {{range .Config.Env}}{{$k:=index (split . "=") 0}}{{if or '+envKeys.map(k=>'(eq $k "'+k+'")').join(' ')+'}}{{json $k}}:{{json .}},{{end}}{{end}}"_":""}}';
function inspect(id){ assert(/^[a-f0-9]{64}$/.test(id),'full container ID required');const x=JSON.parse(execFileSync('docker',['inspect','--type','container','--format',fmt,id],{encoding:'utf8'}));delete x.env._;for(const k of Object.keys(x.env))x.env[k]=x.env[k].slice(k.length+1);return x; }
const vfmt='{{json .Name}} {{if and (eq .Driver "local") (not .Options)}}native{{else}}unknown{{end}}';
function verifyVolume(name){
 assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name),'unsafe volume name');
 const result=execFileSync('docker',['volume','inspect','--format',vfmt,name],{encoding:'utf8'}).trim();
 return result===JSON.stringify(name)+' native';
}
export function verify(old,beta,sha,image,phase="ready",nativeVolume=verifyVolume){
 assert(/^[a-f0-9]{40}$/.test(sha)&&/^sha256:[a-f0-9]{64}$/.test(image),'full approved SHA and quarantine-tested image ID required');
 assert(old.id!==beta.id&&old.image!==beta.image,'legacy and beta must differ');
 assert(phase==='ready'||phase==='created','unknown phase');
 if(phase==='created')assert(beta.state==='created'&&!beta.running,'new candidate must never have run');
 else assert(beta.running&&beta.healthy==='healthy','beta must be healthy');
 assert(beta.image===image&&beta.revision===sha&&beta.env.TOWN_RELEASE===sha&&beta.env.JA02_TAG===sha,'image or source revision mismatch');
 for(const k of ['UW4_MOUNTED_RELEASE','PRESENCE_SECURE_GUEST_COOKIE','PRESENCE_PERSISTENT_GUESTS'])assert(beta.env[k]==='on',k+' must be on');
 const dest='/var/lib/unwritten/guest',oldMount=old.mounts.find(m=>m.dst===old.env.PRESENCE_GUEST_LEDGER_DIR),m=beta.mounts.find(m=>m.dst===dest);
 assert(oldMount?.type==='volume'&&oldMount.name,'cannot identify legacy named ledger');
 assert(m?.type==='volume'&&m.name&&m.rw&&beta.env.PRESENCE_GUEST_LEDGER_DIR===dest,'beta requires a writable named ledger at '+dest);
 assert(nativeVolume(oldMount.name)&&nativeVolume(m.name),'cannot rule out aliased/network/bind-backed volume drivers');
 assert(!beta.mounts.some(x=>x.name===oldMount.name||x.dst.startsWith(dest+'/')||x.type==='bind'),'legacy, overlay or host bind detected');
 for(const k of ['TOWN_NIGHT_BEACON_RECEIPT','TOWN_WEATHER_WARNING_RECEIPT'])assert(new RegExp('^'+dest+'/[A-Za-z0-9_-]+[.]json$').test(beta.env[k]??''),k+' outside beta ledger');
 assert(beta.env.TOWN_NIGHT_BEACON_RECEIPT!==beta.env.TOWN_WEATHER_WARNING_RECEIPT,'receipt paths collide');
 return {source:sha,image,independentNamedLedger:true,phase,healthy:phase==='ready'};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [old,beta,sha,image,phase]=process.argv.slice(2);console.log(JSON.stringify(verify(inspect(old),inspect(beta),sha,image,phase)));
}
