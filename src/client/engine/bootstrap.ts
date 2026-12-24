import {
    Application,
    createGraphicsDevice,
    DEVICETYPE_WEBGPU,
    DEVICETYPE_WEBGL2,
    FILLMODE_NONE,
    RESOLUTION_AUTO,
    Keyboard,
    Mouse,
    TouchDevice,
    type GraphicsDevice,
} from 'playcanvas';
import { CleanupScope } from './lifecycle';
import { qualityPixelRatioCap } from '../../../tools/voxel-tavern/town-blockout/town-quality';

/**
 * E01 bootstrap: single owner of the PlayCanvas Application and graphics device.
 * WebGPU is preferred; WebGL2 is the explicit compatibility fallback. The device
 * actually created is recorded and exposed for diagnostics — advertising WebGPU
 * support is never treated as a performance guarantee.
 *
 * Input devices are opt-in (PlayCanvas convention): desktop keyboard/mouse and
 * touch are constructed here, not left implicit. The engine adds no resize
 * listener, so this owner installs one and removes it on teardown.
 */
export type Backend = 'webgpu' | 'webgl2' | 'unknown';

export interface BootstrapOptions {
    canvas: HTMLCanvasElement;
    /** Force a backend for deterministic testing. Defaults to WebGPU -> WebGL2. */
    preferred?: 'auto' | 'webgpu' | 'webgl2';
    /** Elements that should receive pointer lock / input (defaults to canvas). */
    inputTarget?: HTMLElement;
}

export interface EngineHost {
    app: Application;
    device: GraphicsDevice;
    backend: Backend;
    /** Backend actually requested and the ordered fallback chain attempted. */
    diagnostics: DeviceDiagnostics;
    /** Register a resource disposer owned by this application. Disposers run LIFO before app.destroy(). */
    deferCleanup(cleanup: () => void): () => void;
    destroy(): void;
}

export interface DeviceDiagnostics {
    attempted: string[];
    created: string;
    webgpuAvailable: boolean;
    webgl2Available: boolean;
    maxPixelRatio: number;
}

function backendOf(device: GraphicsDevice): Backend {
    const name = (device as { deviceType?: string }).deviceType ?? '';
    if (name.includes('webgpu')) return 'webgpu';
    if (name.includes('webgl2')) return 'webgl2';
    return 'unknown';
}

type AdapterInfo = {isFallbackAdapter?:boolean; architecture?:string; description?:string; vendor?:string};
type StartupGpu = {requestAdapter(options:{powerPreference:'high-performance'}):Promise<{info?:AdapterInfo}|null>};

/** Choose before binding the main canvas. Software WebGPU may expose a
 * usable adapter yet fail ordinary external image copies for GLB textures. */
export async function preferCompatibleWebGlAtStartup(gpu:StartupGpu|undefined,timeoutMs=180):Promise<boolean>{
    if(!gpu)return true;
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
        const result=await Promise.race([gpu.requestAdapter({powerPreference:'high-performance'}),
            new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),timeoutMs);})]);
        // A probe that did not settle cannot certify a usable adapter.
        // Avoid immediately repeating the same potentially stalled request.
        if(result==null)return true;
        const info=result?.info;
        return info?.isFallbackAdapter===true||/swiftshader|llvmpipe|lavapipe|software raster|microsoft basic render/i.test(
            [info?.architecture,info?.description,info?.vendor].join(' '));
    }catch{
        // Unknown/denied probes leave the normal device creation chain intact.
        return false;
    }finally{if(timer!==undefined)clearTimeout(timer);}
}

/**
 * Create the graphics device with an explicit, ordered fallback.
 * createGraphicsDevice rejects with AggregateError when all candidates fail,
 * so we try WebGPU then WebGL2 separately to keep diagnostics truthful.
 */
/** Bound device creation even when a browser/driver never settles its
 * promise. A timed-out canvas is not reused by a second backend; a late
 * device is destroyed and the page offers a clean compatibility reload. */
