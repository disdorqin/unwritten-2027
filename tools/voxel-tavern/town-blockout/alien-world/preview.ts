import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GOAL_A_DOMAINS } from './core/goal-a-domains';
import { blocked } from './core/terrain-handoff';
import { supportAtRegion, type GoalARegionScene } from './geometry/goal-a-region';
import {createGoalADomainHost} from './geometry/goal-a-domain-host';
import {
  createGoalAInteractionState, goalAInteractionFor, performGoalAInteraction,
  type GoalAInteractionSpec, type GoalAInteractionState,
} from './geometry/goal-a-interactions';
import { createRelayCalibrationState, RELAY_FREQUENCIES, stepRelayCalibration, type RelayCalibrationAction, type RelayCalibrationState } from './geometry/relay-calibration';
import { createRedGeologyState, RED_GEOLOGY_LENSES, RED_GEOLOGY_SAMPLES, stepRedGeology, updateRedGeologyTrayState, type RedGeologyAction, type RedGeologyState } from './geometry/red-geology-sampling';

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing preview control #${id}`);
  return node as T;
};

const canvas = $('world') as HTMLCanvasElement;
const domainSelect = $('domain') as HTMLSelectElement;
const lodSelect = $('lod') as HTMLSelectElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#14191d');
scene.fog = new THREE.FogExp2('#323538', 0.00125);
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 1400);
const ambient = new THREE.HemisphereLight('#c2d1d1', '#342c27', 1.75);
scene.add(ambient);
const key = new THREE.DirectionalLight('#ffd7aa', 3.2);
key.position.set(-180, 260, 130);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -280;
key.shadow.camera.right = 280;
key.shadow.camera.top = 280;
key.shadow.camera.bottom = -280;
scene.add(key);
const fill = new THREE.DirectionalLight('#81b6c8', 0.7);
fill.position.set(240, 120, -220);
scene.add(fill);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.06;
orbit.target.set(256, 25, -256);
orbit.minDistance = 12;
orbit.maxDistance = 850;
orbit.maxPolarAngle = Math.PI * 0.49;
camera.position.set(430, 255, 150);
orbit.update();

const domainHost=createGoalADomainHost();
// Explicit dev-only local review start. Never changes the registered entry
// or creates a transfer receipt. All later motion uses the normal controls.
const localReview=import.meta.env.DEV?new URLSearchParams(location.search).get('review'):null;
function reviewEntry(id:string){
  if(localReview==='relay-north-entry'&&id==='alien-signal-relay')return {east:376,north:360,yaw:Math.PI};
  if(localReview==='observatory-west-entry'&&id==='alien-signal-observatory')return {east:358,north:352,yaw:-Math.PI/2};
  return undefined;
}
let active: GoalARegionScene | undefined;
let activeDomain = GOAL_A_DOMAINS[0];
let walking = false;
let savedWalk: {position:THREE.Vector3;yaw:number;pitch:number}|undefined;
let yaw = 0, pitch = -0.1;
let lastTime = performance.now();
let lastStats = lastTime;
let frameCount = 0;
let fps = 0;
let buildMs = 0;
const keys = new Set<string>();
const touchMode=matchMedia('(pointer: coarse)').matches;
const touchMoves=new Map<number,string>();
let lookTouch:{id:number;x:number;y:number}|undefined;
function clearInput(){keys.clear();touchMoves.clear();lookTouch=undefined;}
function syncControlMode(){
 $('touch-controls').hidden=!touchMode||!walking;
 document.body.classList.toggle('touch-walking',touchMode&&walking);
 $('walk').classList.toggle('active',walking);
}
const terrainTextureByPath = new Map<string, Promise<THREE.Texture>>();
const interactionRaycaster = new THREE.Raycaster();
let interactionState: GoalAInteractionState | undefined;
let relayCalibration: RelayCalibrationState = createRelayCalibrationState();
let geologyState: RedGeologyState = createRedGeologyState();
let interactionSpec: GoalAInteractionSpec | undefined;
let focusedInteraction: { readonly point: THREE.Vector3; readonly distance: number } | undefined;
let interactionMarker: THREE.Mesh | undefined;
let lastInteractionHudUpdate = 0;

