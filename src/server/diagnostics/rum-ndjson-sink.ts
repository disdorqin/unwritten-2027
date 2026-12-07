import { appendFile, mkdir, rename, stat, unlink } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname } from 'node:path';

/** Stable server-side boundary matching the client Q2 envelope receiver. Keep
 * this structural so the NodeNext server build does not import browser modules. */
export interface TelemetryRequest {
  bodyText: string;
  contentType?: string;
  contentLength?: number;
  origin?: string;
  fetchMetadata?: string;
  nowMs: number;
  clientIp?: string;
}
export interface TelemetryResponse { status: number; body: string }
export interface TelemetryReceiver {
  handle(request: TelemetryRequest): TelemetryResponse;
  aggregate(): readonly string[];
  stats(): { accepted: number; rejected: number; duplicates: number; rateLimited: number; dropped: number; dedupSize: number; aggregateLines: number };
  reset(): void;
}

export interface RollingNdjsonOptions {
  /** Explicit caller-owned location. No default path or production activation. */
  filePath: string;
  maxQueuedLines?: number;
  maxFileBytes?: number;
  maxFiles?: number;
}

export interface RollingNdjsonStats {
  queued: number;
  written: number;
  dropped: number;
  writeErrors: number;
  closed: boolean;
}

export interface RollingNdjsonSink {
  handle(request: TelemetryRequest): TelemetryResponse;
  flush(): Promise<void>;
  close(): Promise<void>;
  stats(): RollingNdjsonStats;
}

export interface RumHttpRoute {
  matches(request: IncomingMessage): boolean;
  handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
}

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';

/**
 * Add an asynchronous, bounded disk sink to the existing allowlist/rate-limit
 * receiver. Only its sanitized aggregate line is persisted; request bodies,
 * IPs, cookies, positions and IDs never reach disk. The factory has no side
 * effects until the caller explicitly constructs it with an output path.
 */
export function createRollingNdjsonSink(receiver: TelemetryReceiver, options: RollingNdjsonOptions): RollingNdjsonSink {
  if (!options.filePath.trim()) throw new RangeError('filePath is required');
  const maxQueuedLines = options.maxQueuedLines ?? 512;
  const maxFileBytes = options.maxFileBytes ?? 4 * 1024 * 1024;
  const maxFiles = options.maxFiles ?? 4;
  if (!Number.isSafeInteger(maxQueuedLines) || maxQueuedLines < 1) throw new RangeError('maxQueuedLines');
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes < 256) throw new RangeError('maxFileBytes');
  if (!Number.isSafeInteger(maxFiles) || maxFiles < 1 || maxFiles > 32) throw new RangeError('maxFiles');

  const queue: string[] = [];
  let writing: Promise<void> | undefined;
  let closed = false;
  let written = 0;
  let dropped = 0;
  let writeErrors = 0;

  const fileAt = (index: number): string => index === 0 ? options.filePath : `${options.filePath}.${index}`;
  const exists = async (path: string): Promise<boolean> => {
    try { await stat(path); return true; } catch (error) { if (missing(error)) return false; throw error; }
  };
  const rotate = async (): Promise<void> => {
    for (let index = maxFiles - 1; index >= 1; index--) {
      const source = fileAt(index - 1);
      const target = fileAt(index);
      if (!(await exists(source))) continue;
      try { await unlink(target); } catch (error) { if (!missing(error)) throw error; }
      await rename(source, target);
    }
  };
  const appendLine = async (line: string): Promise<void> => {
    const bytes = Buffer.byteLength(line, 'utf8') + 1;
    await mkdir(dirname(options.filePath), { recursive: true });
    let currentBytes = 0;
    try { currentBytes = (await stat(options.filePath)).size; } catch (error) { if (!missing(error)) throw error; }
    if (currentBytes > 0 && currentBytes + bytes > maxFileBytes) await rotate();
    await appendFile(options.filePath, `${line}\n`, { encoding: 'utf8', flag: 'a' });
  };
  const drain = async (): Promise<void> => {
    while (queue.length > 0) {
      const line = queue.shift()!;
      try { await appendLine(line); written++; } catch { writeErrors++; dropped++; }
    }
  };
  const scheduleDrain = (): Promise<void> => {
    if (!writing) {
      writing = drain().finally(() => { writing = undefined; });
    }
    return writing;
  };

  return {
    handle(request): TelemetryResponse {
      if (closed) return { status: 503, body: 'closed' };
      const response = receiver.handle(request);
      if (response.status !== 204 || response.body !== 'accepted') return response;
      const line = receiver.aggregate().at(-1);
      if (!line) { dropped++; return response; }
      if (queue.length >= maxQueuedLines) { dropped++; return response; }
      queue.push(line);
      void scheduleDrain();
      return response;
    },
    async flush(): Promise<void> {
      while (writing || queue.length > 0) await scheduleDrain();
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await this.flush();
    },
    stats(): RollingNdjsonStats { return { queued: queue.length, written, dropped, writeErrors, closed }; },
  };
}

/** Create a composable, same-origin HTTP route. It is deliberately not
 * registered by any production server; callers must explicitly mount it. */
export function createRumHttpRoute(sink: RollingNdjsonSink, options: { path?: string; maxBodyBytes?: number } = {}): RumHttpRoute {
  const path = options.path ?? '/__uw4/rum';
  const maxBodyBytes = options.maxBodyBytes ?? 16_384;
  if (!path.startsWith('/') || path.startsWith('//')) throw new RangeError('route path must be absolute-path relative');
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 1_048_576) throw new RangeError('maxBodyBytes');
  return {
    matches(request): boolean {
      try { return new URL(request.url ?? '/', 'http://localhost').pathname === path; } catch { return false; }
    },
    async handle(request, response): Promise<void> {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST', 'cache-control': 'no-store' }).end();
        return;
      }
      const lengthHeader = request.headers['content-length'];
      const contentLength = typeof lengthHeader === 'string' ? Number(lengthHeader) : undefined;
      if (contentLength !== undefined && (!Number.isSafeInteger(contentLength) || contentLength > maxBodyBytes)) {
        request.resume();
        response.writeHead(413, { 'cache-control': 'no-store' }).end();
        return;
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > maxBodyBytes) {
          chunks.length = 0;
          request.resume();
          response.writeHead(413, { 'cache-control': 'no-store' }).end();
          return;
        }
        chunks.push(buffer);
      }
      const origin = request.headers.origin;
      const fetchMetadata = request.headers['sec-fetch-site'];
      const result = sink.handle({
        bodyText: Buffer.concat(chunks).toString('utf8'),
        contentType: request.headers['content-type'],
        contentLength: bytes,
        ...(typeof origin === 'string' ? { origin } : {}),
        ...(typeof fetchMetadata === 'string' ? { fetchMetadata } : {}),
        nowMs: Date.now(),
      });
      response.writeHead(result.status, { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' });
      response.end(result.status === 204 ? undefined : result.body);
    },
  };
}
