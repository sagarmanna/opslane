import { NextResponse } from "next/server";
import { loadState } from "@/lib/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try { return NextResponse.json((await loadState()).agents); }
  catch { return NextResponse.json({ error: "Could not load agents." }, { status: 500 }); }
}