const titleMap: Record<string, [string, string]> = {
  'alien-red-landing': ['赤砾星 · 降落区', '暖赭岩层、降落站、分段运输线与安全回程门。'],
  'alien-red-quarry': ['赤砾星 · 露天矿坑', '四级真实地形采坑、动力材料站与边界悬崖。'],
  'alien-signal-relay': ['静默星 · 撞击坑中继区', '低频月壤、环坑支撑、六角岩柱和中继设备。'],
  'alien-signal-observatory': ['静默星 · 观测区', '玄武岩地貌、观测阵列、仪器坪与星图平台。'],
};

const terrainTexturePath: Record<string, { ground: string; route: string }> = {
  'red-gravel': {
    ground: '/images/goal-world/alien-world/polyhaven-ground-textures/rock_ground_diff_64.png',
    route: '/images/goal-world/alien-world/polyhaven-ground-textures/sand_01_diff_64.png',
  },
  'silent-signal': {
    ground: '/images/goal-world/alien-world/polyhaven-ground-textures/rocks_ground_06_diff_64.png',
    route: '/images/goal-world/alien-world/polyhaven-ground-textures/aerial_grass_rock_diff_64.png',
  },
};

function loadTerrainTexture(path: string): Promise<THREE.Texture> {
  const cached = terrainTextureByPath.get(path);
  if (cached) return cached;
  const loaded = new Promise<THREE.Texture>((resolve, reject) => {
    new THREE.TextureLoader().load(path, resolve, undefined, reject);
  }).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    return texture;
  });
  terrainTextureByPath.set(path, loaded);
  return loaded;
}

function applyTerrainTexture(region: GoalARegionScene): void {
  const paths = terrainTexturePath[region.domain.planetId];
  if (!paths) return;
  void loadTerrainTexture(paths.ground).then((texture) => {
    if (active !== region || region.isDisposed()) return;
    const firstTerrain = region.root.children.find(({ name }) => name.includes(':terrain:'));
    if (!(firstTerrain instanceof THREE.Mesh) || !(firstTerrain.material instanceof THREE.MeshStandardMaterial)) return;
    firstTerrain.material.map = texture;
    firstTerrain.material.needsUpdate = true;
  }).catch((error: unknown) => console.error('Goal-A terrain texture failed to load', error));
  void loadTerrainTexture(paths.route).then((texture) => {
    if (active !== region || region.isDisposed()) return;
    const route = region.root.children.find(({ name }) => name === 'protected-walkable-route');
    if (!(route instanceof THREE.Mesh) || !(route.material instanceof THREE.MeshStandardMaterial)) return;
    route.material.map = texture;
    route.material.needsUpdate = true;
  }).catch((error: unknown) => console.error('Goal-A route texture failed to load', error));
}

function loadDomain(id: string, lod: 2 | 8 | 32): void {
  const domain = GOAL_A_DOMAINS.find((item) => item.id === id);
  if (!domain) return;
  const started=performance.now();
  const prepared=domainHost.prepare(id,lod);
  if(prepared.status!=='ready'){
    $('field-status').textContent='落区未切换：'+(prepared.status==='failed'?prepared.reason:prepared.status);
    if(active)domainSelect.value=active.domain.id;
    return;
  }
  if (document.pointerLockElement) document.exitPointerLock();
  walking = false;savedWalk=undefined;clearInput();syncControlMode();
  orbit.enabled = true;
  if (active) {
    scene.remove(active.root); // prepare owns the old scene teardown
  }
  if (interactionMarker) {
    scene.remove(interactionMarker);
    interactionMarker.geometry.dispose();
    (interactionMarker.material as THREE.Material).dispose();
    interactionMarker = undefined;
  }
  active=domainHost.currentScene()!;
  buildMs = performance.now() - started;
  activeDomain = domain;
  scene.add(active.root);
  active.root.updateMatrixWorld(true);
  interactionSpec = goalAInteractionFor(domain.id);
  interactionState = createGoalAInteractionState(domain.id);
  relayCalibration = createRelayCalibrationState();
  geologyState = createRedGeologyState();
  focusedInteraction = undefined;
  $('field-status').textContent = `现场任务：${interactionSpec.label} · 未完成`;
  $('return-status').textContent='回门未受理 · 需实际走到 E80/N64';
  $('interaction-prompt').hidden = true;
  applyTerrainTexture(active);
  orbit.target.set(256, 24, -256);
  camera.position.set(430, 255, 150);
  orbit.update();
  const [title, description] = titleMap[id];
  $('title').textContent = title;
  const review=reviewEntry(domain.id);
  $('description').textContent = review?`局部审查起点 E${review.east}/N${review.north}（不是正式落区入口） · ${description}`:description;
  $('chunks').textContent = `${active.terrain.length} / 64`;
}

