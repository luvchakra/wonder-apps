import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { readBill } from "@/lib/finances/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin only: one bill. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401, headers: noStore });
  const file = await readBill((await params).id);
  if (!file) return NextResponse.json({ ok: false, error: "That bill isn't here." }, { status: 404, headers: noStore });
  return new NextResponse(new Uint8Array(file.bytes), { headers: { "Content-Type": file.type, ...noStore, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}` } });
}
