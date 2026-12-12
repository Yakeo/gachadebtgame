import type { GameState } from "./game-data";
export type PendingRequest = { command: string; input: Record<string, unknown> & { requestId: string; expectedRevision: number } };
export const pendingRequestKey = (playerId: string) => `gd-pending-save-v1:${playerId}`;
export function makePendingRequest(command: Record<string, unknown>, state: GameState): PendingRequest {
  return { command: JSON.stringify(command), input: { ...command, requestId: crypto.randomUUID(), expectedRevision: state.saveMeta?.revision ?? 0 } };
}
export function parsePendingRequest(text: string): PendingRequest {
  const value = JSON.parse(text);
  if (!value || typeof value.command !== "string" || !value.input || typeof value.input.action !== "string" || typeof value.input.requestId !== "string" || !Number.isSafeInteger(value.input.expectedRevision) || value.input.expectedRevision < 0) throw new Error("Invalid pending save");
  const { requestId: _id, expectedRevision: _revision, ...command } = value.input;
  if (JSON.stringify(command) !== value.command) throw new Error("Invalid pending save");
  return value;
}
