type Bucket = { count: number; resetAt: number };

// Best-effort in-memory limiter only. NOT globally enforced across Vercel/serverless instances.
// Suitable as defense-in-depth; for production global enforcement use a shared store (e.g. Redis/Upstash/KV)
// with explicit approval. Do not treat this as a hard security boundary.
const buckets = new Map<string, Bucket>();

export function checkRateLimit(key: string, limit: number, windowMs: number): { ok: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    maybeCleanup(now);
    return { ok: true, remaining: Math.max(0, limit - 1), resetAt };
  }
  if (existing.count >= limit) {
    return { ok: false, remaining: 0, resetAt: existing.resetAt };
  }
  existing.count += 1;
  return { ok: true, remaining: Math.max(0, limit - existing.count), resetAt: existing.resetAt };
}

function maybeCleanup(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k);
  }
  if (buckets.size > 10000) {
    // emergency bound
    const keys = buckets.keys();
    for (let i = 0; i < 2000; i++) {
      const n = keys.next();
      if (n.done) break;
      buckets.delete(n.value);
    }
  }
}

export function _resetRateLimitBucketsForTests() {
  buckets.clear();
}
