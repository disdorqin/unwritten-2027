import {resolve,sep} from 'node:path';
import {realpathSync} from 'node:fs';

// This module is preloaded only into the isolated test server child.
// The normal entry has no calendar switch, URL or environment opt-in.
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
const guest=process.env.PRESENCE_GUEST_LEDGER_DIR;
if(process.env.PRESENCE_HOST!=='127.0.0.1'||process.env.PRESENCE_PORT!=='0'||!scratch||!guest||
  !realpathSync(resolve(guest)).startsWith(realpathSync(resolve(scratch))+sep)||
  !process.argv[1]?.replace(/\\/g,'/').endsWith('/tools/start-j-a02-v4-slice.ts'))
 throw Error('The rehearsal clock requires the isolated formal test child and fresh local ledger');
if (!process.send) throw Error('The rehearsal clock requires its private parent IPC channel');
const real=Date.now.bind(Date), begin=real();
let epoch=Date.parse('2026-12-31T23:55:00+08:00');
const armTarget=Date.parse('2026-12-31T23:58:55+08:00');
Date.now=()=>epoch+real()-begin;
process.once('message',message=>{
 if(message!=='arm-ceremony-after-resource-check'||Date.now()>armTarget) {
  process.send?.('ceremony-clock-unsafe');
  return;
 }
 // Move forward once while no game clients exist, after package HTTP checks.
 // All countdown, midnight and gameplay events then run at real speed.
 epoch=armTarget-real()+begin;
 process.send?.('ceremony-clock-armed');
});
