/** Original city byte pins; intentionally no renderer or authority imports. */
const base='/models/world-v4/legacy/original-warrior-city-r1/';
const v=(id:string,bytes:number,sha256:string)=>Object.freeze({id,uri:base+id+'.glb',bytes,sha256,kind:'V' as const});
export const originalWarriorCityPins=Object.freeze({
 visual:Object.freeze([
  v('span',6728,'101f6c4a748c5b1d3995366381d259be26ded980eb3f63df46edf234ba66f03b'),
  v('0',107404,'9b8b5c97ce90b5e9840e3948440fbf9e18dd5aa8be2062f9d5e418761c2e986c'),
  v('1',256596,'d9b899a61dd5be231736bfb5b66b85aefdfd7e77ab6c22dff8f716e97bc7a16a'),
  v('2',187832,'a6dc759274fde1b7831c78f9b01b6806c14d4244f86fc0ceb723b1964068f96c'),
  v('3',211804,'1f959ccf2012c604bec1ac9507b6d99563bb1205c70663b7a865e2e8dc8d3149'),
  v('4',527848,'196a1d84088a58abf5441958c4df77d28d3e9bfda5f22a939c1884aefa29f805'),
  v('5',135400,'423f5e0ec578f081b0ad9be862afeeb43876278b1358bfcf4c8381c2903cdef4'),
  v('forge',52344,'ce033a092a36bbfb19609ba2cef89a79c9c1dfe3c73658ee5c408c3e2c93a951')
 ]),
 support:Object.freeze({uri:base+'support.json',bytes:51227,sha256:'18e051fdb4c38be172a7764e1f3de996ec9f92f830082beea4e6e747d5175188'})
});
