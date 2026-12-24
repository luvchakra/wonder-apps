import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { readPictures } from "@/lib/pitch/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin only: one picture from a deck. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401, headers: noStore });
  const { id } = await params;
  const pic = /^[a-z0-9-]{1,60}$/.test(id) ? (await readPictures([id]).catch(() => null))?.get(id) : null;
  if (!pic) return NextResponse.json({ ok: false, error: "That picture isn't here." }, { status: 404, headers: noStore });
  return new NextResponse(new Uint8Array(pic.bytes), { headers: { "Content-Type": pic.type, "Cache-Control": "private, max-age=3600" } });
}
