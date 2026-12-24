import { createHash } from "node:crypto";
import { commentsOf, type Ticket } from "./tickets";

/**
 * What an Approve or Reject on a ticket answers, and how the answer is written into its comments.
 * An answer always quotes the sentence it answered, so a later change to the ticket can't stretch it.
 */
export type Answer = "approve" | "reject" | "comment";
export const ANSWERS: readonly Answer[] = ["approve", "reject", "comment"];

export const said = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** `next` is the ticket's next step; older tickets only say what needs doing. */
export const nextStep = (t: Ticket) => said(t.next) || said(t.fix) || "No next step written yet.";

const clip = (s: string) => (s.length > 1500 ? `${s.slice(0, 1499)}…` : s);

/**
 * The sentence a yes or no is about: the ticket's own question (`ask`), or else the step Claude is
 * about to take. A ticket that waits for the founder to do something has nothing to approve.
 */
export function questionOf(t: Ticket): { text: string; own: boolean } | null {
  if (t.status === "done") return null;
  const ask = said(t.ask);
  if (ask) return { text: clip(ask), own: true };
  const step = said(t.next) || said(t.fix);
  return t.who === "claude" && step ? { text: clip(step), own: false } : null;
}

/** Changes when the question changes, so an answer to an old wording is refused. */
export const questionKey = (t: Ticket) => {
  const q = questionOf(t);
  return q ? createHash("sha256").update(q.text).digest("base64url").slice(0, 16) : "";
};

const WORD = { approve: "Approved", reject: "Rejected" } as const;

export function answerText(t: Ticket, answer: Answer, note: string): string {
  const q = questionOf(t);
  if (answer === "comment" || !q) return note;
  return `${WORD[answer]}: “${q.text}”${note ? `\n${note}` : ""}`;
}

/** The last yes or no given to the question as it is worded now. */
export function lastAnswer(t: Ticket): { answer: "approve" | "reject"; at: string } | null {
  if (!questionOf(t)) return null;
  for (const c of commentsOf(t).reverse())
    for (const answer of ["approve", "reject"] as const) if (c.text.startsWith(answerText(t, answer, ""))) return { answer, at: c.at };
  return null;
}
