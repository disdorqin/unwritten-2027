// Read-only P0 source gate. Run before any 4.0 build/deployment.
// node tools/verify-v4-source.mjs <git-root> <build-root> <expected-ref> <full-sha> <required-base> [--checkout]
// --checkout also requires the actual verified clean Git worktree (formal release).
// Exported isolated review trees require identical build input bytes, not a fake HEAD.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const [repo,source,ref,sha,base,mode]=process.argv.slice(2);
assert(repo&&source&&ref&&/^[a-f0-9]{40}$/.test(sha??'')&&/^[a-f0-9]{40}$/.test(base??''));
assert.match(ref,/^refs\/(heads|remotes)\/[a-zA-Z0-9._/-]+$/,'explicit branch/ref required');
assert(mode===undefined||mode==='--checkout');
const env={...process.env,GIT_NO_LAZY_FETCH:'1'};
for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR'])delete env[key];
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:64*1024*1024,env}).trim();
const origin=git(repo,['remote','get-url','origin']);
assert(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)disdorqin\/unwritten-2027(?:\.git)?$/.test(origin),'wrong repository origin');
assert.equal(git(repo,['rev-parse','--verify',ref+'^{commit}']),sha,'wrong/ref advanced: re-audit before build');
git(repo,['merge-base','--is-ancestor',base,sha]); // fail closed on missing ancestry
if(mode==='--checkout'){
 assert.equal(resolve(git(source,['rev-parse','--show-toplevel'])),resolve(source),'wrong build root');
 assert.equal(git(source,['rev-parse','HEAD']),sha,'wrong checkout');
 assert.equal(git(source,['status','--porcelain','--untracked-files=all']),'','dirty build checkout');
}
const paths=['src','tools/voxel-tavern/town-blockout','tools/asset-pipeline','tools/start-j-a02-v4-slice.ts','tools/voxel-tavern/build-grand-clocktower.mjs','tools/voxel-tavern/tower-chime.ts','tools/voxel-tavern/package.json','tools/voxel-tavern/package-lock.json','tools/Dockerfile.v4-candidate','tools/verify-v4-source.mjs','tools/fixtures/main-summit-snow-belt-survey.json','docs/p0-layout-draft.json','package.json','package-lock.json','vite.config.ts','v4-slice.html','tsconfig.json','tsconfig.server.json'];
let checked=0;
for(const row of git(repo,['ls-tree','-r','-z',sha,'--',...paths]).split('\0')){
 if(!row)continue;
 const [meta,name]=row.split('\t');const [,type,want]=meta.split(' ');
 assert.equal(type,'blob','unexpected source-tree entry');
 const bytes=readFileSync(resolve(source,name));
 const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(actual,want,'source differs from approved tree: '+name);
 checked++;
}
assert(checked>0,'empty source gate');
console.log(JSON.stringify({ref,sha,base,checked,checkout:mode==='--checkout',scope:'exact build-input bytes only; resource closure and actual gameplay remain separate release gates'}));
