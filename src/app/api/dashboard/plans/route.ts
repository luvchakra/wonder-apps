import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { edit, newComment, newList, newTask, newTicket, parseImport } from "@/lib/plans/schema";
import { addComment, addList, addTask, addTicket, importRecords, saveEdit } from "@/lib/plans/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 2_000_000;

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("edit"), edit }),
  z.object({ action: z.literal("add"), task: newTask }),
  z.object({ action: z.literal("ticket"), ticket: newTicket }),
  z.object({ action: z.literal("comment"), comment: newComment }),
  z.object({ action: z.literal("list"), list: newList }),
  z.object({ action: z.literal("import"), file: z.unknown() }),
]);

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: noStore });

/** Admin only: change a plan record, add a task, ticket, comment or saved ticket list, or load a plans file. Nothing here sends a message to anyone. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, "Not signed in.");
  if (!sameOrigin(req)) return fail(403, "Refused.");
  if (limited(`plans:${session.email}:${clientIp(req)}`, 600, 60 * 60_000)) return fail(429, "Too many changes. Try again later.");

  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, "That file is too large.");
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return fail(400, "Malformed request.");
  }
  const parsed = body.safeParse(input);
  if (!parsed.success) return fail(400, "That change isn't valid.");

  const data = parsed.data;
  if (data.action === "import") {
    const file = parseImport(data.file);
    if (!file.ok) return fail(400, file.error);
    const r = await importRecords(file.records, session.email);
    return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(r.status, r.error);
  }
  const by = session.email;
  const r =
    data.action === "edit" ? await saveEdit(data.edit, by)
    : data.action === "ticket" ? await addTicket(data.ticket, by)
    : data.action === "comment" ? await addComment(data.comment, by)
    : data.action === "list" ? await addList(data.list, by)
    : await addTask(data.task, by);
  return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(r.status, r.error);
}
