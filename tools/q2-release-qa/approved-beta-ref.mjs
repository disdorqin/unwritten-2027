// Read-only admission signal, NOT a release poller or deployment operation.
// Approval must be supplied out of band by the release owner; never from the watched ref.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
export const repo='https://github.com/disdorqin/unwritten-2027.git', ref='refs/heads/town-v4-beta-release';
// Withdrawn Beta entries and the 3.x recovery anchor are never Beta promotion targets.
// This allowlist guard is not used by the separately authorized 3.x rollback path.
const withdrawn=new Set(["f611bf8cef010ea9de45aa56c6fd974b9f3ebb10","e8d108d4322c60c048986902933c8264cdb795d1","dbd2c6e018a0fa989d333f3818a748050cdfc37b"]);
export function pinApprovedBeta(approval,listing){
 if(!/^[a-f0-9]{40}$/.test(approval))throw Error('independently approved full commit required');
 if(withdrawn.has(approval))throw Error('withdrawn Beta or 3.x rollback target; do not switch');
 const lines=listing.trimEnd().split('\n');
 if(lines.length!==1||lines[0]!==approval+'\t'+ref)throw Error('Beta ref absent, ambiguous, or not the approved commit; keep current service');
 return approval;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [approval]=process.argv.slice(2);
 if(!/^[a-f0-9]{40}$/.test(approval??''))throw Error('usage: approved-beta-ref.mjs <approved 40-character SHA>');
 const rows=execFileSync('git',['ls-remote','--exit-code','--refs',repo,ref],{encoding:'utf8',env:{...process.env,GIT_TERMINAL_PROMPT:'0'},stdio:['ignore','pipe','ignore'],timeout:15000,maxBuffer:1024});
 console.log(pinApprovedBeta(approval,rows));
}
