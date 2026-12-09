/**
 * Q2 Dawn pipeline-cost probe.
 *
 * Question this answers: PlayCanvas 2.24.3 never calls `createRenderPipelineAsync`, and a
 * loading step that creates a pipeline was measured to cost 82-145 ms of drained GPU time. Is
 * that cost paid at *creation* or at *first use in a submit*? If creation is cheap and first use
 * is expensive, then pre-creating pipelines asynchronously cannot help and the only fix is
 * engine-side. If an awaited async create moves the cost off the submit, an adapter is viable.
 *
 * Each path runs on its own fresh device so no pipeline cache is shared.
 */

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#probe-canvas')!;
canvas.width = 256;
canvas.height = 256;

/** Deliberately branchy so the compiled pipeline is not trivially cheap. */
function shaderSource(seed: number) {
  return /* wgsl */`
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) n: vec3f };
@group(0) @binding(0) var<uniform> mvp: mat4x4f;
@vertex
fn vs(@builtin(vertex_index) i: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var out: VOut;
  out.pos = mvp * vec4f(p[i], 0.0, 1.0);
  out.uv = p[i] * 0.5 + 0.5;
  out.n = normalize(vec3f(p[i], 1.0));
  return out;
}
@fragment
fn fs(in: VOut) -> @location(0) vec4f {
  var acc = vec3f(0.0);
  var w = vec3f(in.uv, ${seed}.0);
  for (var i: i32 = 0; i < 48; i = i + 1) {
    w = abs(fract(w * 1.7 + vec3f(f32(i) * 0.013)) - 0.5);
    let d = max(dot(w, in.n), 0.0001);
    acc = acc + w * (0.5 + 0.5 * sin(d * ${(seed + 3).toFixed(1)}));
    if (acc.x > 1.2) { acc = acc * 0.75; }
    if (acc.y < 0.05) { acc = acc + vec3f(0.02, 0.01, 0.03); }
  }
  return vec4f(fract(acc), 1.0);
}`;
}

async function runPath(mode: 'sync-then-use' | 'async-then-use' | 'async-warm-engine-sync', seed: number) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no WebGPU adapter');
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu') as GPUCanvasContext;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const module = device.createShaderModule({ code: shaderSource(seed) });
  const uniformBuffer = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(uniformBuffer, 0, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const layout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const desc: GPURenderPipelineDescriptor = {
    layout: pipelineLayout,
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
  };
  const bindGroup = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });

  // Optional pre-create. Measured separately so its own cost is visible.
  let precreateMs = 0;
  let precreateError: string | null = null;
  let pipeline: GPURenderPipeline;
  const createStart = performance.now();
  if (mode === 'async-then-use') {
    try {
      pipeline = await device.createRenderPipelineAsync(desc);
    } catch (error) {
      precreateError = String(error);
      pipeline = device.createRenderPipeline(desc);
    }
    precreateMs = performance.now() - createStart;
  } else if (mode === 'async-warm-engine-sync') {
    // The real adapter shape: we cannot make PlayCanvas use our pipeline object, so we warm
    // Dawn with the identical descriptor and let the engine create its own afterwards. This only
    // helps if Dawn caches compiled pipelines by descriptor across both entry points.
    try {
      await device.createRenderPipelineAsync(desc);
    } catch (error) {
      precreateError = String(error);
    }
    precreateMs = performance.now() - createStart;
    pipeline = device.createRenderPipeline(desc);
  } else {
    pipeline = device.createRenderPipeline(desc);
  }
  const createCallMs = performance.now() - createStart;

  // First use in a submit, then settle the GPU. This is the cost the loading frame pays.
  const useStart = performance.now();
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, bindGroup);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  const firstUseMs = performance.now() - useStart;

  // A second identical frame shows what a warm pipeline costs, as a reference.
  const warmStart = performance.now();
  const encoder2 = device.createCommandEncoder();
  const pass2 = encoder2.beginRenderPass({
    colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }],
  });
  pass2.setPipeline(pipeline);
  pass2.setBindGroup(0, bindGroup);
  pass2.draw(3);
  pass2.end();
  device.queue.submit([encoder2.finish()]);
  await device.queue.onSubmittedWorkDone();
  const warmUseMs = performance.now() - warmStart;

  const info = (adapter as unknown as { info?: { vendor?: string; architecture?: string; description?: string } }).info ?? null;
  device.destroy();
  return { mode, seed, createCallMs, precreateMs, precreateError, firstUseMs, warmUseMs, adapter: info };
}

async function main() {
  const rounds = Number(params.get('rounds') ?? 3);
  const rows = [];
  for (let round = 0; round < rounds; round++) {
    // Alternate order so neither path benefits from OS/driver warm-up ordering.
    const order = round % 3 === 0
      ? ['sync-then-use', 'async-then-use', 'async-warm-engine-sync'] as const
      : round % 3 === 1
      ? ['async-then-use', 'async-warm-engine-sync', 'sync-then-use'] as const
      : ['async-warm-engine-sync', 'sync-then-use', 'async-then-use'] as const;
    for (const mode of order) rows.push(await runPath(mode, 1 + round));
  }
  const pick = (mode: string) => rows.filter(r => r.mode === mode);
  const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  return {
    scope: 'synthetic WGSL pipeline, fresh device per path; not a PlayCanvas scene',
    asyncAvailable: typeof (GPUDevice.prototype as unknown as { createRenderPipelineAsync?: unknown }).createRenderPipelineAsync === 'function',
    rows,
    summary: {
      sync: { firstUseMedianMs: median(pick('sync-then-use').map(r => r.firstUseMs)), createCallMedianMs: median(pick('sync-then-use').map(r => r.createCallMs)) },
      async: { firstUseMedianMs: median(pick('async-then-use').map(r => r.firstUseMs)), precreateMedianMs: median(pick('async-then-use').map(r => r.precreateMs)) },
      asyncWarmEngineSync: { firstUseMedianMs: median(pick('async-warm-engine-sync').map(r => r.firstUseMs)), precreateMedianMs: median(pick('async-warm-engine-sync').map(r => r.precreateMs)) },
      warmUseMedianMs: median(rows.map(r => r.warmUseMs)),
    },
  };
}

const output = window as unknown as { __Q2_PIPELINE_PROBE__: unknown };
main().then(result => { output.__Q2_PIPELINE_PROBE__ = { ok: true, result }; },
  error => { output.__Q2_PIPELINE_PROBE__ = { ok: false, error: String(error), stack: error?.stack }; });
