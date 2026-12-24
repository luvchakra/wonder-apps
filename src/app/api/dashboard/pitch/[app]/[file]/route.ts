import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { makeFile } from "@/lib/pitch/files";
import { readPitch } from "@/lib/pitch/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: noStore });

/** Admin only: one investor file, built from what is stored now. */
export async function GET(_req: Request, { params }: { params: Promise<{ app: string; file: string }> }) {
  if (!(await getSession())) return fail(401, "Not signed in.");
  const { app, file } = await params;
  const { packs, company } = await readPitch();
  const p = packs.find((x) => x.id === app);
  if (!p) return fail(404, "That app isn't here.");
  try {
    const f = await makeFile(p, company, file);
    if (!f) return fail(404, "That file isn't here.");
    return new NextResponse(new Uint8Array(f.bytes), { headers: { ...noStore, "Content-Type": f.type, "Content-Disposition": `attachment; filename="${f.name}"` } });
  } catch (e) {
    console.error(`[pitch] building ${app}/${file.slice(0, 40)} failed:`, e instanceof Error ? e.name : "unknown");
    return fail(500, "The file couldn't be made. Try again in a minute.");
  }
}
