/**
 * Q2-02: staged shader warmup orchestration (no renderer dependency).
 *
 * This module NEVER calls `material.update()` and declares success. Real
 * compile/link/submit is performed by the injected `ShaderCompilePort`, which
 * the AB host must implement with the pinned PlayCanvas 2.24 API:
 *  - WebGL2: `gl.getExtension('KHR_parallel_shader_compile')` + non-blocking
 *    `COMPLETION_STATUS_KHR` poll, then the REAL `gl.LINK_STATUS`;
 *  - WebGPU: real pipeline creation + a real submit, no assumed async API.
 *
 * A variant counts as warm only when the port reports first-hand evidence.
 * A claim without link/submit evidence is `unverifiable`, never `ready`.
 * Work is chunked by a budget port so no active frame warms the whole scene.
 */

import { REQUIRED_SHADER_VERSION } from './shader-variants';
import type { ShaderLanguage, VariantInventory, VariantSignature } from './shader-variants';

export type WarmupBackend = 'webgl2' | 'webgpu' | 'unknown';
export type EvidenceSource = 'webgl2-link-status' | 'webgpu-pipeline-submit' | 'claim-only' | null;
export type AttemptStatus = 'pending' | 'complete' | 'failed';

export interface ShaderCompileEvidence {
  /** First-hand GL LINK_STATUS / WebGPU pipeline result. null = not measured. */
  linkStatus: boolean | null;
  /** WebGPU only: a real submit after pipeline creation. */
  submitted: boolean;
  source: EvidenceSource;
  error: string | null;
}

export interface CompileAttempt {
  id: string;
  variantKey: string;
  language: ShaderLanguage;
}

export interface ShaderCompilePort {
  backend(): WarmupBackend;
  /** True only when KHR_parallel_shader_compile was feature-detected on this device. */
  parallelCompileAvailable(): boolean;
  /** Begin a REAL compile/link for the given variant; returns an opaque handle. */
  beginCompile(variant: VariantSignature, language: ShaderLanguage): CompileAttempt;
  /** Non-blocking poll. Must not spin/sleep; returns current status. */
  poll(attempt: CompileAttempt): AttemptStatus;
  /** First-hand evidence for a finished attempt. */
  evidence(attempt: CompileAttempt): ShaderCompileEvidence;
  /** Abort an in-flight attempt on cancel. */
  cancel(attempt: CompileAttempt): void;
  release?(attempt: CompileAttempt): void;
}

export interface WarmupPlanOptions {
  /** Maximum attempts dispatched per budgeted step; must be a positive integer. */
  maxAttemptsPerStep?: number;
}

export interface WarmupPlan {
  backend: WarmupBackend;
  parallelCompileAvailable: boolean;
  /** current working set dispatched before predicted. */
  stages: readonly { workingSet: 'current' | 'predicted'; variants: readonly VariantSignature[] }[];
  /** Variants that cannot be warmed (no GLSL/WGSL source for a custom chunk). */
  skipped: readonly { variant: VariantSignature; reason: string }[];
  maxAttemptsPerStep: number;
  totalVariants: number;
}

export interface WarmupAttemptRecord {
  attempt: CompileAttempt;
  status: AttemptStatus;
  evidence: ShaderCompileEvidence | null;
  /** 'ready' only with first-hand link/submit evidence; 'unverifiable' otherwise. */
  verdict: 'ready' | 'unverifiable' | 'failed';
}

export interface WarmupSession {
  phase: 'idle' | 'warming' | 'done' | 'cancelled';
  records: readonly WarmupAttemptRecord[];
  /** True only when every planned variant has first-hand ready evidence. */
  realReady: boolean;
  /** Kept false until realReady; prevents visual-ready being mistaken for real. */
  visualReadyClaimed: boolean;
  cancelRequested: boolean;
}

function evidenceVerdict(evidence: ShaderCompileEvidence, backend: WarmupBackend): WarmupAttemptRecord['verdict'] {
  if (!evidence || evidence.error) return 'failed';
  if (evidence.linkStatus !== true) return 'unverifiable';
  if (backend === 'webgpu' && evidence.submitted !== true) return 'unverifiable';
  if (evidence.source !== 'webgl2-link-status' && evidence.source !== 'webgpu-pipeline-submit') return 'unverifiable';
  if (backend === 'webgl2' && evidence.source !== 'webgl2-link-status') return 'unverifiable';
  if (backend === 'webgpu' && evidence.source !== 'webgpu-pipeline-submit') return 'unverifiable';
  return 'ready';
}

export function planWarmup(inventory: VariantInventory, port: ShaderCompilePort, options: WarmupPlanOptions = {}): WarmupPlan {
  const maxAttemptsPerStep = options.maxAttemptsPerStep ?? 1;
  if (!Number.isInteger(maxAttemptsPerStep) || maxAttemptsPerStep < 1) {
    throw new Error('maxAttemptsPerStep must be a positive integer');
  }
  const backend = port.backend();
  const parallelCompileAvailable = backend === 'webgl2' && port.parallelCompileAvailable();

  const skipped: { variant: VariantSignature; reason: string }[] = [];
  const current: VariantSignature[] = [];
  const predicted: VariantSignature[] = [];
  for (const variant of inventory.variants) {
    const language: ShaderLanguage | null = backend === 'webgpu' ? 'wgsl' : backend === 'webgl2' ? 'glsl' : null;
    if (language === null) {
      skipped.push({ variant, reason: 'backend identity unknown; cannot verify a real compile' });
      continue;
    }
    if (variant.customChunks && !variant.languages.includes(language)) {
      skipped.push({ variant, reason: `custom chunk declares no ${language.toUpperCase()} source (WebGL2/WebGPU both required)` });
      continue;
    }
    if (variant.customChunks && variant.shaderChunksVersion !== REQUIRED_SHADER_VERSION) {
      skipped.push({ variant, reason: 'custom chunk API version mismatch' });
      continue;
    }
    if (variant.workingSet === 'predicted') predicted.push(variant);
    else current.push(variant);
  }

  const stages = [
    { workingSet: 'current' as const, variants: current },
    { workingSet: 'predicted' as const, variants: predicted },
  ].filter((stage) => stage.variants.length > 0);
  const totalVariants = current.length + predicted.length;
  return { backend, parallelCompileAvailable, stages, skipped, maxAttemptsPerStep, totalVariants };
}

