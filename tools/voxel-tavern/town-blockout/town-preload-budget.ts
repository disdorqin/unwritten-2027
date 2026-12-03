const MiB = 1024 * 1024;
type Signals = Readonly<{
  mobile: boolean;
  deviceMemoryGiB?: number;
  quotaBytes?: number;
  usageBytes?: number;
  maxTextureSize?: number;
  saveData?: boolean;
}>;

/** Estimates, not native memory measurements. A missing device hint uses the
 * conservative mobile/desktop floor; no WebGL context or blocking query needed. */
export function townPreloadBudget(s: Signals) {
  const mem=Number.isFinite(s.deviceMemoryGiB)?s.deviceMemoryGiB!:undefined;
  const quota=Number.isFinite(s.quotaBytes)&&Number.isFinite(s.usageBytes)&&s.quotaBytes!>0&&s.usageBytes!>=0
    ? Math.max(0,s.quotaBytes!-s.usageBytes!) : undefined;
  const constrainedGPU=Number.isFinite(s.maxTextureSize)&&s.maxTextureSize!<4096;
  const low=s.mobile&&(mem===undefined||mem<6)||mem!==undefined&&mem<4||constrainedGPU;
  const diskCap=(s.saveData?0:s.mobile?192:640)*MiB;
  // Retain room under the origin limit for other data even if the estimate drifts.
  const disk=Math.floor(Math.min(diskCap,quota===undefined?(s.mobile?32:80)*MiB:quota*.25));
  return {diskBytes:disk,
    cpuTargetBytes:(s.mobile?(low?12:20):(low?24:48))*MiB,
    gpuTargetBytes:(s.mobile?(low?48:80):(low?96:240))*MiB,
    diskConcurrent:s.mobile?2:4,decodeConcurrent:s.mobile?1:2,gpuConcurrent:1,
    neighbors:s.mobile?1:2,activeWarmBudgetMs:s.mobile?(low?16000:26000):75000};
}

export function isTownPortable(userAgent: string, touchPoints = 0): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || touchPoints>1&&/Macintosh/i.test(userAgent);
}
