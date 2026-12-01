import type {BuildRequest, MeshBuilder, Resource} from '../core/contracts';

/**
 * Minimal duck type for a Worker. Browser `Worker` satisfies it; tests can pass
 * a plain object, and hosts may wrap `worker_threads.Worker` for Node runs.
 */
export type WorkerPort = {
  postMessage(message: unknown, transfer?: readonly Transferable[]): void;
  terminate?(): void;
  onmessage: ((event: {data: unknown}) => void) | null;
  onerror: ((event: {message?: string} & unknown) => void) | null;
};

export type WorkerBuilderOptions<Data> = {
  /** Creates one worker; called again after a crash until `maxCrashes`. */
  createWorker(): WorkerPort;
  /** Translates one build request into the worker's own message shape. */
  messageFor(request: BuildRequest): {message: unknown; transfer?: readonly Transferable[]};
  /** Turns the worker reply into the engine's CPU resource. */
  assemble(output: unknown, request: BuildRequest): Resource<Data> | Promise<Resource<Data>>;
  workerCount?: number;
  timeoutMs?: number;
  /** Crashes tolerated before the pool gives up and uses the fallback. */
  maxCrashes?: number;
  /** Main-thread implementation used after the workers die. */
  fallback?: MeshBuilder<Data>;
  onError?(error: Error, info: {stage: 'worker' | 'assemble' | 'timeout'; key: string}): void;
};

type Pending<Data> = {
  id: number;
  request: BuildRequest;
  settle: (resource: Resource<Data>) => void;
  fail: (error: Error) => void;
  worker: WorkerPort | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  cancelled: boolean;
};

function abortError(): Error {
  if (typeof DOMException === 'function') return new DOMException('build aborted', 'AbortError');
  const error = new Error('build aborted');
  error.name = 'AbortError';
  return error;
}

/**
 * Builds chunk geometry on workers, with transferables, a priority queue, hard
 * timeouts, cancellation and a main-thread fallback after repeated crashes.
 *
 * The worker script is host supplied (it owns geometry generation); this class
 * owns the protocol: one reply per request id, priority dispatch, cancellation
 * that never leaks a slot, and a crash path that rejects exactly the work that
 * was in flight.
 */
export class WorkerMeshBuilder<Data> implements MeshBuilder<Data> {
  private readonly workers: WorkerPort[] = [];
  private readonly queue: Pending<Data>[] = [];
  private readonly inFlight = new Map<WorkerPort, Pending<Data>>();
  private readonly busy = new Set<WorkerPort>();
  private nextId = 1;
  private crashes = 0;
  private dead = false;

  constructor(private readonly options: WorkerBuilderOptions<Data>) {}

  async build(request: BuildRequest): Promise<Resource<Data>> {
    if (request.signal.aborted) throw abortError();
    if (this.dead) {
      if (this.options.fallback) return this.options.fallback.build(request);
      throw new Error('worker pool is dead and no fallback is configured');
    }
    return new Promise<Resource<Data>>((settle, fail) => {
      const pending: Pending<Data> = {id: this.nextId++, request, settle, fail, worker: undefined, timer: undefined, cancelled: false};
      const onAbort = () => this.cancel(pending);
      request.signal.addEventListener('abort', onAbort, {once: true});
      this.queue.push(pending);
      this.queue.sort((left, right) => right.request.priority - left.request.priority);
      this.pump();
    });
  }

  get stats(): {workers: number; queued: number; inFlight: number; crashes: number; dead: boolean} {
    return {workers: this.workers.length, queued: this.queue.length, inFlight: this.inFlight.size, crashes: this.crashes, dead: this.dead};
  }

  dispose(): void {
    this.dead = true;
    for (const worker of this.workers) worker.terminate?.();
    this.workers.length = 0;
    for (const pending of [...this.queue, ...this.inFlight.values()]) {
      clearTimeout(pending.timer);
      pending.fail(abortError());
    }
    this.queue.length = 0;
    this.inFlight.clear();
  }

  private pump(): void {
    while (this.queue.length > 0) {
      const worker = this.idleWorker();
      if (!worker) {
        if (this.workers.length === 0) {
          const error = new Error('no worker could be created');
          this.dead = true;
          for (const pending of this.queue.splice(0)) pending.fail(error);
        }
        return;
      }
      this.dispatch(this.queue.shift()!, worker);
    }
  }

