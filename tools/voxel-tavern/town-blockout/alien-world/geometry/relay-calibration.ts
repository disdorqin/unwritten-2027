export type RelayCalibrationStatus = 'idle' | 'active' | 'success';
export interface RelayCalibrationState {
  readonly status: RelayCalibrationStatus;
  readonly selected: 0 | 1 | 2;
  readonly locked: readonly number[];
  readonly message: string;
}
export type RelayCalibrationAction = 'start' | 'left' | 'right' | 'lock' | 'reset' | 'cancel';
export type RelayCalibrationResult = Readonly<{ state: RelayCalibrationState; outcome: 'started' | 'adjusted' | 'locked' | 'retry' | 'success' | 'reset' | 'cancelled' | 'ignored' }>;

/** Local-only AX07 signal puzzle. It owns no transfer, progression, inventory, or network authority. */
export const RELAY_CALIBRATION_SEQUENCE = Object.freeze([2, 0, 1] as const);
export const RELAY_FREQUENCIES = Object.freeze(['低频', '中频', '高频'] as const);

export function createRelayCalibrationState(): RelayCalibrationState {
  return Object.freeze({ status: 'idle', selected: 1, locked: Object.freeze([]), message: '待机：找到中继控制台后按 E 开始。' });
}

export function stepRelayCalibration(state: RelayCalibrationState, action: RelayCalibrationAction): RelayCalibrationResult {
  if (action === 'reset') return Object.freeze({ state: createRelayCalibrationState(), outcome: 'reset' });
  if (action === 'cancel') return Object.freeze({
    state: Object.freeze({ ...createRelayCalibrationState(), message: '校准已取消，可重新开始。' }), outcome: 'cancelled',
  });
  if (action === 'start') {
    if (state.status !== 'idle') return Object.freeze({ state, outcome: 'ignored' });
    return Object.freeze({ state: Object.freeze({ status: 'active', selected: 1, locked: Object.freeze([]), message: '校准中：A/D 选择频段，E 锁定当前频段。' }), outcome: 'started' });
  }
  if (state.status !== 'active') return Object.freeze({ state, outcome: 'ignored' });
  if (action === 'left' || action === 'right') {
    const selected = ((state.selected + (action === 'left' ? 2 : 1)) % 3) as 0 | 1 | 2;
    return Object.freeze({ state: Object.freeze({ ...state, selected, message: `已选${RELAY_FREQUENCIES[selected]}，按 E 锁定。` }), outcome: 'adjusted' });
  }
  const expected = RELAY_CALIBRATION_SEQUENCE[state.locked.length];
  if (expected === undefined) return Object.freeze({ state, outcome: 'ignored' });
  if (state.selected !== expected) return Object.freeze({
    state: Object.freeze({ status: 'active', selected: 1, locked: Object.freeze([]), message: '相位不匹配：序列已清空，重新校准。' }), outcome: 'retry',
  });
  const locked = Object.freeze([...state.locked, state.selected]);
  if (locked.length === RELAY_CALIBRATION_SEQUENCE.length) return Object.freeze({
    state: Object.freeze({ status: 'success', selected: state.selected, locked, message: '校准完成：三段信号已稳定锁定。按 R 可重复练习。' }), outcome: 'success',
  });
  return Object.freeze({ state: Object.freeze({ ...state, locked, message: `频段锁定 ${locked.length}/3；继续校准。` }), outcome: 'locked' });
}
