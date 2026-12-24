// Read-only P0 source gate. Run before any 4.0 build/deployment.
// node tools/verify-v4-source.mjs <git-root> <build-root> <expected-ref> <full-sha> <required-base> [--checkout] [--context]
// --checkout also requires the actual verified clean Git worktree (formal release).
// Exported isolated review trees require identical build input bytes, not a fake HEAD.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
const [repo,source,ref,sha,base,...modes]=process.argv.slice(2);
const checkout=modes.includes('--checkout'),context=modes.includes('--context');
assert(repo&&source&&ref&&/^[a-f0-9]{40}$/.test(sha??'')&&/^[a-f0-9]{40}$/.test(base??''));
assert.match(ref,/^refs\/(heads|remotes)\/[a-zA-Z0-9._/-]+$/,'explicit branch/ref required');
assert(modes.every(x=>x==='--checkout'||x==='--context')&&new Set(modes).size===modes.length,'unknown or duplicate mode');
const env={...process.env,GIT_NO_LAZY_FETCH:'1'};
for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR'])delete env[key];
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:64*1024*1024,env}).trim();
const origin=git(repo,['remote','get-url','origin']);
assert(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)disdorqin\/unwritten-2027(?:\.git)?$/.test(origin),'wrong repository origin');
assert.equal(git(repo,['rev-parse','--verify',ref+'^{commit}']),sha,'wrong/ref advanced: re-audit before build');
git(repo,['merge-base','--is-ancestor',base,sha]); // fail closed on missing ancestry
if(checkout){
 assert.equal(resolve(git(source,['rev-parse','--show-toplevel'])),resolve(source),'wrong build root');
 assert.equal(git(source,['rev-parse','HEAD']),sha,'wrong checkout');
 if(ref.startsWith('refs/heads/'))assert.equal(git(source,['symbolic-ref','HEAD']),ref,'wrong checked-out branch');
 assert.equal(git(source,['status','--porcelain','--untracked-files=all']),'','dirty build checkout');
}
const paths=['src','tools/voxel-tavern/town-blockout','tools/asset-pipeline','tools/start-j-a02-v4-slice.ts','tools/voxel-tavern/build-grand-clocktower.mjs','tools/voxel-tavern/tower-chime.ts','tools/voxel-tavern/package.json','tools/voxel-tavern/package-lock.json','tools/Dockerfile.v4-candidate','tools/verify-v4-source.mjs','tools/fixtures/main-summit-snow-belt-survey.json','docs/p0-layout-draft.json','package.json','package-lock.json','vite.config.ts','v4-slice.html','tsconfig.json','tsconfig.server.json'];
const entries=(args)=>git(repo,['ls-tree','-r','-z',sha,...args]).split('\0').filter(Boolean).map(row=>{
 const tab=row.indexOf('\t');assert(tab>0,'invalid tree row');
 const [mode,type,want]=row.slice(0,tab).split(' ');return {mode,type,want,name:row.slice(tab+1)};
});
const checkedNames=new Set();let byteCount=0;
const root=realpathSync(source);
function check({mode,type,want,name}){
 if(checkedNames.has(name))return;
 assert.equal(type,'blob','unexpected source-tree entry: '+name);
 assert(/^100(?:644|755)$/.test(mode),'non-regular build entry: '+name);
 const file=resolve(root,name);assert(file.startsWith(root+'/')||file.startsWith(root+'\\'),'path outside build root');
 assert(lstatSync(file).isFile()&&realpathSync(file)===file,'non-regular or redirected build input: '+name);
 const bytes=readFileSync(file);
 const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(actual,want,'source differs from approved tree: '+name);
 checkedNames.add(name);byteCount+=bytes.length;
}
entries(['--',...paths]).forEach(check);
assert(checkedNames.size>0,'empty source gate');
const sourceChecked=checkedNames.size;
let contextChecked=0;
if(context){
 // Require the current Dockerfile to be pinned before deriving its direct
 // COPY closure. Stage copies are derived artifacts, not source paths.
 const tree=entries([]),byName=new Map(tree.map(e=>[e.name,e]));
 const required=['tools/Dockerfile.v4-candidate','tools/Dockerfile.v4-candidate.dockerignore','tools/verify-v4-package.mjs','tools/q2-release-qa/exact-container-gate.sh'];
 for(const name of required){assert(byName.has(name),'missing pinned gate input: '+name);check(byName.get(name));}
 const selects=new Set();
 for(const line of readFileSync(resolve(root,required[0]),'utf8').split(/\r?\n/)){
  const text=line.trim();if(!/^COPY\s/i.test(text))continue;
  if(/^COPY\s+--from=[^\s]+\s/i.test(text))continue;
  const args=text.split(/\s+/);assert(args.length>=3&&!args[1].startsWith('--')&&!text.includes('[')&&!text.endsWith('\\'),'unsupported COPY syntax: '+text);
  for(const pattern of args.slice(1,-1)){
   assert(/^[a-zA-Z0-9_./*?-]+$/.test(pattern)&&!pattern.startsWith('/')&&!pattern.split('/').includes('..'),'unsafe COPY path: '+pattern);
   const glob=pattern.replace(/[.+^$(){}|]/g,'\\$&').replace(/[*?]/g,x=>x==='*'?'[^/]*':'[^/]');
   const re=new RegExp('^'+glob+'$');
   const matches=tree.filter(x=>pattern.endsWith('/')?x.name.startsWith(pattern):re.test(x.name));
   assert(matches.length>0,'unmatched direct COPY: '+pattern);
   for(const e of matches)selects.add(e.name);
  }
 }
 assert(selects.size>0,'no direct Docker context inputs');
 for(const name of selects)check(byName.get(name));
 contextChecked=selects.size;
}
console.log(JSON.stringify({ref,sha,base,checked:sourceChecked,checkout,contextChecked,totalExact:checkedNames.size,bytes:byteCount,scope:context?'exact tracked direct COPY closure (not image/HTTP/gameplay)':'exact build-input bytes only; resource closure and actual gameplay remain separate release gates'}));
