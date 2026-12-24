import { backToLogin, readCookie, signIn } from "@/lib/dashboard/auth-responses";
import { cookieNames } from "@/lib/dashboard/config";
import { clientIp, limited } from "@/lib/dashboard/request-guards";
import { hashNonce, verifyToken } from "@/lib/dashboard/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Completes sign-in. The link must be valid, unexpired, for an address that is
 * still allowed, and opened in the browser that asked for it (the challenge cookie
 * must hash to the value inside the signed link).
 */
export async function GET(req: Request) {
  if (limited(`verify:ip:${clientIp(req)}`, 20, 15 * 60_000)) return backToLogin("slow");
  const claims = verifyToken("login", new URL(req.url).searchParams.get("t"));
  if (!claims || typeof claims.sub !== "string") return backToLogin("expired");

  const { challenge } = cookieNames();
  const nonce = readCookie(req, challenge);
  if (!nonce || hashNonce(nonce) !== claims.nh) return backToLogin("browser");
  return signIn(claims.sub, challenge, claims.to);
}
