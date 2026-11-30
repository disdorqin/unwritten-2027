import type { GoalADomainManifest } from '../core/goal-a-domains';

export type GoalAInteractionId =
  | 'red-landing-survey'
  | 'red-quarry-power'
  | 'silent-relay-calibration'
  | 'silent-observatory-chart';

export interface GoalAInteractionSpec {
  readonly id: GoalAInteractionId;
  readonly domainId: GoalADomainManifest['id'];
  readonly label: string;
  readonly prompt: string;
  readonly completedText: string;
  /** Maximum first-person E-interaction distance, in metres. */
  readonly range: number;
  /** Owning POI group and model-local E/Y/Z point, used by the local candidate preview only. */
  readonly focusObject: string;
  readonly localFocus: readonly [number, number, number];
}

export interface GoalAInteractionState {
  readonly domainId: GoalADomainManifest['id'];
  readonly completed: boolean;
}

export type GoalAInteractionResult =
  | { readonly status: 'completed'; readonly state: GoalAInteractionState; readonly message: string }
  | { readonly status: 'already-complete'; readonly state: GoalAInteractionState; readonly message: string }
  | { readonly status: 'out-of-range'; readonly state: GoalAInteractionState; readonly message: string }
  | { readonly status: 'wrong-domain'; readonly state: GoalAInteractionState; readonly message: string }
  | { readonly status: 'unknown-target'; readonly state: GoalAInteractionState; readonly message: string };

const SPECS: readonly GoalAInteractionSpec[] = Object.freeze([
  Object.freeze({
    id: 'red-landing-survey', domainId: 'alien-red-landing', label: '勘测路线',
    prompt: '读取地形与返程门基准', completedText: '勘测完成：地形点与回门基准已登记。',
    range: 4.5, focusObject: 'landing-station', localFocus: [-7.8, 2.57, 2.2] as const,
  }),
  Object.freeze({
    id: 'red-quarry-power', domainId: 'alien-red-quarry', label: '动力站修复',
    prompt: '合上电力母线并启动机组', completedText: '维修完成：动力站机组已启动。',
    range: 4.5, focusObject: 'quarry-power-station', localFocus: [7.8, 2.2, -5.5] as const,
  }),
  Object.freeze({
    id: 'silent-relay-calibration', domainId: 'alien-signal-relay', label: '中继校准',
    prompt: '对齐中继天线并锁定信号', completedText: '校准完成：中继状态灯已稳定。',
    range: 4.5, focusObject: 'goal-a:silent-signal:relay-station', localFocus: [2.3, 1.34, -2.94] as const,
  }),
  Object.freeze({
    id: 'silent-observatory-chart', domainId: 'alien-signal-observatory', label: '星图记录',
    prompt: '记录主阵方向与观星坪基准', completedText: '记录完成：阵列与观星坪基准已对照。',
    range: 4.5, focusObject: 'goal-a:silent-signal:observation-center',
    // Aim at the raised, visible CA03 bearing on the existing chart, not the
    // chart center behind the tall table lip from the south approach.
    localFocus: [1.6617, 2.12, 1.6617] as const,
  }),
]);

export function goalAInteractionFor(domainId: GoalADomainManifest['id']): GoalAInteractionSpec {
  const spec = SPECS.find((candidate) => candidate.domainId === domainId);
  if (!spec) throw new RangeError(`no Goal-A field interaction registered for ${domainId}`);
  return spec;
}

export function createGoalAInteractionState(domainId: GoalADomainManifest['id']): GoalAInteractionState {
  goalAInteractionFor(domainId);
  return Object.freeze({ domainId, completed: false });
}

/** Pure, repeat-safe candidate interaction state transition. It owns no production progress. */
export function performGoalAInteraction(
  state: GoalAInteractionState,
  targetId: GoalAInteractionId,
  distance: number,
): GoalAInteractionResult {
  const spec = SPECS.find(({ id }) => id === targetId);
  if (!spec) return { status: 'unknown-target', state, message: '未找到可操作设备。' };
  if (state.domainId !== spec.domainId)
    return { status: 'wrong-domain', state, message: '设备不属于当前落区。' };
  if (state.completed)
    return { status: 'already-complete', state, message: spec.completedText };
  if (!Number.isFinite(distance) || distance < 0 || distance > spec.range)
    return { status: 'out-of-range', state, message: '靠近设备后再操作。' };
  const next = Object.freeze({ domainId: state.domainId, completed: true });
  return { status: 'completed', state: next, message: spec.completedText };
}
