import { z } from "zod";

/**
 * The users of every app, for /dashboard/users. Shapes and order only; the reading is in users.ts.
 * Each app decides what is in its own view, `wonderapps_dashboard.users_list` (docs/dashboard/README.md, Users).
 */
export const PAGE_SIZE = 25;
/** Showing all apps together reads every page before the one shown, so it ends here. One app has no end. */
export const LAST_PAGE_ALL = 40;

export const SORTS = { joined: "Newest first", seen: "Last seen first", name: "Name, A to Z" } as const;
export type Sort = keyof typeof SORTS;

/** Who is listed: everyone, those who joined in the chosen days, or those seen in the last 30 or 7 (as the monthly and weekly active numbers). */
export const SHOWS = ["all", "new", "active", "week"] as const;
export type Show = (typeof SHOWS)[number];

export const usersRequest = z.object({
  app: z.string().max(40).nullable(),
  sort: z.enum(Object.keys(SORTS) as [Sort, ...Sort[]]),
  page: z.number().int().min(1).max(100_000),
  show: z.enum(SHOWS).default("all"),
  range: z.enum(["7d", "30d", "90d"]).default("30d"),
  q: z.string().max(120).transform((s) => s.trim()),
});
export type UsersRequest = z.infer<typeof usersRequest>;

type Value = string | number | boolean;
export type User = {
  app: string;
  id: string;
  name: string | null;
  email: string | null;
  joined: string | null;
  seen: string | null;
  signIn: string | null;
  source: string | null;
  plan: string | null;
  status: string | null;
  details: { label: string; value: Value }[];
};
/** `total` is null when the app couldn't be read; `problem` then says why. */
export type AppUsers = { app: string; total: number | null; problem?: string };
export type UsersPage = { users: User[]; total: number; apps: AppUsers[] };

const text = (v: unknown, max = 300) => {
  const s = v == null || typeof v === "object" ? "" : String(v).trim();
  return s ? s.slice(0, max) : null;
};
const time = (v: unknown) => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
/** An app must never send these. If one does by mistake, it stops here. */
const SECRET = /pass(word|code|phrase)|token|secret|hash|\botp\b|(api|private|access)[ _-]?key|\bip\b|ip[ _-]address|card[ _-]?number/i;

/** One row of an app's view, with only what the page shows. */
export function toUser(app: string, row: Record<string, unknown>): User {
  const d = row.details;
  const details = d && typeof d === "object" && !Array.isArray(d) ? Object.entries(d) : [];
  return {
    app,
    id: text(row.id) ?? "",
    name: text(row.name),
    email: text(row.email),
    joined: time(row.joined_at),
    seen: time(row.last_seen_at),
    signIn: text(row.sign_in_method),
    source: text(row.source),
    plan: text(row.plan),
    status: text(row.status),
    details: details
      .filter(([k, v]) => !SECRET.test(k) && v !== "" && ["string", "number", "boolean"].includes(typeof v))
      .slice(0, 60)
      .map(([k, v]) => ({ label: k.slice(0, 60), value: typeof v === "string" ? v.slice(0, 300) : (v as Value) })),
  };
}

/** What stands where a name would. An account made with Google always has an address, so without one the app is holding it back. */
export const unnamed = (u: Pick<User, "signIn">) => (/google/i.test(u.signIn ?? "") ? "Hidden, joined with Google" : "No name");

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const latest = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : byText(b, a));
const nameOf = (u: User) => (u.name ?? u.email ?? "").toLowerCase();

/** The same order as the database's (users.ts), so pages of all apps together neither repeat nor skip anyone. */
export function inOrder(users: User[], sort: Sort): User[] {
  const first = sort === "joined" ? (a: User, b: User) => latest(a.joined, b.joined) : sort === "seen" ? (a: User, b: User) => latest(a.seen, b.seen) : (a: User, b: User) => byText(nameOf(a), nameOf(b));
  return [...users].sort((a, b) => first(a, b) || byText(a.id, b.id) || byText(a.app, b.app));
}
