import {realpath,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,relative,sep,isAbsolute} from 'node:path';
/** Local preview ceremony rehearsal only. No production schedule changes,
 * no inventory/stone/key mutations, and no default override.
 * Require a dedicated, physically resolved QA directory within OS TEMP;
 * symlinks/junctions to a real save cannot pass by their spelling alone.
 */
export async function isolatedCeremonyQaStart(
 env:Readonly<Record<string,string|undefined>>,
 now=Date.now(),
 scratchRoot=tmpdir(),
):Promise<number|undefined>{
 const flag=env.UW4_LOCAL_CEREMONY_QA;
 const raw=env.UW4_LOCAL_CEREMONY_QA_START_AT;
 if(flag===undefined||flag==='off'){
  if(raw!==undefined)throw Error('ceremony QA timestamp requires explicit local rehearsal flag');
  return undefined;
 }
 if(flag!=='on'||env.PRESENCE_HOST!=='127.0.0.1'||env.PRESENCE_PERSISTENT_GUESTS!=='on'||
  env.PRESENCE_UNIFIED_DOMAINS!=='on'||env.PRESENCE_SECURE_GUEST_COOKIE!=='on'||env.UW4_PREVIEW_GUEST_COOKIE!=='on'||
  env.UW4_MOUNTED_RELEASE!=='on'||env.UW4_PREPARATION_ONLY==='on')
  throw Error('ceremony QA requires isolated mounted secure localhost preview');
 if(!raw||!/^[1-9][0-9]{12}$/.test(raw)||!Number.isSafeInteger(now))throw Error('ceremony QA timestamp must be explicit epoch milliseconds');
 const at=Number(raw);
 // A real rehearsal runs against wall-clock time. Only a near-future
 // starting point (or a still-open ten-minute rehearsal window) is valid.
 if(!Number.isSafeInteger(at)||at<now-9*60_000||at>now+15*60_000)
  throw Error('ceremony QA timestamp outside isolated rehearsal horizon');
 const ledger=env.PRESENCE_GUEST_LEDGER_DIR;
 if(!ledger)throw Error('ceremony QA isolated ledger required');
 const scratch=await realpath(scratchRoot),path=await realpath(ledger);
 const rel=relative(scratch,path);
 if(isAbsolute(rel)||rel===''||rel==='..'||rel.startsWith('..'+sep)||
  dirname(dirname(path))!==scratch||basename(path)!=='isolated-ledger'||
  !/^uw4-ceremony-qa-[A-Za-z0-9-]+$/.test(basename(dirname(path)))||!(await stat(path)).isDirectory())
  throw Error('ceremony QA requires a dedicated real TEMP/uw4-ceremony-qa-*/isolated-ledger');
 return at;
}
