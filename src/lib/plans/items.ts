import type { Plans } from "./schema";

/** One shape for tasks and issues, so every view lists them the same way. */
export type Item = {
  collection: "tasks" | "issues";
  id: string;
  version: number;
  app: string;
  owner: "you" | "claude" | "pro" | "both";
  title: string;
  text: string;
  why: string;
  due: string;
  first: boolean;
  status: "todo" | "doing" | "waiting" | "lawyer" | "done";
  focus: "live" | "market" | "";
  /** Its heading in the backlog. */
  group: "live" | "market" | "later";
  /** The record that tracks this one, when it is a duplicate. */
  sameAs: string | null;
  order: number;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const group = (v: unknown, fallback: Item["group"]): Item["group"] => (v === "live" || v === "market" || v === "later" ? v : fallback);

export function toItems(plans: Pick<Plans, "tasks" | "issues">): Item[] {
  const issues = plans.issues.map((x): Item => ({
    collection: "issues", id: x.id, version: x.version, app: x.app, owner: x.who, title: x.title, text: x.next || x.fix || "",
    why: [x.why, str(x.src) && `Source: ${str(x.src)}.`].filter(Boolean).join(" "),
    due: "", first: x.pri === 0, status: x.status, focus: x.focus ?? "", group: group(x.group, x.pri === 2 ? "later" : "live"), sameAs: str(x.sameAs) || null, order: num(x.order),
  }));
  const tasks = plans.tasks.filter((t) => !t.removed).map((t): Item => ({
    collection: "tasks", id: t.id, version: t.version, app: t.biz || "hub", owner: t.owner, title: t.title, text: t.how ?? "", why: "",
    due: t.due ?? "", first: false, status: t.status, focus: t.focus ?? "", group: group(t.group, t.phase === "market" ? "market" : t.phase === "added" ? "later" : "live"), sameAs: str(t.sameAs) || null, order: num(t.order),
  }));
  // Open before done, then "fix first", then by date with undated last.
  return [...issues, ...tasks].sort(
    (a, b) =>
      Number(a.status === "done") - Number(b.status === "done") ||
      Number(b.first) - Number(a.first) ||
      (a.due || "9999").localeCompare(b.due || "9999") ||
      a.order - b.order,
  );
}

export const byOrder = <T extends { order?: number }>(l: T[]) => [...l].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** "2027-01-04" → "4 Jan 2027", without a time zone shifting the day. */
export const day = (iso: string) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "No date");
