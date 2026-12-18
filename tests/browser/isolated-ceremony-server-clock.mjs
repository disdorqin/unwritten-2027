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
const epoch=Date.parse('2026-12-31T23:58:30+08:00'), real=Date.now.bind(Date), begin=real();
Date.now=()=>epoch+real()-begin;
