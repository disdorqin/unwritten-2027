/**
 * A bounded read-through cache for the existing single guest-ledger writer.
 * Disk remains the authority across restarts. This is NOT a second ledger.
 * The writer must call publish only after the existing fsync + rename succeeds.
 * No negative entries, no expiry/authentication/owner decisions, no mutation
 * of cached rows. All public guest APIs must still return defensive copies.
 * Operator edits while the original exclusive writer lock is held are invalid.
 */
export function createCommittedGuestRowCache<Row>(capacity=256){
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>4096)throw RangeError('Invalid guest row cache capacity');
 const rows=new Map<string,Row>();
 function publish(key:string,value:Row){
  const owned=structuredClone(value);
  rows.delete(key);rows.set(key,owned);
  while(rows.size>capacity)rows.delete(rows.keys().next().value!);
  return owned;
 }
 function read(key:string,load:()=>Row|undefined){
  const row=rows.get(key);
  if(row!==undefined){rows.delete(key);rows.set(key,row);return row;}
  const value=load();
  return value===undefined?undefined:publish(key,value);
 }
 return {read,publish,clear:()=>rows.clear(),size:()=>rows.size};
}
