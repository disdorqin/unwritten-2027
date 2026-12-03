const assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
const get=new Function(stripTypeScriptTypes(require('node:fs').readFileSync(process.argv[2]??require('node:path').join(__dirname,'voxel-tavern/town-blockout/town-r30-crater-warm-scheduler.ts'),'utf8'),{mode:'transform'}).replaceAll('export ','')+'return createCraterWarmScheduler;')();
let now=0,active=true,jobs=[0,0,0,0,0,0,0,0,0],starts=[];
const s=get(()=>now,2);
const mk=i=>({id:String(i),pending:()=>active?4-jobs[i]:0,maxSliceMs:.68,run(ms,deadline){assert.ok(ms<=deadline-now+1e-8);starts.push(i);now+=ms;jobs[i]++;return{work:3,finished:1};}});
const tasks=jobs.map((_,i)=>mk(i));
for(let frame=0;frame<18;frame++){now=10*frame;const tr=s.run(now+1.5,tasks,true);assert.ok(tr.lanes.length<=2);assert.ok(tr.elapsedMs<=1.5);assert.equal(tr.overrunMs,0);}
assert.deepEqual(jobs,Array(9).fill(4));
let tr=s.run(now-1,tasks,true);assert.deepEqual(tr.lanes,[]);active=false;
assert.equal(s.run(now+1,tasks),undefined);
const s2=get(()=>now,2),late={id:'atomic',pending:()=>1,maxSliceMs:.5,atomic:true,run(){now+=6;}};
let other=0;
const light={id:'light',pending:()=>1,maxSliceMs:.5,run(ms){now+=ms;other++;}};
let over=s2.run(now+2,[late,light],true);assert.equal(over.overrunMs,4);assert.equal(other,0);
const next=s2.run(now+2,[late,light],true);
assert.ok(next.lanes.some(x=>x.state==='held-atomic'));assert.equal(other,1);
const expensiveRead={id:'expensive-read',pending(){now+=2;return 1;},maxSliceMs:.5,run(){throw Error('must not run after read exhausted budget');}};
assert.equal(get(()=>now).run(now+1,[expensiveRead],true).lanes.length,0);
console.log('PASS same absolute deadlines, rotation/finish of nine lanes, only two starts, no start after expiry, explicit one-time atomic overrun then healthy-lane progress, and readiness budget exhausted.');