function setWalking(next: boolean): void {
  if (!active) return;
  if(next===walking)return;
  clearInput();focusedInteraction=undefined;
  if(!next){
    // Escape may be consumed by the browser. Retain the exact foot and view.
    savedWalk={position:camera.position.clone(),yaw,pitch};
    $('position').textContent=`${camera.position.x.toFixed(1)} / ${(-camera.position.z).toFixed(1)} / ${(camera.position.y-1.65).toFixed(1)}`;
    if(relayCalibration.status==='active')operateRelay('cancel');
    if(geologyState.status==='active')operateGeology('cancel');
    walking=false;orbit.enabled=true;
    if(document.pointerLockElement===canvas)document.exitPointerLock();
  }else{
    const reviewStart=reviewEntry(activeDomain.id);
    const entry=reviewStart??activeDomain.entry;
    const support=supportAtRegion(active,entry.east,entry.north);
    if(!support||blocked(active.colliders,{...entry,height:support.height},.32,1.7,true,.32))return;
    walking=true;orbit.enabled=false;
    if(savedWalk){
      camera.position.copy(savedWalk.position);yaw=savedWalk.yaw;pitch=savedWalk.pitch;
    }else{
      const focus=activeDomain.route[1]??activeDomain.pois[0];
      yaw=reviewStart?.yaw??-Math.atan2(focus.east-entry.east,focus.north-entry.north);pitch=-.05;
      camera.position.set(entry.east,support.height+1.65,-entry.north);
    }
    syncEye();
    $('position').textContent=`${camera.position.x.toFixed(1)} / ${(-camera.position.z).toFixed(1)} / ${(camera.position.y-1.65).toFixed(1)}`;
    if(!touchMode)canvas.requestPointerLock?.();
  }
  syncControlMode();
}

function syncEye(): void {
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
}

function interactionPoint(spec: GoalAInteractionSpec): THREE.Vector3 | undefined {
  if (!active) return undefined;
  const object = active.root.getObjectByName(spec.focusObject);
  if (!object) return undefined;
  return object.localToWorld(new THREE.Vector3(...spec.localFocus));
}

function findFocusedInteraction(): { readonly point: THREE.Vector3; readonly distance: number } | undefined {
  if (!active || !interactionSpec || (interactionState?.completed && activeDomain.id !== 'alien-red-quarry' && activeDomain.id !== 'alien-signal-relay')) return undefined;
  if(!walking)return undefined;
  const point = interactionPoint(interactionSpec);
  if (!point) return undefined;
  const toTarget = point.clone().sub(camera.position);
  const distance = toTarget.length();
  if (distance < 0.001) return undefined;
  if(distance>interactionSpec.range+1)return undefined;
  const direction = toTarget.multiplyScalar(1 / distance);
  const forward = camera.getWorldDirection(new THREE.Vector3());
  if(forward.dot(direction)<.90)return undefined;

  // Reject a target hidden behind terrain/structures; the designated terminal itself may be the first hit.
  interactionRaycaster.set(camera.position, direction);
  interactionRaycaster.far = distance + 0.6;
  const firstHit = interactionRaycaster.intersectObject(active.root, true)[0];
  if (!firstHit || firstHit.distance < Math.max(0, distance - 3.5)) return undefined;
  return Object.freeze({ point, distance });
}

