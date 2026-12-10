import test from 'node:test';import assert from 'node:assert/strict';import {pinApprovedBeta,ref} from './approved-beta-ref.mjs';
const s='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',row=s+'\t'+ref+'\n';
test('exact reviewed Beta ref resolves only to the immutable approved object',()=>assert.equal(pinApprovedBeta(s,row),s));
for(const [reason,approval,output] of [
 ['changed during approval',s,row.replace(s,'b'.repeat(40))],['missing ref',s,''],['duplicate refs',s,row+row],
 ['dev ref',s,row.replace(ref,'refs/heads/town-blockout-integration')],['legacy release',s,row.replace(ref,'refs/heads/town-release')],
 ['tag',s,row.replace('heads','tags')],['short approval',s.slice(0,9),row],['branch instead of SHA','main',row]
])test(reason,()=>assert.throws(()=>pinApprovedBeta(approval,output)));

for(const sha of ["f611bf8cef010ea9de45aa56c6fd974b9f3ebb10","e8d108d4322c60c048986902933c8264cdb795d1","dbd2c6e018a0fa989d333f3818a748050cdfc37b"])test('ref cannot reapprove withdrawn '+sha.slice(0,9),()=>assert.throws(()=>pinApprovedBeta(sha,sha+'\t'+ref+'\n'),/withdrawn/));
