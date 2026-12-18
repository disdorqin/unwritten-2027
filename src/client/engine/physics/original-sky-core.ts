/** Review-only source-backed old Sky City S adapter. No Three renderer, no
 * domain entry grant. Install instead of (never alongside) old partial turf S.
 * The caller owns the pinned policy/visual pair and a disposable lease. */
import type {SupportIndex,SupportSurfaceProvider} from './support';
type Point=readonly [number,number,number];
type Segment={ax:number;az:number;bx:number;bz:number};
type Box={x:number;y:number;z:number;w:number;h:number;d:number};
type OldBox={minX:number;maxX:number;minY:number;maxY:number;minZ:number;maxZ:number};
export interface OriginalSkyCorePolicy{
 schemaVersion:1;candidateOnly:true;mountAllowed:false;entryAllowed:false;authority:'none';
 visualSha:string;reviewedDerivedVisualSha:string;originENH:Point;
 island:{lip:Point[];railSegments:Segment[];shaftRadius:number};
 tree:{ringWalls:Segment[];maintenanceWalls:Segment[];buttressRoots:Segment[];guardians:Point[]};
 buildings:OldBox[];district:Box[];
 tower:{solids:{x:number;y:number;z:number;width:number;height:number;depth:number}[];centerZ:number;deckY:number;deckRadius:number;drumRadius:number;stairInner:number;stairOuter:number;stairStart:number;stairEnd:number;notchStart:number;stairCount:number;stairRise:number;stairTurn:number;observatoryZ:number;route:Point[];gate:Point};
 hall:{solids:Box[];x:number;z:number;w:number;d:number;stairX:number;stairZ:number;stairSteps:number;stairRise:number;stairRadius:number;galleryY:number;upperY:number;openingHalf:number;stairStartAngle:number;bridgeStartX:number;bridgeStartZ:number;bridgeLength:number;bridgeAngle:number};
 dormRoute:Point[];
}
export const originalSkyCorePolicyPin=Object.freeze({sha256:'b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5',bytes:39958,visualSha256:'437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b'});
/** Host must use the same pinned visual and verified source bytes. No fetch
 * or authority is implicit; this can be consumed by its existing queue. */
