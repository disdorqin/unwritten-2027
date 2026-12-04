import { bootstrap, type EngineHost } from './bootstrap';

/**
 * ENGINE candidate host entry. This is NOT the production entry:
 * production remains tools/voxel-tavern/town-blockout.html -> town-entry.ts -> viewer.ts.
 * This page only proves the PlayCanvas device/lifecycle asset foundation works.
 */
const canvas = document.getElementById('app-canvas') as HTMLCanvasElement;
const diag = document.getElementById('diag') as HTMLDivElement;

function renderDiagnostics(host: EngineHost): void {
    const d = host.diagnostics;
    const backendClass = host.backend === 'unknown' ? 'err' : 'ok';
    diag.innerHTML =
        `<b>未写镇 4.0 ENGINE 候选宿主</b>  <span class="warn">NON-PRODUCTION</span>\n` +
        `PlayCanvas: 2.24.3 (locked)  |  schema: world-v4/1\n` +
        `backend: <span class="${backendClass}">${host.backend}</span>  created=${d.created}\n` +
        `attempted: ${d.attempted.join(' -> ')}\n` +
        `webgpu=${d.webgpuAvailable} webgl2=${d.webgl2Available}  maxPixelRatio=${d.maxPixelRatio}\n` +
        `canvas: ${canvas.width}x${canvas.height} (css ${canvas.clientWidth}x${canvas.clientHeight})\n` +
        `deviceType=${(host.device as { deviceType?: string }).deviceType ?? 'n/a'}`;
}

async function main(): Promise<void> {
    try {
        const host = await bootstrap({ canvas });
        renderDiagnostics(host);
        // Keep a handle for inspect-runtime skill / devtools diagnostics.
        (window as unknown as { __uw4Engine?: EngineHost }).__uw4Engine = host;
        host.app.start();
    } catch (err) {
        diag.innerHTML = `<b>ENGINE 候选宿主启动失败</b>\n<span class="err">${String(err)}</span>`;
        console.error(err);
    }
}

void main();
