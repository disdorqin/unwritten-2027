import test from 'node:test';import assert from 'node:assert/strict';import {verify as check} from './verify-beta-containers.mjs';
const verify=(a,b,s,i,p)=>check(a,b,s,i,p,()=>true);
const sha='a'.repeat(40),img='sha256:'+'b'.repeat(64),d='/var/lib/unwritten/guest';
const old={id:'old',image:'legacy',mounts:[{type:'volume',name:'prod',dst:d,rw:true}],env:{PRESENCE_GUEST_LEDGER_DIR:d}};
const beta={id:'beta',image:img,revision:sha,running:true,healthy:'healthy',mounts:[{type:'volume',name:'beta',dst:d,rw:true}],env:{TOWN_RELEASE:sha,JA02_TAG:sha,UW4_MOUNTED_RELEASE:'on',PRESENCE_SECURE_GUEST_COOKIE:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_GUEST_LEDGER_DIR:d,TOWN_NIGHT_BEACON_RECEIPT:d+'/beacon.json',TOWN_WEATHER_WARNING_RECEIPT:d+'/warning.json'}};
test('valid pinned healthy independent writer',()=>assert(verify(old,beta,sha,img).healthy));
for(const [name,mutate] of Object.entries({
  'legacy volume reused':b=>b.mounts[0].name='prod','old volume mounted elsewhere':b=>b.mounts.push({name:'prod',dst:'/backup'}),
  'nested tmpfs':b=>b.mounts.push({type:'tmpfs',dst:d+'/abc'}),'image tag spoof':b=>b.image='mutable','fake health marker':b=>b.env.JA02_TAG='local',
  'ephemeral ledger':b=>b.env.PRESENCE_GUEST_LEDGER_DIR='/tmp/uw4-qa/guests','split receipt':b=>b.env.TOWN_NIGHT_BEACON_RECEIPT='/tmp/beacon.json',
  'escaped receipt':b=>b.env.TOWN_NIGHT_BEACON_RECEIPT=d+'/../secret.json','same receipt':b=>b.env.TOWN_WEATHER_WARNING_RECEIPT=b.env.TOWN_NIGHT_BEACON_RECEIPT,
  'unhealthy':b=>b.healthy='starting','session cookie unsafe':b=>b.env.PRESENCE_SECURE_GUEST_COOKIE='off'
}))test(name,()=>{const b=structuredClone(beta);mutate(b);assert.throws(()=>verify(old,b,sha,img));});

test('pre-start inspection rejects previously started or shared ledger containers',()=>{
 const b={...structuredClone(beta),state:'created',running:false,healthy:null};
 assert.equal(verify(old,b,sha,img,'created').healthy,false);
 assert.throws(()=>verify(old,{...b,state:'exited'},sha,img,'created'));
 b.mounts[0].name='prod';assert.throws(()=>verify(old,b,sha,img,'created'));
});

test('different names for bind-backed volumes do not prove isolation',()=>assert.throws(()=>check(old,beta,sha,img,'ready',()=>false)));