export function createWarmupSession(plan: WarmupPlan): WarmupSession {
  return { phase: plan.totalVariants === 0 ? 'done' : 'idle', records: [], realReady: false, visualReadyClaimed: false, cancelRequested: false };
}

export function requestWarmupCancel(session: WarmupSession, port: ShaderCompilePort): WarmupSession {
  if (session.phase === 'done' || session.phase === 'cancelled') return session;
  for (const record of session.records) {
    if (record.status === 'pending') port.cancel(record.attempt);
  }
  const records = session.records.map((record) => record.status === 'pending'
    ? { ...record, status: 'failed' as const, verdict: 'failed' as const, evidence: { linkStatus: null, submitted: false, source: null, error: 'cancelled' } }
    : record);
  return { ...session, records, cancelRequested: true, phase: 'cancelled', realReady: false, visualReadyClaimed: false };
}

/**
 * Advance one budgeted step. `budget.remainingAttempts` comes from the AB host's
 * shared BudgetQueue; a non-positive budget dispatches nothing.
 */
export function stepWarmup(
  session: WarmupSession,
  plan: WarmupPlan,
  port: ShaderCompilePort,
  budget: { remainingAttempts: number },
): WarmupSession {
  if (session.phase === 'done' || session.phase === 'cancelled') return session;


  const language: ShaderLanguage = plan.backend === 'webgpu' ? 'wgsl' : 'glsl';
  const records = [...session.records];

  // 1) poll ALL already-dispatched attempts first. Polling is non-blocking and
  //    cheap; only real compile dispatch is budgeted below. Never busy-wait.
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (record.status !== 'pending') continue;
    const status = port.poll(record.attempt);
    if (status === 'pending') continue;
    const evidence = port.evidence(record.attempt);
    port.release?.(record.attempt);
    records[i] = {
      ...record,
      status,
      evidence,
      verdict: status === 'failed' ? 'failed' : evidence ? evidenceVerdict(evidence, plan.backend) : 'unverifiable',
    };
  }

  // 2) dispatch new work, flattened current-before-predicted, bounded by budget.
  let slots = Number.isFinite(budget.remainingAttempts) ? Math.min(Math.floor(budget.remainingAttempts), plan.maxAttemptsPerStep) : 0;
  const inFlight = records.reduce((count, record) => count + Number(record.status === 'pending'), 0);
  slots = Math.min(slots, plan.maxAttemptsPerStep - inFlight);
  const dispatched = new Set(records.map((record) => record.attempt.variantKey));
  for (const stage of plan.stages) {
    for (const variant of stage.variants) {
      if (slots <= 0) break;
      if (dispatched.has(variant.key)) continue;
      const attempt = port.beginCompile(variant, language);
      if (!attempt || typeof attempt.id !== 'string' || attempt.variantKey !== variant.key) {
        throw new Error('ShaderCompilePort.beginCompile returned an invalid attempt; empty warm is not allowed');
      }
      records.push({ attempt, status: 'pending', evidence: null, verdict: 'unverifiable' });
      dispatched.add(variant.key);
      slots -= 1;
    }
  }

  const allResolved = records.length === plan.totalVariants
    && records.every((record) => record.status !== 'pending');
  const realReady = allResolved && plan.skipped.length === 0 && records.length === plan.totalVariants && plan.totalVariants > 0
    && records.every((record) => record.verdict === 'ready');

  return {
    phase: allResolved ? 'done' : 'warming',
    records,
    realReady,
    visualReadyClaimed: false, // host sets this only after observing realReady === true
    cancelRequested: false,
  };
}

export function formatWarmupReport(plan: WarmupPlan, session: WarmupSession): string {
  const ready = session.records.filter((record) => record.verdict === 'ready').length;
  const unverifiable = session.records.filter((record) => record.verdict === 'unverifiable').length;
  const failed = session.records.filter((record) => record.verdict === 'failed').length;
  const lines = [
    'Q2-02 SHADER WARMUP PLAN (offline orchestration; NOT a real compile trace)',
    `backend=${plan.backend} parallelCompile=${plan.parallelCompileAvailable} maxAttemptsPerStep=${plan.maxAttemptsPerStep}`,
    `planned=${plan.totalVariants} dispatched=${session.records.length} ready=${ready} unverifiable=${unverifiable} failed=${failed}`,
    `phase=${session.phase} realReady=${session.realReady} visualReadyClaimed=${session.visualReadyClaimed}`,
  ];
  for (const stage of plan.stages) {
    lines.push(`stage ${stage.workingSet}: ${stage.variants.length} variants`);
  }
  for (const skip of plan.skipped) {
    lines.push(`skip ${skip.variant.key}: ${skip.reason}`);
  }
  for (const record of session.records) {
    const source = record.evidence?.source ?? 'none';
    lines.push(`variant ${record.attempt.variantKey} language=${record.attempt.language} status=${record.status} verdict=${record.verdict} evidence=${source}`);
  }
  lines.push('Real compile/link/submit evidence must come from the AB host port on the target device.');
  lines.push('No RTX4060 / mobile / WebGPU hardware gate has been run here; external pending.');
  return lines.join('\n');
}
