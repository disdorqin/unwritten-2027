// Prove the compiled server build can actually import and run the support authority, not just
// type-check it. Build first: node node_modules/typescript/bin/tsc -p tsconfig.server.json
// Usage: node tools/q2-release-qa/verify-server-support-port.mjs
// Prove the server build can actually import the support authority, not just type-check it.
const mod = await import('../dist/server/shared/world-v4/support-authority.js');
const auth = mod.createSupportAuthority([
  { id: 's1', canonicalId: 'c1', footprint: { west: 0, east: 10, south: 0, north: 10 }, topH: 5, bottomH: 4.5, walkable: true },
], []);
const foot = auth.resolveFoot({ east: 5, north: 5, standH: 5.02, maxDrop: 0.5 });
const none = auth.resolveFoot({ east: 50, north: 50, standH: 5.02, maxDrop: 0.5 });
console.log(JSON.stringify({ resolved: foot?.canonicalId ?? null, offPlatform: none }));
