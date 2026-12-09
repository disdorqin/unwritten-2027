import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyV4Package} from '../tools/verify-v4-package.mjs';

test('read-only package gate rejects healthy legacy, wrong root, stale JS and missing asset',async t=>{
  const sha='a'.repeat(40),html='<script type="module" src="/assets/host-hash.js"></script>';
  const dir=await mkdtemp(join(tmpdir(),'uw4-package-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));await mkdir(join(dir,'assets'));
  await writeFile(join(dir,'v4-slice.html'),html);await writeFile(join(dir,'assets/host-hash.js'),'new-js');
  const cabin='/models/world-v4/legacy/original-upper-cabins-r1/cabin-0.glb',glb=Buffer.from('test-cabin');
  const baseline=new Map([['/healthz',['text/plain','v4-slice ja02 '+sha]],['/',['text/html',html]],
    ['/assets/host-hash.js',['text/javascript','new-js']],['/vertical-slice/legacy-world.registry.json',['application/json','{}']],
    [cabin,['model/gltf-binary',glb]]]);
  let served=baseline;
  const s=createServer((req,res)=>{assert.equal(req.method,'GET');const row=served.get(req.url);
    if(!row)return res.writeHead(404).end();res.writeHead(200,{'content-type':row[0]}).end(row[1]);});
  await new Promise(ok=>s.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>s.close(ok)));
  const source=p=>Buffer.from(p.includes('cabin')?JSON.stringify({cabins:[{uri:cabin,bytes:glb.length,sha256:createHash('sha256').update(glb).digest('hex')}]}):'{}');
  const run=()=>verifyV4Package('http://127.0.0.1:'+s.address().port,dir,sha,source);
  assert.equal((await run()).checks,5);
  for(const [path,replacement] of [['/healthz',['text/plain','town-preview '+sha]],['/',['text/html','3.x']],
    ['/assets/host-hash.js',['text/javascript','old-js']],['/vertical-slice/legacy-world.registry.json',['text/html',html]],[cabin,null]]){
    served=new Map(baseline);if(replacement)served.set(path,replacement);else served.delete(path);
    await assert.rejects(run,err=>err.message.includes(path));
  }
});
