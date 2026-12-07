/** A17 fixed source coverage handoff. This is not a mount envelope. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const d=resolve(process.argv[2]??'../window-d'),source='assets-source/world-v4/review-d6-pre/',out='assets-source/world-v4/underground/c6-pre/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const registryBytes=readFileSync(resolve(d,source,'registry-candidate.json')),registry=JSON.parse(registryBytes);
const registrySha256=sha(registryBytes);
assert.equal(registrySha256,'e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16');
const receiptFiles=['c-d-fixed-bsp-coverage.json','c-d-fixed-obstacle-coverage.json','c-d-fixed-exact-dynamic-coverage.json'];
const receipts=receiptFiles.map(f=>({uri:out+f,sha256:sha(readFileSync(out+f)),data:read(out+f)}));
const all=[...receipts[0].data.rows,...receipts[1].data.rows,...receipts[2].data.C_D_EXACT_COVERAGE.rows,...receipts[2].data.C_D_DYNAMIC_COVERAGE.rows];
const byId=new Map(all.map(r=>[r.assetId,r]));
assert.equal(all.length,175);assert.equal(byId.size,175);
const packets=['bsp-0-20','bsp-20-40','bsp-40-59','obstacle','exact','dynamic-0-20','dynamic-20-40','dynamic-40-52'];
// Resolve source filenames by the known packet family, not by copying geometry.
const seen=new Set(),rows=[],packetPins=[];
for(const name of packets){
 const uri=source+'r6-provider-'+name+'.json',bytes=readFileSync(resolve(d,uri)),packet=JSON.parse(bytes);
 assert.equal(packet.sourceRegistrySha256,registrySha256);assert.equal(packet.mountAllowed,false);
 packetPins.push({uri,sha256:sha(bytes)});
 for(const a of packet.assets){
  assert.ok(!seen.has(a.assetId));seen.add(a.assetId);const r=byId.get(a.assetId);assert.ok(r,a.assetId);
  const placements=Object.entries(registry.placements).filter(([,p])=>p.assetId===a.assetId).map(([id])=>id).sort();
  assert.equal(placements.length,a.placementCount);
  if(r.placements!==undefined)assert.equal(r.placements,placements.length);
  const status=r.status,componentPassed=['exact-cell-provider','exact-motion-provider','exact-obstacle-provider','fixed-adapter-component','closed-obstacle-component'].includes(status);
  const visualOnly=status==='visual-only-review';
  assert.ok(componentPassed||visualOnly||status.includes('hold'),status);
  const next=visualOnly?'keep-visual-only':status==='hold-motion-contract'?'authored-motion-and-passenger-contract':status==='reachable-face-scope-hold'?'reachable-face-selection-and-route':status==='adapter-state-gated-hold'||status==='deployment-authority-hold'?'authoritative-deployment-and-retraction':status==='closed-obstacle-component'?'authorized-open-sweep-occupancy-and-route':'fixed-host-selection-and-route-review';
  rows.push({assetId:a.assetId,kind:a.kind,source:a.source,sourceSha256:a.sourceSha256,geometryUri:a.geometry.uri,geometrySha256:a.geometry.sha256,placementIds:placements,status,componentPassed,visualOnly,next,mountAllowed:false});
 }
}
assert.equal(seen.size,175);
const counts=Object.fromEntries([...new Set(rows.map(x=>x.status))].sort().map(s=>[s,rows.filter(r=>r.status===s).length]));
const result={schemaVersion:1,scope:'A17 read-only provider review handoff; not a registry or admission envelope',candidateOnly:true,mountAllowed:false,authority:'none',sourceRegistrySha256:registrySha256,packets:packetPins,receipts:receipts.map(({data,...pin})=>pin),counts,assets:rows.length,componentPassed:rows.filter(r=>r.componentPassed).length,visualOnly:rows.filter(r=>r.visualOnly).length,holds:rows.filter(r=>!r.componentPassed&&!r.visualOnly).length,rows:rows.sort((a,b)=>a.assetId.localeCompare(b.assetId))};
const target=out+'c-d-fixed-provider-review-matrix.json',encoded=JSON.stringify(result,null,2)+'\n';
if(process.argv.includes('--check'))assert.equal(readFileSync(target,'utf8'),encoded,'matrix is stale or source identity changed');
else writeFileSync(target,encoded);
console.log(JSON.stringify({assets:result.assets,componentPassed:result.componentPassed,visualOnly:result.visualOnly,holds:result.holds,counts,sha256:sha(Buffer.from(encoded))}));
