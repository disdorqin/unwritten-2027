import {existsSync,readFileSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import type {CableLineStorage} from './cable-line-authority.js';
/** Owned by the same exclusive guest-ledger server lock. */
export function createCableLineFileStore(dir:string):CableLineStorage{
 const path=join(dir,'cable-lines-v1.json');
 return {load(){if(!existsSync(path))return;const row=JSON.parse(readFileSync(path,'utf8'));if(row.version!==1||!row.lines)throw Error('Invalid cable storage');return row.lines;},
 save(lines){
  const temp=path+'.'+randomBytes(8).toString('hex')+'.tmp',fd=openSync(temp,'wx',0o600);
  try{try{writeFileSync(fd,JSON.stringify({version:1,lines}));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temp,path);}
  catch(e){try{unlinkSync(temp);}catch{}throw e;}
 }};
}
