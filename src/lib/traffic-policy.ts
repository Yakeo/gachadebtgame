/** Shared policy and pure admission helpers. No database or browser imports. */
export class TrafficError extends Error {
  constructor(message: string, public status = 429, public retryAfter = 5, public code = "RATE_LIMITED") { super(message); }
}
export function positiveInt(value: string | undefined, fallback: number, max: number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= max ? n : fallback;
}
export function nextWindow(start: number, count: number, now: number, limit: number, windowMs = 60000) {
  const active = Number.isFinite(start) && start <= now && now - start < windowMs;
  if (active && count >= limit) throw new TrafficError("The council is receiving too many requests. Please wait before trying again.", 429, Math.max(1, Math.ceil((start + windowMs - now) / 1000)));
  return { start: active ? start : now, count: active ? count + 1 : 1 };
}

/** Bound in-flight work per warm instance; distributed limits live in Postgres. */
export function createAdmissionGate(max: number) {
  let active = 0;
  return () => {
    if (active >= max) throw new TrafficError("The council server is busy. Please try again shortly.", 503, 3, "SERVER_BUSY");
    active++;
    let released = false;
    return () => { if (!released) { released = true; active--; } };
  };
}
export const MAX_GAME_BODY_BYTES = 96 * 1024; // Includes a 1,000-command transcript.
export const MAX_AUTH_BODY_BYTES = 4096;
export async function readJsonObject(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length"));
  if (declared > maxBytes) throw new TrafficError("Request is too large.", 413, 0, "INVALID_REQUEST");
  const reader = request.body?.getReader();
  if (!reader) throw new TrafficError("A JSON object is required.", 400, 0, "INVALID_REQUEST");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new TrafficError("Request is too large.", 413, 0, "INVALID_REQUEST"); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
    const input = JSON.parse(new TextDecoder().decode(bytes));
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("object required");
    return input;
  } catch (e) {
    if (e instanceof TrafficError) throw e;
    throw new TrafficError("A valid JSON object is required.", 400, 0, "INVALID_REQUEST");
  } finally { reader.releaseLock(); }
}

/** Cheap instance-local pressure shedder; explicitly NOT a global rate limit. */
export function createLocalLimiter(maxKeys = 4096) {
  const windows = new Map<string, { start: number; count: number }>();
  let sweptAt = 0;
  return (key: string, limit: number, now = Date.now()) => {
    if (now - sweptAt >= 60000) {
      for (const [id, window] of windows) if (now - window.start >= 60000) windows.delete(id);
      sweptAt = now;
    }
    if (!windows.has(key) && windows.size >= maxKeys) throw new TrafficError("The council server is busy. Please try again shortly.", 503, 5, "SERVER_BUSY");
    const old = windows.get(key);
    windows.set(key, nextWindow(old?.start ?? 0, old?.count ?? 0, now, limit));
  };
}

export function createHealthProbe(check: () => Promise<void>, ttlMs = 5000) {
  let last: { ok: boolean; until: number } | undefined;
  let inFlight: Promise<boolean> | undefined;
  return () => {
    if (last && last.until > Date.now()) return Promise.resolve(last.ok);
    if (!inFlight) inFlight = check().then(() => true, () => false).then(ok => {
      last = { ok, until: Date.now() + ttlMs }; return ok;
    }).finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
