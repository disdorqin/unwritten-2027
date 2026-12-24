import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {D19_LANDING_SOURCE_PINS,readD19LandingSource,d19FoldTransform} from '../../src/shared/world-v4/space/d19-landing-source';
import {createD19RetainedDeckOwner} from '../../src/presence/d09-dynamic-resource-owner';
import {d19DeckVacant,d19SweptColumn,d19SweptDeck,type D09DynamicBody} from '../../src/presence/d09-dynamic-berth';
const text=new Set<string>(D19_LANDING_SOURCE_PINS.map(x=>x[0]).filter(p=>p.endsWith('.json')));
const read=async(n:string)=>{const b=await readFile(n.startsWith('/models/')?'public'+n:n);return Uint8Array.from(text.has(n)?Buffer.from(b.toString('utf8').replaceAll('\r\n','\n')):b).buffer;};
test('original stationary deck edge occupancy outside moving hull retains independent exact support lease',async()=>{
 const landing=await readD19LandingSource(read),deck=createD19RetainedDeckOwner(landing,d19FoldTransform(landing,1));
 const nearEdge={east:260,north:444,height:-6},outside={east:256,north:422,height:-6};
 const guest=(f:typeof nearEdge):D09DynamicBody=>({...f,principal:'durable-visitor',radius:.28,bodyHeight:1.8});
 assert(!d19SweptColumn(nearEdge,nearEdge),'edge outside hull column');assert(d19SweptDeck(nearEdge,nearEdge),'inside revised station deck');
 assert(d19SweptDeck({east:256,north:444,height:-6},{east:294,north:444,height:-6}));assert(!d19SweptDeck(outside,outside));
 assert(deck.active());assert.equal(deck.count(),2);
 assert(!deck.retireIfVacant(undefined));assert(!deck.retireIfVacant([guest(nearEdge)]));assert(!deck.retireIfVacant([guest({...nearEdge,height:NaN})]));assert.equal(deck.count(),2);
 assert(d19DeckVacant([guest(outside)]));assert(deck.retireIfVacant([guest(outside)]));assert(!deck.active());assert.equal(deck.count(),0);
});
