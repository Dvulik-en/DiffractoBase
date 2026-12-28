/**
 * High-speed two-tier cache for .glb 3D models:
 * 1) In-memory Map<url, ArrayBuffer> (instant zero-copy switch between cards of the same model)
 * 2) Browser Cache API ('diffractobase-glb-v1') (instant disk load across reloads)
 * Plus deduplication of concurrent requests and streaming byte-progress reporting.
 */

const CACHE_NAME = 'diffractobase-glb-v1';
const memoryCache = new Map<string, ArrayBuffer>();
const inflight = new Map<string, Promise<ArrayBuffer>>();

const MAX_MEMORY_ENTRIES = 8;

function putMemory(url: string, buffer: ArrayBuffer) {
  if (memoryCache.has(url)) memoryCache.delete(url);
  memoryCache.set(url, buffer);
  if (memoryCache.size > MAX_MEMORY_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
}

export async function loadGlbArrayBuffer(
  url: string,
  onProgress?: (percent: number | null) => void
): Promise<ArrayBuffer> {
  // Tier 1: RAM cache (instant)
  const mem = memoryCache.get(url);
  if (mem) {
    onProgress?.(100);
    return mem.slice(0);
  }

  // Deduplicate simultaneous downloads
  const existingPromise = inflight.get(url);
  if (existingPromise) {
    return existingPromise.then((b) => b.slice(0));
  }

  const promise = (async () => {
    // Tier 2: Browser persistent Cache API
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(url);
        if (cached) {
          const buf = await cached.arrayBuffer();
          putMemory(url, buf);
          onProgress?.(100);
          return buf;
        }
      } catch {
        // Ignore Cache API errors (e.g. restricted context)
      }
    }

    // Tier 3: Network fetch with streaming progress
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const totalHeader = res.headers.get('content-length');
    const total = totalHeader ? parseInt(totalHeader, 10) : 0;

    let buffer: ArrayBuffer;
    if (res.body && total > 0) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          onProgress?.(Math.min(99, Math.round((received / total) * 100)));
        }
      }

      const merged = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      buffer = merged.buffer;
    } else {
      onProgress?.(null);
      buffer = await res.arrayBuffer();
    }

    // Save into persistent Cache API (non-blocking)
    if (typeof caches !== 'undefined') {
      caches
        .open(CACHE_NAME)
        .then((cache) =>
          cache.put(
            url,
            new Response(buffer.slice(0), {
              headers: {
                'Content-Type': 'model/gltf-binary',
                'Cache-Control': 'public, max-age=31536000, immutable',
              },
            })
          )
        )
        .catch(() => {});
    }

    putMemory(url, buffer);
    onProgress?.(100);
    return buffer;
  })();

  inflight.set(url, promise);
  try {
    const result = await promise;
    return result.slice(0);
  } finally {
    inflight.delete(url);
  }
}

/**
 * Prefetch a model into Cache API & RAM in the background so opening a card feels instant.
 */
export function prefetchGlb(url?: string | null) {
  if (!url || memoryCache.has(url) || inflight.has(url)) return;
  loadGlbArrayBuffer(url).catch(() => {});
}
