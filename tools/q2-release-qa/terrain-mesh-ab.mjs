import fs from 'node:fs';import ts from 'typescript';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {sampleTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain.ts';
const original=fs.readFileSync(process.argv[2],'utf8'),candidate=fs.readFileSync(process.argv[3],'utf8');
function build(source){const cut=source.slice(source.indexOf('const span='),source.indexOf('const overlap=')).replace('export function','function');return Function('worldBounds','gridStep',ts.transpile(cut,{target:ts.ScriptTarget.ES2022})+';return buildLegacyTownGroundTile')(worldBounds,1)}
const a=build(original),b=build(candidate),samples=sampleTerrainGrid({relief:true}),rect={west:192,south:128,east:256,north:192};
const digest=x=>{const h=createHash('sha256');for(const v of Object.values(x))h.update(new Uint8Array(v.buffer,v.byteOffset,v.byteLength));return h.digest('hex')};
const hashes=[];for(const detailed of [true,false])for(const mask of [undefined,(e,n)=>e>218&&n<159,()=>true]){const x=a(samples,rect,detailed,mask),y=b(samples,rect,detailed,mask);assert.deepEqual(y,x);hashes.push(digest(y))}
const raw={old:[],proposed:[]};for(let i=0;i<4;i++){a(samples,rect,true);b(samples,rect,true)}for(let i=0;i<9;i++)for(const n of ['old','proposed','proposed','old']){const f=n==='old'?a:b,start=performance.now();for(let j=0;j<4;j++)f(samples,rect,true);raw[n].push((performance.now()-start)/4)}
console.log(JSON.stringify({scope:'CPU mesh build original spawn tile from real height grid. No GPU / wall FPS claim.',rect,hashes,rawMsPerTile:raw}));
