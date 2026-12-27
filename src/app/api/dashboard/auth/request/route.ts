import { NextResponse, after } from "next/server";
import { z } from "zod";
import { isDestination } from "@/lib/dashboard/auth-responses";
import { signInEmail } from "@/lib/dashboard/sign-in-email";
import { cookieNames, dashboardConfig, LOGIN_LINK_TTL_S } from "@/lib/dashboard/config";
import { countSent } from "@/lib/emails/store";
import { sendMail } from "@/lib/dashboard/mail";
import { mailConfigured } from "@/lib/mailer";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { hashNonce, newNonce, signToken } from "@/lib/dashboard/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().email().max(200), to: z.string().max(40).optional() });

/**
 * Asks for a sign-in link. The answer is always the same, whoever asks and
 * whether or not the address is allowed, so this can't be used to discover who
 * has access. A random challenge cookie is always set for the same reason; the
 * emailed link is bound to it, so it only works in the browser that asked.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403, headers: noStore });
  if (!dashboardConfig.secret()) {
    console.error("[dashboard] DASHBOARD_SESSION_SECRET is missing or shorter than 32 characters; sign-in is disabled.");
    return NextResponse.json({ ok: false, error: "Sign-in is not configured on this deployment." }, { status: 503, headers: noStore });
  }

  const ip = clientIp(req);
  if (limited(`req:ip:${ip}`, 6, 15 * 60_000)) return NextResponse.json({ ok: false, error: "Too many attempts. Try again in a few minutes." }, { status: 429, headers: noStore });

  let email = "";
  let to: string | undefined;
  try {
    const parsed = schema.safeParse(await req.json());
    if (parsed.success) {
      email = parsed.data.email.toLowerCase();
      if (isDestination(parsed.data.to)) to = parsed.data.to;
    }
  } catch {
    /* fall through to the generic answer */
  }

  const nonce = newNonce();
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  res.cookies.set(cookieNames().challenge, nonce, { httpOnly: true, secure: dashboardConfig.isProd(), sameSite: "lax", path: "/", maxAge: LOGIN_LINK_TTL_S });

  if (email && !limited(`req:email:${email}`, 3, 15 * 60_000) && dashboardConfig.isAllowed(email)) {
    const token = signToken("login", { sub: email, nh: hashNonce(nonce), ...(to ? { to } : {}) }, LOGIN_LINK_TTL_S);
    if (token) {
      const link = `${dashboardConfig.origin()}/api/dashboard/auth/verify?t=${encodeURIComponent(token)}`;
      // Sent after the response so allowed and unknown addresses take the same time.
      after(async () => {
        if (!mailConfigured() && !dashboardConfig.isProd()) {
          console.log(`[dashboard] SMTP_PASS not set; dev sign-in link for ${email}:\n${link}`);
          return;
        }
        const r = await sendMail({
          to: [email],
          ...signInEmail(link),
        });
        if (r.ok) await countSent("sign-in");
        else console.error("[dashboard] could not send sign-in link:", r.reason);
      });
    }
  }
  return res;
}
