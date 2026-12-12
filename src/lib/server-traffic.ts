import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { authLimits } from "@/db/schema";
import { createAdmissionGate, createLocalLimiter, positiveInt, TrafficError } from "./traffic-policy";

const gameGate = createAdmissionGate(positiveInt(process.env.GAME_INFLIGHT_MAX, 4, 32));
const authGate = createAdmissionGate(positiveInt(process.env.AUTH_INFLIGHT_MAX, 2, 8));
const localLimit = createLocalLimiter();
export function enterGameRequest(request: Request) {
  localLimit(`game:${clientAddress(request)}`, 600);
  return gameGate();
}
export function enterAuthRequest(request: Request) {
  localLimit(`auth:${clientAddress(request)}`, 240);
  return authGate();
}

export function clientAddress(request: Request) {
  // Trust Vercel's overwritten header in production, never arbitrary client XFF.
  const value = (process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") : request.headers.get("x-forwarded-for"))?.split(",")[0]?.trim();
  return value && isIP(value) ? value : "unknown";
}
export async function sharedLimit(request: Request, scope: string, limit: number, identity = "", windowSeconds = 600) {
  const key = createHash("sha256").update(`${scope}:${clientAddress(request)}:${identity}`).digest("hex");
  // The conditional increment is capped: rejected traffic cannot overflow the
  // counter. PostgreSQL arbitrates across all serverless instances atomically.
  const resetAt = new Date(Date.now() + windowSeconds * 1000);
  const [row] = await db.insert(authLimits).values({ key, resetAt }).onConflictDoUpdate({ target: authLimits.key, set: {
    attempts: sql`case when ${authLimits.resetAt} <= now() then 1 else least(${authLimits.attempts} + 1, ${limit + 1}) end`,
    resetAt: sql`case when ${authLimits.resetAt} <= now() then ${resetAt}::timestamp else ${authLimits.resetAt} end`,
  } }).returning();
  if (row.attempts > limit) throw new TrafficError("Too many attempts. Please wait before trying again.", 429, Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000)));
}
export async function checkGuestLimit(request: Request) {
  await sharedLimit(request, "guest-create", positiveInt(process.env.GUEST_CREATIONS_PER_10_MIN, 120, 2000));
}

export function apiError(error: unknown, fallback: string) {
  if (error instanceof TrafficError) return Response.json({ error: error.message, code: error.code, retryAfter: error.retryAfter }, { status: error.status, headers: { "Cache-Control": "no-store", ...(error.retryAfter > 0 ? { "Retry-After": String(error.retryAfter) } : {}) } });
  // Drizzle wraps database errors in .cause. Never leak SQL/connection details.
  let cause: unknown = error;
  for (let i = 0; i < 5 && cause instanceof Error; i++, cause = cause.cause) {
    const code = (cause as Error & { code?: string }).code;
    if (code === "23505") return Response.json({ error: "That account already exists. Please sign in or reload your account." }, { status: 409, headers: { "Cache-Control": "no-store" } });
    if (code || /query:|connect|timeout|pool|socket|terminated/i.test(cause.message)) {
      return Response.json({ error: fallback, code: "SERVER_BUSY", retryAfter: 5 }, { status: 503, headers: { "Retry-After": "5", "Cache-Control": "no-store" } });
    }
  }
  return Response.json({ error: error instanceof Error ? error.message : fallback }, { status: 400, headers: { "Cache-Control": "no-store" } });
}
