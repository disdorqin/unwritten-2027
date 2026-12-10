/** Decode verified asset envelopes without a second, UTF-16 binary string
 * on modern browsers. Keep the legacy path for older WebViews. */
export function decodeBase64Bytes(text:string):Uint8Array<ArrayBuffer>{
 const Typed=Uint8Array as Uint8ArrayConstructor & {fromBase64?:(s:string)=>Uint8Array<ArrayBuffer>};
 if(typeof Typed.fromBase64==='function')return Typed.fromBase64(text);
 const bin=atob(text),out=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
 return out;
}
