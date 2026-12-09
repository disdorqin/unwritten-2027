import { createServer } from 'node:http';
import { createTelemetryReceiver } from '../src/client/engine/diagnostics/q2/rum-endpoint';
import { createRollingNdjsonSink, createRumHttpRoute } from '../src/server/diagnostics/rum-ndjson-sink';

const output = process.env.UW4_RUM_OUTPUT;
const allowedOrigin = process.env.UW4_RUM_ALLOWED_ORIGIN;
if (!output || !allowedOrigin) throw new Error('Set UW4_RUM_OUTPUT and UW4_RUM_ALLOWED_ORIGIN to explicitly opt in.');
const port = Number(process.env.UW4_RUM_PORT ?? 0);
if (!Number.isSafeInteger(port) || port < 0 || port > 65_535) throw new RangeError('UW4_RUM_PORT');

const receiver = createTelemetryReceiver({
  allowedOrigins: [allowedOrigin], nonceRatePerMinute: 12, globalRatePerMinute: 600,
  incidentsPerMinute: 3, maxDedupEntries: 4_096, maxAggregateLines: 10_000,
});
const sink = createRollingNdjsonSink(receiver, { filePath: output, maxQueuedLines: 512,
  maxFileBytes: 4 * 1024 * 1024, maxFiles: 4 });
const route = createRumHttpRoute(sink, { path: '/__uw4/rum', maxBodyBytes: 16_384 });
const server = createServer((request, response) => {
  if (route.matches(request)) { void route.handle(request, response); return; }
  response.writeHead(404, { 'cache-control': 'no-store' }).end();
});
server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('local RUM listener did not bind TCP');
  console.log(`Local-only RUM listening at http://127.0.0.1:${address.port}/__uw4/rum`);
});

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close(() => { void sink.close().finally(() => process.exit(0)); });
  setTimeout(() => process.exit(1), 2_000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
