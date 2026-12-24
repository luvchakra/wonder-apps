import type { Metadata } from "next";
import { MAX_NOTE, PROBLEM, openTicket, type Problem } from "@/lib/plans/ticket-answer";
import { nextStep, questionKey, questionOf } from "@/lib/plans/ticket-question";
import { ticketNumber } from "@/lib/plans/tickets";

/** One ticket, opened from the ticket email without signing in (src/lib/plans/ticket-answer.ts). Private: never indexed or linked. */
export const metadata: Metadata = { title: "Answer a ticket", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const DONE = { approve: "Approved", reject: "Rejected", comment: "Comment added" } as const;
const button = "min-h-12 w-full rounded-lg px-5 text-base font-semibold";
const outline = `${button} border border-current`;

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="status">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-fg-muted">{children}</p>
    </div>
  );
}

export default async function TicketAnswerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const one = (k: string) => (typeof p[k] === "string" ? p[k] : "");
  const token = one("t");
  const o = await openTicket(token);
  const shell = (children: React.ReactNode) => <div className="mx-auto w-full max-w-xl px-5 py-10">{children}</div>;
  if ("problem" in o) return shell(<Message title="Can’t open this ticket">{PROBLEM[o.problem]}</Message>);

  const { ticket, appName } = o;
  const number = ticketNumber(ticket.id);
  const done = one("done");
  if (Object.hasOwn(DONE, done)) return shell(<Message title={DONE[done as keyof typeof DONE]}>{`Saved on ${number}: ${ticket.title}. You can close this page.`}</Message>);

  const problem = one("problem");
  const question = questionOf(ticket);
  const picked = one("a");
  const choice = question && (picked === "approve" || picked === "reject") ? picked : null;
  return shell(
    <>
      {Object.hasOwn(PROBLEM, problem) && <p role="alert" className="mb-6 rounded-lg border border-line bg-bg-soft p-4">{PROBLEM[problem as Problem]}</p>}
      <p className="text-sm text-fg-muted">{`${number} · ${appName}`}</p>
      <h1 className="mt-1 text-2xl font-semibold">{ticket.title}</h1>
      {question ? (
        <>
          <h2 className="mt-6 text-sm font-semibold">{question.own ? "Your yes or no" : "Claude’s next step"}</h2>
          <p className="mt-1 whitespace-pre-wrap break-words">{question.text}</p>
        </>
      ) : (
        <>
          <h2 className="mt-6 text-sm font-semibold">Next step</h2>
          <p className="mt-1 whitespace-pre-wrap break-words">{nextStep(ticket)}</p>
        </>
      )}
      <form method="post" action="/api/ticket-answer" className="mt-6">
        <input type="hidden" name="t" value={token} />
        <input type="hidden" name="q" value={questionKey(ticket)} />
        <label htmlFor="note" className="text-sm font-semibold">{choice ? "Comment (optional)" : "Comment"}</label>
        <textarea id="note" name="note" rows={4} maxLength={MAX_NOTE} required={!question} className="mt-1 block w-full rounded-lg border border-line bg-bg p-3 text-base" />
        <div className="mt-4 grid gap-3">
          {choice ? (
            <button name="answer" value={choice} className={`${button} bg-fg text-bg`}>{choice === "approve" ? "Approve" : "Reject"}</button>
          ) : (
            <>
              {question && (
                <div className="grid grid-cols-2 gap-3">
                  <button name="answer" value="approve" className={outline}>Approve</button>
                  <button name="answer" value="reject" className={outline}>Reject</button>
                </div>
              )}
              <button name="answer" value="comment" className={`${button} bg-fg text-bg`}>Post comment</button>
            </>
          )}
        </div>
      </form>
    </>,
  );
}
