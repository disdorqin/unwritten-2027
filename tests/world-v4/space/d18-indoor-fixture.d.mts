import type {SupportIndex} from '../../../src/client/engine/physics/support';
import type {ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system';
export function acquireIndoor(ix:SupportIndex,site:string,sitePackage:string):Promise<{points:ENH[];sourceHashes:Record<string,string>;abHashes:Record<string,string>;dispose():void}>;
