import { NextResponse } from "next/server";
import { randomInt, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { saves } from "@/db/schema";
import { createGuest, currentGame, currentUser, publicPlayer, validateOrigin } from "@/lib/auth";
import { regenerateEnergy } from "@/lib/game-engine";
import { MAINTENANCE_BLOCK_MESSAGE, maintenanceEnabled } from "@/lib/maintenance";
import { BATTLE_VERSION } from "@/lib/battle-session";
import { applyGameRequest } from "@/lib/game-request";
import { apiError, checkGuestLimit, enterGameRequest } from "@/lib/server-traffic";
import { MAX_GAME_BODY_BYTES, positiveInt, readJsonObject } from "@/lib/traffic-policy";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  let release: (() => void) | undefined;
  try {
    release = enterGameRequest(request);
    const saved = await currentGame();
    return NextResponse.json({ player: saved ? publicPlayer(saved.user) : null, state: saved?.data ? regenerateEnergy(saved.data) : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error, "Your save could not be loaded. Please try again shortly."); } finally { release?.(); }
}
export async function POST(request: Request) {
  let release: (() => void) | undefined;
  try {
    validateOrigin(request);
    // Maintenance is checked before anything else, and before the database is
    // touched: a patch in flight must not resolve a single game action, even
    // from a tab that was already open when the doors shut.
    if (maintenanceEnabled()) return NextResponse.json({ error: MAINTENANCE_BLOCK_MESSAGE, maintenance: true }, { status: 503 });
    release = enterGameRequest(request);
    const input = await readJsonObject(request, MAX_GAME_BODY_BYTES);
    let user = await currentUser();
    if (!user && input.action === "init") { await checkGuestLimit(request); user = await createGuest(); }
    if (!user) return NextResponse.json({ error: "Your session expired. Please sign in again." }, { status: 401 });
    const userId = user.id;
    const result = await db.transaction(async tx => {
      await tx.execute(sql`select set_config('lock_timeout', '1500ms', true), set_config('statement_timeout', '6000ms', true)`);
      const [save] = await tx.select().from(saves).where(eq(saves.userId, userId)).for("update");
      if (!save) throw new Error("Your save is missing. Please sign in again.");
      const output = applyGameRequest(save.data, input, () => randomInt(0, 1000000) / 1000000, () => ({ id: randomUUID(), seed: randomInt(0, 4294967296), version: BATTLE_VERSION }), Date.now(), positiveInt(process.env.GAME_ACTIONS_PER_MIN, 60, 300));
      if (!output.replayed) await tx.update(saves).set({ data: output.state, updatedAt: new Date() }).where(eq(saves.userId, userId));
      return output;
    });
    return NextResponse.json({ ...result, player: publicPlayer(user) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error, "Connection interrupted. Retry the same action to confirm its saved result; do not repeat it from another tab.");
  } finally { release?.(); }
}
