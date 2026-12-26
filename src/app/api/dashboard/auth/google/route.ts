import { backToLogin, isDestination, redirectNoStore, setCookie } from "@/lib/dashboard/auth-responses";
import { cookieNames, dashboardConfig, GOOGLE_SIGN_IN_TTL_S } from "@/lib/dashboard/config";
import { googleAuthorizeUrl } from "@/lib/dashboard/google";
import { clientIp, limited } from "@/lib/dashboard/request-guards";
import { newNonce } from "@/lib/dashboard/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends the browser to Google. A plain link, not a form: the CSP's form-action would block the redirect. */
export async function GET(req: Request) {
  if (limited(`google:ip:${clientIp(req)}`, 20, 15 * 60_000)) return backToLogin("slow");
  const client = dashboardConfig.google();
  if (!client || !dashboardConfig.secret()) return backToLogin("config");
  // Kept with the random value, so it comes back only to the browser that asked for it.
  const to = new URL(req.url).searchParams.get("to");
  const random = isDestination(to) ? `${newNonce()}.${to}` : newNonce();
  const res = redirectNoStore(googleAuthorizeUrl(client.id, random));
  setCookie(res, cookieNames().google, random, GOOGLE_SIGN_IN_TTL_S);
  return res;
}
