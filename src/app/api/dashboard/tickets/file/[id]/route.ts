import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { readFile } from "@/lib/plans/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin only: one screenshot from a ticket. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401, headers: noStore });
  const file = await readFile((await params).id);
  if (!file) return NextResponse.json({ ok: false, error: "That screenshot isn't here." }, { status: 404, headers: noStore });
  return new NextResponse(new Uint8Array(file.bytes), { headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=3600", "Content-Disposition": "inline" } });
}
