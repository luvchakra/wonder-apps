import { backToLogin, readCookie, signIn } from "@/lib/dashboard/auth-responses";
import { cookieNames, dashboardConfig } from "@/lib/dashboard/config";
import { exchangeGoogleCode, flowValues } from "@/lib/dashboard/google";
import { clientIp, limited } from "@/lib/dashboard/request-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Google sends the browser back here. The state must match the cookie set when this browser
 * started, and the address Google confirms must be on the allow-list.
 */
export async function GET(req: Request) {
  if (limited(`google-cb:ip:${clientIp(req)}`, 20, 15 * 60_000)) return backToLogin("slow");
  const client = dashboardConfig.google();
  if (!client) return backToLogin("config");

  const params = new URL(req.url).searchParams;
  const { google } = cookieNames();
  const random = readCookie(req, google);
  if (!random || params.get("state") !== flowValues(random).state) return backToLogin("google");

  const code = params.get("code");
  if (!code) return backToLogin("google"); // cancelled on Google's page
  const result = await exchangeGoogleCode(client, code, random);
  if (!result.ok) {
    console.error("[dashboard] Google sign-in failed:", result.reason);
    return backToLogin("google");
  }
  return result.email ? signIn(result.email, google, random.split(".")[1]) : backToLogin("denied");
}
