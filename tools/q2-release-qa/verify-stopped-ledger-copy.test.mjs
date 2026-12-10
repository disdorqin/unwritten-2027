import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,cp,link,symlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {verifyStoppedCopy as verify} from './verify-stopped-ledger-copy.mjs';

test('backup must preserve nested saves and be a genuinely independent stopped copy',async t=>{
  const base=await mkdtemp(join(tmpdir(),'uw4-ledger-'));t.after(()=>rm(base,{recursive:true,force:true}));
  const a=join(base,'source'),b=join(base,'copy'),f='passports/player.json';
  await mkdir(join(a,'passports'),{recursive:true});await mkdir(b);
  await assert.rejects(verify(a,b),/empty ledger/);
  await writeFile(join(a,f),'save1');await cp(a,b,{recursive:true});
  assert.equal((await verify(a,b)).files,1);
  await assert.rejects(verify(a,a),/independent/);
  await writeFile(join(b,f),'save2');await assert.rejects(verify(a,b),/differ/);
  await rm(join(b,f));await link(join(a,f),join(b,f));await assert.rejects(verify(a,b),/linked/);
  await rm(join(b,f));await symlink(join(a,f),join(b,f));await assert.rejects(verify(a,b),/non-regular/);
  await rm(join(b,f));await cp(join(a,f),join(b,f));await writeFile(join(a,'.guest-writer.lock'),'locked');
  await assert.rejects(verify(a,b),/writer lock/);
});
