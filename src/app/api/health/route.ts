import { db } from "@/db";
import { maintenanceEnabled } from "@/lib/maintenance";
import { sql } from "drizzle-orm";

import { createHealthProbe } from "@/lib/traffic-policy";
const probe = createHealthProbe(async () => { await db.execute(sql`select 1`); });
export const dynamic = "force-dynamic";

export async function GET() {
  if (maintenanceEnabled()) {
    return Response.json({ ok: false, maintenance: true }, { status: 503 });
  }
  const ok = await probe();
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
