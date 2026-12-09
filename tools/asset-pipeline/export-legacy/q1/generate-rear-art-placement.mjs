import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {buildRearArtPlacements} from './rear-art-placement.ts';
const output=new URL('../../../../assets-source/world-v4/legacy/q1/rear-art/placements.json',import.meta.url);
const result=await buildRearArtPlacements();
const body=JSON.stringify(result)+'\n';
if(process.argv.includes('--write')){await mkdir(new URL('.',output),{recursive:true});await writeFile(output,body);}
else assert.equal((await readFile(output,'utf8')).replaceAll('\r\n','\n'),body);
console.log(JSON.stringify({placements:result.placements.length,clusters:result.clusters.length,coverage:result.coverage.supportedSampleFraction,sectors:result.coverage.sectorStats,bytes:Buffer.byteLength(body)}));
