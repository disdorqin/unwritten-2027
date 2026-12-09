// Type-check the complete existing project without installing or copying AB dependencies.
import ts from 'typescript';
import path from 'node:path';
import fs from 'node:fs';
const arg=process.argv[2];
if(process.argv.length>3)throw Error('usage: node tools/check-v4-candidate-types.mjs [playcanvas-package-root]');
const pc=path.resolve(arg??'node_modules/playcanvas');
const pkg=JSON.parse(fs.readFileSync(path.join(pc,'package.json'),'utf8'));
if(pkg.name!=='playcanvas'||pkg.version!=='2.24.3')throw Error('expected locked PlayCanvas 2.24.3');
const fmt={getCurrentDirectory:()=>process.cwd(),getCanonicalFileName:f=>f,getNewLine:()=>ts.sys.newLine};
const p=ts.readConfigFile('tsconfig.json',ts.sys.readFile);
if(p.error)throw Error(ts.formatDiagnostics([p.error],fmt));
const c=ts.parseJsonConfigFileContent(p.config,ts.sys,process.cwd());
const o={...c.options,noEmit:true,paths:{...c.options.paths,playcanvas:[path.join(pc,'build/playcanvas.d.ts')]}};
const pr=ts.createProgram(c.fileNames,o),d=[...c.errors,...ts.getPreEmitDiagnostics(pr)];
if(d.length)console.error(ts.formatDiagnostics(d,fmt));
console.log(JSON.stringify({files:c.fileNames.length,diagnostics:d.length,playcanvas:pkg.version,packageRoot:pc}));
process.exitCode=d.length?1:0;
