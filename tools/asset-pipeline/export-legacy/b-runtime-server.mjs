/* B-R02: isolated loopback harness for the REAL 3.x town entry and REAL Node Presence.
   B-owned. No shared dev config changes, no desktop use, no online saves.
   The Vite dependency optimizer is disabled so no background cache deletion occurs. */
import http from 'node:http';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const port = Number(process.env.B_CAPTURE_PORT ?? 3187);
const dataDirectory = resolve(process.env.B_CAPTURE_DATA ?? '.evidence/world-v4/legacy/runtime-presence');

const server = http.createServer();
const vite = await createServer({
  root: process.cwd(),
  configFile: false,
  logLevel: 'warn',
  appType: 'spa',
  define: { 'import.meta.env.VITE_TOWN_COUNTED_RELEASE': JSON.stringify('0') },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: { server }, host: '127.0.0.1', port },
});

server.on('request', (req, res) => {
  if (req.url === '/healthz') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain');
    res.end('town-preview local-b-capture');
    return;
  }
  vite.middlewares(req, res);
});

// Headless capture clients routinely abort mid-request; never let that kill the harness.
server.on('clientError', (err, socket) => {
  if (socket.writable && !socket.destroyed) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  else socket.destroy();
});
server.on('error', (err) => {
  console.error('B_CAPTURE_SERVER_ERROR', err.code ?? err.message);
});

const { attachApplication } = await vite.ssrLoadModule('/src/server/app.ts');
const app = await attachApplication(server, { world: 'town', dataDirectory });
server.listen(port, '127.0.0.1', () => {
  console.log(`B_CAPTURE_SERVER http://127.0.0.1:${port} dataDirectory=${dataDirectory}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    app.dispose();
    await vite.close();
    server.close();
    process.exit();
  });
}
