import { NextResponse } from "next/server";
import { runAssignment } from "@/lib/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try { return NextResponse.json(await runAssignment()); }
  catch { return NextResponse.json({ error: "Could not run assignment." }, { status: 500 }); }
}