  private idleWorker(): WorkerPort | undefined {
    this.ensureWorkers();
    for (const worker of this.workers) if (!this.busy.has(worker)) return worker;
    return undefined;
  }

  private ensureWorkers(): void {
    const target = Math.max(1, this.options.workerCount ?? 1);
    while (this.workers.length < target) this.spawn();
  }

  private spawn(): void {
    if (this.workers.length >= 4) return;
    let worker: WorkerPort;
    try {
      worker = this.options.createWorker();
    } catch (error) {
      this.report(error, 'worker');
      this.crashes += 1;
      return;
    }
    worker.onmessage = (event) => this.onReply(worker, event.data);
    worker.onerror = (event) => this.onCrash(worker, new Error((event as {message?: string}).message ?? 'worker error'));
    this.workers.push(worker);
  }

  private dispatch(pending: Pending<Data>, worker: WorkerPort): void {
    pending.worker = worker;
    this.busy.add(worker);
    this.inFlight.set(worker, pending);
    const mapped = this.options.messageFor(pending.request);
    const message = {...(mapped.message as Record<string, unknown>), taskId: pending.id};
    const timeout = this.options.timeoutMs ?? 30000;
    if (timeout > 0) {
      pending.timer = setTimeout(() => {
        this.inFlight.delete(worker);
        this.busy.delete(worker);
        pending.fail(new Error(`worker build timed out after ${timeout}ms`));
        this.report(new Error('worker build timed out'), 'timeout');
        this.onCrash(worker, new Error('timeout'));
      }, timeout);
    }
    try {
      worker.postMessage(message, mapped.transfer ?? []);
    } catch (error) {
      this.report(error, 'worker');
      this.release(worker);
      pending.fail(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private onReply(worker: WorkerPort, data: unknown): void {
    const reply = data as {taskId?: number; ok?: boolean; output?: unknown; error?: string};
    const pending = this.inFlight.get(worker);
    if (!pending || reply.taskId !== pending.id) return;
    this.release(worker);
    // Free the worker before assembly: assembling is a cheap main-thread step
    // and must not leave the worker idle while the queue still has work.
    this.pump();
    if (pending.cancelled) return;
    if (reply.ok === false) {
      pending.fail(new Error(reply.error ?? 'worker build failed'));
      return;
    }
    Promise.resolve()
      .then(() => this.options.assemble(reply.output, pending.request))
      .then((resource) => pending.settle(resource))
      .catch((error) => {
        this.report(error, 'assemble');
        pending.fail(error instanceof Error ? error : new Error(String(error)));
      });
  }

  private onCrash(worker: WorkerPort, error: Error): void {
    const pending = this.inFlight.get(worker);
    this.inFlight.delete(worker);
    this.busy.delete(worker);
    const index = this.workers.indexOf(worker);
    if (index >= 0) this.workers.splice(index, 1);
    worker.terminate?.();
    this.crashes += 1;
    this.report(error, 'worker');
    if (pending) {
      clearTimeout(pending.timer);
      pending.fail(error);
    }
    if (this.crashes > (this.options.maxCrashes ?? 2)) {
      this.dead = true;
      for (const queued of [...this.queue]) queued.fail(error);
      this.queue.length = 0;
      return;
    }
    if (this.queue.length > 0) {
      this.ensureWorkers();
      this.pump();
    }
  }

  private release(worker: WorkerPort): void {
    const pending = this.inFlight.get(worker);
    if (pending) clearTimeout(pending.timer);
    this.inFlight.delete(worker);
    this.busy.delete(worker);
  }

  private cancel(pending: Pending<Data>): void {
    if (pending.cancelled) return;
    pending.cancelled = true;
    const queued = this.queue.indexOf(pending);
    if (queued >= 0) {
      this.queue.splice(queued, 1);
      pending.fail(abortError());
      return;
    }
    if (pending.worker) {
      const worker = pending.worker;
      this.release(worker);
      try {
        worker.postMessage({type: 'cancel', taskId: pending.id});
      } catch {
        // the worker may already be gone; releasing the slot is what matters.
      }
      pending.fail(abortError());
      this.pump();
    }
  }

  private report(error: unknown, stage: 'worker' | 'assemble' | 'timeout'): void {
    const value = error instanceof Error ? error : new Error(String(error));
    this.options.onError?.(value, {stage, key: 'worker'});
  }
}
