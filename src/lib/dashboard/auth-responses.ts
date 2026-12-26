import { NextResponse } from "next/server";
import { cookieNames, dashboardConfig, SESSION_TTL_S } from "./config";
import { noStore } from "./request-guards";
import { makeSessionToken } from "./tokens";

/** Shared by both ways of signing in (emailed link and Google), so they end in exactly the same session. */
const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: dashboardConfig.isProd(), sameSite: "lax" as const, path: "/", maxAge });

export function redirectNoStore(url: string | URL) {
  const res = NextResponse.redirect(url, 303);
  res.headers.set("Cache-Control", noStore["Cache-Control"]);
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

/** Back to the sign-in page; `reason` is a key of its ERRORS. */
export const backToLogin = (reason: string) => redirectNoStore(new URL(`/dashboard/login?e=${reason}`, dashboardConfig.origin()));

export function setCookie(res: NextResponse, name: string, value: string, maxAge: number) {
  res.cookies.set(name, value, cookieOptions(maxAge));
}

export function readCookie(req: Request, name: string): string | undefined {
  return (req.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

/** Where signing in may lead, besides the overview. A fixed list, so a link can't send anyone elsewhere. */
const DESTINATIONS: Record<string, string> = { connections: "/dashboard/connections" };
/** A change request, from the link in its email: "change-12". */
const CHANGE = /^change-([1-9]\d{0,8})$/;
export const isDestination = (v: unknown): v is string => typeof v === "string" && (Object.hasOwn(DESTINATIONS, v) || CHANGE.test(v));
export const destination = (v: unknown) => (!isDestination(v) ? "/dashboard" : (DESTINATIONS[v] ?? `/dashboard/tickets/changes/${CHANGE.exec(v)![1]}`));

/** Starts a session for an address that has proved itself, if it is allowed, and clears the one-time cookie. */
export function signIn(email: string, usedCookie: string, to?: unknown) {
  if (!dashboardConfig.isAllowed(email)) return backToLogin("denied");
  const session = makeSessionToken(email);
  if (!session) return backToLogin("config");
  const res = redirectNoStore(new URL(destination(to), dashboardConfig.origin()));
  setCookie(res, cookieNames().session, session, SESSION_TTL_S);
  setCookie(res, usedCookie, "", 0);
  return res;
}
