// Caller gate: cancellation cannot interrupt a synchronous upstream kernel,
// but it MUST prevent publication of a result from an obsolete generation.
export class GenerationGate{
 private generations=new Map<string,number>();
 private key(domainId:string,stream:string){return domainId+'|'+stream;}
 begin(domainId:string,stream:string){const k=this.key(domainId,stream),next=(this.generations.get(k)??0)+1;this.generations.set(k,next);return next;}
 cancel(domainId:string,stream:string){return this.begin(domainId,stream);}
 accepts(result:{ok:boolean,domainId:string,stream:string,generation:number}){return result.ok&&this.generations.get(this.key(result.domainId,result.stream))===result.generation;}
}
