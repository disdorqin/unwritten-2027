// Retry startup transport failures, including response-body truncation.
// Byte pins, JSON validation and world admission remain with the caller.
export async function startupBytes(uri: string, signal?: AbortSignal, get = fetch, pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))) {
  const path = new URL(uri, 'https://startup.invalid').pathname;
  let failure: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    signal?.throwIfAborted();
    const deadline = AbortSignal.timeout(5_000);
    try {
      const response = await get(uri, {signal: signal ? AbortSignal.any([signal, deadline]) : deadline});
      if (response.ok) return await response.arrayBuffer();
      const error = new Error('HTTP ' + response.status);
      if (response.status !== 408 && response.status !== 429 && response.status < 500) throw new Error(path + ': ' + error.message);
      failure = error;
    } catch (error) {
      signal?.throwIfAborted();
      if (!(error instanceof TypeError) && !deadline.aborted) throw error;
      failure = error;
    }
    if (attempt < 2) await pause(200 * (attempt + 1));
  }
  throw new Error(path + '：请求失败（尝试 3 次）', {cause: failure});
}
