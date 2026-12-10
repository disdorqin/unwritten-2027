// Read-only preflight. Stop both writers and take the snapshot BEFORE calling.
// Run once for the pre-switch backup, again for the pre-rollback 4.x backup.
// This never restores a ledger or claims incompatible new progress migrated.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat,readdir,realpath} from 'node:fs/promises';
import {join,relative,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';

const nested=(a,b)=>{const r=relative(a,b);return !r||(!r.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&r!=='..'&&!isAbsolute(r));};
const inode=s=>s.dev+':'+s.ino;
async function scan(root) {
  const files=new Map(), ids=new Set(); let bytes=0, count=0;
  async function visit(rel) {
    const path=join(root,rel), s=await lstat(path,{bigint:true});
    if(s.isDirectory()){
      files.set(rel,'directory'); ids.add(inode(s));
      const entries=await readdir(path);
      if(entries.includes('.guest-writer.lock')) throw Error('writer lock present');
      for(const entry of entries.sort()) await visit(join(rel,entry));
    }else if(s.isFile()){
      const hash=createHash('sha256');for await (const part of createReadStream(path)) hash.update(part);
      files.set(rel,hash.digest('hex'));ids.add(inode(s));bytes+=Number(s.size);count++;
    }else throw Error('non-regular entry in ledger');
    const end=await lstat(path,{bigint:true});
    if(inode(s)!==inode(end)||s.size!==end.size||s.mtimeNs!==end.mtimeNs||s.ctimeNs!==end.ctimeNs) throw Error('ledger changed during verification');
  }
  await visit(''); return {files,ids,count,bytes};
}
export async function verifyStoppedCopy(original,copy){
  const [a,b]=await Promise.all([realpath(original),realpath(copy)]);
  if(nested(a,b)||nested(b,a))throw Error('directories must be independent');
  if(!(await lstat(original)).isDirectory()||!(await lstat(copy)).isDirectory())throw Error('two real directories required');
  const [x,y]=await Promise.all([scan(a),scan(b)]);
  if(!x.count)throw Error('empty ledger; saved data not demonstrated');
  for(const id of x.ids) if(y.ids.has(id))throw Error('linked backup is not independent');
  if(x.files.size!==y.files.size||[...x.files].some(([k,v])=>y.files.get(k)!==v)) throw Error('ledger copies differ');
  return {files:x.count,bytes:x.bytes,sha256:createHash('sha256').update(JSON.stringify([...x.files])).digest('hex')};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv.length!==4)throw Error('usage: verify-stopped-ledger-copy.mjs ORIGINAL BACKUP');
  console.log(JSON.stringify(await verifyStoppedCopy(process.argv[2],process.argv[3])));
}
