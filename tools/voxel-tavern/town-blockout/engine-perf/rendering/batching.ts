/** Initial conservative eligibility. Actual Three adapter must verify world
 * transforms, materials, transparency, shadows, picking and disposal.
 *
 * `ineligibleReason` is how a host reports why a candidate must keep its own
 * path (dynamic ancestor, multi-material, morph, custom shader, ...) without the
 * planner needing to know any Three detail. It is carried into the plan so the
 * report explains the skip instead of just counting it. */
export type BatchDescriptor=Readonly<{chunk:string;material:string;staticGeometry:boolean;transparent:boolean;interactive:boolean;skinned:boolean;ineligibleReason?:string}>;
export function batchKey(d:BatchDescriptor):string|undefined{
 if(d.ineligibleReason||!d.staticGeometry||d.transparent||d.interactive||d.skinned)return undefined;
 return JSON.stringify([d.chunk,d.material]);
}
