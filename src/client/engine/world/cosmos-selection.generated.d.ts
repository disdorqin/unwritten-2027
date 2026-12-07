/** Typed public boundary of compile-cosmos-runtime.mjs. Runtime implementation
 * is bundled from the single canonical C17 source, never reimplemented here. */
export type Region={face:number;level:number;i:number;j:number};
export type Vec=[number,number,number];
export type Patch={key:string;family:string;region:Region;res:number;radius:number;origin:Float64Array;heights:Float32Array;positions:Float32Array;indices:Uint16Array;normals:Float32Array;bytes:number};
export type MeshIdentity={key:string;meshHash:string;generation:number};
export type NativeResource={patch:Patch;meshHash:string;generation:number;ready:{visual:MeshIdentity;support:MeshIdentity|null}};
export type Edge='west'|'east'|'south'|'north';
export type Neighbor={edge:Edge;coarse:NativeResource;coarseEdge:Edge};
export type SelectionSnapshot={revision:number;domainId:string;native:{resource:NativeResource;visual:boolean;support:boolean}[];mountAllowed:false};
export interface TerrainSelection{
 snapshot():SelectionSnapshot;
 currentRevision():number;
 verifyNative(n:NativeResource):Promise<NativeResource>;
 verifyStitchedNative(n:NativeResource,base:NativeResource,neighbors:readonly Neighbor[]):Promise<NativeResource>;
 installNativeBatch(resources:readonly NativeResource[]):SelectionSnapshot;
 replaceParent(parent:Region,children:NativeResource[],restitch?:NativeResource[]):SelectionSnapshot;
 restoreParent(parent:NativeResource,restitch:NativeResource[],occupants:number):SelectionSnapshot;
}
export interface TerrainProvider {
 version:1;
 query(direction:Vec):{height:number;normal:Vec;bodyFixed:Vec;kind:'native'|'chart'|'transition';identity:MeshIdentity;selectionRevision:number;authority:'none';mountAllowed:false}|undefined;
 dispose():void;
}
export function createTerrainSelection(domainId:string,family:string):TerrainSelection;
export function createTerrainProvider(selection:TerrainSelection):TerrainProvider;
export function hashPatch(p:Patch):string;
export function stitchEdges(fine:Patch,neighbors:readonly {edge:Edge;coarse:Patch;coarseEdge:Edge}[]):{patch:Patch;maxGap:number;cornerGap:number};
export function sharedNativeEdge(fine:Patch,coarse:Patch):{fine:Patch;coarse:Patch;edge:Edge;coarseEdge:Edge}|undefined;
export function direction(r:Region,u:number,v:number):{x:number;y:number;z:number};
export function assertNewSphereScope(domainId:string):void;