export async function verifyOriginalSkyCorePolicy(bytes:ArrayBuffer):Promise<OriginalSkyCorePolicy>{
 if(bytes.byteLength!==originalSkyCorePolicyPin.bytes)throw Error('original sky policy size mismatch');
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==originalSkyCorePolicyPin.sha256)throw Error('original sky policy hash mismatch');
 const data=JSON.parse(new TextDecoder().decode(bytes)) as OriginalSkyCorePolicy;
 createOriginalSkyCorePolicy(data);return data;
}
const TWO_PI=2*Math.PI;
const distance=(x:number,z:number,s:Segment)=>{
 const dx=s.bx-s.ax,dz=s.bz-s.az,t=Math.max(0,Math.min(1,((x-s.ax)*dx+(z-s.az)*dz)/(dx*dx+dz*dz)));
 return Math.hypot(x-s.ax-t*dx,z-s.az-t*dz);
};
const boxHit=(b:Box,x:number,z:number,y:number,r:number,body:number)=>y<b.y+b.h/2&&y+body>b.y-b.h/2&&Math.hypot(Math.max(0,Math.abs(x-b.x)-b.w/2),Math.max(0,Math.abs(z-b.z)-b.d/2))<r;
export function createOriginalSkyCorePolicy(data:OriginalSkyCorePolicy,rimSupport?:(q:Parameters<NonNullable<SupportSurfaceProvider['walkSupport']>>[0])=>number|undefined){
 // This is the exact reviewed source version, not a generic arbitrary scene.
 if(data.schemaVersion!==1||data.candidateOnly!==true||data.mountAllowed!==false||data.entryAllowed!==false||data.authority!=='none'||data.originENH.join(',')!=='0,0,750'||data.visualSha!=='6efec667eab42e8c3bba869a18d650df3165a9a2f5a1b59b7625b59bcc890371'||data.reviewedDerivedVisualSha!=='437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b')throw Error('unreviewed original sky policy');
 const p=structuredClone(data),i=p.island,t=p.tower,h=p.hall,tree=p.tree;
 const edges=i.lip.slice(0,-1).map(([ax,,az],k)=>({ax,az,bx:i.lip[k+1]![0],bz:i.lip[k+1]![2]}));
 function supports(x:number,z:number,r=.27){
  if(![x,z,r].every(Number.isFinite)||r<0||Math.hypot(x,z)<i.shaftRadius+r)return false;
  let inside=false;
  for(const s of edges){
   if((s.az>z)!==(s.bz>z)&&x<s.ax+(z-s.az)*(s.bx-s.ax)/(s.bz-s.az))inside=!inside;
   if(distance(x,z,s)<r)return false;
  }
  return inside;
 }
 function towerAt(x:number,z:number){
  const raw=Math.atan2(x,z-t.centerZ),theta=raw<t.stairStart?raw+TWO_PI:raw,r=Math.hypot(x,z-t.centerZ);
  const tread=theta>=t.stairStart&&theta<=t.stairEnd?Math.min(t.stairCount,Math.max(0,Math.floor((theta+.000001)/t.stairTurn)+1))*t.stairRise:undefined;
  const deck=r<=t.deckRadius-.02&&(r<=6.46||theta<t.notchStart||theta>=t.stairEnd);
  return {theta,r,tread,deck};
 }
 function towerSupportAt(x:number,z:number,y:number){
  const a=towerAt(x,z);
  if(a.deck&&y+.42>=t.deckY)return t.deckY;
  return a.r>=t.stairInner+.01&&a.r<=t.stairOuter-.02&&a.tread!==undefined&&y+.42>=a.tread?a.tread:undefined;
 }
 function hallAt(x:number,z:number){
  if(Math.abs(x-h.x)>h.w/2+.04||Math.abs(z-h.z)>h.d/2+.04)return;
  const dx=x-h.stairX,dz=z-h.stairZ,r=Math.hypot(dx,dz),angle=(Math.atan2(dz,dx)+TWO_PI)%TWO_PI;
  const relative=(angle-h.stairStartAngle+2*TWO_PI)%TWO_PI;
  const tread=r>=.58&&r<=1.42?(Math.min(h.stairSteps-1,Math.floor(relative/TWO_PI*h.stairSteps))+1)*h.stairRise:undefined;
  const opening=Math.abs(dx)<h.openingHalf&&Math.abs(dz)<h.openingHalf;
  const bx=x-h.bridgeStartX,bz=z-h.bridgeStartZ,along=bx*Math.cos(h.bridgeAngle)+bz*Math.sin(h.bridgeAngle);
  const bridge=Math.abs(bx*Math.sin(h.bridgeAngle)-bz*Math.cos(h.bridgeAngle))<=.56&&along>=-.16&&along<=h.bridgeLength+.16;
  const upper=(Math.abs(x-h.x)<=h.w/2+.27&&Math.abs(z-h.z)<=h.d/2+.25&&!opening)||bridge;
  return {tread,gallery:r<1.56,upper};
 }
 function hallSupportAt(x:number,z:number,y:number){
  const a=hallAt(x,z);if(!a)return;
  if(a.tread!==undefined&&Math.abs(y-a.tread)<=.23)return a.tread;
  if(a.gallery&&Math.abs(y-h.galleryY)<=.23)return h.galleryY;
  if(a.upper&&Math.abs(y-h.upperY)<=.44)return h.upperY;
  if(Math.abs(y)<=.44)return 0;
 }
 function blocked(x:number,z:number,y:number,r:number,body=1.8){
  if(![x,z,y,r,body].every(Number.isFinite)||r<0||body<=0)return true;
  const head=y+body;
  if(y<1.16&&head>0&&i.railSegments.some(s=>distance(x,z,s)<r+.34))return true;
  if(y<2.2&&head>0){
   if(y<1.16&&tree.ringWalls.some(s=>distance(x,z,s)<r+.32)
    ||head>.1&&tree.maintenanceWalls.some(s=>distance(x,z,s)<r+.28)
    ||head>.02&&tree.buttressRoots.some(s=>distance(x,z,s)<r+.43)
    ||Math.hypot(x,z)<r+1.3
    ||y<3.2&&y>-1.8&&tree.guardians.some(g=>Math.hypot(x-g[0],z-g[2])<.95+r))return true;
  }
  if(p.buildings.some(b=>head>b.minY&&y+.02<b.maxY&&Math.hypot(Math.max(b.minX-x,x-b.maxX,0),Math.max(b.minZ-z,z-b.maxZ,0))<r))return true;
  const a=towerAt(x,z);
  if(y<t.deckY-.11&&a.r<t.drumRadius+r
   ||y<t.deckY-.39&&head>t.deckY-.40&&a.r<t.deckRadius+r&&(a.r<6.46+r||a.theta<t.notchStart||a.theta>=t.stairEnd)
   ||y<t.deckY+3.12&&head>t.deckY+.06&&Math.hypot(x,z-t.observatoryZ)<3.15+r
   ||a.theta>=0&&a.tread!==undefined&&y<a.tread+.96&&head>a.tread-.29&&(Math.abs(a.r-t.stairOuter+.09)<r+.07||Math.abs(a.r-t.stairInner-.08)<r+.07)
   ||y<t.deckY+.93&&head>t.deckY&&Math.abs(a.r-t.deckRadius+.13)<r+.12&&(a.theta<t.notchStart||a.theta>=t.stairEnd+.24)
   ||a.theta>=t.notchStart&&a.theta<t.stairEnd&&y<t.deckY+.83&&head>t.deckY&&Math.abs(a.r-6.38)<r+.10)return true;
  if(t.solids.some(b=>boxHit({x:b.x,y:b.y,z:b.z,w:b.width,h:b.height,d:b.depth},x,z,y,r,body)))return true;
  return p.district.some(b=>boxHit(b,x,z,y,r,body))||h.solids.some(b=>boxHit(b,x,z,y,r,body));
 }
 return {supports,towerSupportAt,hallSupportAt,blocked,providers(domainId:string,chunkId:string):SupportSurfaceProvider[]{
  const [e,n,base]=p.originENH;
  const surface=(id:string,west:number,east:number,south:number,north:number,low:number,high:number,sample:(x:number,z:number)=>number|undefined):SupportSurfaceProvider=>({
   id:'original-sky:'+chunkId+':'+id,domainId,chunkId,bounds:{west:e+west,east:e+east,south:n-north,north:n-south,bottomH:base+low,topH:base+high},
   sample(E,N){const value=sample(E-e,n-N);return value===undefined?null:{heightH:base+value,normal:[0,0,1]}}
  });
  const ground=surface('island',-70,70,-70,70,0,t.deckY,(x,z)=>supports(x,z,.28)?0:undefined);
  ground.walkSupport=q=>{
   const rim=rimSupport?.(q);if(rim!==undefined)return rim;
   const x=q.east-e,z=n-q.north,y=q.standH-base;
   if(!supports(x,z,Math.max(.28,q.radius)))return null;
   const height=towerSupportAt(x,z,y)??hallSupportAt(x,z,y)??0;
   return Math.abs(height-y)<=.42+1e-9?base+height:null;
  };
  ground.blocksBody=q=>{const x=q.east-e,z=n-q.north,y=q.standH-base;
   return blocked(x,z,y,q.radius,q.bodyHeight)|| (y>=-.43&&y<=t.deckY+3&& !supports(x,z,Math.max(.28,q.radius))&&rimSupport?.({...q,maxStep:.035})===undefined)};
  return [ground,
   surface('tower-treads',-10,10,t.centerZ-10,t.centerZ+10,0,t.deckY,(x,z)=>{const a=towerAt(x,z);return a.r>=t.stairInner+.01&&a.r<=t.stairOuter-.02?a.tread:undefined}),
   surface('tower-deck',-10,10,t.centerZ-10,t.centerZ+10,t.deckY,t.deckY,(x,z)=>towerAt(x,z).deck?t.deckY:undefined),
   surface('hall-treads',h.x-6,h.x+6,h.z-5,h.z+5,0,h.stairSteps*h.stairRise,(x,z)=>hallAt(x,z)?.tread),
   surface('hall-gallery',h.x-6,h.x+6,h.z-5,h.z+5,h.galleryY,h.galleryY,(x,z)=>hallAt(x,z)?.gallery?h.galleryY:undefined),
   surface('hall-upper',h.x-6,h.x+6,h.z-5,h.z+5,h.upperY,h.upperY,(x,z)=>hallAt(x,z)?.upper?h.upperY:undefined)
  ];
 }};
}
export function leaseOriginalSkyCoreSupport(index:SupportIndex,policy:OriginalSkyCorePolicy,domainId:string,chunkId:string){
 const releases:(()=>void)[]=[];
 try{for(const provider of createOriginalSkyCorePolicy(policy).providers(domainId,chunkId))releases.push(index.registerSurface(provider));}
 catch(error){for(const release of releases.reverse())release();throw error}
 let active=true;
 return ()=>{if(!active)return;active=false;for(const release of releases.reverse())release()};
}