// Preserve the actual button node across idle HUD refreshes, including a
// touch held across two refresh ticks. Replace only when state changes.
let lastPromptContent='';
function setPromptContent(html:string){if(lastPromptContent!==html){$('interaction-prompt').innerHTML=html;lastPromptContent=html;}}
function updateInteractionHud(now: number,force=false): void {
  if (!force&&now - lastInteractionHudUpdate < 120) return;
  lastInteractionHudUpdate = now;
  const prompt = $('interaction-prompt');
  if (!interactionSpec || !interactionState || (interactionState.completed && !['silent-relay-calibration', 'red-quarry-power'].includes(interactionSpec.id))) {
    focusedInteraction = undefined;
    prompt.hidden = true;
    return;
  }
  focusedInteraction = findFocusedInteraction();
  if (!focusedInteraction || walking&&focusedInteraction.distance>interactionSpec.range) {
    if(relayCalibration.status==='active')operateRelay('cancel');
    if(geologyState.status==='active')operateGeology('cancel');
    if(!focusedInteraction){prompt.hidden=true;return;}
  }
  const inRange = focusedInteraction.distance <= interactionSpec.range;
  prompt.hidden = false;
  const isRelay = interactionSpec.id === 'silent-relay-calibration';
  if (isRelay && relayCalibration.status === 'success') {
    setPromptContent(`<strong>✓ 静默星 · 信号校准</strong>${relayCalibration.message}<br><button data-relay-action="reset">R / 重复练习</button><small> · 本地候选，不写入正式进度</small>`);
    return;
  }
  if (isRelay) {
    const current = RELAY_FREQUENCIES[relayCalibration.selected];
    const controls = relayCalibration.status === 'active'
      ? '<button data-relay-action="left">A / ◀</button> <button data-relay-action="lock">E / 锁定</button> <button data-relay-action="right">D / ▶</button> <button data-relay-action="cancel">Esc / 取消</button>'
      : '<button data-relay-action="start">E / 开始</button>';
    setPromptContent(`<strong>AX07 · 三频段中继校准</strong>${relayCalibration.message}<br>当前：${current} · 已锁定 ${relayCalibration.locked.length}/3<br>${controls}<br><small> · 独立本地练习，不写入正式进度</small>`);
    return;
  }
  if (interactionSpec.id === 'red-quarry-power' && interactionState?.completed) {
    const controls = geologyState.status === 'active'
      ? '<button data-geology-action="left">A / ◀</button> <button data-geology-action="analyze">E / 记录</button> <button data-geology-action="right">D / ▶</button> <button data-geology-action="cancel">Esc / 取消</button>'
      : geologyState.status === 'success' ? '<button data-geology-action="reset">R / 重复练习</button>' : '<button data-geology-action="start">E / 开始</button>';
    setPromptContent(`<strong>AX06 · 赤砾星地质取样</strong>${geologyState.message}<br>${geologyState.status === 'active' ? `${RED_GEOLOGY_SAMPLES[Math.min(geologyState.sample, 2)]} · ${RED_GEOLOGY_LENSES[geologyState.lens]}镜` : ''}<br>${controls}<br><small> · 本地候选练习，不入背包/奖励/正式进度</small>`);
    return;
  }
  setPromptContent(`<strong>${interactionSpec.label}</strong>${interactionSpec.prompt}<br>${inRange?'<kbd>E</kbd>操作设备':'继续靠近设备后按 E'}`);
}

function candidateCanOperate(domainId: string): boolean {
  if(!walking||!active||activeDomain.id!==domainId||!interactionSpec)return false;
  const candidate=findFocusedInteraction();
  return !!candidate&&candidate.distance<=interactionSpec.range;
}
function relayCanOperate(): boolean { return candidateCanOperate('alien-signal-relay'); }

function operateRelay(action: RelayCalibrationAction): void {
  if(action!=='cancel'&&!relayCanOperate())return;
  if(action==='cancel'&&relayCalibration.status!=='active')return;
  const result = stepRelayCalibration(relayCalibration, action);
  relayCalibration = result.state;
  $('field-status').textContent = `现场练习：${result.state.message}`;
  if (active) {
    for (let i = 0; i < 3; i++) {
      const lamp = active.root.getObjectByName(`relay-frequency-lamp-${i}`);
      if (lamp instanceof THREE.Mesh && lamp.material instanceof THREE.MeshStandardMaterial) {
        const locked = result.state.locked[i] !== undefined;
        const selected = result.state.status === 'active' && result.state.selected === i;
        const color = locked ? '#8af0bf' : selected ? '#f2c66d' : '#61727b';
        lamp.material.color.set(color);
        lamp.material.emissive.set(color);
        lamp.material.emissiveIntensity = locked ? 1.4 : selected ? 0.75 : 0.12;
      }
      const knob = active.root.getObjectByName(`relay-frequency-knob-${i}`);
      if (knob) knob.rotation.y = i === result.state.selected ? 0.42 : 0;
    }
  }
  updateInteractionHud(performance.now(),true);
}

