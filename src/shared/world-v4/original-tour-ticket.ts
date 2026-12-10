/** A separate guest-checkpoint field. Never reinterpret a cable ride as a train. */
export type OriginalTourTicket=Readonly<{id:string;stop:string;revision:number;boardedAt:number}>;
const stops=new Set(['coaster-station','railway-station','north-ridge-station','forest-station','mirror-lake-station','market','plaza','memorial','lake-station','ice-castle','hot-spring']);
export function validOriginalTourTicket(x:unknown):x is OriginalTourTicket{
 if(!x||typeof x!=='object')return false;
 const t=x as OriginalTourTicket;
 return typeof t.id==='string'&&/^[0-9a-f]{32}$/.test(t.id)&&stops.has(t.stop)&&
   Number.isSafeInteger(t.revision)&&t.revision>=0&&Number.isSafeInteger(t.boardedAt)&&t.boardedAt>=0;
}
