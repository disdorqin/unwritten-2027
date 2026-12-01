/**
 * Visual-only update budgeting.
 *
 * Every item here is cosmetic: particles, environmental effects, distant
 * animation. Authoritative movement, cable-car clocks, player physics and
 * network state must never be registered here (see contracts.ts).
 */
export type BudgetedTask = Readonly<{
  id: string;
  /** Desired period between runs, in milliseconds. */
  intervalMs: number;
  /** Higher runs first when the frame budget is tight. */
  priority?: number;
  /** Estimated cost charged against the budget; defaults to zero. */
  costMs?: number;
  run: (elapsedMs: number) => void;
}>;

export type TickReport = Readonly<{ran: number; skipped: number; overdue: number}>;

/** Token bucket for a per-frame time allowance, refilled from real frame time. */
export class TimeBudget {
  private tokens: number;

  constructor(private readonly capacityMs: number, private readonly refillPerSecond: number) {
    if (!(capacityMs >= 0) || !(refillPerSecond >= 0)) throw new RangeError('invalid time budget');
    this.tokens = capacityMs;
  }

  get available(): number {
    return this.tokens;
  }

  refill(frameMs: number): void {
    if (!(frameMs >= 0)) return;
    this.tokens = Math.min(this.capacityMs, this.tokens + (frameMs / 1000) * this.refillPerSecond);
  }

  spend(ms: number): boolean {
    if (!(ms >= 0)) return false;
    if (ms > this.tokens) return false;
    this.tokens -= ms;
    return true;
  }

  reset(): void {
    this.tokens = this.capacityMs;
  }
}

/**
 * Runs visual tasks at their own frequency, in priority order, and skips any
 * task the frame budget cannot afford. Skipped tasks stay due, so they run on a
 * later frame; nothing is fired many times to "catch up".
 */
export class BudgetedScheduler {
  private readonly tasks = new Map<string, {task: BudgetedTask; last: number}>();

  register(task: BudgetedTask, now: number): void {
    if (!task.id || this.tasks.has(task.id)) throw new Error('invalid visual task');
    if (!Number.isFinite(task.intervalMs) || task.intervalMs <= 0 || !Number.isFinite(now)) throw new Error('invalid visual task');
    if (task.costMs !== undefined && !(task.costMs >= 0)) throw new Error('invalid visual task');
    this.tasks.set(task.id, {task, last: now});
  }

  remove(id: string): boolean {
    return this.tasks.delete(id);
  }

  setInterval(id: string, intervalMs: number): void {
    const entry = this.tasks.get(id);
    if (!entry) return;
    if (!(intervalMs > 0) || !Number.isFinite(intervalMs)) throw new RangeError('intervalMs');
    entry.task = {...entry.task, intervalMs};
  }

  get size(): number {
    return this.tasks.size;
  }

  tick(now: number, budget?: TimeBudget): TickReport {
    if (!Number.isFinite(now)) throw new RangeError('tick time');
    const due: {id: string; entry: {task: BudgetedTask; last: number}; overdue: number}[] = [];
    for (const [id, entry] of this.tasks) {
      const elapsed = now - entry.last;
      if (elapsed < entry.task.intervalMs) continue;
      due.push({id, entry, overdue: elapsed - entry.task.intervalMs});
    }
    due.sort((left, right) => {
      const priority = (right.entry.task.priority ?? 0) - (left.entry.task.priority ?? 0);
      if (priority !== 0) return priority;
      if (right.overdue !== left.overdue) return right.overdue - left.overdue;
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
    let ran = 0;
    let skipped = 0;
    let overdue = 0;
    for (const item of due) {
      const cost = item.entry.task.costMs ?? 0;
      if (budget && !budget.spend(cost)) {
        skipped += 1;
        continue;
      }
      const elapsed = now - item.entry.last;
      item.entry.last = now;
      item.entry.task.run(elapsed);
      ran += 1;
      if (item.overdue > item.entry.task.intervalMs) overdue += 1;
    }
    return {ran, skipped, overdue};
  }
}

/**
 * Distance frequency for distant animation: near things every frame, middle
 * things a few frames apart, far things a handful of Hz. These are defaults a
 * host can override; they only change how often a *visual* task runs.
 */
export type FrequencyPolicy = Readonly<{
  nearMeters?: number;
  middleMeters?: number;
  nearIntervalMs?: number;
  middleIntervalMs?: number;
  farIntervalMs?: number;
}>;

const DEFAULT_FREQUENCY: Required<FrequencyPolicy> = Object.freeze({nearMeters: 64, middleMeters: 256, nearIntervalMs: 16, middleIntervalMs: 50, farIntervalMs: 200});

export function distanceInterval(distanceMeters: number, policy: FrequencyPolicy = {}): number {
  if (!Number.isFinite(distanceMeters)) return Number.POSITIVE_INFINITY;
  const resolved: Required<FrequencyPolicy> = {...DEFAULT_FREQUENCY, ...policy};
  if (distanceMeters <= resolved.nearMeters) return resolved.nearIntervalMs;
  if (distanceMeters <= resolved.middleMeters) return resolved.middleIntervalMs;
  return resolved.farIntervalMs;
}
