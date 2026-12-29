import { NextResponse } from "next/server";
import { appTab } from "@/lib/dashboard/menu";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { readUsers } from "@/lib/dashboard/users";
import { usersRequest } from "@/lib/dashboard/users-list";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Admin only: one page of users. A POST, so the words searched for (often an address) are in no web address and no log. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Your sign-in has ended. Sign in again." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  if (limited(`users:${session.email}:${clientIp(req)}`, 600, 60 * 60_000)) return reply({ ok: false, error: "Too many requests. Try again in a few minutes." }, 429);
  const parsed = usersRequest.safeParse(await req.json().catch(() => null));
  const app = parsed.data?.app ? appTab(parsed.data.app)?.slug : null;
  if (!parsed.success || app === undefined) return reply({ ok: false, error: "That isn't valid." }, 400);
  return reply({ ok: true, ...(await readUsers({ ...parsed.data, app })) });
}
