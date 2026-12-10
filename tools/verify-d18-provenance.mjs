// Run from the integration checkout. Only materializes the locked provider, controller and their imports.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const temp=mkdtempSync(join(tmpdir(),'d18-proofs-')),repo=process.cwd();
const C='tools/asset-pipeline/import-source/space-terrain-lab',B='tools/voxel-tavern/town-blockout/';
const git=(...args)=>execFileSync('git',args,{cwd:repo,maxBuffer:32*1024*1024});
function snapshot(sha,paths,check){
 const root=join(temp,sha);mkdirSync(root);
 execFileSync('tar',['-xf','-','-C',root],{input:git('archive',sha,'package.json',...paths)});
 if(check){
  // Existing guards compare the working files to the reviewed Git tree. Local object
  // alternates reuse the checkout without cloning history or touching the user's index.
  git('-C',root,'init','-q');
  writeFileSync(join(root,'.git/objects/info/alternates'),git('rev-parse','--path-format=absolute','--git-path','objects'));
  git('-C',root,'-c','core.autocrlf=false','add','-f','--',check);
 }
 return root;
}
function tests(ids,env){
 const files=ids.map(n=>fileURLToPath(new URL('../tests/world-v4/space/'+n+'.test.ts',import.meta.url)));
 execFileSync(process.execPath,['--import','tsx','--test','--test-concurrency=1',...files],{cwd:repo,env:{...process.env,...env},stdio:'inherit'});
}
try{
 const cPaths=[C,B+'alien-world/core',B+'goal-b-expedition-manifest.ts'];
 const phys=snapshot('c4e5c1a457c64010522d5ff2e8efeb2a09562bec',cPaths,C);
 tests(['d18-physical-expedition','df3-terrain-bridge','verify-d18-authored-site-seams','d18-authored-pad-approach'],{UW_C_WORKTREE:phys,TSX_TSCONFIG_PATH:resolve(phys,C,'tsconfig.json')});
 const bridge=snapshot('c8531bf1c1537cbef12c19dbd521e3327c1fca2d',cPaths,C);
 const ab=snapshot('b70200cb6d65540d70b9381c9a07fc1f5405dd3b',['src/client/engine/physics/support.ts','src/client/engine/player/walk-sim.ts',B+'engine-perf/physics/collision-index.ts']);
 tests(['d18-selected-terrain-bridge'],{UW_C_WORKTREE:bridge,UW_B_WORKTREE:ab,TSX_TSCONFIG_PATH:resolve(bridge,C,'tsconfig.json')});
 const collar=snapshot('ce5bbaa0582bb9775f828cc4fa2f643a7d1d7ff7',[...cPaths,'assets-source/world-v4/research/space-terrain-lab/c17-site-composition-test-receipt.txt'],C);
 tests(['verify-d18-authored-collar'],{UW_C_WORKTREE:collar,TSX_TSCONFIG_PATH:resolve(collar,C,'tsconfig.json')});
 const indoor=snapshot('a04409488f9677871e7025a0762c879e7c9d75cb',['src/client/engine/physics','src/client/engine/player/walk-sim.ts','src/shared/world-v4',B+'engine-perf/physics/collision-index.ts']);
 tests(['d18-facility-combined','d18-x02-ridge-controller'],{UW_C_WORKTREE:bridge,UW_B_WORKTREE:indoor,TSX_TSCONFIG_PATH:resolve(bridge,C,'tsconfig.json')});
} finally {rmSync(temp,{recursive:true,force:true});}