function operateGeology(action: RedGeologyAction): void {
  if(!active||activeDomain.id!=='alien-red-quarry')return;
  if(action!=='cancel'&&!candidateCanOperate('alien-red-quarry'))return;
  if(action==='cancel'&&geologyState.status!=='active')return;
  geologyState = stepRedGeology(geologyState, action).state;
  const tray = active.root.getObjectByName('goal-a/red-quarry/ax06-sample-tray');
  if (tray instanceof THREE.Group) updateRedGeologyTrayState(tray, geologyState);
  $('field-status').textContent = `现场练习：${geologyState.message}`;
  updateInteractionHud(performance.now(),true);
}

function acceptLocalReturn():boolean{
 if(!walking||!active)return false;
 const ready=domainHost.ready();
 if(!ready||Math.hypot(camera.position.x-ready.return.east,-camera.position.z-ready.return.north)>1.25)return false;
 const result=domainHost.returnAt(camera.position.x,-camera.position.z,camera.position.y-1.65);
 $('return-status').textContent=result.status==='candidate-return'
  ? '候选回门已受理 · 正式跨域等待总控权威'
  : '回门拒绝 · 脚点或碰撞不满足';
 return true;
}
function completeFocusedInteraction(): void {
  if (!active || !interactionSpec || !interactionState) return;
  if (interactionSpec.id === 'red-quarry-power' && interactionState.completed) { operateGeology(geologyState.status === 'idle' ? 'start' : 'analyze'); return; }
  const candidate = findFocusedInteraction();
  if (!candidate) return;
  const result=performGoalAInteraction(interactionState,interactionSpec.id,candidate.distance);
  if (result.status !== 'completed') {
    $('field-status').textContent = `现场任务：${result.message}`;
    return;
  }
  interactionState = result.state;
  $('field-status').textContent = result.message;
  const markerGeometry = new THREE.TorusGeometry(1.35, 0.12, 6, 20);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: '#91f0cf', transparent: true, opacity: 0.92 });
  interactionMarker = new THREE.Mesh(markerGeometry, markerMaterial);
  interactionMarker.rotation.x = Math.PI / 2;
  interactionMarker.position.copy(candidate.point);
  interactionMarker.position.y += 0.3;
  interactionMarker.name = `goal-a:completed:${interactionSpec.id}`;
  scene.add(interactionMarker);
  const target = active.root.getObjectByName(interactionSpec.id === 'red-landing-survey'
    ? 'survey-map-slate' : interactionSpec.id === 'red-quarry-power' ? 'control-console' : '');
  if (target instanceof THREE.Mesh && target.material instanceof THREE.MeshStandardMaterial) {
    // The base uses a shared palette. Only this mesh receives completion tint.
    if(target.name==='control-console')target.material=target.material.clone();
    target.material.emissive.set('#3c9278');
    target.material.emissiveIntensity = 1.1;
    target.material.needsUpdate = true;
  }
  $('interaction-prompt').hidden = false;
  setPromptContent(`<strong>✓ ${interactionSpec.label}</strong>${result.message}`);
}

