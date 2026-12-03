#!/usr/bin/env node
'use strict';
const http=require('node:http'),net=require('node:net');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const PAIR='/__townqa_pair/',SID='townqa_relay';
function privateV4(s){
 if(!net.isIPv4(s))return false;
 const [a,b]=s.split('.').map(Number);
 return a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168);
}
function same(a,b){if(typeof a!=='string'||a.length!==b.length)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function port(n){return Number.isInteger(n)&&n>0&&n<=65535;}
function startRelay({bind,listen,upstream,sha,ttl=600}){
 if(!privateV4(bind)||!port(listen)||!port(upstream)||listen===upstream||!/^[a-f0-9]{40}$/.test(sha)||!Number.isInteger(ttl)||ttl<30||ttl>900)
  throw Error('Usage: node town-qa-lan-relay.cjs PRIVATE_IP LISTEN_PORT LOCAL_QA_PORT FULL_SHA [TTL_SECONDS,30..900]');
 const host=bind+':'+listen, endpoint={hostname:'127.0.0.1',port:upstream};
 const pair=randomBytes(24).toString('hex'), session=randomBytes(24).toString('hex'), sockets=new Set();
 const expiry=Date.now()+ttl*1000;
 let phone, timer, terminal=false,pairing=false;
 const origin='http://'+host;
 const headerSkip=new Set(['x-forwarded-for','x-forwarded-proto','x-forwarded-host','forwarded','proxy-connection','upgrade-insecure-requests','authorization','proxy-authorization']);
 function protect(res){
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
 }
 function reject(res,code=403){protect(res);res.writeHead(code).end();}
 function valid(req){
  return !terminal&&Date.now()<expiry&&req.headers.host===host&&privateV4(req.socket.remoteAddress)&&
    typeof req.url==='string'&&req.url.startsWith('/')&&!req.url.startsWith('//')&&!req.url.includes('\\');
 }
 const ownCookie=req=>req.headers.cookie?.split(';').map(t=>t.trim()).filter(t=>t.startsWith(SID+'=')).map(t=>t.slice(SID.length+1))??[];
 function paired(req){const list=ownCookie(req);return req.socket.remoteAddress===phone&&list.length===1&&same(list[0],session);}
 function headers(req){
  const x={};
  for(const [key,val] of Object.entries(req.headers))if(!headerSkip.has(key))x[key]=val;
  const cookie=x.cookie?.split(';').map(v=>v.trim()).filter(v=>!v.startsWith(SID+'=')).join('; ');
  if(cookie)x.cookie=cookie;else delete x.cookie;
  // Retaining the exact paired private Host/Origin preserves same-origin guest and WS checks.
  return x;
 }
 function proxy(req,res){
  const hop=http.request({...endpoint,path:req.url,method:req.method,headers:headers(req),agent:false},up=>{
   const h={...up.headers};
   if(h['set-cookie']){
    h['set-cookie']=h['set-cookie'].filter(v=>!v.startsWith(SID+'='));
    if(!h['set-cookie'].length)delete h['set-cookie'];
   }
   h['referrer-policy']='no-referrer';
   res.writeHead(up.statusCode,h);up.pipe(res);
  });
  hop.setTimeout(25000,()=>hop.destroy());
  hop.on('error',()=>{if(!res.headersSent)reject(res,502);else res.destroy();});
  req.on('aborted',()=>hop.destroy());
  res.on('close',()=>{if(!res.writableEnded)hop.destroy();});
  req.pipe(hop);
 }
 const server=http.createServer((req,res)=>{
  if(!valid(req))return reject(res);
  if(req.url.startsWith(PAIR)){
   if(phone||pairing||req.method!=='GET'||!same(req.url.slice(PAIR.length),pair))return reject(res,404);
   pairing=true;
   return assertHealth().then(()=>{
   if(!valid(req)||res.destroyed)return reject(res);
   phone=req.socket.remoteAddress;
   protect(res);
   res.setHeader('Set-Cookie',SID+'='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+Math.max(1,Math.ceil((expiry-Date.now())/1000)));
   return res.writeHead(303,{Location:'/qa/mobile.html'}).end();
   }).catch(()=>reject(res,502)).finally(()=>{pairing=false;});
  }
  if(!paired(req))return reject(res);
  if(req.url.split('?')[0]==='/healthz'){
   if(!['GET','HEAD'].includes(req.method))return reject(res,405);
   return assertHealth().then(()=>{
    protect(res);return res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'})
     .end(req.method==='HEAD'?undefined:'town-preview '+sha);
   }).catch(()=>reject(res,502));
  }
  proxy(req,res);
 });
 const track=sock=>{sockets.add(sock);sock.once('close',()=>sockets.delete(sock));};
 server.on('connection',track);
 server.on('upgrade',(req,client,extra)=>{
  if(!valid(req)||!paired(req)||req.method!=='GET'||req.headers.upgrade?.toLowerCase()!=='websocket'||
    !/^\/presence(?:-(?:mountain|west|summit|sky|mine(?:-2)?))?\/?(?:\?|$)/.test(req.url))
   return client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  const hop=http.request({...endpoint,path:req.url,method:'GET',headers:headers(req),agent:false});
  hop.setTimeout(10000,()=>hop.destroy());
  hop.once('upgrade',(up,sock,head)=>{
   if(terminal||client.destroyed){sock.destroy();return;}
   track(sock);
   client.write('HTTP/1.1 101 Switching Protocols\r\n'+up.rawHeaders
    .reduce((s,v,i,a)=>i%2?s:s+v+': '+a[i+1]+'\r\n','')+'\r\n');
   if(head.length)client.write(head);
   if(extra.length)sock.write(extra);
   sock.on('error',()=>client.destroy());client.on('error',()=>sock.destroy());
   client.on('close',()=>sock.destroy());sock.on('close',()=>client.destroy());
   client.pipe(sock).pipe(client);
  });
  hop.on('response',up=>{up.resume();client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');});
  hop.on('error',()=>client.destroy());client.on('close',()=>hop.destroy());hop.end();
 });
 function close(){
  if(terminal)return;
  terminal=true;clearTimeout(timer);server.close();
  for(const socket of sockets)socket.destroy();
 }
 async function assertHealth(){
  const reply=await fetch('http://127.0.0.1:'+upstream+'/healthz',{redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!reply.ok||(await reply.text()).trim()!=='town-preview '+sha)throw Error('Loopback QA build marker did not match; relay not started');
 }
 return {server,close,async open(){
  await assertHealth();
  if(terminal||Date.now()>=expiry)throw Error('Relay expired before opening');
  await new Promise((resolve,reject)=>{
   const fail=e=>reject(e);server.once('error',fail);
   server.listen(listen,bind,()=>{server.off('error',fail);resolve();});
  });
  timer=setTimeout(close,Math.max(0,expiry-Date.now()));
  return origin+PAIR+pair;
 }};
}
if(require.main===module){
 const [bind,listen,upstream,sha,ttl]=process.argv.slice(2);
 (async()=>{const r=startRelay({bind,listen:Number(listen),upstream:Number(upstream),sha,ttl:ttl===undefined?600:Number(ttl)});
  process.once('SIGINT',r.close);process.once('SIGTERM',r.close);
  console.log(await r.open());
 })().catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={startRelay,privateV4};
