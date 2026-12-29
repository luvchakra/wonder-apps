import { site } from "@/content/site";

/**
 * Dashboard configuration, all from environment variables (set in Vercel).
 * Read lazily so a missing value fails the one request that needs it, not the build.
 */
const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** The recipients here are only the starting values: an address saved on /dashboard/emails wins (src/lib/emails/store.ts). */
export const dashboardConfig = {
  /** The only people who can sign in. Removing an address revokes its sessions on their next request. */
  allowedEmails: () => list(process.env.DASHBOARD_ALLOWED_EMAILS),
  isAllowed: (email: string) => list(process.env.DASHBOARD_ALLOWED_EMAILS).includes(email.trim().toLowerCase()),
  /** HMAC key for sessions and sign-in links. At least 32 characters (`openssl rand -base64 48`). */
  secret: (): string | null => {
    const s = process.env.DASHBOARD_SESSION_SECRET ?? "";
    return s.length >= 32 ? s : null;
  },
  /** "Continue with Google". Null until both values are set, and then the button isn't shown. */
  google: (): { id: string; secret: string } | null => {
    const id = process.env.DASHBOARD_GOOGLE_CLIENT_ID?.trim();
    const secret = process.env.DASHBOARD_GOOGLE_CLIENT_SECRET?.trim();
    return id && secret ? { id, secret } : null;
  },
  /** Bump to sign everyone out at once. */
  sessionVersion: () => process.env.DASHBOARD_SESSION_VERSION ?? "1",
  /** Day boundaries for every chart and newsletter. */
  timeZone: () => process.env.DASHBOARD_TIMEZONE || "Asia/Kolkata",
  /** Newsletter recipients; defaults to the people who can sign in. */
  recipients: () => {
    const r = list(process.env.NEWSLETTER_RECIPIENTS);
    return r.length ? r : list(process.env.DASHBOARD_ALLOWED_EMAILS);
  },
  /** Who gets the twice-daily ticket email. No fallback: the ticket email goes only to an address set for it. */
  ticketRecipients: () => list(process.env.TICKET_EMAIL_TO),
  /** Who is told about new accounts and tool use. No fallback either. */
  noticeRecipients: () => list(process.env.NOTICE_EMAIL_TO),
  /** Who gets messages from the contact form. */
  contactRecipients: () => list(process.env.CONTACT_RECIPIENTS).filter((s) => s.includes("@")),
  /** Which automatic newsletters are on. Default: weekly. */
  cadence: (): Set<"weekly" | "monthly"> => {
    const raw = list(process.env.NEWSLETTER_CADENCE || "weekly");
    const out = new Set<"weekly" | "monthly">();
    if (raw.includes("weekly") || raw.includes("both")) out.add("weekly");
    if (raw.includes("monthly") || raw.includes("both")) out.add("monthly");
    return out;
  },
  from: () => process.env.NEWSLETTER_FROM || process.env.CONTACT_FROM || `WonderApps <${site.contactEmail}>`,
  /** Public origin used in emailed links; never taken from a request header. */
  origin: () => (process.env.NEXT_PUBLIC_SITE_URL ?? site.url).replace(/\/$/, ""),
  isProd: () => process.env.NODE_ENV === "production",
};

/** `__Host-` cookies need HTTPS; locally we fall back to plain names. */
export const cookieNames = () => {
  const p = dashboardConfig.isProd() ? "__Host-" : "";
  return { session: `${p}wa_session`, challenge: `${p}wa_challenge`, google: `${p}wa_google`, own: `${p}wa_own`, youtube: `${p}wa_youtube`, youtubeGo: `${p}wa_youtube_go` };
};

/** Marks a browser that has been signed in to the portal, so its visits to the site are never counted, also after signing out. */
export const OWN_DEVICE_TTL_S = 400 * 24 * 60 * 60;
export const SESSION_TTL_S = 12 * 60 * 60;
/** Long enough for an email the mail server holds back: delays of 8 minutes have been seen. */
export const LOGIN_LINK_TTL_S = 30 * 60;
/** Signing in with Google goes straight there and back, with no email to wait for. */
export const GOOGLE_SIGN_IN_TTL_S = 10 * 60;
