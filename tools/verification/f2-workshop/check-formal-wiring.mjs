/** Static integration preflight only: this cannot certify a playable WS/POLL round trip.
 * Run from repo root: node tools/verification/f2-workshop/check-formal-wiring.mjs
 * Update the slot map explicitly if runtime imports move or protocol names change. */
import {readFileSync} from 'node:fs';
const slots=[
 [
  "mining-input",
  "src/client/engine/vertical-slice-main.ts",
  [
   "presence.requestOriginalOre(mineral)",
   "E · 拾取矿核"
  ]
 ],
 [
  "mining-credit",
  "src/presence/underground-inventory-store.ts",
  [
   "commitMiningAndInventory(",
   "items[reward.mineral]=count"
  ]
 ],
 [
  "stock",
  "src/presence/underground-inventory-store.ts",
  [
   "transactCraterMachine(",
   "transactCraterStock("
  ]
 ],
 [
  "server-port",
  "src/presence/server.ts",
  [
   "crater-workshop-action",
   "receiveCraterWorkshop",
   "createCraterWorkshopPresence"
  ]
 ],
 [
  "server-receipt",
  "src/presence/crater-workshop-presence.ts",
  [
   "crater-workshop-receipt",
   "crater-workshop-state"
  ]
 ],
 [
  "client-transport",
  "src/client/engine/network/formal-presence.ts",
  [
   "crater-workshop-action",
   "crater-workshop-receipt"
  ]
 ],
 [
  "playable-host",
  "src/client/engine/vertical-slice-main.ts",
  [
   "craterWorkshop",
   "手持星尘矿核"
  ]
 ]
];
let missing=0;for(const [id,path,names] of slots){const source=readFileSync(path,'utf8');const absent=names.filter(name=>!source.includes(name));if(absent.length)missing++;console.log(JSON.stringify({id,path,status:absent.length?'missing':'present',absent}));}
process.exitCode=missing?1:0;
