import assert from 'node:assert/strict';
import {originalRailPassenger} from '../../../src/presence/policy/original-tour-rail-passenger.ts';
let ride=false,owned=false,station=true,groundOK=true,boardOK=true,leaveOK=true,domain='town',e=0;
const point={east:0,north:0,ground:3};
const clock={get currentStop(){return station?{id:'M'}:undefined},seat:{...point,height:5,yaw:0},
canBoard(x:number){return station&&x===0?{id:'M'}:undefined},board(){if(ride||!station)return false;return ride=true},
disembark(f:(x:number,z:number,h:number)=>boolean){if(!ride||!station||!f(0,0,3))return;ride=false;return point},cancelRide(){ride=false}};
const host={foot:()=>({...point,east:e,grounded:true,busy:false,domainId:domain}),canStand:()=>groundOK,
enter(){if(!boardOK)return false;return owned=true},leave(){if(!leaveOK)return false;owned=false;return true},owns:()=>owned};
const a=originalRailPassenger(clock,host);
domain='sky';assert(!a.board());domain='town';e=4;assert(!a.board());e=0;
boardOK=false;assert(!a.board());assert(!ride);boardOK=true;assert(a.board());assert(!a.board());
station=false;assert.deepEqual(a.seat(),clock.seat);assert(!a.exit());station=true;
groundOK=false;assert(!a.exit());groundOK=true;leaveOK=false;assert(!a.exit());assert(ride&&owned);
leaveOK=true;assert(a.exit());assert(!ride&&!owned);assert(!a.exit());assert(!a.seat());
assert(a.board());owned=false;assert(!a.seat());assert(!ride);assert(!a.exit());
console.log('original tour passenger authority: 17 refusal/lease/seat/exit assertions passed');
