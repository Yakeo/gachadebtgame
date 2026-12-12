import { createHash } from "node:crypto";
import type { GameState, PullResult } from "./game-data";
import { applySavedGameAction, type BattleSession } from "./battle-session";
import { nextWindow, TrafficError } from "./traffic-policy";

export type SaveMeta = {
  revision: number;
  windowStart: number;
  windowCount: number;
  receipt?: { id: string; fingerprint: string; message: string; pulls?: PullResult[] };
};
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
export function requestFingerprint(input: Record<string, unknown>) {
  const { requestId: _id, expectedRevision: _revision, ...command } = input;
  return createHash("sha256").update(canonical(command)).digest("hex");
}

/** Run under the EXISTING save row lock: no extra per-action DB queries/tables. */
export function applyGameRequest(state: GameState, input: Record<string, unknown>, random: () => number, createSession: () => BattleSession, now = Date.now(), limit = 60) {
  const meta = state.saveMeta;
  const revision = meta?.revision ?? 0;
  const init = input.action === "init";
  const id = input.requestId;
  const fingerprint = requestFingerprint(input);
  if (!init) {
    if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || !Number.isSafeInteger(input.expectedRevision) || (input.expectedRevision as number) < 0) {
      throw new TrafficError("Reload the game to use the current save protection before continuing.", 409, 0, "SAVE_CONFLICT");
    }
    if (meta?.receipt?.id === id) {
      if (meta.receipt.fingerprint !== fingerprint) throw new TrafficError("This request ID was already used for another action. Reload your save.", 409, 0, "SAVE_CONFLICT");
      return { state, message: meta.receipt.message, pulls: meta.receipt.pulls, replayed: true };
    }
    // An evicted/old request can NEVER execute again, even after another action.
    // Battle settlement already has a session receipt and is safe across tabs.
    if (input.expectedRevision !== revision && input.action !== "settleBattle") throw new TrafficError("Your save changed in another request or tab. Reload to check your saved progress before trying again.", 409, 0, "SAVE_CONFLICT");
  }
  const window = nextWindow(meta?.windowStart ?? 0, meta?.windowCount ?? 0, now, limit);
  const result = applySavedGameAction(state, input, random, createSession);
  const saveMeta: SaveMeta = {
    revision: revision + 1, windowStart: window.start, windowCount: window.count,
    // init must not erase the most recent receipt (e.g. a reconnect after timeout).
    receipt: init ? meta?.receipt : { id: id as string, fingerprint, message: result.message, ...("pulls" in result && result.pulls ? { pulls: result.pulls } : {}) },
  };
  return { ...result, state: { ...result.state, saveMeta }, replayed: false };
}
