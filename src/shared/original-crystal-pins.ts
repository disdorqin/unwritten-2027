/** Original R30 crystal cavern. These immutable bytes confer no traversal or item authority. */
const base='/models/world-v4/legacy/original-crystal-r1/';
const v=(id:string,bytes:number,sha256:string,instances:number)=>Object.freeze({id,uri:base+id+'.gltf',bytes,sha256,instances,kind:'V' as const});
export const originalCrystalPins=Object.freeze({
 visual:Object.freeze([
 v('span',2250281,'553c3e30a4e97ec2d31ed114d75ec67dbe6e720f68e795980f2dc2c9be7568bf',14),
 v('0',378033,'6d58ee2e5f879f6bca9abb51a58f0df92ddacb18f2e3fa0f7da772938b74c0a5',1848),
 v('1',204543,'65e9d544cee1f652faed4abefbf306bf48ef4a00d8f4864250025affb0f10ceb',1703),
 v('2',218900,'270503035a6c053b8dcb833ba07ff9fd7bd10fc0d316765eca91e5dfb19c63dc',1977),
 v('dynamic',28988,'1042eeb0797e7c037058eae588da5b6e72c6afb11afb168c4bf9ec1ff6a00a1d',85)
 ]),
 support:Object.freeze({uri:base+'support.json',bytes:8926,sha256:'b7f979b8d17537da676524608b2301a0d639214acfd79cef2b1cd811ca630347',kind:'S' as const})
});
export const originalCrystalMineGatePin=Object.freeze({uri:base+'mine-gate.gltf',bytes:26188,sha256:'5b60fae822de2eba1fe40589b8a4ec651ab10993f7303b33bfb3f8ca3f729dee',kind:'V' as const});
export const originalCrystalFrame=Object.freeze({east:26.310951532507644,north:158.38991400343332,height:-90.936,yaw:4.504772120660682,domainId:'underground/crystal'});
