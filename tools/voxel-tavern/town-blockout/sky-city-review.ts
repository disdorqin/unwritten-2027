import { AmbientLight, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, Fog, Group, Raycaster,
  IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { createDesktopLook } from './desktop-look';
import { mountSkyCity, skyCityTier, skyCityPrewarmMetres, type SkyCityFoot } from './sky-city';
import { createSkyCityApproach, skyCityApproachSite, skyCityDeparture, skyCityDepartureBounds, skyCityDepartureFloorAt } from './sky-city-approach';
import { buildGoalBSkyActivityStations, createGoalBSkyExplorationActivities, type SkyActivityId } from './goal-b-sky-exploration-activities';
import type { AircraftThrottle } from '../../../src/shared/aircraft-flight';

const scene = new Scene();
const sky = new Color('#a6c6ca');
scene.background = sky;
const fog = new Fog(sky, 95, 570);
scene.fog = fog;
const ambient=new AmbientLight('#e3eff2',1.38);
scene.add(ambient);
let reviewNight=false;
// Local visual comparison only, this page is not imported by the public viewer.
let reviewDream=false;
const sunlight = new DirectionalLight('#fff1ca', 2.6);
sunlight.position.set(-42, 130, 65);
scene.add(sunlight);

const islandFrame = new Group();
skyCityApproachSite.place(islandFrame);
scene.add(islandFrame);
const artParams=new URLSearchParams(location.search);
const islandArt=artParams.get('islandArt')!=='before';
const artInspect=artParams.get('artInspect');
const cloudArt=islandArt&&artParams.get('cloudscape')!=='before';
const city = mountSkyCity(islandFrame,islandArt,cloudArt);
const skyActivities=createGoalBSkyExplorationActivities();
const skyStations=buildGoalBSkyActivityStations();
islandFrame.add(skyStations.group);
skyStations.group.visible=false;
const departure = new Group();
const ledgeTop = skyCityDeparture.height;
const { xMin, xMax, zMin, zLip, zMax } = skyCityDepartureBounds;
const ledgeSamples: number[] = [];
for (const z of [zMin, zLip, zMax]) {
  ledgeSamples.push(xMin, skyCityDepartureFloorAt(xMin, -z) ?? ledgeTop, z,
    xMax, skyCityDepartureFloorAt(xMax, -z) ?? ledgeTop, z);
}
const ledgeMesh = new BufferGeometry();
ledgeMesh.setAttribute('position', new Float32BufferAttribute(ledgeSamples, 3));
ledgeMesh.setIndex([0, 2, 1, 2, 3, 1, 2, 4, 3, 4, 5, 3]);
ledgeMesh.computeVertexNormals();
departure.add(new Mesh(ledgeMesh, new MeshLambertMaterial({ color: '#dae8e9' })));
scene.add(departure);

const clouds = new Group();
const cloudGeometry = new IcosahedronGeometry(1, 1);
const cloudFinish = new MeshBasicMaterial({ color: '#e8efee' });
for (let index = 0; index < 26; index++) {
  const angle = index * 2.399963;
  const span = 62 + index * 4.5;
  const cloud = new Mesh(cloudGeometry, cloudFinish);
  const cloudAt = skyCityApproachSite.toWorld({ x: Math.cos(angle) * span, y: -47 + Math.sin(index * 3.1) * 10,
    z: Math.sin(angle) * span + 23 });
  cloud.position.set(cloudAt.east, cloudAt.height, -cloudAt.north);
  cloud.scale.set(18 + index % 4 * 11, 2.2 + index % 3, 11 + index % 6 * 4);
  clouds.add(cloud);
}
scene.add(clouds);

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', '第一人称天空之城');
document.querySelector('#scene')!.append(renderer.domElement);
const camera = new PerspectiveCamera(63, 1, .09, 850);
const aim = new Vector3();
const activityRay=new Raycaster();
const status = document.querySelector<HTMLElement>('#status')!;
const controls = document.querySelector<HTMLElement>('#controls')!;
const groundButton = document.querySelector<HTMLButtonElement>('#ground')!;
const summitButton = document.querySelector<HTMLButtonElement>('#summit')!;
const practiceButton=document.querySelector<HTMLButtonElement>('#practice')!;
const activityPanel=document.querySelector<HTMLElement>('#activity')!;
const activityStatus=document.querySelector<HTMLElement>('#activity-status')!;
const activityActions=document.querySelector<HTMLElement>('#activity-actions')!;

type View = 'ground' | 'summit' | 'aircraft' | 'city';
let view: View = 'summit';
let yaw = 0, pitch = 0;
let foot: SkyCityFoot | undefined;
// Read-only local review diagnostics: expose state for QA, never a setter or gameplay control.
Object.defineProperty(window,'__goalBSkyReview',{configurable:true,value:()=>Object.freeze({view,foot:foot&&Object.freeze({...foot}),activities:skyActivities.snapshot()})});
let throttle: AircraftThrottle = 'off';
let previous: number | undefined;
const held = new Set<string>();
let activeSkyActivity:SkyActivityId|undefined;
let selectedSeed=0;
const seedCategories=['grain','herb','flower'] as const;
const keys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyZ', 'KeyX', 'KeyC', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);

const newApproach = () => createSkyCityApproach({
  site: skyCityApproachSite,
  islandFloorAt: (x, z) => city.footModel()?.floorAt(x, z),
  islandBlocked: (x, z, y, radius) => city.footModel()?.obstructs(x, z, y, radius) ?? false,
});
function activityVisible(id:SkyActivityId){
  islandFrame.updateMatrixWorld(true);
  const target=id==='sky-city.seed-classification'
    ?skyStations.group.getObjectByName('sky-seed-sort-card-2')
    :skyStations.group.getObjectByName('sky-star-map-dial-1');
  if(!target)return false;
  const point=target.getWorldPosition(new Vector3()),direction=point.clone().sub(camera.position),distance=direction.length();
  if(distance<.01)return true;
  activityRay.set(camera.position,direction.normalize());
  const hit=activityRay.intersectObject(scene,true).find(entry=>entry.distance>0.02);
  return !hit||hit.distance>=distance-.28||hit.object===target||target.getObjectById(hit.object.id)!==undefined;
}
let approach = newApproach();
const desktopLook = createDesktopLook(renderer.domElement, () => view === 'city' || view === 'summit', (horizontal, vertical) => {
  yaw += horizontal;
  pitch = Math.max(-1.29, Math.min(1.29, pitch + vertical));
});

function setView(next: View) {
  if (view !== next) held.clear();
  view = next;
  groundButton.setAttribute('aria-pressed', String(view === 'ground'));
  summitButton.setAttribute('aria-pressed', String(view === 'summit'));
  departure.visible = view === 'summit' || view === 'aircraft' || view === 'ground';
  clouds.visible = view !== 'ground';
  if (view === 'ground') {
    status.textContent = '雪镇地面';
    controls.textContent = '';
    city.show('hidden');
  } else if (view === 'summit') {
    status.textContent = '绝顶 · 云上海拔线';
    controls.textContent = 'E 起飞';
    city.show('silhouette');
  } else if (view === 'aircraft') {
    status.textContent = '飞行中';
    controls.textContent = 'W / S 抬头或俯冲，A / D 转向，1 / 2 / 3 调推力';
  } else {
    departure.visible = false;
    status.textContent = '天空之城 · 观测站';
    controls.textContent = 'WASD 行走，鼠标或方向键转身 · E / 点“附近练习”开始种子/星图 · N 昼夜 · M 双态审图（仅候选）';
    city.show('full');
    skyStations.group.visible=true;
  }
  if(next!=='city'){
    skyStations.group.visible=false;
    if(activeSkyActivity)skyActivities.release(activeSkyActivity);
    activeSkyActivity=undefined;activityPanel.hidden=true;
  }
}

function reset(next: 'ground' | 'summit') {
  desktopLook.release();
  approach = newApproach();
  foot = undefined;
  city.footModel()?.dreamPresentation(false);reviewDream=false;
  yaw = pitch = 0;
  throttle = 'off';
  setView(next);
  renderer.domElement.focus();
}
function startNearbySkyActivity(input:'keyboard'|'touch'){
  if(view!=='city'||!foot)return false;
  const candidates:[SkyActivityId,{x:number;y:number;z:number}][]=[
    ['sky-city.seed-classification',skyStations.seedStation],['sky-city.star-map-calibration',skyStations.starStation],
  ];
  const nearest=candidates.map(([id,p])=>({id,p,d:Math.hypot(foot!.x-p.x,foot!.z-p.z)})).sort((a,b)=>a.d-b.d)[0];
  if(!nearest||nearest.d>4||Math.abs(foot.y-nearest.p.y)>3.2)return false;
  activeSkyActivity=nearest.id;skyActivities.focus(nearest.id,foot,activityVisible(nearest.id),performance.now());
  const result=skyActivities.start(nearest.id,input,performance.now());
  if(!result.accepted)return false;
  selectedSeed=0;activityPanel.hidden=false;renderSkyActivity();return true;
}
practiceButton.onclick=()=>startNearbySkyActivity('touch');
groundButton.onclick = () => reset('ground');
summitButton.onclick = () => reset('summit');
addEventListener('keydown', event => {
  if(event.code==='KeyM'&&!event.repeat&&view==='city'&&!event.altKey&&!event.ctrlKey&&!event.metaKey){reviewDream=!reviewDream;city.footModel()?.dreamPresentation(reviewDream);return;}
  if(event.code==='KeyN'&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey){
    reviewNight=!reviewNight;sky.set(reviewNight?'#243343':'#a6c6ca');fog.color.copy(sky);
    ambient.color.set(reviewNight?'#9dc8ce':'#e3eff2');ambient.intensity=reviewNight?.55:1.38;
    sunlight.intensity=reviewNight?.25:2.6;return;
  }
  if (!keys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  held.add(event.code);
  if(view==='city'&&!event.repeat&&event.code==='KeyE'&&foot)startNearbySkyActivity('keyboard');
  if(activeSkyActivity&&view==='city'&&!event.repeat&&skyActivities.snapshot()[activeSkyActivity]?.state==='active'){
    const now=performance.now();skyActivities.focus(activeSkyActivity,foot!,activityVisible(activeSkyActivity),now);
    if(activeSkyActivity==='sky-city.seed-classification'){
      if(event.code.startsWith('Digit')){const digit=Number(event.code.slice(5));if(digit>=1&&digit<=6)selectedSeed=digit-1;}
      const category=event.code==='KeyZ'?0:event.code==='KeyX'?1:event.code==='KeyC'?2:-1;
      if(category===0||category===1||category===2)skyActivities.placeSeed(selectedSeed,seedCategories[category],'keyboard',now);
    }else if(event.code==='Digit1'||event.code==='Digit2'||event.code==='Digit3'){
      const dial=Number(event.code.slice(5))-1;skyActivities.turnDial(dial,1,'keyboard',now);
    }
    renderSkyActivity();
  }
  if (event.code === 'KeyE' && !event.repeat && view === 'summit' && approach.launch()) {
    desktopLook.release();
    throttle = 'off';
    setView('aircraft');
  }
  if (view === 'aircraft') {
    if (event.code === 'Digit1') throttle = 'off';
    if (event.code === 'Digit2') throttle = 'cruise';
    if (event.code === 'Digit3') throttle = 'full';
  }
});
function renderSkyActivity(){
  if(!activeSkyActivity)return;
  const state=skyActivities.snapshot()[activeSkyActivity];if(!state)return;
  const done=state.state==='success';
  if(activeSkyActivity==='sky-city.seed-classification'){
    activityStatus.textContent=`种子分类 ${state.progress}/6 · 当前槽位 ${selectedSeed+1} · ${done?'完成，可按 E 重新开始':'数字 1–6 选槽，Z 谷物 / X 草本 / C 花卉'}`;
    activityActions.replaceChildren(...Array.from({length:6},(_,i)=>{const button=document.createElement('button');button.type='button';button.textContent=`种子槽 ${i+1}`;button.setAttribute('aria-pressed',String(selectedSeed===i));button.onclick=()=>{selectedSeed=i;renderSkyActivity();};return button;}),...seedCategories.map((category,index)=>{const button=document.createElement('button');button.type='button';button.textContent=['谷物','草本','花卉'][index]!;button.onclick=()=>{skyActivities.placeSeed(selectedSeed,category,'touch',performance.now());renderSkyActivity();};return button;}));
  }else{
    activityStatus.textContent=`星图校准 ${state.progress}/3 · ${done?'完成，可按 E 重新开始':'点盘/按 1–3 各旋转一格（目标刻度 3 / 6 / 2）'}`;
    activityActions.replaceChildren(...[1,2,3].map((dial)=>{const button=document.createElement('button');button.type='button';button.textContent=`星盘 ${dial} +1`;button.onclick=()=>{skyActivities.turnDial(dial-1,1,'touch',performance.now());renderSkyActivity();};return button;}));
  }
}
addEventListener('keyup', event => held.delete(event.code));
addEventListener('blur', () => held.clear());

function lookFrom(x: number, y: number, z: number, heading: number, tilt: number) {
  camera.position.set(x, y, z);
  aim.set(Math.sin(heading) * Math.cos(tilt), Math.sin(tilt), -Math.cos(heading) * Math.cos(tilt));
  camera.lookAt(aim.add(camera.position));
}

function walk(dt: number) {
  const model = city.footModel();
  if (!model || !foot) return;
  yaw += (Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'))) * dt * 1.65;
  pitch = Math.max(-1.29, Math.min(1.29, pitch + (Number(held.has('ArrowUp')) - Number(held.has('ArrowDown'))) * dt));
  const forward = Number(held.has('KeyW')) - Number(held.has('KeyS'));
  const right = Number(held.has('KeyD')) - Number(held.has('KeyA'));
  const movement = dt * 6.8 / Math.max(1, Math.hypot(forward, right));
  const dx = (Math.sin(yaw) * forward + Math.cos(yaw) * right) * movement;
  const dz = (-Math.cos(yaw) * forward + Math.sin(yaw) * right) * movement;
  const { x, z } = foot;
  foot = model.step(foot, x + dx, z + dz) ?? model.step(foot, x + dx, z) ?? model.step(foot, x, z + dz) ?? foot;
  const [gx, gy, gz] = model.gate;
  status.textContent = Math.hypot(gx - foot.x, gy - foot.y, gz - foot.z) < 4 ? '未央门 · 锁闭' : '天空之城 · 观测站';
  const eye = skyCityApproachSite.toWorld({ ...foot, y: foot.y + 1.65 });
  lookFrom(eye.east, eye.height, -eye.north, yaw + skyCityApproachSite.yaw, pitch);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();
setView('summit');
const exteriorPose=artInspect==='cliff'||artInspect==='panorama';
if(exteriorPose){city.show('full');departure.visible=false;}
if(artInspect==='tree'){
 setView('city');foot={x:-12,y:0,z:2};yaw=Math.PI/2;pitch=.38;
 if(city.footModel()!.floorAt(foot.x,foot.z)===undefined||city.footModel()!.obstructs(foot.x,foot.z,0,.28))throw Error('Tree review pose is not supported');
}
renderer.setAnimationLoop(now => {
  const rawDt = (now - (previous ?? now)) / 1000;
  const dt = Math.min(.064,rawDt);
  previous = now;
  const elapsed = now / 1000;
  if(exteriorPose){
    // Local art camera, NOT an aircraft input or player teleport.
    const p=artInspect==='cliff'?{x:-82,y:-29,z:82}:{x:70,y:32,z:92};
    const target=artInspect==='cliff'?{x:0,y:-19,z:0}:{x:0,y:-4,z:0};
    const eye=skyCityApproachSite.toWorld(p),at=skyCityApproachSite.toWorld(target);
    camera.position.set(eye.east,eye.height,-eye.north);camera.lookAt(at.east,at.height,-at.north);fog.near=150;fog.far=570;
  }else if (view === 'ground') {
    fog.near = 100;
    fog.far = 490;
    lookFrom(skyCityDeparture.east, 650, zMax + 45, 0, .65);
  } else if (view === 'summit') {
    fog.near = 110;
    fog.far = 560;
    lookFrom(skyCityDeparture.east, ledgeTop + 1.7, -skyCityDeparture.north, yaw, pitch - .09);
  } else if (view === 'aircraft') {
    const state = approach.snapshot();
    const origin = skyCityApproachSite.origin;
    const distance = Math.hypot(state.feet.east - origin.east, state.feet.north - origin.north);
    const tier = skyCityTier('aircraft', distance);
    if(distance<=skyCityPrewarmMetres&&tier==='silhouette')city.prepare();
    city.show(tier);
    if (tier === 'full') departure.visible = false;
    approach.advance(dt, { throttle,
      turn: Number(held.has('KeyD')) - Number(held.has('KeyA')),
      pitch: Number(held.has('KeyW')) - Number(held.has('KeyS')),
    });
    const next = approach.snapshot();
    fog.near = tier === 'full' ? 65 : 110;
    fog.far = tier === 'full' ? 290 : 550;
    lookFrom(next.feet.east, next.feet.height + 1.55, -next.feet.north, next.heading, -.13);
    if (next.stage === 'walking') {
      yaw = next.heading - skyCityApproachSite.yaw;
      pitch = 0;
      foot = skyCityApproachSite.toLocal(next.feet);
      setView('city');
    } else if (next.stage === 'departure') reset('summit');
  } else walk(dt);

  if(view==='city'&&foot&&activeSkyActivity&&skyActivities.snapshot()[activeSkyActivity]?.state==='active'){
    const focus=skyActivities.focus(activeSkyActivity,foot,activityVisible(activeSkyActivity),now);
    if(!focus.accepted){activeSkyActivity=undefined;activityPanel.hidden=true;}
  }
  clouds.visible=view!=='ground'&&(!cloudArt||city.current()!=='full');
  city.update(elapsed);
  renderer.render(scene, camera);
  document.dispatchEvent(new CustomEvent('sky-city-frame', { detail: {
    view, tier: city.current(), foot, yaw, islandArt,cloudArt,artInspect,camera:camera.position.toArray(),night:reviewNight, dream:reviewDream, observatoryAccess:city.footModel()?.observatoryAccess, prepared:city.prepared(), fps:rawDt>0?Math.round(1/rawDt):0, drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles, flight: approach.snapshot().flight,
  } }));
});
// B-R05: loopback-only read-only capture hook for the legacy sky city.
// Review behavior is unchanged unless ?bCapture=1 is passed on localhost.
if(['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&new URLSearchParams(location.search).has('bCapture')){
  void import('./legacy-capture-adapter').then(({installLegacyCapture})=>installLegacyCapture({
    scene,camera,renderer,
    grid:{heightAt:(east,north)=>city.footModel()?.floorAt?.(east,north)??NaN},
    presence:{},
    supportAt:()=>null,
    canEnter:()=>false,
    scenery:{blocked:()=>false},districts:{blocked:()=>false},forest:{blocked:()=>false},streetscape:{blocked:()=>false},
    foot:()=>({east:foot?.east??0,north:foot?.north??0,height:foot?.height??0,yaw:0}),
    worldDomains:()=>[],
    domainSupport:(east,north)=>({floorAt:city.footModel()?.floorAt?.(east,north),tier:city.current()}),
    diagnostics:()=>({tier:skyCityTier,foot,approach:approach.snapshot().flight}),
  }));
}

addEventListener('pagehide', event => {
  if (event.persisted) return;
  city.dispose();
  renderer.dispose();
});
