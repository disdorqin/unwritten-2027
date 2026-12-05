import type { ServerResponse } from 'node:http';

const immutableBuildAsset = /^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,64}\.(?:m?js|css|wasm|png|jpe?g|webp|avif|svg|woff2?|glb|ktx2|mp3|ogg|wav|webm|mp4)$/;

/** Apply cache policy from the URL contract, not from sirv's global file policy.
 * Only content-addressed build outputs are immutable; mutable public assets and
 * registry/sidecar JSON must revalidate, while HTML must fetch the current shell.
 */
export function staticCacheControl(pathname: string): string {
  if (immutableBuildAsset.test(pathname)) return 'public, max-age=31536000, immutable';
  if (pathname === '/' || pathname.endsWith('.html')) return 'no-store';
  return 'no-cache';
}

export function setStaticCacheHeaders(res: ServerResponse, pathname: string): void {
  res.setHeader('Cache-Control', staticCacheControl(pathname));
}
