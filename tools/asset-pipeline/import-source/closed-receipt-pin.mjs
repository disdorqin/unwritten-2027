import {readFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

/** Offline authored receipts sometimes pin a Git checkout with different line endings.
 * Alter no source bytes, publish no alternate hash, and never normalize binary assets. */
export function closedReceiptBytes(path,expected){
 const raw=readFileSync(path),actual=sha(raw);
 if(!expected||actual===expected||!path.endsWith('.json'))return raw;
 const text=raw.toString('utf8');
 if(!raw.equals(Buffer.from(text)))return raw;
 const lf=text.replaceAll('\r\n','\n');
 for(const candidate of [lf,lf.replaceAll('\n','\r\n')]){
  if(sha(candidate)===expected)return Buffer.from(candidate);
 }
 return raw;
}
export const closedReceiptHash=(path,expected)=>sha(closedReceiptBytes(path,expected));

/** Give the old compiler a read-only view of byte-for-byte signed resources. */
export function withClosedReceiptResources(rows,run){
 const root=mkdtempSync(resolve(tmpdir(),'uw-closed-receipt-'));
 try{
  for(const row of rows){
   if(!/^\/models\/[a-zA-Z0-9._/-]+$/.test(row.uri)||row.uri.slice(1).split('/').some(x=>!x||x==='.'||x==='..'))throw Error('invalid closed receipt URI');
   const relative=row.uri.slice('/models/'.length),target=resolve(root,relative),expected=row.sha256;
   if(!target.startsWith(root+sep)||!/^[a-f0-9]{64}$/.test(expected))throw Error('invalid closed receipt resource');
   const bytes=closedReceiptBytes('public'+row.uri,expected);
   if(sha(bytes)!==expected||bytes.length!==row.bytes)throw Error('closed receipt bytes changed: '+row.uri);
   mkdirSync(dirname(target),{recursive:true});writeFileSync(target,bytes);
  }
  return run({assetRoot:root,publicRoot:root,sidecarRoot:root});
 }finally{rmSync(root,{recursive:true,force:true});}
}

// A packet can exceed the pipe buffer. Wait for the transfer before exiting.
export function printClosedReceipt(packet){
 return new Promise((resolve,reject)=>process.stdout.write(JSON.stringify(packet)+'\n',error=>error?reject(error):resolve()));
}
