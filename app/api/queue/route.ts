import { NextResponse } from "next/server";
import { loadState } from "@/lib/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await loadState());
  } catch {
    return NextResponse.json({ error: "Could not load the request queue." }, { status: 500 });
  }
}
