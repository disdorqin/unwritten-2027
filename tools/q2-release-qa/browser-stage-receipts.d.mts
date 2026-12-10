export function browserReceipts(dir:string,sha:string,arm:'normal'|'recovery',mirror?:(line:string)=>void):{
 note(stage:string,fields?:Record<string,unknown>):void;
 photo(stage:'grounded'|'reconnected',png:Uint8Array):void;
 path:string;
};