function controlAction(code:string,repeat=false):boolean {
  if(code==='Pause'){setWalking(false);return true;}
  if(code==='KeyF'){if(!repeat)setWalking(!walking);return true;}
  if(activeDomain.id==='alien-signal-relay'&&relayCanOperate()&&(relayCalibration.status==='active'||['KeyE','KeyR','Escape'].includes(code))){
    const actions: Partial<Record<string, RelayCalibrationAction>> = {
      KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
      KeyE: relayCalibration.status === 'idle' ? 'start' : 'lock', KeyR: 'reset', Escape: 'cancel',
    };
    const action = actions[code];
    if(action){if(!repeat)operateRelay(action);return true;}
  }
  if(activeDomain.id==='alien-red-quarry'&&interactionState?.completed&&(geologyState.status!=='success'||code==='KeyR')&&candidateCanOperate('alien-red-quarry')&&(geologyState.status==='active'||['KeyE','KeyR','Escape'].includes(code))){
    const actions: Partial<Record<string, RedGeologyAction>> = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyE: geologyState.status === 'idle' ? 'start' : 'analyze', KeyR: 'reset', Escape: 'cancel' };
    const action = actions[code];
    if(action){if(!repeat)operateGeology(action);return true;}
  }
  if(code==='KeyE'&&!repeat){if(!acceptLocalReturn())completeFocusedInteraction();return true;}
  return false;
}
window.addEventListener('keydown',(event)=>{
 if(controlAction(event.code,event.repeat)){event.preventDefault();event.stopPropagation();return;}
 keys.add(event.code);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput()});
document.addEventListener('pointerlockchange', () => {
  if(!touchMode&&!document.pointerLockElement&&walking)setWalking(false);
});
document.addEventListener('mousemove', (event) => {
  if (!walking || document.pointerLockElement !== canvas) return;
  yaw -= event.movementX * 0.0022;
  pitch = Math.max(-1.25, Math.min(1.25, pitch - event.movementY * 0.0019));
  syncEye();
});
canvas.addEventListener('click',()=>{if(!touchMode&&walking&&!document.pointerLockElement)canvas.requestPointerLock?.()});
const touchControls=$('touch-controls');
touchControls.addEventListener('pointerdown',event=>{
 if(!touchMode||!walking)return;
 const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-move]');
 if(!button||!button.dataset.move)return;
 event.preventDefault();button.setPointerCapture(event.pointerId);touchMoves.set(event.pointerId,button.dataset.move);
});
const releaseTouch=(event:PointerEvent)=>{touchMoves.delete(event.pointerId)};
for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)touchControls.addEventListener(name,releaseTouch);
touchControls.addEventListener('click',event=>{
 if(!touchMode||!walking)return;
 const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
 if(button?.dataset.action)controlAction(button.dataset.action);
});
canvas.addEventListener('pointerdown',event=>{
 if(!touchMode||!walking||lookTouch)return;
 event.preventDefault();canvas.setPointerCapture(event.pointerId);lookTouch={id:event.pointerId,x:event.clientX,y:event.clientY};
});
canvas.addEventListener('pointermove',event=>{
 if(!walking||lookTouch?.id!==event.pointerId)return;
 yaw-=(event.clientX-lookTouch.x)*.006;pitch=Math.max(-1.25,Math.min(1.25,pitch-(event.clientY-lookTouch.y)*.005));
 lookTouch.x=event.clientX;lookTouch.y=event.clientY;syncEye();
});
for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(name,event=>{if(lookTouch?.id===event.pointerId)lookTouch=undefined});
function moveHeld(code:string){return keys.has(code)||[...touchMoves.values()].includes(code)}

function walk(delta: number): void {
  if (!walking || !active) return;
  const speed = (keys.has('ShiftLeft') ? 7 : 4.1) * delta;
  const forward=Number(moveHeld('KeyW'))-Number(moveHeld('KeyS'));
  const side=Number(moveHeld('KeyD'))-Number(moveHeld('KeyA'));
  if (!forward && !side) return;
  const length = Math.hypot(forward, side) || 1;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const sx = Math.cos(yaw), sz = -Math.sin(yaw);
  const dx = (fx * forward + sx * side) / length * speed;
  const dz = (fz * forward + sz * side) / length * speed;
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.08));
  for(let step=0;step<count;step++){
    const oldFoot=camera.position.y-1.65;
    const candidates=[
      [camera.position.x+dx/count,camera.position.z+dz/count],
      [camera.position.x+dx/count,camera.position.z],
      [camera.position.x,camera.position.z+dz/count],
    ];
    for(const [x,z] of candidates){
      const support=supportAtRegion(active,x,-z,{footHeight:oldFoot,maxRise:.32,maxDrop:.82});
      if(!support||blocked(active.colliders,{east:x,north:-z,height:support.height},.32,1.7,true,.32))continue;
      camera.position.set(x,support.height+1.65,z);
      break;
    }
  }
  syncEye();
}

