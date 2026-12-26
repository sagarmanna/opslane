import { NextRequest, NextResponse } from "next/server";
import { createRequestInStore, loadState, validateRequest } from "@/lib/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try { return NextResponse.json((await loadState()).requests); }
  catch { return NextResponse.json({ error: "Could not load requests." }, { status: 500 }); }
}

export async function POST(request: NextRequest) {
  let input: unknown;
  try { input = await request.json(); }
  catch { return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 }); }
  const details = validateRequest(input);
  if (details.length) return NextResponse.json({ error: "Validation failed.", details }, { status: 422 });
  try { return NextResponse.json(await createRequestInStore(input), { status: 201 }); }
  catch { return NextResponse.json({ error: "Could not save the request." }, { status: 500 }); }
}
