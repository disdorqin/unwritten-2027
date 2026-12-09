export function createOriginalPolicyPinnedJson(root:string):Map<string,Buffer>;
export function createCP01PinnedJson(root:string,includeVerifiedHlod?:boolean):Map<string,Buffer>;
export function createCFullPinnedJson(root:string):Map<string,Buffer>;
export function exactPinnedJson(raw:Buffer,expectedSha:string,expectedBytes?:number):Buffer;
export const cP01EnvelopeUri:string;
export const cP01EnvelopeSha:string;
