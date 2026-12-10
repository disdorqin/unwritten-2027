// Install only with both digests supplied by the verified asset loader.
// Side walls obstruct bodies, but cannot become fictitious horizontal floors.
import { createTriangleObstacleProvider, createTriangleSurfaceProvider, type SupportIndex } from '../physics/support.ts';
type Point = readonly [number, number, number];
type Mesh = {name: string; trianglesWorldENH: Point[][]};
export const originalTurnoutPins = {
  glb: 'd785a600f240276c5f4908b109f180ba82529f7015a32c8f659dfbf0caef4ef1',
  contact: '3bc1ff1b776843a3105c32c191fd2dd5cb0c4fd7854e0488bfc49a9140d9fed8',
};
export function mountTurnoutBearings(index: SupportIndex, data: {meshes:Mesh[];sourceGlb:{sha256:string}}, verified: {glb:string;contact:string}) {
  if (verified.glb !== originalTurnoutPins.glb || verified.contact !== originalTurnoutPins.contact ||
      data.sourceGlb.sha256 !== verified.glb) throw Error('original turnout pin mismatch');
  const providers = ['bearing-walk-top','bearing-solid-sides'].map((name,k) => {
    const m=data.meshes[k];
    if (data.meshes.length!==2 || m?.name!==name || m.trianglesWorldENH.length !== [128,512][k] ||
        !m.trianglesWorldENH.every(t=>t.length===3 && t.every(p=>p.length===3 && p.every(Number.isFinite)))) throw Error('invalid original turnout mesh');
    const mesh={id:'original-turnout:'+name,domainId:'town',vertices:m.trianglesWorldENH.flat(),
      triangles:m.trianglesWorldENH.map((_,i)=>[3*i,3*i+1,3*i+2] as const)};
    return k===0?createTriangleSurfaceProvider(mesh):createTriangleObstacleProvider(mesh);
  });
  const remove = providers.map(p=>index.registerSurface(p));
  return ()=>remove.forEach(fn=>fn());
}