export class GraphicsStartupTimeout extends Error {
    constructor(backend:string){super('图形设备初始化超时：'+backend+'；请使用兼容渲染模式重新进入。');}
}
export async function boundedGraphicsStartup<T extends {destroy():void}>(pending:Promise<T>,backend:string,timeoutMs=12000):Promise<T>{
    let expired=false,timer:ReturnType<typeof setTimeout>|undefined;
    const result=pending.then(device=>{if(expired){device.destroy();throw new GraphicsStartupTimeout(backend);}return device;});
    try{return await Promise.race([result,new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(new GraphicsStartupTimeout(backend));},timeoutMs);})]);}
    finally{if(timer!==undefined)clearTimeout(timer);}
}
export async function createDevice(canvas: HTMLCanvasElement, preferred: 'auto' | 'webgpu' | 'webgl2'): Promise<{ device: GraphicsDevice; diagnostics: DeviceDiagnostics }> {
    const attempted: string[] = [];
    const errors: unknown[] = [];
    const compatible=preferred==='auto'&&await preferCompatibleWebGlAtStartup(
        (globalThis.navigator as Navigator&{gpu?:StartupGpu}|undefined)?.gpu);
    const chains: string[][] = preferred === 'webgpu'
        ? [[DEVICETYPE_WEBGPU]]
        : preferred === 'webgl2'
            ? [[DEVICETYPE_WEBGL2]]
            : compatible ? [[DEVICETYPE_WEBGL2]] : [[DEVICETYPE_WEBGPU], [DEVICETYPE_WEBGL2]];

    for (const chain of chains) {
        attempted.push(chain.join('+'));
        try {
            const device = await boundedGraphicsStartup(createGraphicsDevice(canvas, {
                deviceTypes: chain,
                antialias: true,
                alpha: false,
                powerPreference: 'high-performance',
            }),chain.join('+'));
            const backend = backendOf(device);
            return {
                device,
                diagnostics: {
                    attempted,
                    created: backend,
                    webgpuAvailable: backend === 'webgpu',
                    webgl2Available: backend === 'webgl2',
                    maxPixelRatio: device.maxPixelRatio,
                },
            };
        } catch (err) {
            if(err instanceof GraphicsStartupTimeout)throw err;
            errors.push(err);
        }
    }
    throw new Error(`No supported graphics device. Attempted: ${attempted.join(', ')}. Last error: ${String(errors[errors.length - 1])}`);
}

export async function bootstrap(options: BootstrapOptions): Promise<EngineHost> {
    const { canvas, preferred = 'auto', inputTarget = canvas } = options;

    const { device, diagnostics } = await createDevice(canvas, preferred);

    // Application owns root hierarchy, asset registry, update loop and teardown.
    // Input is opt-in; fill/resolution are set via the dedicated setters below,
    // not constructor options (verified against playcanvas@2.24.3 declarations).
    const app = new Application(canvas, {
        graphicsDevice: device,
        keyboard: new Keyboard(window),
        mouse: new Mouse(inputTarget),
        touch: new TouchDevice(inputTarget),
    });

    // Inherit the original town's resolution policy, including its saved tier.
    // The old fixed CSS-pixel cap blurred high-DPI screens before adaptation.
    device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, qualityPixelRatioCap());
    diagnostics.maxPixelRatio = device.maxPixelRatio;

    const onResize = () => app.resizeCanvas();
    window.addEventListener('resize', onResize);
    app.setCanvasFillMode(FILLMODE_NONE);
    app.setCanvasResolution(RESOLUTION_AUTO);
    app.resizeCanvas();

    // devtools defaults true; keep for diagnostics, disable only in prod builds.
    let destroyed = false;
    const cleanups = new CleanupScope();
    const deferCleanup = (cleanup: () => void) => cleanups.add(cleanup);
    const destroy = () => {
        if (destroyed) return;
        destroyed = true;
        window.removeEventListener('resize', onResize);
        const errors = cleanups.dispose();
        try { app.destroy(); } catch (error) { errors.push(error); }
        if (errors.length) console.error('EngineHost teardown had cleanup errors', errors);
    };

    return { app, device, backend: backendOf(device), diagnostics, deferCleanup, destroy };
}
