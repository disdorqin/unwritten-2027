import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const eye = [223, 13.62, -180];
const views = [
  ...[[0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0]].map(([yaw, dx, dz]) => ({
    id: 'birth-' + yaw, eye, target: [eye[0] + dx, eye[1], eye[2] + dz],
  })),
  ...(process.env.DAOT_CLOCKTOWER_SIDES==='1'?[
    {id:'clocktower-west',eye:[198,14.5,-216],target:[226,21,-223]},
    {id:'clocktower-east',eye:[254,14.5,-216],target:[226,21,-223]},
    {id:'clocktower-lantern-detail',eye:[258,15.4,-219],target:[251,14.7,-219]},
  ]:[]),
  { id: 'tavern-exterior', eye: [159, 18, -246], target: [159, 20, -230] },
  { id: 'tavern-interior', eye: [159, 17.6, -228], target: [157, 17.6, -233] },
];

test('Daot formal host baseline: fixed A cameras, unmodified render layers', async ({ page }) => {
  test.skip(!process.env.JA02_EVIDENCE_DIR, 'Requires isolated official Presence and managed evidence directory');
  test.setTimeout(180_000);
  const out = resolve(process.env.JA02_EVIDENCE_DIR!);
  await mkdir(out, { recursive: true });
  await page.setViewportSize({ width: 1280, height: process.env.DAOT_CLOCKTOWER_SIDES==='1'?800:720 });
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'requestPointerLock', { value: undefined, configurable: true });
    const g = window as any;
    const observations: { startupViewReleasedMs?: number; skylineMountedMs?: number; skyRoots?: number } = {};
    g.__daotStartupObservation = observations;
    const observe = () => {
      const s = g.__uw4Slice, now = performance.now();
      if (observations.startupViewReleasedMs === undefined && s?.startupViewGate === 'released') observations.startupViewReleasedMs = now;
      if (observations.skylineMountedMs === undefined) {
        const mounted = s?.loader?.getSlot('town-skyline')?.mounted;
        if (mounted?.roots.length) {
          observations.skylineMountedMs = now;
          observations.skyRoots = mounted.roots.length;
        }
      }
      if (now < 120_000 && (observations.startupViewReleasedMs === undefined || observations.skylineMountedMs === undefined)) requestAnimationFrame(observe);
    };
    requestAnimationFrame(observe);
  });
  const errors: string[] = [];
  const towerResponses: { status: number; path: string }[] = [];
  const forestResponses: { status: number; path: string }[] = [];
  const waitForFarTowers = process.env.DAOT_FAR_TOWERS === '1';
  const waitForForest = process.env.DAOT_BIRTH_FOREST === '1';
  const ceremonyProof = process.env.DAOT_CEREMONY_RENDER === '1';
  const forestCells = ['1-2', '1-3', '3-2', '3-3'];
  const captures: unknown[] = [];
  const started = Date.now();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path.endsWith('/original-front-cable-far.glb')) towerResponses.push({ status: response.status(), path });
    if (path.includes('/original-town-birth-forest-cells/') && path.endsWith('.glb')) forestResponses.push({ status: response.status(), path });
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(response.status() + ' ' + new URL(response.url()).pathname);
  });
  const capture = async (id: string, camera: unknown, fullPage = false) => {
    const options = { path: resolve(out, id + '.png') };
    const png = fullPage ? await page.screenshot(options) : await page.locator('#app-canvas').screenshot(options);
    captures.push({ id, camera, elapsedMs: Date.now() - started, sha256: createHash('sha256').update(png).digest('hex') });
    return png;
  };
  try {
    await page.goto('/?backend=webgl2', { waitUntil: 'domcontentloaded' });
    await capture('cold', null, true);
    await expect.poll(() => page.evaluate(() => {
      const s = (window as any).__uw4Slice;
      return !!(s && s.startupViewGate === 'released' && s.sim.pose.grounded
        && s.presence.currentStatus === 'connected' && document.getElementById('loading-cover')?.hidden
        && s.loader.getSlot('town-core-tavern-captured')?.mounted);
    }), { timeout: 95_000 }).toBe(true);
    const releaseCamera = () => page.evaluate(() => {
      const g = window as any;
      if (g.__daotFixedCamera) g.__uw4Slice?.host.app.off('prerender', g.__daotFixedCamera);
      delete g.__daotFixedCamera;
      g.__daotEarlyPositionRestore?.();delete g.__daotEarlyPositionRestore;
    });
    const proveLeftOcclusion = async () => {
      const options = { path: resolve(out, 'left-window-occluded.png') };
      const img = await page.locator('#app-canvas').screenshot(options);
      const sample = (png: Buffer) => page.evaluate(async encoded => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/png'}));
        try{
          const ctx=new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d')!;
          ctx.drawImage(bitmap,0,0);
          const {data}=ctx.getImageData(367,72,11,11);
          return [0,1,2].map(c=>Array.from({length:121},(_,i)=>data[4*i+c]!).sort((a,b)=>a-b)[60]!);
        }finally{bitmap.close();}
      },png.toString('base64'));
      const initial=await sample(img);
      const candidates=await page.evaluate(()=>{
        const w=window as any,app=w.__uw4Slice.host.app;
        const cam=app.root.findComponents('camera').find((c:any)=>c.enabled);
        const origin=cam.entity.getPosition(),point=cam.screenToWorld(372,77,1);
        const d=point.sub(origin).normalize();
        const results=new Map<any,number>();
        for(const layer of app.scene.layers.layerList){
          const culled=layer.getCulledInstances(cam.camera);
          for(const mesh of [...culled.opaque,...culled.transparent]){
            // A prior cull list can retain disposed immediate/streamed draws.
            // Only live meshes with a transform can be ablated.
            if(results.has(mesh)||!mesh.visible||!mesh.mesh||!mesh.node)continue;
            const {center,halfExtents:h}=mesh.aabb;
            let a=0,b=11.7;
            for(const k of ['x','y','z'] as const){
              if(Math.abs(d[k])<1e-7){if(Math.abs(origin[k]-center[k])>h[k]){b=-1;break;}continue;}
              const t0=(center[k]-h[k]-origin[k])/d[k], t1=(center[k]+h[k]-origin[k])/d[k];
              a=Math.max(a,Math.min(t0,t1));b=Math.min(b,Math.max(t0,t1));
            }
            if(b>=a)results.set(mesh,a);
          }
        }
        const ordered=[...results.entries()].sort((a,b)=>a[1]-b[1]);
        w.__daotOcclusionRendered=ordered.map(([mesh])=>mesh);
        return ordered.map(([mesh,entry],i)=>{
          let n=mesh.node;const path:string[]=[];
          while(n&&path.length<8){path.unshift(n.name);n=n.parent;}
          return {i,entry,path:path.join('/'),material:mesh.material?.name,instanced:!!mesh.instancingData};
        });
      });
      const findings=[];
      try{
        for(const item of candidates.slice(0,24)){
          await page.evaluate(i=>{
            const w=window as any;w.__daotOcclusionRendered[i].visible=false;
          },item.i);
          try{
            const shot=await page.locator('#app-canvas').screenshot(),rgb=await sample(shot);
            if(Math.max(...rgb.map((x,i)=>Math.abs(x-initial[i]!)))>20){
              const image='left-window-without-'+item.i+'.png';
              await writeFile(resolve(out,image),shot);findings.push({...item,rgb,image});
            }
          }finally{
            await page.evaluate(i=>{(window as any).__daotOcclusionRendered[i].visible=true;},item.i);
          }
        }
      }finally{
        await page.evaluate(()=>{delete (window as any).__daotOcclusionRendered;});
      }
      if(findings.length===0){
        // The broadphase ray is only a hint (e.g. instanced AABBs and transient
        // draws). Verify visibility at the real framebuffer, not newer boxes.
        const groups=await page.evaluate(()=>{
          const w=window as any,app=w.__uw4Slice.host.app,cam=app.root.findComponents('camera').find((x:any)=>x.enabled);
          const active=new Set();
          for(const layer of app.scene.layers.layerList){
            const c=layer.getCulledInstances(cam.camera);
            for(const m of [...c.opaque,...c.transparent])if(m.mesh&&m.node&&m.visible)active.add(m);
          }
          const map=new Map<any,any[]>();
          for(const rc of app.root.findComponents('render')){
            if(!rc.enabled||!rc.entity.enabled||!rc.meshInstances.some((m:any)=>active.has(m)))continue;
            let top=rc.entity;while(top.parent&&top.parent!==app.root)top=top.parent;
            const related=map.get(top)??[];related.push(rc);map.set(top,related);
          }
          w.__daotRootDrawGroups=[...map.values()];
          return [...map].map(([root,rows])=>({name:root.name,count:rows.length}));
        });
        const setHidden=async(indices:number[])=>{
          await page.evaluate(async indices=>{
            const w=window as any,app=w.__uw4Slice.host.app,all=w.__daotRootDrawGroups;
            const picked=new Set(indices);
            for(let i=0;i<all.length;i++)for(const render of all[i])render.enabled=!picked.has(i);
            await new Promise<void>(resolve=>app.once('frameend',()=>app.once('frameend',resolve)));
          },indices);
          const png=await page.locator('#app-canvas').screenshot();
          return {png,rgb:await sample(png)};
        };
        const diff=(rgb:number[])=>Math.max(...rgb.map((x,i)=>Math.abs(x-initial[i]!)));
        const detail=[];
        try{
          const all=groups.map((_,i)=>i),whole=await setHidden(all);
          detail.push({name:'all visible render groups',rgb:whole.rgb});
          for(const [i,group] of groups.entries()){
            const one=await setHidden([i]);
            const delta=diff(one.rgb);
            detail.push({...group,rgb:one.rgb,delta});
            if(delta>22){
              const image='left-window-without-root-'+i+'.png';
              await writeFile(resolve(out,image),one.png);
              findings.push({name:group.name,rgb:one.rgb,image});
            }
          }
        }finally{
          await setHidden([]);await page.evaluate(()=>{delete (window as any).__daotRootDrawGroups;});
        }
        await writeFile(resolve(out,'left-window-root-groups.json'),JSON.stringify({initial,groups,detail,findings},null,2));
      }
      await writeFile(resolve(out,'left-window-occlusion.json'),JSON.stringify({initial,candidates,findings},null,2));
      expect(candidates.length).toBeGreaterThan(0);
    };
    const ablateRightPane = async () => {
      const paneFrame = (enabled: boolean | null) => page.evaluate(async enabled => {
        const app = (window as any).__uw4Slice.host.app;
        const captured = app.root.findByName('uw.town.town-core.tavern-captured.01.i01')?.findByName('tavern');
        const pane = captured?.findByName('可开启窗扇');
        const mi = pane?.render?.meshInstances?.[0];
        if (!pane || !mi || pane.render.meshInstances.length !== 1) throw Error('Missing unique captured tavern pane draw');
        if (enabled !== null) pane.enabled = enabled;
        await new Promise<void>((resolve, reject) => {
          const onFrame = () => { clearTimeout(timer); resolve(); };
          const timer = setTimeout(() => {
            app.off('frameend', onFrame);
            reject(Error('Tavern pane frame timeout'));
          }, 2000);
          app.once('frameend', onFrame);
        });
        const cam = app.root.findComponents('camera').find((c: any) => c.enabled);
        const layer = app.scene.layers.getLayerByName('World')?.getCulledInstances(cam.camera);
        const draws = [...(layer?.opaque ?? []), ...(layer?.transparent ?? [])].filter(d => d === mi).length;
        const m = mi.material;
        return { enabled: pane.enabled, draws, name: pane.name, instances: mi.instancingData?.count ?? 0,
          material: { name: m.name, useLighting: m.useLighting, vertexColorGamma: m.vertexColorGamma,
            emissiveVertexColor: m.emissiveVertexColor, emissive: [m.emissive.r, m.emissive.g, m.emissive.b],
            emissiveIntensity: m.emissiveIntensity, instanceFields: mi.instancingData?.vertexBuffer?.format.elements.map((e: any) => e.name) },
          camera: Array.from(cam.entity.getWorldTransform().data) };
      }, enabled);
      const shown = await paneFrame(null);
      expect(shown.enabled).toBe(true);
      expect(shown.draws).toBe(1);
      let before: Buffer, absent: Buffer;
      try {
        before = await capture('diagnostic-pane-shown-before', { ...shown, diagnostic: 'one pane owner' });
        const hidden = await paneFrame(false);
        expect(hidden.draws).toBe(0);
        expect(hidden.camera).toEqual(shown.camera);
        absent = await capture('diagnostic-pane-hidden', { ...hidden, diagnostic: 'one pane temporarily held hidden over screenshot frames' });
      } finally {
        await paneFrame(shown.enabled);
      }
      const restored = await paneFrame(null);
      expect(restored.draws).toBe(1);
      expect(restored.camera).toEqual(shown.camera);
      const after = await capture('diagnostic-pane-shown-restored', { ...restored, diagnostic: 'one pane owner restored' });
      if (process.env.DAOT_WINDOW_AMBER_PROOF === '1') {
        // Decode the saved composed screenshot, not a GL tap or material color.
        const sample = (png: Buffer) => page.evaluate(async encoded => {
          const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
          const bm = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          try {
            if (bm.width !== 1280 || bm.height !== 720) throw Error('Amber proof requires 1280×720 screenshot');
            const ctx = new OffscreenCanvas(bm.width, bm.height).getContext('2d')!;
            ctx.drawImage(bm, 0, 0);
            const median = (x: number, y: number) => {
              const { data } = ctx.getImageData(x - 5, y - 5, 11, 11);
              return [0, 1, 2].map(c => Array.from({length: 121}, (_, n) => data[4 * n + c]).sort((a,b) => a-b)[60]);
            };
            return { right: median(987, 92), left: median(372, 77) };
          } finally { bm.close(); }
        }, png.toString('base64'));
        const [stock, hidden, restoredPixels] = await Promise.all([sample(before), sample(absent), sample(after)]);
        const gold = [213,145,84]; // Original 3.6 fixed-camera 11×11 right-pane ROI.
        const maxDelta = (a: number[], b: number[]) => Math.max(...a.map((c, i) => Math.abs(c-b[i])));
        await writeFile(resolve(out, 'daot-window-amber-proof.json'), JSON.stringify({
          original: 'dbd2c6e018a0fa989d333f3818a748050cdfc37b', gold, originalLeft: [251,161,67], stock, hidden, restored: restoredPixels,
          viewport: [1280,720], roi: { right: [987,92], left: [372,77], size: 11 }, visibleInstances: [shown.instances, restored.instances],
        }, null, 2));
        expect([shown.instances, restored.instances]).toEqual([28, 28]);
        expect(maxDelta(stock.right, gold), 'Stock composed right pane vs 3.6 amber').toBeLessThanOrEqual(3);
        expect(maxDelta(restoredPixels.right, stock.right), 'Right pane returns after ablation').toBeLessThanOrEqual(3);
        expect(maxDelta(hidden.right, stock.right), 'Hidden right pane is not amber').toBeGreaterThan(60);
        expect(maxDelta(hidden.left, stock.left), 'Left pane unchanged while owner hidden').toBeLessThanOrEqual(4);
        expect(maxDelta(restoredPixels.left, stock.left), 'Left pane unchanged after restoration').toBeLessThanOrEqual(4);
      }
      if (process.env.DAOT_WINDOW_SHADER_ABLATION !== '1') return;
      const arms = ['hidden-control', 'black-emission', 'blue-emission', 'black-albedo-ambient', 'amber-albedo-ambient'] as const;
      for (const arm of arms) {
        const receipt = await page.evaluate(async arm => {
          const s = (window as any).__uw4Slice, app = s.host.app, device = app.graphicsDevice;
          const gl = device.gl as WebGL2RenderingContext;
          if (!gl || typeof gl.drawElementsInstanced !== 'function') throw Error('Requires actual WebGL2');
          const pane = app.root.findByName('uw.town.town-core.tavern-captured.01.i01')
            ?.findByName('tavern')?.findByName('可开启窗扇');
          const mi = pane?.render?.meshInstances?.[0], old = mi?.material;
          const count = mi?.instancingData?.count;
          if (!pane?.enabled || !old || count !== 28) throw Error('Expected one captured 28-pane draw');
          const originalEnabled = pane.enabled;
          const clone = arm === 'hidden-control' ? undefined : old.clone();
          if (clone) {
            clone.name = 'diagnostic original pane ' + arm;
            clone.onUpdateShader = undefined;
            clone.emissiveVertexColor = false;
            clone.emissive.set(0, 0, arm === 'blue-emission' ? 1 : 0);
            clone.emissiveIntensity = arm === 'blue-emission' ? 1 : 0;
            if (arm === 'black-albedo-ambient' || arm === 'amber-albedo-ambient') {
              clone.diffuse.set(0, 0, 0);
              clone.ambient.set(0, 0, 0);
              if (arm === 'amber-albedo-ambient') {
                clone.emissive.set(213 / 255, 145 / 255, 84 / 255);
                clone.emissiveIntensity = 1;
              }
            }
            clone.update();
          }
          const calls: unknown[] = [];
          const observe = (kind: string, n: number) => {
            if (n !== count || calls.length >= 24) return;
            const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
            const uniform = (name: string) => {
              const location = program && gl.getUniformLocation(program, name);
              if (!location || !program) return null;
              const value = gl.getUniform(program, location);
              return ArrayBuffer.isView(value) ? Array.from(value as Float32Array) : value;
            };
            const defaultRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) === null;
            const defaultDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null;
            const sample = new Uint8Array(4);
            if (defaultRead && defaultDraw) {
              const x = Math.floor(987 * gl.drawingBufferWidth / 1280);
              const y = gl.drawingBufferHeight - 1 - Math.floor(92 * gl.drawingBufferHeight / 720);
              gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
            }
            calls.push({ kind, n, emission: uniform('material_emissive'), intensity: uniform('material_emissiveIntensity'),
              diffuse: uniform('material_diffuse'), ambient: uniform('material_ambient'), globalAmbient: uniform('light_globalAmbient'),
              meshColor: uniform('mesh_color'), defaultRead, defaultDraw, rightPixel: defaultRead && defaultDraw ? [...sample] : null,
              relatedUniforms: program ? Array.from({ length: Math.min(96, gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)) }, (_, i) =>
                gl.getActiveUniform(program, i)?.name).filter(name => name && /ambient|emiss|diffuse|mesh_color/i.test(name)) : [] });
          };
          const oldDrawElements = gl.drawElementsInstanced, oldDrawArrays = gl.drawArraysInstanced;
          const elementsOwn = Object.getOwnPropertyDescriptor(gl, 'drawElementsInstanced');
          const arraysOwn = Object.getOwnPropertyDescriptor(gl, 'drawArraysInstanced');
          try {
            gl.drawElementsInstanced = function (...args: Parameters<WebGL2RenderingContext['drawElementsInstanced']>) {
              oldDrawElements.apply(this, args); observe('elements', args[4]);
            };
            gl.drawArraysInstanced = function (...args: Parameters<WebGL2RenderingContext['drawArraysInstanced']>) {
              oldDrawArrays.apply(this, args); observe('arrays', args[3]);
            };
            pane.enabled = arm !== 'hidden-control';
            if (clone) mi.material = clone;
            const canvas = await new Promise<string>((resolveFrame, reject) => {
              const onFrame = () => {
                clearTimeout(timer);
                try { resolveFrame(device.canvas.toDataURL('image/png')); } catch (e) { reject(e); }
              };
              const timer = setTimeout(() => { app.off('frameend', onFrame); reject(Error('Shader diagnostic frame timeout')); }, 2000);
              app.once('frameend', onFrame);
            });
            const color = (c: { r: number; g: number; b: number }) => [c.r, c.g, c.b];
            return { arm, count, calls, canvas, control: clone ? { diffuse: color(clone.diffuse), ambient: color(clone.ambient),
              emission: color(clone.emissive), intensity: clone.emissiveIntensity } : null };
          } finally {
            if (elementsOwn) Object.defineProperty(gl, 'drawElementsInstanced', elementsOwn);
            else Reflect.deleteProperty(gl, 'drawElementsInstanced');
            if (arraysOwn) Object.defineProperty(gl, 'drawArraysInstanced', arraysOwn);
            else Reflect.deleteProperty(gl, 'drawArraysInstanced');
            pane.enabled = originalEnabled;
            mi.material = old;
            clone?.destroy();
          }
        }, arm);
        const prefix = 'data:image/png;base64,';
        expect(receipt.canvas.startsWith(prefix)).toBe(true);
        const bytes = Buffer.from(receipt.canvas.slice(prefix.length), 'base64');
        const id = 'diagnostic-pane-shader-' + arm;
        await writeFile(resolve(out, id + '.png'), bytes);
        captures.push({ id, camera: shown.camera, diagnostic: 'single-frame shader sentinel, match 28-instance calls against hidden control',
          count: receipt.count, calls: receipt.calls, control: receipt.control, sha256: createHash('sha256').update(bytes).digest('hex') });
      }
    };
    const captureView = async (view: (typeof views)[number], id = view.id, residency = 'first-gate-release') => {
      const earlyEye = id==='tavern-exterior' && process.env.DAOT_TAVERN_LEVEL_PROOF === '1';
      const clockSide=id==='clocktower-west'||id==='clocktower-east';
      const lanternDetail=id==='clocktower-lantern-detail';
      const camera = await page.evaluate(async ({ v, forestCells, earlyEye,clockSide,lanternDetail }) => {
        const s = (window as any).__uw4Slice;
        const app = s.host.app;
        const cam = app.root.findComponents('camera').find((c: any) => c.enabled);
        const owner = (id: string) => {
          const node = app.root.findByName(id);
          return node ? { enabled: node.enabled, name: node.name } : null;
        };
        const hook = () => {
          cam.entity.setPosition(...v.eye);
          cam.entity.lookAt(...v.target);
          cam.fov = 58;
        };
        const g = window as any;
        if (g.__daotFixedCamera) app.off('prerender', g.__daotFixedCamera);
        g.__daotFixedCamera = hook;
        app.on('prerender', hook);
        if(earlyEye||clockSide||lanternDetail){
          // A late prerender override alone leaves the host's LOD choice
          // sampling the actual player camera instead of the golden camera.
          // Stabilize both phases in this diagnostics-only browser context.
          const native=cam.entity.setPosition;
          cam.entity.setPosition=function(){return native.apply(this,v.eye);};
          g.__daotEarlyPositionRestore=()=>{cam.entity.setPosition=native;};
          hook();
          if(earlyEye)await new Promise<void>((resolve,reject)=>{
            const start=performance.now();
            function ready(){
              const near=app.root.findByName('original-town-forest-1-2-near');
              const far=app.root.findByName('original-town-forest-1-2-far');
              if(near?.enabled&&!far?.enabled){resolve();return;}
              if(performance.now()-start>7000){reject(Error('authored near woodland LOD never became active at golden camera'));return;}
              requestAnimationFrame(ready);
            }
            ready();
          });
        }
        if(clockSide||lanternDetail)await new Promise<void>((resolve,reject)=>{
          const start=performance.now();
          function ready(){
            const signal=app.root.findByName('original-clocktower-east-lanterns');
            if(signal?.enabled){resolve();return;}
            if(performance.now()-start>7000){reject(Error('original clocktower east lanterns never mounted'));return;}
            requestAnimationFrame(ready);
          }
          ready();
        });
        await new Promise<void>(done => app.once('frameend', done));
        const canvas = app.graphicsDevice.canvas;
        const gl = app.graphicsDevice.gl;
        const renderer = gl?.getExtension('WEBGL_debug_renderer_info');
        const culled = app.scene.layers.getLayerByName('World')?.getCulledInstances(cam.camera);
        // PlayCanvas instantiateRenderEntity options configure RenderComponents,
        // not scene node names; identify the pinned original hierarchy itself.
        const towerRoot = app.root.findByName('ridge-cable-5,9-far')?.parent;
        const towerDraws = !towerRoot ? 0 : [...(culled?.opaque ?? []), ...(culled?.transparent ?? [])].filter((draw: any) => {
          for (let node = draw.node; node; node = node.parent) if (node === towerRoot) return true;
          return false;
        }).length;
        const forest = forestCells.flatMap(cell => ['far', 'near'].flatMap(tier => {
          const root = app.root.findByName('original-town-forest-' + cell + '-' + tier);
          if (!root) return [];
          const draws = [...(culled?.opaque ?? []), ...(culled?.transparent ?? [])].filter((draw: any) => {
            for (let node = draw.node; node; node = node.parent) if (node === root) return true;
            return false;
          }).length;
          return [{ cell, tier, enabled: root.enabled, draws }];
        }));
        const lanterns=app.root.findByName('original-clocktower-east-lanterns');
        const lanternDraws=lanterns?[...(culled?.opaque??[]),...(culled?.transparent??[])].filter((draw:any)=>{
          for(let node=draw.node;node;node=node.parent)if(node===lanterns)return true;
          return false;
        }).length:0;
        const scene = app.scene, sun = app.root.findByName('original-town-directional-key');
        const rgb = (c: any) => c ? [c.r, c.g, c.b] : null;
        return {
          worldMatrix: Array.from(cam.entity.getWorldTransform().data),
          fov: cam.fov, horizontalFov: cam.horizontalFov, near: cam.nearClip, far: cam.farClip,
          canvas: [canvas.width, canvas.height], dpr: devicePixelRatio,
          backend: s.host.backend, gpu: renderer ? gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL) : null,
          phase: s.townEnvironment?.phase, pose: s.sim.pose, gate: s.startupViewGate,
          clock: { epochMs: s.presence.townEnvironment?.epochMs, dawnEpoch: s.presence.townEnvironment?.dawnEpoch },
          light: { exposure: scene.exposure, ambient: rgb(scene.ambientLight), clear: rgb(cam.clearColor),
            fog: { type: scene.fog.type, color: rgb(scene.fog.color), start: scene.fog.start, end: scene.fog.end },
            sun: sun ? { enabled: sun.enabled, intensity: sun.light?.intensity, color: rgb(sun.light?.color),
              position: sun.getPosition().toArray(), rotation: sun.getRotation().toArray() } : null },
          floor: s.presence.currentDomain,
          drawCount: (culled?.opaque?.length ?? 0) + (culled?.transparent?.length ?? 0),
          ceremonyDraws: [...(culled?.opaque ?? []), ...(culled?.transparent ?? [])].filter((d:any)=>d.node?.name?.startsWith('original-3.6-ceremony:')).map((d:any)=>d.node.name),
          farTowerRoot: towerRoot ? { enabled: towerRoot.enabled, draws: towerDraws } : null,
          forest,
          terrain: s.loader.getSlot('town-core')?.mounted?.roots.length,
          landmarks: s.loader.getSlot('town-landmark')?.mounted?.roots.map((r: any) => r.name),
          chunks: s.loader.report().chunks.map((c: any) => {
            const slot = s.loader.getSlot(c.chunkId);
            return { id: c.chunkId, state: c.state, error: c.error, blocked: c.blocked,
              roots: slot?.mounted?.roots.map((root: any) => ({ name: root.name, enabled: root.enabled })) };
          }),
          clockWings: ['Clocktower · west exhibition','Clocktower · east stair and overlook'].map(owner),
          lanternDraws, lanternRenderMeshes:lanterns?.findComponents('render').reduce((n:number,c:any)=>n+c.meshInstances.length,0)??0,
          tavernCaptured: owner('uw.town.town-core.tavern-captured.01.i01'),
          tavernFallback: owner('uw.town.town-street.original-town-walk.01.i01.node-51'),
        };
      }, { v: view, forestCells, earlyEye,clockSide,lanternDetail });
      expect(camera.drawCount).toBeGreaterThan(0);
      expect(camera.horizontalFov).toBe(false);
      expect(camera.worldMatrix.slice(12, 15)).toEqual(view.eye.map(Math.fround));
      try {
        if(id==='ceremony-board'){
          expect(camera.ceremonyDraws).toEqual(expect.arrayContaining(['original-3.6-ceremony:board:clocktower','original-3.6-ceremony:west:clocktower','original-3.6-ceremony:east:clocktower']));
        }
        if(clockSide)expect(camera.clockWings.map(w=>w?.enabled)).toEqual([false,false]);
        const shot=await capture(id, { ...camera, intended: view, residency, towerResponses: [...towerResponses], forestResponses: [...forestResponses] });
        if(lanternDetail){
          expect(camera.lanternRenderMeshes,'exact two native opaque/unlit meshes').toBe(2);
          const red=await page.evaluate(async encoded=>{
            const b=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/png'}));
            try{
              const c=new OffscreenCanvas(b.width,b.height),ctx=c.getContext('2d')!;
              ctx.drawImage(b,0,0);
              const {data}=ctx.getImageData(Math.floor(b.width*.16),Math.floor(b.height*.20),Math.floor(b.width*.68),Math.floor(b.height*.57));
              let red=0;for(let i=0;i<data.length;i+=4)if(data[i]!>125&&data[i]!>1.62*data[i+1]!&&data[i]!>1.42*data[i+2]!)red++;
              return red;
            }finally{b.close();}
          },shot.toString('base64'));
          await writeFile(resolve(out,'clocktower-lantern-pixels.json'),JSON.stringify({red,lanternDraws:camera.lanternDraws,nativeMeshes:camera.lanternRenderMeshes}));
          expect(red,'actual red lantern pixels in the dedicated foreground').toBeGreaterThan(400);
        }
        if (id === 'birth-0-late' && waitForFarTowers) {
          expect(towerResponses.some(r => r.status === 200), 'The exact far-tower GLB requested by the fresh page').toBe(true);
          expect(camera.farTowerRoot?.enabled).toBe(true);
          expect(camera.farTowerRoot?.draws ?? 0, 'Actual visible culled draw entries below the tower lease').toBeGreaterThan(0);
        }
        if (id === 'birth-0-late' && waitForForest) {
          expect(camera.forest.filter(f => f.enabled).map(f => f.cell).sort(), 'Exactly one enabled V tier per birth-bank cell').toEqual(forestCells);
          expect(camera.forest.some(f => f.enabled && f.draws > 0), 'Forest draws actually in the northward camera').toBe(true);
          expect([...new Set(forestResponses.filter(r => r.status === 200 && r.path.endsWith('-wide.glb')).map(r => r.path))].length).toBe(4);
        }
        if(earlyEye){
          expect(camera.forest.some(x=>x.cell==='1-2'&&x.tier==='near'&&x.enabled)).toBe(true);
          expect(camera.forest.some(x=>x.cell==='1-2'&&x.tier==='far'&&x.enabled)).toBe(false);
          if(process.env.DAOT_TAVERN_CLEAR_PROOF==='1'){
            const pixels=await page.evaluate(async encoded=>{
              const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/png'}));
              try{
                const canvas=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=canvas.getContext('2d')!;
                ctx.drawImage(bitmap,0,0);
                const median=(x:number,y:number)=>{
                  const {data}=ctx.getImageData(x-5,y-5,11,11);
                  return [0,1,2].map(c=>Array.from({length:121},(_,i)=>data[4*i+c]!).sort((a,b)=>a-b)[60]!);
                };
                return {left:median(372,77),right:median(987,92)};
              }finally{bitmap.close();}
            },shot.toString('base64'));
            const leftGold=[251,161,67],rightGold=[213,145,84];
            const maxDelta=(a:number[],b:number[])=>Math.max(...a.map((x,i)=>Math.abs(x-b[i]!)));
            await writeFile(resolve(out,'tavern-left-foreground-repaired.json'),JSON.stringify({pixels,leftGold,rightGold,forest:camera.forest,phase:camera.phase},null,2));
            // Daylight can brighten a lit Lambert pane without bringing the rock back.
            expect(pixels.left[0]!,'Left opening is no longer obstructed').toBeGreaterThan(200);
            expect(pixels.left[0]!-pixels.left[2]!,'Left pane retains warm authored hue').toBeGreaterThan(100);
            if(camera.phase==='nightfall')
              expect(maxDelta(pixels.left,leftGold),'Left-pane golden tint at nightfall only').toBeLessThanOrEqual(30);
            expect(maxDelta(pixels.right,rightGold),'Unchanged right-pane material').toBeLessThanOrEqual(3);
          }

        }
        if (id === 'tavern-exterior' && process.env.DAOT_LEFT_OCCLUSION === '1') await proveLeftOcclusion();
        if (id === 'tavern-exterior' && process.env.DAOT_WINDOW_ABLATION === '1') await ablateRightPane();
      } finally {
        await releaseCamera();
      }
    };
    await captureView(views[0]);
    let signature = '', stableSamples = 0, settled = false;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const next = await page.evaluate(forestCells => {
        const s = (window as any).__uw4Slice;
        const rows = s.loader.report().chunks.filter((c: any) => c.domainId === 'town');
        return { signature: JSON.stringify(rows.map((c: any) => [c.chunkId, c.state])),
          loading: rows.some((c: any) => c.state === 'loading'), skyline: s.loader.getSlot('town-skyline')?.state,
          farTowers: s.host.app.root.findByName('ridge-cable-5,9-far')?.parent?.enabled === true,
          forestReady: forestCells.every(cell => s.host.app.root.findByName('original-town-forest-' + cell + '-far')?.enabled === true
            || s.host.app.root.findByName('original-town-forest-' + cell + '-near')?.enabled === true) };
      }, forestCells);
      stableSamples = next.signature === signature && !next.loading && next.skyline === 'mounted'
        && (!waitForFarTowers || next.farTowers) && (!waitForForest || next.forestReady) ? stableSamples + 1 : 0;
      signature = next.signature;
      if (stableSamples >= 3) { settled = true; break; }
      await new Promise(done => setTimeout(done, 250));
    }
    const residency = settled ? 'skyline-mounted-and-town-stable' : 'bounded-residency-timeout';
    await captureView(views[0], 'birth-0-late', residency);
    for (const view of views.slice(1)) await captureView(view, view.id, residency);
    if(ceremonyProof){
      await expect.poll(() => page.evaluate(() => {const s=(window as any).__uw4Slice,r=s?.host.app.root.findByName('luna-ceremony-host');return r?.enabled?r.children.length:0;}),{timeout:15000}).toBe(9);
      const board={id:'ceremony-board',eye:[226,18.3,-205],target:[226,17.5,-216.142]};
      await captureView(board,board.id,residency);
    }
    expect(errors).toEqual([]);
  } finally {
    await page.evaluate(() => {
      const g = window as any;
      if (g.__daotFixedCamera) g.__uw4Slice?.host.app.off('prerender', g.__daotFixedCamera);
      delete g.__daotFixedCamera;
      g.__daotEarlyPositionRestore?.();delete g.__daotEarlyPositionRestore;
    }).catch(() => {});
    const firstObserved = await page.evaluate(() => (window as any).__daotStartupObservation).catch(() => null);
    const forestTiming = waitForForest ? await page.evaluate(() =>
      (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter(e=>e.name.includes('/original-town-birth-forest-cells/')&&e.name.includes('.glb'))
        .map(e=>({path:new URL(e.name).pathname,start:Math.round(e.startTime),end:Math.round(e.responseEnd)}))
    ).catch(()=>[]) : undefined;
    await writeFile(resolve(out, 'daot-visual.json'), JSON.stringify({ forestTiming, entry: '/?backend=webgl2', captures, errors, firstObserved,
      scope: 'official render with a diagnostic camera only, no natural traversal signoff' }, null, 2));
  }
});
