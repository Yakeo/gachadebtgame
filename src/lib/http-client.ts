export class HttpError extends Error {
  constructor(message: string, public status: number, public retryAfter = 0, public code = "", public maintenance = false) { super(message); }
}
export function retrySeconds(response: Response, body: { retryAfter?: unknown } = {}) {
  const raw = response.headers.get("retry-after");
  let seconds = raw === null ? Number(body.retryAfter ?? 0) : Number(raw);
  if (raw && !Number.isFinite(seconds)) seconds = Math.ceil((Date.parse(raw) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.max(0, Math.min(600, Math.ceil(seconds))) : 0;
}
export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000) }); }
  catch { throw new HttpError("Connection interrupted. Please try again when the council server is reachable.", 0); }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new HttpError(body?.error || "The council server is busy. Please try again shortly.", response.status, retrySeconds(response, body ?? {}), body?.code, !!body?.maintenance);
  if (!body) throw new HttpError("The server returned an incomplete response. Please check your saved progress.", 503, 3);
  return body as T;
}
/** Retry ONLY reads, with bounded attempts and jitter; mutations are never replayed here. */
export async function readJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await fetchJson<T>(url, { cache: "no-store", signal }); }
    catch (e) {
      if (!(e instanceof HttpError) || ![0, 429, 502, 503, 504].includes(e.status) || attempt >= 2 || e.retryAfter > 5 || signal?.aborted) throw e;
      const delay = Math.max(e.retryAfter * 1000, 400 * 2 ** attempt) + Math.random() * 300;
      await new Promise<void>((resolve, reject) => {
        const aborted = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
        const timer = setTimeout(() => { signal?.removeEventListener("abort", aborted); resolve(); }, delay);
        signal?.addEventListener("abort", aborted, { once: true });
      });
    }
  }
}
const writeCooldowns = new Map<string, number>();
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  // Exactly one request. Retry decisions belong to the user/save protocol.
  const remaining = Math.ceil(((writeCooldowns.get(url) ?? 0) - Date.now()) / 1000);
  if (remaining > 0) throw new HttpError(`The council server asked us to wait. Try again in ${remaining} seconds.`, 429, remaining);
  try { return await fetchJson<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch (e) {
    if (e instanceof HttpError && [429, 503].includes(e.status) && e.retryAfter > 0 && !e.maintenance) writeCooldowns.set(url, Date.now() + e.retryAfter * 1000);
    throw e;
  }
}
