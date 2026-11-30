import {AmbientLight,Box3,Color,DirectionalLight,Group,HemisphereLight,OrthographicCamera,Scene,Vector3,WebGLRenderer} from 'three';
import {loadWeiyangArtKit,weiyangArtModelNames} from './goal-b-weiyang-art-kit';
const kit=await loadWeiyangArtKit();
const renderer=new WebGLRenderer({antialias:true});renderer.setPixelRatio(1);renderer.setSize(960,660);document.body.append(renderer.domElement);
document.body.style.cssText='margin:0;background:#17212a;color:#dbe8e8;font:15px system-ui;position:relative';
renderer.setScissorTest(true);
for(const [i,name] of weiyangArtModelNames.entries()){
 const col=i%4,row=Math.floor(i/4),x=col*240,y=(1-row)*330;
 const scene=new Scene();scene.background=new Color('#28333b');
 scene.add(new AmbientLight('#e7f1f5',.85),new HemisphereLight('#dcecf5','#8c7867',1.25));
 const light=new DirectionalLight('#ffebd1',2.2);light.position.set(3,5,4);scene.add(light);
 const root=new Group(),model=kit.models.get(name)!.clone(true);
 root.add(model);scene.add(root);root.updateMatrixWorld(true);
 const bounds=new Box3().setFromObject(root),size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3());
 model.position.sub(center);const scale=1.65/Math.max(size.x,size.y,size.z);root.scale.setScalar(scale);
 const camera=new OrthographicCamera(-1.17,1.17,1.47,-1.47,.01,100);
 camera.position.set(3.3,2.3,4.2);camera.lookAt(0,0,0);
 renderer.setViewport(x,y,240,330);renderer.setScissor(x,y,240,330);renderer.render(scene,camera);
 const label=document.createElement('div');label.textContent=name;label.style.cssText='position:absolute;left:'+ (x+9)+'px;top:'+(row*330+12)+'px;font-size:13px';document.body.append(label);
 const dimensions=document.createElement('div');dimensions.textContent=size.toArray().map(v=>v.toFixed(2)).join(' × ')+' m';dimensions.style.cssText='position:absolute;left:'+(x+9)+'px;top:'+(row*330+302)+'px;color:#b0c8c8;font-size:12px';document.body.append(dimensions);
}
document.body.dataset.ready='true';
addEventListener('pagehide',()=>{kit.dispose();renderer.dispose();});
