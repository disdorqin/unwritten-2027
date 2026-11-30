import {BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, MeshLambertMaterial, MeshStandardMaterial, Object3D, PointLight, SphereGeometry, Mesh, Vector3, Quaternion, TorusGeometry, type BufferGeometry} from 'three';
import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';
import {skyCityInscribedPlate} from './sky-city-inscribed-plate';
export const skyObservatoryHall={x:16,z:-6,w:10,d:8} as const;
export function insideSkyObservatoryHall(x:number,z:number,margin=0){const p=skyObservatoryHall;return Math.abs(x-p.x)<=p.w/2+margin&&Math.abs(z-p.z)<=p.d/2+margin;}
export type SkyObservatoryFoot = Readonly<{ x: number; y: number; z: number }>;
export function buildSkyObservatoryHall(){
 const group=new Group();group.name='sky-city-observatory-main-hall';
 const {x,z,w,d}=skyObservatoryHall;
 const box=new BoxGeometry(),cylinder=new CylinderGeometry(.5,.5,1,12),tmp=new Object3D();
 const palette={stone:'#c3b89d',ivory:'#e6deca',shadow:'#827c70',oak:'#775c43',bronze:'#a28c64',iron:'#51645f',glass:'#9abdb5',paper:'#e7d7ad',ink:'#6e796b',teal:'#698f8d',gold:'#c1a06d'} as const;
 type Finish=keyof typeof palette;
 const batch=new Map<BufferGeometry,{matrices:typeof tmp.matrix[],colors:Color[]}>();
 const solids:{x:number;z:number;y:number;w:number;h:number;d:number}[]=[];
 const stairX=x-2.05,stairZ=z+1.3,stairSteps=25,stairRise=.16,stairRadius=.98;
 const galleryY=8*stairRise,upperY=4.055,openingHalf=1.55;
 const stairDelta=Math.PI*2/stairSteps;
 const stairTopY=stairSteps*stairRise,stairStartAngle=Math.atan2(3.25-(stairZ-z),x-stairX)-stairDelta/2,stairTopAngle=stairStartAngle+(stairSteps-.5)*stairDelta;
 function add(f:Finish,px:number,py:number,pz:number,sx:number,sy:number,sz:number,solid=false,geo:BufferGeometry=box,yaw=0,roll=0){
  let b=batch.get(geo);if(!b)batch.set(geo,b={matrices:[],colors:[]});
  tmp.position.set(px,py,pz);tmp.scale.set(sx,sy,sz);tmp.rotation.set(0,yaw,roll);tmp.updateMatrix();b.matrices.push(tmp.matrix.clone());b.colors.push(new Color(palette[f]));
  if(solid)solids.push({x:px,y:py,z:pz,w:sx,h:sy,d:sz});
 }
 function addFloorSegment(name:string,material:Finish,cx:number,cy:number,cz:number,sx:number,sz:number,thickness=.16,solid=false){
  const floor=new Mesh(new BoxGeometry(sx,thickness,sz),new MeshLambertMaterial({color:palette[material]}));
  floor.name=name;floor.position.set(cx,cy,cz);group.add(floor);
  if(solid)solids.push({x:cx,y:cy,z:cz,w:sx,h:thickness,d:sz});
 }
 // One accessible working hall. The upper observation drum is structural
 // scenery, not a fake walkable second or third floor.
 add('stone',x,-.10,z,w+.5,.2,d+.5);
 for(let ix=0;ix<13;ix++)for(let iz=0;iz<10;iz++)add((ix+iz)%6?'ivory':'stone',x-4.6+ix*.76,.04,z-3.42+iz*.76,.73,.08,.73);
 for(const s of [-1,1]){
  const ex=x+s*w/2;
  add('stone',ex,.39,z,.5,.78,d,true);
  add('ivory',ex,3.22,z,.45,1.18,d,true);
  for(const nz of [z-3.2,z,z+3.2])add('ivory',ex,1.89,nz,.45,2.3,1.35,true);
  for(const nz of [z-1.65,z+1.65]){
   add('glass',ex,1.89,nz,.12,1.95,1.65,true);
   add('bronze',ex,1.89,nz,.26,.055,1.74);
   add('bronze',ex,1.89,nz,.26,2.05,.065);
   for(const yy of [.88,2.89])add('bronze',ex,yy,nz,.31,.10,1.76);
  }
 }
 // Rear observation window: an inset, arched stone surround frames the
 // cloud horizon. Continuous thin glazing retains the original rear collision.
 const back=z-d/2;
 add('stone',x,.51,back,w,1.02,.48,true);
 add('stone',x,3.53,back,w,.66,.48,true);
 for(const s of [-1,1])add('ivory',x+s*3.65,2.12,back,2.70,2.20,.48,true);
 const window=new Mesh(new BoxGeometry(4.60,2.18,.06),new MeshStandardMaterial({color:'#b7dad3',transparent:true,opacity:.18,depthWrite:false,roughness:.32}));window.position.set(x,2.12,back);group.add(window);
 solids.push({x,z:back,y:2.12,w:4.60,h:2.18,d:.06});
 for(const side of [-1,1]){
  add('shadow',x+side*2.29,1.80,back+.18,.29,1.57,.34);
  for(let k=0;k<4;k++)add(k%2?'ivory':'stone',x+side*2.30,1.13+k*.38,back+.33,.42,.34,.18);
 }
 for(let j=0;j<13;j++){const a=Math.PI*j/12;add(j%3?'stone':'ivory',x+2.15*Math.cos(a),2.04+1.12*Math.sin(a),back+.30,.42,.34,.27,false,box,0,a-Math.PI/2)}
 add('oak',x,1.02,back+.31,4.95,.16,.66);
 for(const s of [-1,1]){
  for(let i=0;i<4;i++)for(let j=0;j<3;j++)add((i+j)%4?'stone':'shadow',x+s*(3.01+i*.51),1.35+j*.55,back+.27,.48,.50,.07);
  // Decorative wood panelling and staggered masonry, no intrusion into aisle.
  for(let j=0;j<6;j++)add(j%3?'oak':'shadow',x+s*4.73,.58,z-3.1+j*1.04,.06,.81,.99);
 }

 for(const s of [-1,1]){
  const cx=x+s*3.25;
  add('ivory',cx,1.93,z+d/2,3.5,3.86,.48,true);
  add('bronze',x+s*1.50,1.42,z+d/2,.17,2.85,.64);
  add('stone',x+s*1.5,.16,z+d/2,.45,.32,.66,true);
  // External oxidized ship plates and rivets.
  for(let j=0;j<4;j++)for(let k=0;k<3;k++)add('bronze',cx-1.13+j*.74,.63+k*.88,z+d/2+.25,.095,.095,.065);
 }
 add('ivory',x,3.36,z+d/2,3,1,.5,true);
 add('bronze',x,2.96,z+d/2+.26,3.1,.16,.24);
 // Keep a real stairwell through the timber roof and stone drum cap.
 const roofMinX=x-(w-.24)/2,roofMaxX=x+(w-.24)/2,roofMinZ=z-(d-.24)/2,roofMaxZ=z+(d-.24)/2;
 const holeMinX=stairX-openingHalf,holeMaxX=stairX+openingHalf,holeMinZ=stairZ-openingHalf,holeMaxZ=stairZ+openingHalf;
 addFloorSegment('observatory-roof-west-beam-field','oak',(roofMinX+holeMinX)/2,3.72,(roofMinZ+roofMaxZ)/2,holeMinX-roofMinX,roofMaxZ-roofMinZ,.17);
 addFloorSegment('observatory-roof-east-beam-field','oak',(holeMaxX+roofMaxX)/2,3.72,(roofMinZ+roofMaxZ)/2,roofMaxX-holeMaxX,roofMaxZ-roofMinZ,.17);
 addFloorSegment('observatory-roof-back-beam-field','oak',(holeMinX+holeMaxX)/2,3.72,(roofMinZ+holeMinZ)/2,holeMaxX-holeMinX,holeMinZ-roofMinZ,.17);
 addFloorSegment('observatory-roof-front-beam-field','oak',(holeMinX+holeMaxX)/2,3.72,(holeMaxZ+roofMaxZ)/2,holeMaxX-holeMinX,roofMaxZ-holeMaxZ,.17);
 for(let i=0;i<7;i++){
  const ex=x-4.2+i*1.4;
  if(Math.abs(ex-stairX)>openingHalf+.18){
   add('oak',ex,3.57,z,.19,.30,7.65);
   for(const side of [-1,1]){const beamZ=z+side*3.60;if(Math.abs(beamZ-stairZ)>openingHalf+.14){add('shadow',ex,3.38,beamZ,.24,.39,.26);add('bronze',ex,3.36,z+side*3.48,.105,.12,.11)}}
  }
 }
 for(let i=0;i<8;i++){const beamZ=z-3.55+i*.99;if(Math.abs(beamZ-stairZ)>openingHalf+.47)add(i%3?'oak':'shadow',x,3.61,beamZ,9.65,.10,.94)}
 // Stepped upper masonry bands, ribbed observation drum and glazed dome.
 const drumMinX=x-7.3/2,drumMaxX=x+7.3/2,drumMinZ=z-6.3/2,drumMaxZ=z+6.3/2;
 const upperPassMinZ=stairZ-openingHalf-.15,upperPassMaxZ=stairZ+openingHalf+.15;
 addFloorSegment('observatory-drum-west-wall','ivory',drumMinX+(holeMinX-drumMinX)/2,4.92,(drumMinZ+drumMaxZ)/2,holeMinX-drumMinX,drumMaxZ-drumMinZ,1.74,true);
 addFloorSegment('observatory-drum-east-wall-back','ivory',(holeMaxX+drumMaxX)/2,4.92,(drumMinZ+upperPassMinZ)/2,drumMaxX-holeMaxX,upperPassMinZ-drumMinZ,1.74,true);
 addFloorSegment('observatory-drum-east-wall-front','ivory',(holeMaxX+drumMaxX)/2,4.92,(upperPassMaxZ+drumMaxZ)/2,drumMaxX-holeMaxX,drumMaxZ-upperPassMaxZ,1.74,true);
 addFloorSegment('observatory-drum-back-wall','ivory',(holeMinX+holeMaxX)/2,4.92,drumMinZ+(holeMinZ-drumMinZ)/2,holeMaxX-holeMinX,holeMinZ-drumMinZ,1.74,true);
 addFloorSegment('observatory-drum-front-wall','ivory',(holeMinX+holeMaxX)/2,4.92,holeMaxZ+(drumMaxZ-holeMaxZ)/2,holeMaxX-holeMinX,drumMaxZ-holeMaxZ,1.74,true);
 // Upper gallery is the top of the original stone cap, left open only for the stair shaft.
 addFloorSegment('observatory-upper-dome-gallery-west-deck','stone',(x-w/2-.275+holeMinX)/2,3.92,(z-d/2-.25+z+d/2+.25)/2,holeMinX-(x-w/2-.275),(z+d/2+.25)-(z-d/2-.25),.27);
 addFloorSegment('observatory-upper-dome-gallery-east-deck','stone',(holeMaxX+x+w/2+.275)/2,3.92,z,(x+w/2+.275)-holeMaxX,d+.5,.27);
 addFloorSegment('observatory-upper-dome-gallery-back-deck','stone',(holeMinX+holeMaxX)/2,3.92,(z-d/2-.25+holeMinZ)/2,holeMaxX-holeMinX,holeMinZ-(z-d/2-.25),.27);
 addFloorSegment('observatory-upper-dome-gallery-front-deck','stone',(holeMinX+holeMaxX)/2,3.92,(holeMaxZ+z+d/2+.25)/2,holeMaxX-holeMinX,(z+d/2+.25)-holeMaxZ,.27);
 // A restrained perimeter cornice keeps the chamber clear for a standing player.
 for(const side of [-1,1]){
  add('bronze',x+side*3.63,5.84,z,.25,.19,6.53);
  add('bronze',x,5.84,z+side*3.13,7.55,.19,.25);
 }
 for(let i=0;i<12;i++){
   const a=i*Math.PI/6;
   add('shadow',x+3.42*Math.sin(a),4.96,z+2.97*Math.cos(a),.41,1.08,.16,false,box,a);
 }
 add('ivory',x,6.45,z,6.05,1.06,6.05,false,cylinder);
 add('bronze',x,7.02,z,6.28,.19,6.28,false,cylinder);
 const dome=new Mesh(new SphereGeometry(3.01,28,14,0,Math.PI*2,0,Math.PI/2),new MeshStandardMaterial({color:'#a8c2bb',roughness:.55,metalness:.24}));
 dome.position.set(x,7.11,z);dome.scale.y=.66;group.add(dome);
 for(let i=0;i<12;i++){const a=i*Math.PI/6;for(let j=0;j<6;j++){const t=j*Math.PI/12;add('bronze',x+Math.cos(a)*3.02*Math.cos(t),7.1+1.99*Math.sin(t),z+Math.sin(a)*3.02*Math.cos(t),.10,.22,.15,false,box,-a)}}
 // Star chart, drafting tools, shelves and seats. Keep central door aisle.
 add('oak',x-2.9,.54,z-1.1,2.25,1.08,1.55,true);
 add('paper',x-2.9,1.10,z-1.1,1.7,.045,1.08);
 // Carved apron, table legs, scrolls, drafting compass and specimen tray.
 for(const a of [-1,1])for(const b of [-1,1]){
  add('shadow',x-2.9+a*.91,.38,z-1.1+b*.58,.17,.69,.17);
  add('bronze',x-2.9+a*.97,.97,z-1.1+b*.64,.10,.09,.10);
 }
 add('shadow',x-2.9,.96,z-1.1,2.18,.15,1.49);
 for(let j=0;j<3;j++)add('paper',x-3.56+j*.15,1.19,z-1.68,.13,.13,.48);
 add('teal',x-2.19,1.15,z-.69,.26,.08,.22);
 add('gold',x-2.19,1.22,z-.69,.12,.10,.12,false,cylinder);
 const dial=new Mesh(new TorusGeometry(.22,.022,5,16),new MeshLambertMaterial({color:palette.gold}));dial.rotation.x=Math.PI/2;dial.position.set(x-3.46,1.16,z-.67);group.add(dial);
 add('gold',x-3.46,1.16,z-.67,.035,.025,.41,false,box,.45);
 add('gold',x-3.46,1.16,z-.67,.035,.025,.41,false,box,1.9);
 for(let i=0;i<17;i++){const a=i*2.399963,r=.13+(i%6)*.105;add('ink',x-2.9+Math.cos(a)*r,1.128,z-1.1+Math.sin(a)*r,.035,.015,.035)}
 for(let i=0;i<4;i++)add('gold',x-2.9,1.13,z-1.1+(i-1.5)*.19,1.22,.012,.015,false,box,i*.43);
 add('oak',x-2.9,.28,z+.19,.65,.56,.65,true);
 add('oak',x-2.9,.91,z+.50,.62,.73,.13,true);
 add('oak',x+3.75,1.30,z-2.95,1.30,2.60,.85,true);
 for(const side of [-1,1])add('bronze',x+3.75+side*.58,1.30,z-2.46,.08,2.54,.10);
 add('shadow',x+3.75,2.65,z-2.95,1.50,.13,.98);
 // A blank, unfinished alignment board marks the upper-dome work left behind
 // without authoring story text or making it a collectible/interactive clue.
 const upperClue=new Group();upperClue.name='observatory-upper-gallery-unfinished-alignment-board';
 upperClue.userData={visualOnly:true,interactive:false,blankText:true,storyAuthority:false};
 upperClue.position.set(x+4.52,5.12,z-2.42);
 const clueFrame=new Mesh(new BoxGeometry(1.02,.88,.09),new MeshStandardMaterial({color:palette.oak,roughness:.9}));
 clueFrame.name='observatory-upper-gallery-alignment-board-frame';upperClue.add(clueFrame);
 const cluePaper=new Mesh(new BoxGeometry(.82,.68,.025),new MeshStandardMaterial({color:palette.paper,roughness:1}));
 cluePaper.name='observatory-upper-gallery-alignment-board-blank-sheet';cluePaper.position.z=.057;upperClue.add(cluePaper);
 for(const side of [-1,1]){
  const clip=new Mesh(new BoxGeometry(.08,.10,.04),new MeshStandardMaterial({color:palette.gold,metalness:.42,roughness:.62}));
  clip.name='observatory-upper-gallery-alignment-board-clip';clip.position.set(side*.34,.31,.08);upperClue.add(clip);
 }
 for(let index=0;index<3;index++){
  const guide=new Mesh(new BoxGeometry(.47,.012,.008),new MeshLambertMaterial({color:palette.ink}));
  guide.name=`observatory-upper-gallery-alignment-board-empty-guide-${index}`;
  guide.position.set(0,.12-index*.13,.075);upperClue.add(guide);
 }
 group.add(upperClue);
 // A wall-mounted instrument rack avoids adding floor obstacles.
 for(let j=0;j<4;j++){
  const pz=z+1.2+j*.48;add('oak',x+4.72,1.81,pz,.12,.54,.35);
  add('gold',x+4.62,1.81,pz,.07,.32,.05);add('gold',x+4.56,1.94,pz,.08,.055,.26);
 }
 // Four compact, individually authored constellation plates turn the empty
 // brass rack into observatory dressing. They are abstract star layouts: no
 // names, story text, interaction, support, collision or activity authority.
 const starCharts=new Group();starCharts.name='observatory-wall-constellation-plates';
 starCharts.userData={visualOnly:true,interactive:false,storyAuthority:false,support:false,collision:false};
 const chartFaceGeometry=new BoxGeometry(.025,.38,.29),chartLineGeometry=new BoxGeometry(.012,.012,1);
 const chartStarGeometry=new BoxGeometry(.045,.045,.045);
 const chartPaper=new MeshLambertMaterial({color:palette.paper});
 const chartInk=new MeshLambertMaterial({color:palette.ink});
 const chartGold=new MeshStandardMaterial({color:palette.gold,emissive:'#44311b',emissiveIntensity:.12,metalness:.44,roughness:.62});
 const constellations=[
  [[-.11,-.09],[-.03,-.02],[.08,-.06],[.12,.07],[.02,.10]] as const,
  [[-.12,.08],[-.04,.01],[.01,-.09],[.10,-.10],[.12,.08]] as const,
  [[-.12,-.08],[-.02,-.09],[.04,0],[.12,.03],[.08,.11]] as const,
  [[-.12,.06],[-.06,-.05],[.02,-.10],[.09,-.01],[.12,.10]] as const,
 ];
 const chartOriginX=x+4.69,chartY=1.81;
 for(let index=0;index<constellations.length;index++){
  const pz=z+1.2+index*.48,plate=new Group();plate.name=`observatory-wall-constellation-plate-${index+1}`;
  plate.position.set(chartOriginX,chartY,pz);plate.userData={visualOnly:true,interactive:false,storyAuthority:false,support:false,collision:false};
  const face=new Mesh(chartFaceGeometry,chartPaper);face.name='observatory-constellation-plate-blank-ground';plate.add(face);
  const points=constellations[index]!;
  for(let point=0;point<points.length;point++){
   const [dy,dz]=points[point]!;
   const star=new Mesh(chartStarGeometry,chartGold);star.name=`observatory-constellation-star-${point+1}`;star.position.set(-.021,dy,dz);plate.add(star);
   if(point+1<points.length){
    const [nextY,nextZ]=points[point+1]!,line=new Mesh(chartLineGeometry,chartInk);
    line.name=`observatory-constellation-link-${point+1}`;
    const deltaY=nextY-dy,deltaZ=nextZ-dz,length=Math.hypot(deltaY,deltaZ);
    line.position.set(-.022,dy+deltaY/2,dz+deltaZ/2);line.scale.set(1,1,length);
    line.rotation.x=Math.atan2(deltaY,deltaZ);plate.add(line);
   }
  }
  starCharts.add(plate);
 }
 group.add(starCharts);
 add('teal',x+4.69,1.04,z+2.0,.14,.12,1.84);
 for(let r=0;r<4;r++){add('bronze',x+3.75,.38+r*.58,z-2.48,1.21,.055,.085);for(let c=0;c<5;c++)add(c%2?'paper':'teal',x+3.27+c*.23,.61+r*.58,z-2.52,.18,.34,.18)}
 // Static telescope on a real tripod with bronze tube, objective and focus knob.
 const tx=x+2.55,tz=z-.5;
 add('stone',tx,.16,tz,1.52,.32,1.52,true,cylinder);
 for(let i=0;i<3;i++){
  const a=i*Math.PI*2/3;const start=new Vector3(tx+Math.cos(a)*.68,.18,tz+Math.sin(a)*.68),end=new Vector3(tx+Math.cos(a)*.15,1.22,tz+Math.sin(a)*.15);
  const leg=new Mesh(new BoxGeometry(.10,start.distanceTo(end),.10),new MeshLambertMaterial({color:palette.iron}));
  leg.position.copy(start.clone().lerp(end,.5));leg.quaternion.setFromUnitVectors(new Vector3(0,1,0),end.sub(start).normalize());group.add(leg);
  add('gold',tx+Math.cos(a)*.68,.19,tz+Math.sin(a)*.68,.22,.09,.22);
 }
 add('bronze',tx,1.19,tz,.39,.33,.39,false,cylinder);
 const tube=new Group();tube.name='sky-observatory-telescope-axis';tube.position.set(tx,1.50,tz);tube.rotation.x=.62;
 const tm=new MeshLambertMaterial({color:palette.bronze});
 const lens=new MeshLambertMaterial({color:palette.glass});
 for(const [len,rad,yy,mat]of [[1.36,.24,0,tm],[.27,.31,.72,tm],[.07,.27,.89,lens],[.24,.13,-.77,tm]] as const){
  const m=new Mesh(new CylinderGeometry(rad,rad,len,12),mat);m.position.y=yy;tube.add(m);
 }
 for(const yy of [-.58,.25,.55]){const rim=new Mesh(new TorusGeometry(.248,.025,5,16),new MeshLambertMaterial({color:palette.gold}));rim.rotation.x=Math.PI/2;rim.position.y=yy;tube.add(rim)}
 // A close-range focusing handwheel makes the otherwise smooth instrument
 // read as a maintained observatory tool. It is presentation-only and stays
 // inside the telescope's existing collision envelope.
 const focuser=new Group();focuser.name='observatory-telescope-focuser';
 const focusWheel=new Mesh(new TorusGeometry(.105,.014,5,16),new MeshStandardMaterial({color:palette.gold,metalness:.48,roughness:.55}));
 focusWheel.name='observatory-telescope-focuser-wheel';focusWheel.rotation.y=Math.PI/2;focusWheel.position.set(.30,-.40,0);focuser.add(focusWheel);
 const focusSpokeVertical=new Mesh(new BoxGeometry(.018,.18,.018),new MeshLambertMaterial({color:palette.bronze}));
 focusSpokeVertical.name='observatory-telescope-focuser-spoke-vertical';focusSpokeVertical.position.set(.30,-.40,0);focuser.add(focusSpokeVertical);
 const focusSpokeHorizontal=new Mesh(new BoxGeometry(.018,.018,.18),new MeshLambertMaterial({color:palette.bronze}));
 focusSpokeHorizontal.name='observatory-telescope-focuser-spoke-horizontal';focusSpokeHorizontal.position.set(.30,-.40,0);focuser.add(focusSpokeHorizontal);
 const focusGrip=new Mesh(new SphereGeometry(.027,6,5),new MeshStandardMaterial({color:palette.gold,metalness:.38,roughness:.58}));
 focusGrip.name='observatory-telescope-focuser-grip';focusGrip.position.set(.30,-.40,.105);focuser.add(focusGrip);
 tube.add(focuser);
 group.add(tube);solids.push({x:tx,z:tz,y:.84,w:1.50,h:1.68,d:1.50});
 // One continuous stair shaft reaches the upper dome gallery. The former 3.2 m
 // intermediate deck sat inside the original roof-beam volume, so it is removed;
 // the real intermediate stair landing is at 1.28 m, with 1.8 m clear above it.
 const bridgeStartX=stairX+stairRadius*Math.cos(stairTopAngle),bridgeStartZ=stairZ+stairRadius*Math.sin(stairTopAngle);
 const bridgeEndX=stairX+2.5*Math.cos(stairTopAngle),bridgeEndZ=stairZ+2.5*Math.sin(stairTopAngle);
 const bridgeLength=Math.hypot(bridgeEndX-bridgeStartX,bridgeEndZ-bridgeStartZ);
 const bridgeAngle=Math.atan2(bridgeEndZ-bridgeStartZ,bridgeEndX-bridgeStartX);
 const stairBridge=new Mesh(new BoxGeometry(bridgeLength,.16,1.0),new MeshLambertMaterial({color:palette.oak}));
 stairBridge.name='observatory-upper-gallery-stair-bridge';
 stairBridge.position.set((bridgeStartX+bridgeEndX)/2,upperY-.08,(bridgeStartZ+bridgeEndZ)/2);stairBridge.rotation.y=-bridgeAngle;group.add(stairBridge);
 for(let index=0;index<stairSteps;index++){
  const angle=stairStartAngle+(index+.5)*stairDelta,y=(index+1)*stairRise;
  const tread=new Mesh(new BoxGeometry(.96,.14,.40),new MeshLambertMaterial({color:index<8?'#9b8f79':'#806b52'}));
  tread.name=`observatory-spiral-stair-tread-${index+1}`;
  tread.position.set(stairX+stairRadius*Math.cos(angle),y-.07,stairZ+stairRadius*Math.sin(angle));
  tread.rotation.y=-angle;group.add(tread);
 }
 const stairCore=new Mesh(new CylinderGeometry(.14,.18,stairTopY+.2,10),new MeshStandardMaterial({color:palette.iron,roughness:.82,metalness:.22}));
 stairCore.name='observatory-spiral-stair-core';stairCore.position.set(stairX,stairTopY/2,stairZ);group.add(stairCore);
 const landingAngle=stairStartAngle+7.5*stairDelta;
 const stairLanding=new Mesh(new BoxGeometry(.92,.14,.82),new MeshLambertMaterial({color:palette.bronze}));
 stairLanding.name='observatory-spiral-stair-intermediate-landing';
 stairLanding.position.set(stairX+stairRadius*Math.cos(landingAngle),galleryY-.07,stairZ+stairRadius*Math.sin(landingAngle));
 stairLanding.rotation.y=-landingAngle;group.add(stairLanding);
 function supportAt(px:number,pz:number,feet:number){
  if(![px,pz,feet].every(Number.isFinite)||!insideSkyObservatoryHall(px,pz,.04))return undefined;
  const dx=px-stairX,dz=pz-stairZ,r=Math.hypot(dx,dz),angle=(Math.atan2(dz,dx)+Math.PI*2)%(Math.PI*2);
  if(r>=.58&&r<=1.42){
   const relativeAngle=(angle-stairStartAngle+Math.PI*4)%(Math.PI*2);
   const index=Math.min(stairSteps-1,Math.floor(relativeAngle/(Math.PI*2)*stairSteps));
   const treadY=(index+1)*stairRise;
   if(feet-.23<=treadY&&feet+.23>=treadY)return treadY;
  }
  if(Math.abs(feet-galleryY)<=.23&&Math.hypot(dx, dz)<1.56)return galleryY;
  if(Math.abs(feet-upperY)<=.44){
   const inUpperGallery=px>=x-w/2-.27&&px<=x+w/2+.27&&pz>=z-d/2-.25&&pz<=z+d/2+.25;
   const inOpening=Math.abs(dx)<openingHalf&&Math.abs(dz)<openingHalf;
   const onBridge=Math.abs((px-bridgeStartX)*Math.sin(bridgeAngle)-(pz-bridgeStartZ)*Math.cos(bridgeAngle))<=.56&&
    (px-bridgeStartX)*Math.cos(bridgeAngle)+(pz-bridgeStartZ)*Math.sin(bridgeAngle)>=-.16&&
    (px-bridgeStartX)*Math.cos(bridgeAngle)+(pz-bridgeStartZ)*Math.sin(bridgeAngle)<=bridgeLength+.16;
   if((inUpperGallery&&!inOpening)||onBridge)return upperY;
  }
  if(Math.abs(feet)<=.44)return 0;
  return undefined;
 }
 function blocked(px:number,pz:number,feet:number,radius:number){
  if(![px,pz,feet,radius].every(Number.isFinite)||radius<0)return true;
  return solids.some(s=>feet<s.y+s.h/2&&feet+1.8>s.y-s.h/2&&
   Math.hypot(Math.max(0,Math.abs(px-s.x)-s.w/2),Math.max(0,Math.abs(pz-s.z)-s.d/2))<radius);
 }
 function step(foot:SkyObservatoryFoot,px:number,pz:number):SkyObservatoryFoot|undefined{
  if(![foot.x,foot.y,foot.z,px,pz].every(Number.isFinite))return undefined;
  const distance=Math.hypot(px-foot.x,pz-foot.z),samples=Math.max(1,Math.ceil(distance/.14));
  if(!Number.isFinite(samples))return undefined;
  let y=foot.y;
  for(let i=1;i<=samples;i++){
   const nx=foot.x+(px-foot.x)*i/samples,nz=foot.z+(pz-foot.z)*i/samples;
   const support=supportAt(nx,nz,y);
   if(support===undefined||Math.abs(support-y)>.42||blocked(nx,nz,support,.28))return undefined;
   y=support;
  }
  return{x:px,y,z:pz};
 }
 const opaque=new MeshLambertMaterial({color:'#ffffff',map:createSkyCitySurfaceGrain()});
 for(const [geo,b]of batch){const m=new InstancedMesh(geo,opaque,b.matrices.length);m.name='sky-observatory-'+geo.type;b.matrices.forEach((mx,i)=>{m.setMatrixAt(i,mx);m.setColorAt(i,b.colors[i]!)});m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();group.add(m)}
 const plaque=skyCityInscribedPlate('T-01',1.58,.56);plaque.position.set(x,3.4,z+d/2+.30);group.add(plaque);
 const warm=new PointLight('#f5b879',12,11,2);warm.position.set(x,3.1,z);warm.visible=false;group.add(warm);
 // The same telescope pivot and brass housing serve both city states.
 // Dream motion is bounded to the existing instrument footprint.
 const indicatorMaterial=new MeshStandardMaterial({color:'#73968a',emissive:'#8cd5b4',emissiveIntensity:0,roughness:.64});
 const consoleIndicators=new Group();consoleIndicators.name='sky-observatory-console-indicators';group.add(consoleIndicators);
 const indicatorGeometry=new BoxGeometry(.06,.045,.06);
 for(let i=0;i<6;i++){
  const led=new Mesh(indicatorGeometry,indicatorMaterial);led.position.set(x+3.35+i*.15,2.70,z-2.48);consoleIndicators.add(led);
 }
 let dream=false;
 return {group,setDreamLighting(active:boolean){dream=active;warm.visible=active;if(!active){tube.rotation.set(.62,0,0);indicatorMaterial.emissiveIntensity=0;}},
  updateDream(seconds:number){if(!dream)return;tube.rotation.set(.62+.045*Math.sin(seconds*.21),.13*Math.sin(seconds*.17),0);indicatorMaterial.emissiveIntensity=.32+.18*Math.sin(seconds*1.8);},
  supportAt,step,
  accessRoute:Object.freeze({stairCenter:Object.freeze({x:stairX,z:stairZ}),galleryY,upperY,stairRadius,stairStartAngle,stairTopAngle,stairTopY,bridgeEnd:Object.freeze({x:bridgeEndX,z:bridgeEndZ})}),
  blocked};
}
