import { NextResponse } from "next/server";
import { z } from "zod";
import { waysOfWise } from "@/content/ways-of-wise";
import { getStartups } from "@/lib/content/load";
import { contactEmail } from "@/lib/contact-email";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { clientIp, limited } from "@/lib/dashboard/request-guards";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(2, "Please tell us your name.").max(120),
  email: z.string().trim().email("Please use a valid email address.").max(200),
  organisation: z.string().trim().max(160).optional().or(z.literal("")),
  role: z.enum(["investor", "partner", "customer", "press", "other"]).default("investor"),
  // Checked against the product list below; the format check alone keeps the form working if the database is unreachable.
  interests: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(10).default([]),
  message: z.string().trim().min(10, "A sentence or two helps us reply well.").max(4000),
  /** Honeypot: real users never see or fill this. Any value is accepted here and dropped below. */
  website: z.string().optional(),
});

function recipients(): string[] {
  return (process.env.CONTACT_RECIPIENTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.includes("@"));
}

export async function POST(req: Request) {
  // Generous: a person sends one or two messages; this only stops a script hammering the mailbox.
  const ip = clientIp(req);
  if (limited(`contact:${ip}`, 5, 10 * 60_000)) {
    console.warn("[contact] rate limit hit", { ip });
    return NextResponse.json({ ok: false, error: "Too many messages in a short time. Please try again in a few minutes." }, { status: 429, headers: { "Retry-After": "600" } });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed request." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json({ ok: false, error: first?.message ?? "Please check the form.", field: first?.path?.[0] }, { status: 422 });
  }
  const data = parsed.data;

  // Bots that fill the honeypot get a cheerful, useless success.
  if (data.website) return NextResponse.json({ ok: true });

  const to = recipients();

  if (!mailConfigured() || to.length === 0) {
    console.error("[contact] SMTP_PASS or CONTACT_RECIPIENTS is not configured; message not sent.", {
      hasPassword: mailConfigured(),
      recipients: to.length,
    });
    return NextResponse.json(
      { ok: false, error: "The contact form is not configured on this deployment yet. Please try again later." },
      { status: 503 },
    );
  }

  const products = await getStartups().then((s) => [...s, waysOfWise]).catch((e: unknown) => {
    console.error("[contact] product list unavailable; sending slugs as given:", e instanceof Error ? e.message : e);
    return null;
  });
  const interested = products
    ? data.interests.flatMap((slug) => products.filter((s) => s.slug === slug).map((s) => s.name))
    : [...new Set(data.interests)];

  const sent = await sendMail({ to, replyTo: data.email, ...contactEmail(data, interested) });
  if (!sent.ok) {
    console.error("[contact] the mail server refused the message:", sent.reason);
    return NextResponse.json({ ok: false, error: "We couldn't send your message just now. Please try again in a minute." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
