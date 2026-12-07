/** The sole host's legacy (unpinned) JSON transport. The DomainLoader owns
 * shared-request lifetime; forward its per-entry signal to native fetch so
 * abandoning the final consumer also stops a pending response/body download.
 * Integrity-pinned byte transport remains owned by DomainLoader. */
export function createHostSidecarFetch(defaultBase: string, transport: typeof fetch = fetch) {
  return async (uri: string, baseUrl?: string, signal?: AbortSignal): Promise<unknown> => {
    signal?.throwIfAborted();
    const resolvedUri = uri.startsWith('/') ? uri
      : `${(baseUrl ?? defaultBase).replace(/\/$/, '')}/${uri.replace(/^\//, '')}`;
    const res = await transport(resolvedUri, { signal });
    if (!res.ok) throw new Error(`sidecar ${uri} -> HTTP ${res.status}`);
    const body: unknown = await res.json();
    signal?.throwIfAborted();
    return body;
  };
}
