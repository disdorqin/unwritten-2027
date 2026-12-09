// Use A's exact read-only schema validation; no engine changes or new validator.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=process.cwd();
const revision='d4eea5d496f38441581e8b7d57a69713932eae84';
const cache=path.join(root,'.evidence/v4-sources/a-contract');
fs.mkdirSync(cache,{recursive:true});
for(const file of ['schema.ts','coordinates.ts','validate.ts']){
 fs.writeFileSync(path.join(cache,file),execFileSync('git',['show',revision+':src/shared/world-v4/'+file]));
}
const {validateChunk}=await import(pathToFileURL(path.join(cache,'validate.ts')).href);
const paths=process.argv.slice(2); if(!paths.length)paths.push('assets-source/world-v4/sky/three-source-v1/street-p01.chunk.json');
for(const file of paths){
 const chunk=JSON.parse(fs.readFileSync(path.resolve(root,file),'utf8'));
 const report=validateChunk(chunk);
 console.log(JSON.stringify(report,null,2));
 if(!report.ok||report.warnings.length)process.exitCode=1;
}
