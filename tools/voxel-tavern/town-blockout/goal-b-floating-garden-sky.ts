import {
  BackSide, DataTexture, Group, Mesh, MeshBasicMaterial, RGBAFormat, RepeatWrapping, SphereGeometry,
  SRGBColorSpace, UnsignedByteType, Vector3, type PerspectiveCamera,
} from 'three';

const WIDTH = 512;
const HEIGHT = 256;
const SKY_RADIUS = 1_600;

function hash(x: number, y: number) {
  let value = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y ^ 0xc2b2ae35, 0x27d4eb2f);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 0x1_0000_0000;
}

function mix(a: number, b: number, t: number) {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
}

function smoothNoise(x:number,y:number){
 const i=Math.floor(x),j=Math.floor(y),tx=x-i,ty=y-j;
 const a=tx*tx*(3-2*tx),b=ty*ty*(3-2*ty);
 return (hash(i,j)*(1-a)+hash(i+1,j)*a)*(1-b)+(hash(i,j+1)*(1-a)+hash(i+1,j+1)*a)*b;
}
function makeSkyTexture(daylight:boolean) {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    const latitude = Math.abs((y + 0.5) / HEIGHT - 0.5) * 2;
    const horizon = Math.pow(latitude, 1.55);
    const greenBand = Math.exp(-Math.pow((latitude - 0.34) / 0.16, 2));
    for (let x = 0; x < WIDTH; x += 1) {
      const star = hash(x, y);
      const bandNoise = hash(Math.floor(x / 13), Math.floor(y / 7));
      const offset = (y * WIDTH + x) * 4;
      const base = [mix(28, 13, horizon), mix(64, 35, horizon), mix(67, 45, horizon)];
      const band = Math.max(0, greenBand * (0.35 + bandNoise * 0.65));
      let r = mix(base[0], 172, band * 0.48);
      let g = mix(base[1], 188, band * 0.58);
      let b = mix(base[2], 131, band * 0.32);
      if(daylight){
        // Jade horizon and layered diffuse clouds; the same deterministic
        // backdrop contains no terrain, support, billboard land or authority.
        const altitude=Math.max(0,(y+.5)/HEIGHT*2-1);
        const zenith=Math.pow(altitude,.68);
        r=mix(172,76,zenith);g=mix(211,133,zenith);b=mix(203,154,zenith);
        const cloud=smoothNoise(x/37,y/9)*.63+smoothNoise(x/13,y/5)*.27+smoothNoise(x/5,y/3)*.10;
        const band=Math.exp(-Math.pow((altitude-.28)/.28,2));
        const weight=Math.max(0,Math.min(1,(cloud-.50)*3.1))*band*.64;
        r=mix(r,231,weight);g=mix(g,235,weight);b=mix(b,218,weight);
      } else if (star > 0.9983) {
        const glow = 0.65 + hash(x + 71, y - 19) * 0.35;
        r = mix(r, 232, glow);
        g = mix(g, 237, glow);
        b = mix(b, 207, glow);
      }
      pixels[offset] = r;
      pixels[offset + 1] = g;
      pixels[offset + 2] = b;
      pixels[offset + 3] = 255;
    }
    const seam = y * WIDTH * 4;
    const last = (y * WIDTH + WIDTH - 1) * 4;
    pixels.copyWithin(last, seam, seam + 4);
  }
  const texture = new DataTexture(pixels, WIDTH, HEIGHT, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.needsUpdate = true;
  texture.name = 'goal-b-floating-garden-deterministic-sky-r1';
  return texture;
}

/** Lightweight visual backdrop; owns no terrain, support, collision or authority. */
export function buildGoalBFloatingGardenSky(daylight=false) {
  const group = new Group();
  group.name = 'goal-b-floating-garden-sky-r1';
  group.userData = { visualOnly: true, support: false, collision: false, authority: false };

  const texture = makeSkyTexture(daylight);
  const geometry = new SphereGeometry(SKY_RADIUS, 32, 16);
  const material = new MeshBasicMaterial({
    map: texture, side: BackSide, depthTest: false, depthWrite: false,
    fog: false, toneMapped: false,
  });
  const shell = new Mesh(geometry, material);
  shell.name = 'floating-garden-sky-shell';
  shell.renderOrder = -1000;
  shell.frustumCulled = false;
  shell.raycast = () => undefined;
  group.add(shell);

  let disposed = false;
  const eye=new Vector3();
  return Object.freeze({
    group,
    shell,
    texture,
    // The old fixed 1600m sphere lay wholly beyond the 850m player far plane.
    // Fit a camera-relative visual shell INSIDE the clip volume. No movement
    // or gameplay state is read/written other than the camera transform.
    fitCamera(camera:PerspectiveCamera){
      if(disposed||!Number.isFinite(camera.far)||camera.far<=camera.near)return;
      camera.getWorldPosition(eye);group.worldToLocal(eye);
      shell.position.copy(eye);shell.scale.setScalar(camera.far*.72/SKY_RADIUS);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
      texture.dispose();
      group.clear();
    },
  });
}
