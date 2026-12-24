import type {ScopedApertureSource,CScopedFoot} from './c-scoped-aperture-readiness.js';
export type NativeApertureSupport=Readonly<{
 scope:string;source:ScopedApertureSource;mode:'open-review'|'closed';
 nativeVisual:NonNullable<ScopedApertureSource['nativeOwnerPins']>['open'];
 ownerChunk:string;
 counts:Readonly<{sidecars:number;instances:number;floors:number;blockers:number;surfaces:number}>;
 sample(p:CScopedFoot):boolean;
 supportsStep(from:CScopedFoot,to:CScopedFoot):boolean;
 dispose():void;
}>;
export function prepareScopedNativeApertureSupport(modelsRoot:string,source:ScopedApertureSource,mode?:'open-review'|'closed'):NativeApertureSupport;