domainSelect.addEventListener('change', () => loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32));
lodSelect.addEventListener('change', () => loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32));
$('walk').addEventListener('click', () => setWalking(!walking));
$('hud-toggle').addEventListener('click', () => {
  document.body.classList.toggle('hud-hidden');
  $('hud-toggle').textContent = document.body.classList.contains('hud-hidden') ? '显示信息' : '隐藏信息';
});
$('reset').addEventListener('click', () => loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32));
$('interaction-prompt').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-relay-action]');
  const action = button?.dataset.relayAction as RelayCalibrationAction | undefined;
  if (action) operateRelay(action);
  const geologyButton = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-geology-action]');
  const geologyAction = geologyButton?.dataset.geologyAction as RedGeologyAction | undefined;
  if (geologyAction) operateGeology(geologyAction);
});
loadDomain(domainSelect.value, Number(lodSelect.value) as 2 | 8 | 32);

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function animate(now: number): void {
  requestAnimationFrame(animate);
  const delta = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  walk(delta);
  if (!walking) orbit.update();
  updateInteractionHud(now);
  renderer.render(scene, camera);
  frameCount++;
  if (now - lastStats > 500) {
    fps = Math.round(frameCount * 1000 / (now - lastStats));
    frameCount = 0;
    lastStats = now;
    $('fps').textContent = `${fps} · ${buildMs.toFixed(0)}ms build`;
    $('draws').textContent = `${renderer.info.render.calls} / ${(renderer.info.render.triangles / 1000).toFixed(0)}k`;
    if (active && walking) {
      const east = camera.position.x, north = -camera.position.z;
      const support=supportAtRegion(active,east,north,{footHeight:camera.position.y-1.65,maxRise:.1,maxDrop:.1});
      $('position').textContent = `${east.toFixed(1)} / ${north.toFixed(1)} / ${(camera.position.y - 1.65).toFixed(1)}`;
      $('support').textContent = support ? `READY · Δ${Math.abs(support.height - (camera.position.y - 1.65)).toFixed(2)}m` : 'NO SUPPORT';
    } else $('support').textContent = 'ORBIT PREVIEW';
  }
}
requestAnimationFrame(animate);

// B-R05: loopback-only read-only capture hook for the legacy alien landing domains.
// Preview behavior is unchanged unless ?bCapture=1 is passed on localhost.
if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&new URLSearchParams(location.search).has('bCapture')){
  void import('../legacy-capture-adapter').then(({installLegacyCapture})=>installLegacyCapture({
    scene,camera,renderer,
    grid:{heightAt:(east,north)=>active?supportAtRegion(active,east,north,{footHeight:0,maxRise:1e6,maxDrop:-1e6})?.height??NaN:NaN},
    presence:{},
    supportAt:()=>null,
    canEnter:()=>false,
    scenery:{blocked:()=>false},districts:{blocked:()=>false},forest:{blocked:()=>false},streetscape:{blocked:()=>false},
    foot:()=>({east:camera.position.x,north:-camera.position.z,height:camera.position.y-1.65,yaw:0}),
    worldDomains:()=>[],
    domainSupport:(east,north)=>active?supportAtRegion(active,east,north,{footHeight:camera.position.y-1.65,maxRise:.1,maxDrop:.1}):null,
    diagnostics:()=>({domain:domainSelect.value,lod:lodSelect.value,domainId:active?.domain.id,disposed:active?.isDisposed()}),
  }));
}

window.addEventListener('beforeunload', () => {
  clearInput();
  if(interactionMarker){scene.remove(interactionMarker);interactionMarker.geometry.dispose();(interactionMarker.material as THREE.Material).dispose();interactionMarker=undefined;}
  domainHost.dispose();
  for (const texture of terrainTextureByPath.values()) void texture.then((item) => item.dispose()).catch(() => undefined);
  orbit.dispose();
  renderer.dispose();
});
