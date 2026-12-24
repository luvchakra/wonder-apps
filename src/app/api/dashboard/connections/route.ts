import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_FILE_BYTES } from "@/lib/connections/sheet";
import { removeSheet, storeSheet } from "@/lib/connections/store";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const openColumns = z.array(z.string().regex(/^\d{1,4}:\d{1,4}$/)).max(5000);
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: noStore });

/** Admin only: store a credential sheet, or wipe one. No answer ever carries a stored file or value. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, "Not signed in.");
  if (!sameOrigin(req)) return fail(403, "Refused.");
  if (limited(`connections:${session.email}:${clientIp(req)}`, 60, 60 * 60_000)) return fail(429, "Too many changes. Try again later.");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 200_000) return fail(413, "That file is larger than 2 MB.");

  const form = await req.formData().catch(() => null);
  if (!form) return fail(400, "Malformed request.");

  if (form.get("action") === "remove") {
    const id = z.uuid().safeParse(form.get("id"));
    if (!id.success) return fail(400, "Malformed request.");
    const r = await removeSheet(id.data, session.email);
    return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(r.status, r.error);
  }

  const file = form.get("file");
  let open: unknown;
  try {
    open = JSON.parse(String(form.get("open")));
  } catch {
    return fail(400, "Malformed request.");
  }
  const chosen = openColumns.safeParse(open);
  if (!(file instanceof File) || !file.name || !chosen.success) return fail(400, "Malformed request.");
  if (file.size > MAX_FILE_BYTES) return fail(413, "That file is larger than 2 MB.");
  const r = await storeSheet(file.name, new Uint8Array(await file.arrayBuffer()), new Set(chosen.data), session.email);
  return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(r.status, r.error);
}
