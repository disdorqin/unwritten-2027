import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import pin from '../../../shared/original-town-obstacles-pin.json';
import housing from '../../../shared/original-town-housing-pin.json';
import streets from '../../../shared/original-town-streetscape-pin.json';

type Rect=readonly [west:number,south:number,east:number,north:number];
type Foot=readonly [east:number,north:number,height:number];
type Circle=readonly [east:number,north:number,radius:number,height:number];
type Data={schema:number;frame:string;scope:string;visuals:{housing:string;streets:string};
  houses:readonly {at:Foot;walls:readonly Rect[]}[];street:readonly Circle[]};
type GetBytes=(uri:string,signal?:AbortSignal)=>Promise<ArrayBuffer>;
const dPad=.27,sPad=.26;

export async function loadOriginalTownObstacles(get:GetBytes,signal?:AbortSignal):Promise<Data>{
  signal?.throwIfAborted();
  const raw=await get(pin.uri+'?v='+pin.sha256,signal);
  if(raw.byteLength!==pin.bytes)throw Error('original town obstacle length mismatch');
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
  signal?.throwIfAborted();
  if(sha!==pin.sha256)throw Error('original town obstacle digest mismatch');
  const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) as Data;
  if(x.schema!==1||x.frame!=='world-e-n-h'||x.scope!=='town-outdoor-body-only'||x.visuals?.housing!==housing.sha256||
     x.visuals.streets!==streets.sha256||!Array.isArray(x.houses)||x.houses.length!==pin.houses||
     !Array.isArray(x.street)||x.street.length!==pin.street)throw Error('original town obstacle owner mismatch');
  return x;
}
const tuple=(a:readonly number[],length:number)=>Array.isArray(a)&&a.length===length&&a.every(Number.isFinite);

export function prepareOriginalTownObstacles(data:Data,terrainAt:(east:number,north:number)=>number){
  // These are the outdoor authority's horizontal body masks, not extruded
  // wall meshes. Its ordinary jump also checks the horizontal ground route.
  // Certify the original ENH terrain datum without inventing walkable tops
  // or exempting the same projection in the middle of an ordinary jump.
  const verifyGround=(e:number,n:number,h:number)=>{
    const read=terrainAt(e,n);
    if(!Number.isFinite(read)||Math.abs(read-h)>0.00001)throw Error('original town obstacle terrain datum mismatch');
  };
  const body={domainId:'town',sourceResource:{uri:pin.uri,sha256:pin.sha256,bytes:pin.bytes},obstacleOnly:true as const,sample:()=>null};
  let walls=0;
  const house=data.houses.map(({at, walls:rects},i):SupportSurfaceProvider=>{
    if(!tuple(at,3)||!Array.isArray(rects)||!rects.length)throw Error('invalid original district body owner');
    verifyGround(...at);
    let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
    for(const r of rects){
      if(!tuple(r,4)||r[0]>=r[2]||r[1]>=r[3]||r[0]<=dPad||r[3]+dPad>=650)
        throw Error('invalid original district wall rect');
      west=Math.min(west,r[0]-dPad);south=Math.min(south,r[1]-dPad);
      east=Math.max(east,r[2]+dPad);north=Math.max(north,r[3]+dPad);
      walls++;
    }
    // Keep the original hard-coded 0.27 pad exactly; using q.radius would
    // double-inflate (or shrink) authoritative wall entries.
    return {...body,id:'original-town-district-body:'+i,bounds:{west,east,south,north,bottomH:at[2],topH:at[2]},
      blocksBody:q=>rects.some(([w,s,e,n])=>q.east>w-dPad&&q.east<e+dPad&&q.north>s-dPad&&q.north<n+dPad)};
  });
  if(walls!==pin.walls)throw Error('original district wall count mismatch');
  const street=data.street.map((c,i):SupportSurfaceProvider=>{
    if(!tuple(c,4)||c[2]<=0||c[0]-c[2]-sPad<=0||c[1]+c[2]+sPad>=650)
      throw Error('invalid original streetscape circle');
    const [e,n,r,h]=c,pad=r+sPad;
    verifyGround(e,n,h);
    return {...body,id:'original-town-street-body:'+i,
      bounds:{west:e-pad,east:e+pad,south:n-pad,north:n+pad,bottomH:h,topH:h},
      blocksBody:q=>Math.hypot(q.east-e,q.north-n)<pad};
  });
  return {house,street};
}

/** Visual and body mask share a lifecycle. On failed V, do not make its
 * invisible client obstacles solid, and never override server authority. */
export function createOriginalTownObstacleLeases(support:Pick<SupportIndex,'registerSurface'>,
  data:Data,terrainAt:(east:number,north:number)=>number){
  const prepared=prepareOriginalTownObstacles(data,terrainAt);
  const bundle=(providers:readonly SupportSurfaceProvider[])=>{
    let releases:(()=>void)[]=[];
    return (visible:boolean)=>{
      if(!visible){for(const release of releases.splice(0).reverse())release();return;}
      if(releases.length)return;
      try{for(const provider of providers)releases.push(support.registerSurface(provider));}
      catch(e){for(const release of releases.splice(0).reverse())release();throw e;}
    };
  };
  const house=bundle(prepared.house),street=bundle(prepared.street);
  return {sync(houseReady:boolean,streetReady:boolean){house(houseReady);street(streetReady);},
    dispose(){house(false);street(false);}};
}
