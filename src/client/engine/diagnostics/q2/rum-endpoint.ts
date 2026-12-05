import { validateEnvelope, type TelemetryEnvelope } from './rum-payload';

export interface TelemetryRequest {
  bodyText: string;
  contentType?: string;
  contentLength?: number;
  origin?: string;
  fetchMetadata?: string;
  nowMs: number;
  clientIp?: string;
}

export interface TelemetryResponse {
  status: number;
  body: string;
}

export interface ReceiverOptions {
  maxBodyBytes?: number;
  allowedOrigins?: readonly string[];
  nonceRatePerMinute?: number;
  globalRatePerMinute?: number;
  incidentsPerMinute?: number;
  dedupTtlMs?: number;
  maxDedupEntries?: number;
  maxAggregateLines?: number;
}

export interface ReceiverStats {
  accepted: number;
  rejected: number;
  duplicates: number;
  rateLimited: number;
  dropped: number;
  dedupSize: number;
  aggregateLines: number;
}

export interface TelemetryReceiver {
  handle(request: TelemetryRequest): TelemetryResponse;
  aggregate(): readonly string[];
  stats(): ReceiverStats;
  reset(): void;
}

interface RateBucket { startMs: number; count: number }

const response = (status: number, body: string): TelemetryResponse => ({ status, body });

export function validateTelemetryBody(bodyText: string, maxBodyBytes = 16_384): { ok: boolean; error?: string; envelope?: TelemetryEnvelope } {
  if (Buffer.byteLength(bodyText, 'utf8') > maxBodyBytes) return { ok: false, error: 'body-too-large' };
  let parsed: unknown;
  try { parsed = JSON.parse(bodyText); } catch { return { ok: false, error: 'invalid-json' }; }
  const result = validateEnvelope(parsed);
  return result.ok ? { ok: true, envelope: result.envelope } : { ok: false, error: result.error };
}

export function createTelemetryReceiver(options: ReceiverOptions = {}): TelemetryReceiver {
  const maxBodyBytes = options.maxBodyBytes ?? 16_384;
  const allowedOrigins = options.allowedOrigins ?? [];
  const nonceRate = options.nonceRatePerMinute ?? 12;
  const globalRate = options.globalRatePerMinute ?? 600;
  const incidentRate = options.incidentsPerMinute ?? 3;
  const dedupTtlMs = options.dedupTtlMs ?? 120_000;
  const maxDedupEntries = options.maxDedupEntries ?? 4_096;
  const maxAggregateLines = options.maxAggregateLines ?? 10_000;

  const dedup = new Map<string, number>();
  const nonceBuckets = new Map<string, RateBucket>();
  const incidentBuckets = new Map<string, RateBucket>();
  let globalBucket: RateBucket = { startMs: 0, count: 0 };
  const aggregateLines: string[] = [];
  const stats: ReceiverStats = { accepted: 0, rejected: 0, duplicates: 0, rateLimited: 0, dropped: 0, dedupSize: 0, aggregateLines: 0 };

  const countWindow = (buckets: Map<string, RateBucket>, key: string, nowMs: number, limit: number): boolean => {
    const bucket = buckets.get(key) ?? { startMs: nowMs, count: 0 };
    if (nowMs - bucket.startMs >= 60_000) { bucket.startMs = nowMs; bucket.count = 0; }
    if (bucket.count >= limit) { buckets.set(key, bucket); return false; }
    bucket.count++;
    buckets.set(key, bucket);
    return true;
  };

  const pruneDedup = (nowMs: number): void => {
    for (const [key, timestamp] of dedup) {
      if (nowMs - timestamp >= dedupTtlMs) dedup.delete(key);
    }
    while (dedup.size > maxDedupEntries) {
      const oldest = dedup.keys().next().value;
      if (oldest === undefined) break;
      dedup.delete(oldest);
    }
    stats.dedupSize = dedup.size;
  };

  return {
    handle(request: TelemetryRequest): TelemetryResponse {
      try {
        if (!Number.isFinite(request.nowMs)) { stats.rejected++; return response(400, 'invalid-time'); }
        if (request.contentLength !== undefined && (!Number.isFinite(request.contentLength) || request.contentLength > maxBodyBytes)) {
          stats.rejected++;
          return response(413, 'body-too-large');
        }
        if (request.contentType && !request.contentType.toLowerCase().includes('application/json')) {
          stats.rejected++;
          return response(415, 'content-type');
        }
        if (allowedOrigins.length > 0 && (!request.origin || !allowedOrigins.includes(request.origin))) {
          stats.rejected++;
          return response(403, 'origin');
        }
        const validated = validateTelemetryBody(request.bodyText, maxBodyBytes);
        if (!validated.ok || !validated.envelope) {
          stats.rejected++;
          return response(400, validated.error ?? 'invalid-envelope');
        }
        const envelope = validated.envelope;
        pruneDedup(request.nowMs);
        const idempotencyKey = `${envelope.sessionNonce}:${envelope.seq}:${envelope.type}`;
        if (dedup.has(idempotencyKey)) {
          stats.duplicates++;
          return response(204, 'duplicate');
        }
        if (request.nowMs - globalBucket.startMs >= 60_000) globalBucket = { startMs: request.nowMs, count: 0 };
        if (globalBucket.count >= globalRate) { stats.rateLimited++; return response(429, 'global-rate'); }
        globalBucket.count++;
        if (!countWindow(nonceBuckets, envelope.sessionNonce, request.nowMs, nonceRate)) {
          stats.rateLimited++;
          return response(429, 'nonce-rate');
        }
        if (envelope.type === 'incident' && !countWindow(incidentBuckets, envelope.sessionNonce, request.nowMs, incidentRate)) {
          stats.rateLimited++;
          return response(429, 'incident-rate');
        }
        dedup.set(idempotencyKey, request.nowMs);
        const line = JSON.stringify({
          receivedAtMs: request.nowMs,
          schemaVersion: envelope.schemaVersion,
          buildId: envelope.buildId,
          manifestRevision: envelope.manifestRevision,
          type: envelope.type,
          phase: envelope.phase,
          domainGroup: envelope.domainGroup,
          regionGroup: envelope.regionGroup,
          backend: envelope.backend,
          deviceClass: envelope.deviceClass,
          quality: envelope.quality,
          transport: envelope.transport,
          windowMs: envelope.windowMs,
          sampleKeys: Object.keys(envelope.samples).sort(),
        });
        if (aggregateLines.length >= maxAggregateLines) {
          aggregateLines.shift();
          stats.dropped++;
        }
        aggregateLines.push(line);
        stats.accepted++;
        stats.aggregateLines = aggregateLines.length;
        return response(204, 'accepted');
      } catch {
        stats.rejected++;
        return response(400, 'invalid-request');
      }
    },
    aggregate(): readonly string[] { return [...aggregateLines]; },
    stats(): ReceiverStats { return { ...stats, dedupSize: dedup.size, aggregateLines: aggregateLines.length }; },
    reset(): void {
      dedup.clear();
      nonceBuckets.clear();
      incidentBuckets.clear();
      globalBucket = { startMs: 0, count: 0 };
      aggregateLines.length = 0;
      stats.accepted = 0;
      stats.rejected = 0;
      stats.duplicates = 0;
      stats.rateLimited = 0;
      stats.dropped = 0;
      stats.dedupSize = 0;
      stats.aggregateLines = 0;
    },
  };
}
