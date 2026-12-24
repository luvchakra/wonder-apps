import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieNames } from "./config";
import { sessionFromToken, verifyToken } from "./tokens";

export async function getSession(): Promise<{ email: string } | null> {
  const jar = await cookies();
  return sessionFromToken(jar.get(cookieNames().session)?.value);
}

/** Every dashboard page and API calls this itself; the proxy is a convenience, never the only gate. */
export async function requireSession(): Promise<{ email: string }> {
  const s = await getSession();
  if (!s) redirect("/dashboard/login");
  return s;
}

/** How long after signing in a password or key can be shown or changed without signing in again. */
export const FRESH_S = 30 * 60;

/** The session, and whether the person signed in recently enough to handle credentials. */
export async function getSessionWithAge(): Promise<{ email: string; fresh: boolean } | null> {
  const token = (await cookies()).get(cookieNames().session)?.value;
  const s = sessionFromToken(token);
  if (!s) return null;
  return { email: s.email, fresh: Date.now() / 1000 - (verifyToken("session", token)?.iat ?? 0) < FRESH_S };
}
