/* J-B02 P0 runtime verification harness (safety-corrected).
   Uses independent headless browser contexts and trusted keyboard/mouse input.
   Programmatic Pointer Lock, click-to-lock, and debug-jump relocation are
   prohibited. Each scenario now begins with feedback-driven keyboard walking
   from the server's actual spawn/checkpoint. P0 execution remains pending.
   Read-only capture hook is used for observation. */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.B_CAPTURE_URL ?? 'http://127.0.0.1:3187';
const OUT_EVIDENCE = resolve('.evidence/world-v4/legacy/runtime');
// Runtime captures belong to this run's evidence area; never overwrite the
// tracked legacy baselines in assets-source.
const mode = process.argv[2] ?? 'cable';
mkdirSync(OUT_EVIDENCE, { recursive: true });

const RAD_PER_PX = 0.003;
const url = new URL('/tools/voxel-tavern/town-blockout.html', BASE);
url.searchParams.set('bCapture', '1');
url.searchParams.set('profile', '1');
url.searchParams.set('mRoadSurvey', '1');

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  // Fail closed if this harness or the page ever tries to seize mouse lock.
  await context.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestPointerLock', {
      configurable: false,
      value() { throw new Error('Pointer Lock is disabled for automated verification'); },
    });
    window.__p0KeyEvents = [];
    addEventListener('keydown', e => window.__p0KeyEvents.push({ type: 'down', key: e.key, code: e.code }), true);
    addEventListener('keyup', e => window.__p0KeyEvents.push({ type: 'up', key: e.key, code: e.code }), true);
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  page.on('response', r => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 180000 });
  await page.waitForTimeout(1600);
  // A normal canvas click grants the page's documented input-resume gesture;
  // the init-script guard above keeps this click from acquiring Pointer Lock.
  await page.locator('canvas').first().click({ position: { x: 640, y: 360 } });
  if (await page.evaluate(() => document.pointerLockElement !== null)) throw new Error('unexpected Pointer Lock after canvas focus gesture');

  const captureReady = () => page.waitForFunction(() => Boolean(globalThis.__bLegacyCapture), null, { timeout: 30000 });
  const rt = async () => { await captureReady(); return page.evaluate(() => globalThis.__bLegacyCapture.runtime()); };
  const diag = async () => { await captureReady(); return page.evaluate(() => globalThis.__bLegacyCapture.runtime().diagnostics); };
  const probe = async (east, north) => { await captureReady(); return page.evaluate(([e, n]) => globalThis.__bLegacyCapture.obstructedAt(e, n), [east, north]); };
  const probeMany = async pts => { await captureReady(); return page.evaluate(list =>
    list.map(([e, n]) => ({ e, n, ...globalThis.__bLegacyCapture.obstructedAt(e, n), s: globalThis.__bLegacyCapture.support(e, n) })), pts);
  };
  const probeSupport = async pts => { await captureReady(); return page.evaluate(list =>
    list.map(([e, n]) => ({ e, n, s: globalThis.__bLegacyCapture.support(e, n) })), pts);
  };

  const normalizeAngle = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const TURN_LOG = [];
  // Free mouse drag only. Never click to acquire lock or invoke its API.
  async function faceTo(target, foot) {
    const desired = Math.atan2(target.east - foot.east, target.north - foot.north);
    let delta = normalizeAngle(desired - foot.yaw);
    for (let pass = 0; pass < 12 && Math.abs(delta) > 0.035; pass++) {
      const px = Math.max(-900, Math.min(900, delta / RAD_PER_PX));
      await page.mouse.move(640, 400);
      await page.mouse.down();
      await page.mouse.move(640 + px, 400, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(650);
      const now = await rt();
      const nd = normalizeAngle(Math.atan2(target.east - now.foot.east, target.north - now.foot.north) - now.foot.yaw);
      TURN_LOG.push({ pass, px: Math.round(px), yaw0: +foot.yaw.toFixed(3), yawNow: +now.foot.yaw.toFixed(3), delta: +delta.toFixed(3), nd: +nd.toFixed(3) });
      delta = nd;
      foot = now.foot;
    }
  }
  async function holdKey(key, ms) {
    const playwrightKey = key.startsWith('Key') ? key.slice(3).toLowerCase() : key;
    await page.keyboard.down(playwrightKey);
    await page.waitForTimeout(ms);
    await page.keyboard.up(playwrightKey);
  }
  async function pressE() {
    await page.keyboard.press('e');
    await page.waitForTimeout(600);
  }
  // Movement axes are relative to the current yaw (viewer walkingAxes):
  //   forward f=(sin yaw, cos yaw), right r=(cos yaw, -sin yaw).
  // Pick the nearest of the eight real key mixtures for the desired bearing —
  // full 360° coverage, immune to imprecise synthetic look rotation.
  async function steerMove(target, ms, avoided = new Set()) {
    const foot = (await rt()).foot;
    const vx = target.east - foot.east, vn = target.north - foot.north;
    // Probe every legal keyboard octant against the real read-only legacy
    // obstruction/support query. Nearest-bearing-only steering oscillates at
    // sloped terrain edges; choose the short step with greatest real progress.
    const f = { e: Math.sin(foot.yaw), n: Math.cos(foot.yaw) };
    const r = { e: Math.cos(foot.yaw), n: -Math.sin(foot.yaw) };
    const choices = [
      { keys: ['w'], e: f.e, n: f.n }, { keys: ['s'], e: -f.e, n: -f.n },
      { keys: ['a'], e: -r.e, n: -r.n }, { keys: ['d'], e: r.e, n: r.n },
      { keys: ['w','a'], e: f.e-r.e, n: f.n-r.n }, { keys: ['w','d'], e: f.e+r.e, n: f.n+r.n },
      { keys: ['s','a'], e: -f.e-r.e, n: -f.n-r.n }, { keys: ['s','d'], e: -f.e+r.e, n: -f.n+r.n },
    ].map(c => { const l=Math.hypot(c.e,c.n); return {...c,e:c.e/l,n:c.n/l}; });
    const probeDistance = 1.25;
    const points = choices.map(c => [foot.east+c.e*probeDistance, foot.north+c.n*probeDistance]);
    const probes = await probeMany(points);
    const here = Math.hypot(vx,vn);
    const legalProbe = p => p?.s?.supported && !p.s.obstructed && p.s.canEnter !== false
      && !p.s.sceneryBlocked && !p.s.districtsBlocked && !p.s.forestBlocked && !p.s.streetscapeBlocked;
    const safeChoices = choices.map((c,i) => ({c,p:probes[i],d:Math.hypot(target.east-points[i][0],target.north-points[i][1])}))
      .filter(x => legalProbe(x.p) && Number.isFinite(x.p.s?.ground)
        && x.p.s.ground <= foot.height + 0.43 && x.p.s.ground >= foot.height - 1.8
        && !avoided.has(x.c.keys.join('+')))
      .sort((a,b) => (a.d+Math.abs(a.p.s.ground-foot.height)*0.18)-(b.d+Math.abs(b.p.s.ground-foot.height)*0.18));
    const reachable = safeChoices.filter(x => x.d < here + 0.75);
    const bearing = Math.atan2(vx, vn);
    let rel = bearing - foot.yaw;
    while (rel > Math.PI) rel -= 2 * Math.PI;
    while (rel < -Math.PI) rel += 2 * Math.PI;
    const octant = Math.round(rel / (Math.PI / 4));
    const octantKeys = {'-4':['s'],'-3':['s','a'],'-2':['a'],'-1':['w','a'],'0':['w'],'1':['w','d'],'2':['d'],'3':['s','d'],'4':['s']};
    const hold = reachable[0]?.c.keys ?? safeChoices[0]?.c.keys ?? octantKeys[String(octant)] ?? ['w'];
    for (const key of hold) await page.keyboard.down(key);
    // Feedback loop re-probes after every sub-3m leg; tighter near entrances.
    const d = Math.hypot(target.east - foot.east, target.north - foot.north);
    // Respect the viewer's 0.43m rise/step rule by keeping keyboard pulses
    // below one metre of nominal travel; long pulses can skip a legal stair
    // sample and make an otherwise walkable contour look like a wall.
    const pulseMs=d>8?220:d>2?130:d>.8?70:40;
    await page.waitForTimeout(Math.min(ms,pulseMs));
    for (const key of hold) await page.keyboard.up(key);
    await page.waitForTimeout(120);
    return hold;
  }
  // Reactive real-input walk toward a target. Genuine drag-look + W; A/D/S sidesteps on stuck.
  async function walkTo(target, { eps = 1.6, deadlineMs = 120000, label = '' } = {}) {
    const t0 = Date.now();
    let stuck = 0, sideFlip = 1, steps = 0, worseStreak = 0, prevD = Infinity;
    const avoidUntil = new Map();
    const feedback = [];
    while (Date.now() - t0 < deadlineMs) {
      const state = await rt();
      const foot = state.foot;
      const d = Math.hypot(target.east - foot.east, target.north - foot.north);
      if (d < eps) return { ok: true, foot, steps, room: state.room };
      if (d > prevD + 1.5) worseStreak++; else worseStreak = 0;
      prevD = d;
      for (const [key,until] of avoidUntil) if (until <= steps) avoidUntil.delete(key);
      const keys = await steerMove(target, 1800, new Set(avoidUntil.keys()));
      steps++;
      const after = await rt();
      const moved = Math.hypot(after.foot.east - foot.east, after.foot.north - foot.north);
      feedback.push({ step: steps, keys, from: { east: foot.east, north: foot.north, height: foot.height },
        to: { east: after.foot.east, north: after.foot.north, height: after.foot.height }, distance: +d.toFixed(2), moved: +moved.toFixed(2) });
      if (feedback.length > 16) feedback.shift();
      const afterD=Math.hypot(target.east-after.foot.east,target.north-after.foot.north);
      if (afterD >= d-0.5) avoidUntil.set(keys.join('+'), steps+8);
      if (moved < 0.4) {
        stuck++;
        const side = (sideFlip = -sideFlip) > 0 ? 'd' : 'a';
        if (stuck % 3 === 2) await holdKey(side, 700);
        else if (stuck % 3 === 0) await holdKey('s', 500);
      } else stuck = 0;
      if (stuck >= 8) return { ok: false, reason: 'stuck', foot: after.foot, steps, room: after.room, feedback };
      if (worseStreak >= 5) return { ok: false, reason: 'diverging', foot: after.foot, steps, room: after.room, feedback };
    }
    const end = await rt();
    return { ok: false, reason: 'deadline', foot: end.foot, steps, room: end.room, feedback };
  }
  async function waitFor(pred, { timeoutMs = 60000, intervalMs = 1500, desc = '' } = {}) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const value = await rt();
      const result = pred(value);
      if (result) return { ok: true, value };
      await page.waitForTimeout(intervalMs);
    }
    return { ok: false, value: await rt() };
  }
  // Read-only A* over the viewer's live walkability/obstruction query. The
  // resulting points are only steering targets; every metre is still walked
  // and re-observed through trusted keyboard events (never a pose write).
  async function planWalk(start, target) {
    return page.evaluate(([s,t]) => {
      const probe=(e,n)=>({...globalThis.__bLegacyCapture.obstructedAt(e,n),s:globalThis.__bLegacyCapture.support(e,n)});
      const origin={e:s.east,n:s.north}, spacing=1;
      const minE=Math.min(s.east,t.east)-8,maxE=Math.max(s.east,t.east)+8;
      const minN=Math.min(s.north,t.north)-24,maxN=Math.max(s.north,t.north)+24;
      const k=(x,y)=>`${x},${y}`,xy=(x,y)=>({east:origin.e+x*spacing,north:origin.n+y*spacing});
      const bounds=(p)=>p.east>=minE&&p.east<=maxE&&p.north>=minN&&p.north<=maxN;
      const cache=new Map(), sample=(x,y)=>{const id=k(x,y);if(!cache.has(id)){const p=xy(x,y);cache.set(id,bounds(p)?probe(p.east,p.north):null);}return cache.get(id);};
      const walkable=p=>p?.supported&&!p.obstructed&&p.s?.canEnter!==false
        &&!p.s?.sceneryBlocked&&!p.s?.districtsBlocked&&!p.s?.forestBlocked&&!p.s?.streetscapeBlocked;
      const startCell={x:0,y:0}, goal=(p)=>Math.hypot(p.east-t.east,p.north-t.north)<=1.25;
      const a=sample(0,0);if(!walkable(a))return {ok:false,reason:'start-not-walkable',samples:cache.size};
      const heap=[];const push=(v)=>{heap.push(v);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p].f<=v.f)break;heap[i]=heap[p];i=p;}heap[i]=v;};
      const pop=()=>{const root=heap[0],last=heap.pop();if(heap.length&&last){let i=0;while(true){let c=i*2+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=last.f)break;heap[i]=heap[c];i=c;}heap[i]=last;}return root;};
      const startKey=k(0,0),g=new Map([[startKey,0]]),came=new Map(),closed=new Set();
      const h=(x,y)=>Math.hypot(t.east-xy(x,y).east,t.north-xy(x,y).north);
      push({x:0,y:0,f:h(0,0)});let found=null,expanded=0;
      const dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
      while(heap.length&&expanded<30000){const cur=pop(),ck=k(cur.x,cur.y);if(closed.has(ck))continue;closed.add(ck);expanded++;
        const cp=xy(cur.x,cur.y);if(goal(cp)){found=cur;break;}const cs=sample(cur.x,cur.y);
        for(const [dx,dy] of dirs){const nx=cur.x+dx,ny=cur.y+dy,nk=k(nx,ny);if(closed.has(nk))continue;const np=xy(nx,ny),ns=sample(nx,ny);if(!walkable(ns))continue;
          const dh=ns.ground-cs.ground;if(dh>.43||dh< -1.8)continue;
          if(dx&&dy){const xa=sample(cur.x+dx,cur.y),ya=sample(cur.x,cur.y+dy);if(!walkable(xa)||!walkable(ya))continue;}
          const ng=g.get(ck)+Math.hypot(dx,dy)+Math.abs(dh)*.2;if(ng>=(g.get(nk)??Infinity))continue;g.set(nk,ng);came.set(nk,ck);push({x:nx,y:ny,f:ng+h(nx,ny)});
        }
      }
      if(!found)return {ok:false,reason:'no-walkable-path',expanded,samples:cache.size};
      const cells=[];let cur=k(found.x,found.y);cells.push(cur);while(cur!==startKey){cur=came.get(cur);if(!cur)return {ok:false,reason:'broken-parent-chain',expanded,samples:cache.size};cells.push(cur);}cells.reverse();
      const pts=cells.map(id=>{const [x,y]=id.split(',').map(Number);return {x,y,...xy(x,y)};});
      // Greedy string-pull across the verified grid. This removes hundreds of
      // one-metre steering calls on open terrain while retaining support,
      // obstruction, diagonal-corner, and per-step grade checks along every
      // shortcut. The route is still traversed using keyboard input only.
      const clear=(a,b)=>{
        const distance=Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y)),steps=Math.ceil(distance*2);
        let prev=null,prevGround;
        for(let i=0;i<=steps;i++){
          const t=i/steps,x=Math.round(a.x+(b.x-a.x)*t),y=Math.round(a.y+(b.y-a.y)*t),s=sample(x,y);
          if(!walkable(s))return false;
          if(prev){
            const dx=x-prev.x,dy=y-prev.y;
            if(Math.abs(dx)>1||Math.abs(dy)>1)return false;
            if(dx&&dy){const sx=sample(prev.x+dx,prev.y),sy=sample(prev.x,prev.y+dy);if(!walkable(sx)||!walkable(sy))return false;}
            const d=s.ground-prevGround;if(d>.43||d< -1.8)return false;
          }
          prev={x,y};prevGround=s.ground;
        }
        return true;
      };
      const route=[pts[0]];let at=0;
      while(at<pts.length-1){let next=pts.length-1;while(next>at+1&&!clear(pts[at],pts[next]))next--;route.push(pts[next]);at=next;}
      return {ok:true,expanded,samples:cache.size,cells:pts.length,waypoints:route.slice(1).map(({east,north})=>({east,north})),target:{east:t.east,north:t.north}};
    }, [start,target]);
  }
  async function jump(destination) {
    // Kept as a temporary call-site alias to avoid rewriting the five mature
    // scenario bodies in one risky diff. It is now a genuine spawn-to-site
    // route; no UI selector, coordinate write, server flag, or state injection.
    const targets = {
      '火车站': { east: 526, north: 305 },
      '陨石坑口': { east: 2, north: 159 },
      '羊圈': { east: 70, north: 215 },
      '山口': { east: 290, north: 300 },
    };
    const start = await rt();
    const target = mode==='route-smoke'
      ? {east:start.foot.east+8,north:start.foot.north+3}
      : targets[destination];
    if (!target) throw new Error(`No real walking route registered for ${destination}`);
    const routePlan = await planWalk(start.foot, target);
    if(!routePlan.ok)throw new Error(`read-only walk planner failed (${destination}): ${JSON.stringify(routePlan)}`);
    const deadline=Date.now()+Number(process.env.P0_ROUTE_TIMEOUT_MS ?? 120000),legs=[];
    let routeFoot=start.foot;
    for(const [i,point] of routePlan.waypoints.entries()){
      const leg=await walkTo(point,{eps:0.35,deadlineMs:Math.max(10000,Math.min(45000,deadline-Date.now())),label:`spawnTo:${destination}#${i}`});
      legs.push({i,point,...leg});routeFoot=leg.foot;
      // Persist bounded progress while the real walk is in flight. A browser,
      // renderer, or isolated dev-server exit must not erase already observed
      // route legs or the viewer's read-only rejection diagnostics.
      if(i%8===7||!leg.ok){
        const snapshot=await rt();
        save(`j-b02-p0-${mode}-spawn-route-progress.json`,{mode,destination,startedAt:start,
          plan:{expanded:routePlan.expanded,samples:routePlan.samples,cells:routePlan.cells,waypointCount:routePlan.waypoints.length},
          completedLegs:legs.length,totalSteps:legs.reduce((n,l)=>n+(l.steps??0),0),lastLeg:{i,point,...leg},
          final:routeFoot,runtimeDiagnostics:snapshot.diagnostics,pageErrors:errors.slice(-5)});
      }
      if(!leg.ok||Date.now()>=deadline)break;
    }
    const route={ok:Math.hypot(routeFoot.east-target.east,routeFoot.north-target.north)<3.5,foot:routeFoot,steps:legs.reduce((n,l)=>n+(l.steps??0),0),legs};
    if (!route.ok) {
      const finalRuntime=await rt();
      save(`j-b02-p0-${mode}-spawn-route-failure.json`,{mode,destination,startedAt:start,plan:{expanded:routePlan.expanded,samples:routePlan.samples,cells:routePlan.cells,waypointCount:routePlan.waypoints.length},
        final:route.foot,failedLegs:route.legs.filter(l=>!l.ok).map(l=>({...l,feedback:l.feedback?.slice(-16)})),totalSteps:route.steps,
        runtimeDiagnostics:finalRuntime.diagnostics,pageErrors:errors.slice(-5)});
      throw new Error(`real spawn-to-site walk failed (${destination}): ${JSON.stringify({
      ...route,plan:routePlan,input: (await diag()).inputState ?? null, pageErrors: errors.slice(-5),
      keyEvents: await page.evaluate(() => window.__p0KeyEvents?.slice(-24) ?? []),
      support: await page.evaluate(([e, n]) => globalThis.__bLegacyCapture.support(e, n), [route.foot.east, route.foot.north]),
      neighbors: await page.evaluate(([e, n]) => [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [-2, 2], [2, -2], [2, 2]].map(([de, dn]) => ({
        e: e + de, n: n + dn,
        support: globalThis.__bLegacyCapture.support(e + de, n + dn),
        obstruction: globalThis.__bLegacyCapture.obstructedAt(e + de, n + dn),
      })), [route.foot.east, route.foot.north]),
      })}`);
    }
    const end = await rt();
    if (Math.hypot(end.foot.east - target.east, end.foot.north - target.north) >= 3.5 || !end.foot) {
      throw new Error(`walk endpoint verification failed (${destination}): ${JSON.stringify(end.foot)}`);
    }
    console.log('B_REAL_SPAWN_ROUTE', JSON.stringify({ destination, start: start.foot, end: end.foot, steps: route.steps, room: end.room }));
    return end.foot;
  }
  // Follow a polyline with real input, reactively.
  async function followPath(points, { eps = 2.2, perLegDeadlineMs = 100000, label = 'path' } = {}) {
    const legs = [];
    for (const [i, pt] of points.entries()) {
      const target = { east: pt[0], north: pt[1] };
      const result = await walkTo(target, { eps, deadlineMs: perLegDeadlineMs, label: `${label}#${i}` });
      legs.push({ i, target, ok: result.ok, reason: result.reason ?? null, foot: result.foot, steps: result.steps });
      if(label==='gapIn'||label==='gapOut')save('j-b02-p0-fence-progress.json',{mode,label,legs,foot:result.foot,
        diagnostics:(await diag()),pageErrors:errors.slice(-5)});
      console.log(`B_${label.toUpperCase()}`, JSON.stringify(legs.at(-1)).slice(0, 220));
      if (!result.ok) break;
    }
    return legs;
  }
  const save = (name, payload) => {
    writeFileSync(resolve(OUT_EVIDENCE, name), JSON.stringify(payload, null, 2));
  };

  // ---------------- mode: route-smoke — bounded harness validation only ----------------
  if (mode === 'route-smoke') {
    const start=await rt(),target={east:start.foot.east+8,north:start.foot.north+3};
    const plan=await planWalk(start.foot,target);
    if(!plan.ok)throw new Error(`route-smoke planner failed: ${JSON.stringify(plan)}`);
    const legs=[];let foot=start.foot;
    for(const [i,point] of plan.waypoints.entries()){
      const leg=await walkTo(point,{eps:.35,deadlineMs:12000,label:`route-smoke#${i}`});
      legs.push({i,point,...leg});foot=leg.foot;
      if(!leg.ok)break;
    }
    const final=await rt(),plannedEnd=plan.waypoints.at(-1)??start.foot,ok=Math.hypot(final.foot.east-plannedEnd.east,final.foot.north-plannedEnd.north)<1.25;
    const evidence={mode,start:start.foot,target,plan:{expanded:plan.expanded,samples:plan.samples,cells:plan.cells,waypointCount:plan.waypoints.length},legs,final:final.foot,diagnostics:final.diagnostics,pageErrors:errors};
    save('j-b02-route-smoke.json',evidence);
    console.log('B_ROUTE_SMOKE',JSON.stringify({ok,waypoints:plan.waypoints.length,start:start.foot,end:final.foot}));
    if(!ok)throw new Error(`route-smoke did not reach target: ${JSON.stringify(evidence)}`);
  }
  // ---------------- mode: cable — real ride both directions ----------------
  else if (mode === 'cable') {
    const log = { mode, startedAt: new Date().toISOString(), rides: [] };
    await jump('火车站'); // (526,305)
    // Walk south→north to the surveyed base dock (526,329,h26).
    const dock = await walkTo({ east: 526, north: 329 }, { eps: 2.0, deadlineMs: 90000, label: 'dock' });
    log.dock = dock;
    console.log('B_CABLE_DOCK', JSON.stringify(dock).slice(0, 220));
    const sampleRide = async rideLabel => {
      const frames = [];
      const waitBoard = await waitFor(v => (v.diagnostics?.action ?? '').includes('登乘'), { timeoutMs: 180000, desc: 'board prompt' });
      if (!waitBoard.ok) { log.rides.push({ rideLabel, ok: false, reason: 'no-board-prompt', lastAction: waitBoard.value.diagnostics?.action ?? null }); return false; }
      await pressE();
      const riding = await waitFor(v => v.cableRide !== null && v.cableRide !== undefined || v.diagnostics?.cable?.riding === true || v.diagnostics?.cable?.pending === true,
        { timeoutMs: 30000, desc: 'ride accepted' });
      if (!riding.ok) { log.rides.push({ rideLabel, ok: false, reason: 'no-ride-state', action: riding.value.diagnostics?.action }); return false; }
      const t0 = Date.now();
      let exited = false;
      while (Date.now() - t0 < 300000) {
        const v = await rt();
        const action = v.diagnostics?.action ?? null;
        frames.push({ tMs: Date.now() - t0, foot: v.foot, room: v.room, action, riding: v.diagnostics?.cable?.riding ?? null, snapshot: v.cableRide ? { stage: v.cableRide.stage ?? null, fromDomain: v.cableRide.fromDomain ?? null } : null });
        if ((action ?? '').includes('下车')) { await pressE(); exited = true; break; }
        if (v.diagnostics?.cable?.riding === false && (v.cableRide === null || v.cableRide === undefined) && frames.length > 2) { exited = true; break; }
        await page.waitForTimeout(2000);
      }
      const end = await rt();
      log.rides.push({ rideLabel, ok: exited, frames: frames.filter((_, i) => i % 3 === 0 || i === frames.length - 1), endFoot: end.foot, endRoom: end.room });
      return exited;
    };
    log.rides.push({ rideLabel: 'outbound-board-wait', dockOk: dock.ok });
    const first = await sampleRide('outbound');
    if (first) await sampleRide('return');
    log.finishedAt = new Date().toISOString();
    log.errors = errors.slice(0, 12);
    save('j-b02-p0-cable.json', log);
    console.log('B_CABLE_DONE', JSON.stringify({ rides: log.rides.map(r => ({ rideLabel: r.rideLabel, ok: r.ok, reason: r.reason ?? null, endFoot: r.endFoot ?? null, endRoom: r.endRoom ?? null })) }));
  }

  // ---------------- mode: underground — entry, recall, return, reconnect ----------------
  else if (mode === 'underground') {
    const log = { mode, startedAt: new Date().toISOString() };
    await jump('陨石坑口'); // (2,159)
    const diag0 = await diag();
    log.shaftSurvey = diag0.crater?.shaft ?? null;
    log.returnShaft = diag0.crater?.returnShaft ?? null;
    const waypoints = [{ east: -30, north: 157 }, { east: -62, north: 159 }, { east: -71.5, north: 159 }];
    const legs = await followPath(waypoints, { label: 'craterRoad' });
    log.craterRoadLegs = legs;
    // Into the west crater domain; then hunt the winch with the real E prompt.
    let reached = null;
    const winchHunt = { tries: [] };
    const center = log.shaftSurvey?.shaft ? { east: log.shaftSurvey.shaft.east, north: log.shaftSurvey.shaft.north } : { east: -180, north: 185 };
    // Approach ring first if surveyed.
    if (log.shaftSurvey?.approaches?.length) {
      const apr = log.shaftSurvey.approaches[0];
      reached = await walkTo({ east: apr.east, north: apr.north }, { eps: 0.9, deadlineMs: 150000, label: 'approach' });
      winchHunt.tries.push({ via: 'approach', ...reached });
    } else {
      reached = await walkTo({ east: center.east + 8, north: center.north + 8 }, { eps: 3, deadlineMs: 150000, label: 'craterFloor' });
      winchHunt.tries.push({ via: 'floor', ...reached });
    }
    if (reached?.ok && log.shaftSurvey?.winch) {
      const w = log.shaftSurvey.winch;
      reached = await walkTo({ east: w.east, north: w.north }, { eps: 0.55, deadlineMs: 60000, label: 'winchFoot' });
      winchHunt.tries.push({ via: 'winch', ...reached });
    }
    log.winchHunt = winchHunt;
    // Hold E to turn the winch until the cover action changes.
    const t0 = Date.now();
    let opened = false;
    while (Date.now() - t0 < 90000) {
      const action = (await diag()).action ?? '';
      if (action.includes('跃入井口') || action.includes('乘笼下井')) { opened = true; break; }
      if (action.includes('绞盘')) { await page.keyboard.down('KeyE'); await page.waitForTimeout(1600); await page.keyboard.up('KeyE'); }
      else await page.waitForTimeout(1200);
    }
    log.winchOpened = opened;
    // Depart: press E on the departure prompt while standing in the ring.
    let departed = false;
    for (let i = 0; i < 6 && !departed; i++) {
      const action = (await diag()).action ?? '';
      if (action.includes('跃入井口') || action.includes('乘笼下井')) { await pressE(); }
      const room = (await rt()).room;
      if (String(room).startsWith('underground/')) { departed = true; }
      await page.waitForTimeout(2000);
    }
    const inMine = await rt();
    log.entered = { ok: departed, room: inMine.room, foot: inMine.foot, accepted: inMine.acceptedSnapshot ? { domain: inMine.acceptedSnapshot.domainId ?? null, revision: inMine.acceptedSnapshot.revision ?? null } : null };
    console.log('B_UG_ENTER', JSON.stringify(log.entered).slice(0, 300));
    // Recall empty cage and ride back up.
    if (departed) {
      let recalled = false;
      const t1 = Date.now();
      while (Date.now() - t1 < 180000 && !recalled) {
        const v = await rt();
        const action = v.diagnostics?.action ?? '';
        if (action.includes('呼叫返程') || action.includes('乘坐返程')) await pressE();
        if (action.includes('下笼')) { await pressE(); }
        if (!String(v.room).startsWith('underground/')) { recalled = true; break; }
        await page.waitForTimeout(2500);
      }
      const surfaced = await rt();
      log.returned = { ok: recalled, room: surfaced.room, foot: surfaced.foot };
      console.log('B_UG_RETURN', JSON.stringify(log.returned).slice(0, 300));
      // Real reconnect: drop the network for 6s, presence must resume the session.
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await page.waitForTimeout(6000);
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      const reconnect = await waitFor(v => v.acceptedSnapshot !== null && v.acceptedSnapshot !== undefined, { timeoutMs: 60000, desc: 'resume' });
      const afterRe = await rt();
      log.reconnect = { ok: reconnect.ok, room: afterRe.room, foot: afterRe.foot, accepted: afterRe.acceptedSnapshot ? { domain: afterRe.acceptedSnapshot.domainId ?? null, revision: afterRe.acceptedSnapshot.revision ?? null } : null };
      console.log('B_UG_RECONNECT', JSON.stringify(log.reconnect).slice(0, 300));
    }
    log.finishedAt = new Date().toISOString();
    log.errors = errors.slice(0, 12);
    save('j-b02-p0-underground.json', log);
    console.log('B_UNDERGROUND_DONE', JSON.stringify({ entered: log.entered?.ok ?? false, returned: log.returned?.ok ?? false, reconnect: log.reconnect?.ok ?? false }));
  }

  // ---------------- mode: mirror — ice island + tiger stone ritual ----------------
  else if (mode === 'mirror') {
    const log = { mode, startedAt: new Date().toISOString() };
    await jump('羊圈'); // (70,215) nearest legal jump to the island at (50,207)
    const legs = await followPath([[62, 209], [56, 208], [52, 207]], { label: 'island', perLegDeadlineMs: 70000 });
    log.islandLegs = legs;
    const onIsland = await rt();
    log.onIsland = { foot: onIsland.foot, room: onIsland.room, mirror: onIsland.diagnostics?.mirror ?? null };
    // Stand point then the orbit ritual, all via the real E prompt.
    const stand = onIsland.diagnostics?.mirror?.tiger?.stand ?? { east: 50, north: 204.35 };
    const standWalk = await walkTo({ east: stand.east, north: stand.north }, { eps: 0.5, deadlineMs: 60000, label: 'stand' });
    log.standWalk = standWalk;
    const orbit = { prepared: 0, pickedUp: false, chords: 0, events: [] };
    const circle = onIsland.diagnostics?.mirror?.tiger?.circle ?? { east: 50, north: 207, radius: 2.65 };
    const t0 = Date.now();
    // Phase 1: send prepare once via the real E prompt.
    let preparedSent = false;
    while (Date.now() - t0 < 90000 && !preparedSent) {
      const action = (await diag()).action ?? '';
      if (action.includes('绕行') && (action.includes('(') || action.includes('（'))) { await pressE(); preparedSent = true; break; }
      await page.waitForTimeout(2000);
    }
    orbit.preparedSent = preparedSent;
    // Phase 2: walk the ring continuously until the server reports 3/3.
    if (preparedSent) {
      let angle = Math.atan2((await rt()).foot.east - circle.east, (await rt()).foot.north - circle.north);
      while (Date.now() - t0 < 300000 && orbit.prepared < 3) {
        angle += 2 * Math.PI / 64;
        const px = { east: circle.east + circle.radius * Math.sin(angle), north: circle.north - circle.radius * Math.cos(angle) };
        const w = await walkTo(px, { eps: 0.5, deadlineMs: 12000 });
        orbit.chords++;
        const cur = await rt();
        const curTiger = cur.diagnostics?.mirror?.tiger;
        if (curTiger?.sitePrepared !== undefined) orbit.prepared = Math.max(orbit.prepared, curTiger.sitePrepared);
        const curAction = cur.diagnostics?.action ?? '';
        if (curAction.includes('拾取虎石')) break;
        if (!w.ok && w.reason === 'stuck') { orbit.events.push({ warn: 'stuck-on-ring', foot: cur.foot }); await holdKey('KeyS', 400); }
        if (orbit.chords % 32 === 0) orbit.events.push({ chords: orbit.chords, prepared: orbit.prepared, foot: cur.foot });
      }
    }
    // Phase 3: return to the stand and pick the stone up via the E prompt.
    if (orbit.prepared >= 3) {
      const back = await walkTo({ east: stand.east, north: stand.north }, { eps: 0.5, deadlineMs: 45000 });
      orbit.standBack = back;
      const picked = await waitFor(v => (v.diagnostics?.action ?? '').includes('拾取虎石'), { timeoutMs: 30000 });
      if (picked.ok) { await pressE(); orbit.pickedUp = true; }
    }
    const final = await rt();
    orbit.finalTiger = final.diagnostics?.mirror?.tiger ?? null;
    orbit.finalAction = final.diagnostics?.action ?? null;
    log.orbit = orbit;
    log.finishedAt = new Date().toISOString();
    log.errors = errors.slice(0, 12);
    save('j-b02-p0-mirror.json', log);
    console.log('B_MIRROR_DONE', JSON.stringify({ pickedUp: orbit.pickedUp, prepared: orbit.prepared, carried: orbit.finalTiger?.carried ?? null, phase: orbit.finalTiger?.phase ?? null }));
  }

  // ---------------- mode: fence — multi-direction + groove check ----------------
  else if (mode === 'fence') {
    const log = { mode, startedAt: new Date().toISOString() };
    await jump('陨石坑口'); // (2,159) legal crater-road entrance side
    const d0 = await diag();
    const lip = d0.crater?.lip;
    if (!lip) throw new Error('crater lip unavailable');
    const fenceX = lip.east + 1; // authoritative fence line (viewer diagnostics)
    // Dense profile across the fence span (authoritative span: lip.north±3.25±1.18).
    const ns = [];
    for (let n = 150; n <= 168.001; n += 0.25) ns.push([fenceX, n]);
    const scan = await probeSupport(ns);
    const line = scan.map(p => ({ n: p.n, fenceBlocks: p.s.domain?.fenceBlocks ?? null, canEnter: p.s.canEnter, surface: p.s.domain?.surface ?? null }));
    const blocked = line.filter(p => p.fenceBlocks === true);
    const openRuns = [];
    let runStart = null;
    for (const p of line) {
      if (p.fenceBlocks === false && runStart === null) runStart = p.n;
      if (p.fenceBlocks === true && runStart !== null) { openRuns.push({ from: runStart, to: p.n - 0.25 }); runStart = null; }
    }
    if (runStart !== null) openRuns.push({ from: runStart, to: line.at(-1).n });
    log.fenceLine = { x: fenceX, spanBlockedN: blocked.length ? [blocked[0].n, blocked.at(-1).n] : null, blockedPoints: blocked.length, openRuns };
    console.log('B_FENCE_LINE', JSON.stringify(log.fenceLine));
    // The legal gap is the open run containing the road centre N=lip.north.
    const roadGap = openRuns.find(r => r.from <= lip.north && r.to >= lip.north) ?? openRuns.sort((a, b) => (b.to - b.from) - (a.to - a.from))[0];
    log.roadGap = roadGap ?? null;
    // Real crossings: through the legal gap (both ways), then a fenced point
    // (blocked rejection) and both fence-end approaches (groove/trap check).
    const crossings = [];
    const foot0 = (await rt()).foot;
    if (roadGap) {
      const gapN = (roadGap.from + roadGap.to) / 2;
      // Follow the crater-road corridor through the gap centre (not a beeline,
      // which clips the north fence segment).
      // Route through the surveyed one-tile doorway (wall e≈-20..-18, gap at
      // N159 — measured with the real obstructedAt probe map).
      const inPath = [[-17.5, 159.05], [-30, 159.1], [-45, 159.1], [-62, 159.3], [-68.5, 159.5], [fenceX - 6, 159.2]];
      const inLegs = await followPath(inPath, { eps: 1.2, perLegDeadlineMs: 90000, label: 'gapIn' });
      const afterIn = (await rt()).foot;
      const crossedIn = afterIn.east < fenceX - 3;
      // Walk the doorway/fence corridor as short, centreline legs. A single
      // long target lets generic stuck-avoidance sidestep into the wall pocket.
      const outPath = [[-68.5,159.2],[-62,159.2],[-45,159.1],[-30,159.1],[-21,159.05],[-17.5,159.05],[0,159],[fenceX+8,159]];
      const outLegs = crossedIn ? await followPath(outPath, { eps: 1.2, perLegDeadlineMs: 90000, label: 'gapOut' }) : [];
      const afterOut = (await rt()).foot;
      const exited = afterOut.east > fenceX + 4;
      crossings.push({ kind: 'road-gap-both-ways', n: gapN, entered: crossedIn, exited, trapped: crossedIn && !exited, feet: { in: afterIn, out: afterOut }, inLegsOk: inLegs.filter(l => l.ok).length, outLegsOk: outLegs.filter(l => l.ok).length });
      console.log('B_FENCE_CROSS', JSON.stringify(crossings.at(-1)).slice(0, 240));
      log.crossings=crossings;
      save('j-b02-p0-fence-progress.json',log);
    }
    // Fenced rejection: reset to the entrance, then push real W against a
    // blocked point north of the road gap.
    if (blocked.length) {
      await jump('陨石坑口');
      const blockN = blocked[0].n;
      const approach = await walkTo({ east: fenceX + 2.5, north: blockN + 1.5 }, { eps: 1.5, deadlineMs: 120000, label: 'blockApproach' });
      const before = (await rt()).foot;
      await faceTo({ east: fenceX - 3, north: blockN }, before);
      await holdKey('KeyW', 3200);
      const after = (await rt()).foot;
      const pushed = before.east - after.east;
      crossings.push({ kind: 'fenced-rejection', n: blockN, approachOk: approach.ok, advancedWest: +pushed.toFixed(2), blocked: pushed < 1.0 });
      console.log('B_FENCE_CROSS', JSON.stringify(crossings.at(-1)).slice(0, 240));
    }
    // Fence-end pocket scan: 7x7 grid around each fence end for concave traps.
    const ends = blocked.length ? [blocked[0].n, blocked.at(-1).n] : [];
    const pockets = [];
    for (const endN of ends) {
      const pts = [];
      for (let de = -3; de <= 3; de += 1) for (let dn = -3; dn <= 3; dn += 1) pts.push([fenceX + de, endN + dn * 0.5]);
      const grid = await probeSupport(pts);
      const fencedCount = grid.filter(p => p.s.domain?.fenceBlocks === true).length;
      const supported = grid.filter(p => p.s.canEnter).length;
      pockets.push({ endN, fencedCount, supported, isolated: supported <= 6 && fencedCount >= 10 });
    }
    log.pocketScan = pockets;
    log.crossings = crossings;
    log.finishedAt = new Date().toISOString();
    log.errors = errors.slice(0, 12);
    save('j-b02-p0-fence.json', log);
    console.log('B_FENCE_DONE', JSON.stringify({ line: log.fenceLine, gap: log.roadGap, crossings: crossings.map(c => ({ kind: c.kind, entered: c.entered, exited: c.exited, blocked: c.blocked, trapped: c.trapped })), pockets: pockets.map(p => ({ endN: p.endN, isolated: p.isolated })) }));
  }

  // ---------------- mode: rear — bidirectional seam walk + presence acceptance ----------------
  else if (mode === 'rear') {
    const log = { mode, startedAt: new Date().toISOString() };
    await jump('山口'); // (290,300) legal mountain-gate landing
    const d0 = await diag();
    const ridge = d0.ridge ?? {};
    log.ridge = { rearConnected: ridge.rearConnected, roadCount: ridge.roadCount, trailReady: ridge.frontTrailState?.ready ?? null };
    const trail = ridge.frontTrailPath ?? [];
    const road = (ridge.routes ?? []).slice().sort((a, b) => b.length - a.length)[0];
    // Route ownership: certified roads first (centreline), trail as fallback.
    const route = road && road.length > 2 ? road : trail;
    log.route = { source: road && road.length > 2 ? 'certified-road' : 'frontTrail', points: route.length };
    let roomBefore = (await rt()).room;
    log.roomBefore = roomBefore;
    const legs = await followPath(route, { label: 'rearRoad', eps: 2.4, perLegDeadlineMs: 110000 });
    log.roadLegs = legs;
    // Corridor crossing at the certified band → auto world-domain-transfer at gate N=668.
    const corridor = [[300, 664], [300, 666.5], [300, 668.6], [300, 671]];
    const crossLegs = await followPath(corridor, { label: 'seamCross', eps: 1.4, perLegDeadlineMs: 70000 });
    log.seamCrossLegs = crossLegs;
    const accepted = await waitFor(v => v.room === 'summit' && v.acceptedSnapshot?.domainId === 'summit', { timeoutMs: 45000, desc: 'summit accepted' });
    const atSummit = await rt();
    log.summitAcceptance = {
      ok: accepted.ok, room: atSummit.room,
      acceptedFoot: atSummit.acceptedFoot ?? null,
      acceptedSnapshot: atSummit.acceptedSnapshot ? { domain: atSummit.acceptedSnapshot.domainId ?? null, revision: atSummit.acceptedSnapshot.revision ?? null } : null,
      seamReady: atSummit.diagnostics?.summit?.seamReady ?? null,
    };
    console.log('B_REAR_SUMMIT', JSON.stringify(log.summitAcceptance).slice(0, 300));
    // Return leg: walk back south across the gate; expect mountain room + accepted.
    const backCorridor = [[300, 666.5], [300, 663], [300, 655]];
    const backLegs = await followPath(backCorridor, { label: 'return', eps: 1.4, perLegDeadlineMs: 70000 });
    log.returnLegs = backLegs;
    const backAccepted = await waitFor(v => v.room !== 'summit', { timeoutMs: 45000, desc: 'mountain re-accepted' });
    const back = await rt();
    log.returnAcceptance = { ok: backAccepted.ok, room: back.room, foot: back.foot, acceptedSnapshot: back.acceptedSnapshot ? { domain: back.acceptedSnapshot.domainId ?? null, revision: back.acceptedSnapshot.revision ?? null } : null };
    log.finishedAt = new Date().toISOString();
    log.errors = errors.slice(0, 12);
    save('j-b02-p0-rear.json', log);
    console.log('B_REAR_DONE', JSON.stringify({ summit: log.summitAcceptance.ok, returned: log.returnAcceptance.ok, finalRoom: log.returnAcceptance.room }));
  }

  // ---------------- mode: probe — isolate the turn/lock/walk loop ----------------
  else if (mode === 'probe') {
    await jump('陨石坑口');
    const target = { east: -60, north: 159 };
    for (let i = 0; i < 4; i++) {
      const state = await rt();
      const result = await walkTo(target, { eps: 1.5, deadlineMs: 30000 });
      const after = await rt();
      console.log('B_PROBE', JSON.stringify({
        i, ok: result.ok, reason: result.reason ?? null,
        before: { e: +state.foot.east.toFixed(1), n: +state.foot.north.toFixed(1), yaw: +state.foot.yaw.toFixed(3) },
        afterWalk: { e: +after.foot.east.toFixed(1), n: +after.foot.north.toFixed(1), yaw: +after.foot.yaw.toFixed(3) },
        inputAfter: after.diagnostics?.inputState ?? null,
      }));
      if (result.ok) break;
    }
    console.log('B_TURN_LOG', JSON.stringify(TURN_LOG));
    save('j-b02-p0-probe.json', { turnLog: TURN_LOG, errors: errors.slice(0, 8) });
  }

  else {
    throw new Error('mode must be cable|underground|mirror|fence|rear|probe');
  }
  await context.close();
} finally {
  await browser.close();
}
