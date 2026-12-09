import { resolveMirrorTigerCue } from '../../../../../tools/voxel-tavern/town-blockout/mirror-lake-tiger-cue.js';
type Location=Readonly<{east:number;north:number}>;

type Snapshot=Parameters<typeof resolveMirrorTigerCue>[0];
export type TigerCueTransform=Readonly<{
  position:readonly[number,number,number]; scale:readonly[number,number,number]; rotationZ:number;
}>;

/** Apply these two local transforms to the cue prototype under the original island only. */
export function projectMirrorTigerCue(snapshot:Snapshot, night:boolean, foot:Location, circle:Location, nowMs:number):TigerCueTransform[] {
  if(!Number.isFinite(nowMs) || !(Math.abs(foot.east-circle.east)<35 && Math.abs(foot.north-circle.north)<35))return [];
  const cue=resolveMirrorTigerCue(snapshot,night);
  if(cue==='none')return [];
  if(cue==='ring-glow')return [-.29,.29].map(x=>({position:[x,2.49,1.318],scale:[.094,.095,.009],rotationZ:0}));
  const drift=Math.sin(nowMs/245);
  return [
    {position:[-.21,1.96+.025*drift,.74],scale:[.12,.09,.055],rotationZ:.34+.19*drift},
    {position:[.21,1.90-.020*drift,.72],scale:[.09,.07,.05],rotationZ:-.23+.19*drift},
  ];
}
