import type {CompiledRegistry} from '../client/engine/world/domain-loader';
export const legacyRegistryPin:string;
export function createLegacyBudgetPreparation(root:string,scratchRoot:string):{registry:CompiledRegistry;bytes:Buffer;sha256:string;sourceBytes:Map<string,Buffer>;summary:{visualBytes:number;supportBytes:number;assets:number;sidecars:number}};
