import { NextResponse } from "next/server";

// Built once with each version: a release asks this every few seconds, and that needs no server time.
export const dynamic = "force-static";

/** Which version answers here, so the release pipeline can tell when the new one is live. */
export function GET() {
  return NextResponse.json({ version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "local" });
}
