import { Card } from "@/components/dashboard/parts";
import { byInbox } from "@/lib/emails/summary";
import type { EmailRow } from "@/lib/emails/store";

const head = "pb-2 text-left text-xs font-normal max-sm:sr-only";
const soft = { color: "var(--d-ink-3)" };
const ink2 = { color: "var(--d-ink-2)" };

/** Which inbox gets which emails, read from the addresses in use now. */
export function Inboxes({ rows }: { rows: EmailRow[] }) {
  const { inboxes, off, own } = byInbox(rows);
  return (
    <Card title="Which inbox gets what">
      <table className="w-full text-sm max-sm:block">
        <thead className="max-sm:block">
          <tr className="max-sm:block">
            <th scope="col" className={head} style={soft}>Inbox</th>
            <th scope="col" className={head} style={soft}>Emails</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--d-line)] max-sm:block">
          {inboxes.map((i) => (
            <tr key={i.address} className="max-sm:block max-sm:py-3">
              <th scope="row" className="py-3 pr-6 text-left align-top font-medium max-sm:block max-sm:p-0" style={{ color: "#fff" }}>
                <span className="max-sm:break-all sm:whitespace-nowrap">{i.address}</span>
                <span className="block text-xs font-normal" style={soft}>{i.count} {i.count === 1 ? "kind" : "kinds"} of email</span>
              </th>
              <td className="py-3 align-top max-sm:block max-sm:px-0 max-sm:pb-0 max-sm:pt-2" style={ink2}>
                {i.lines.map((l) => (
                  <p key={l.category} className="mt-1 first:mt-0">
                    <span style={{ color: "#fff" }}>{l.title}:</span> {l.names.join(", ")}.{l.note ? ` ${l.note}.` : ""}
                  </p>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs" style={soft}>
        {off.length ? `Switched off: ${off.join(", ")}. ` : ""}
        {own ? `${own} more, such as sign-in emails, go to the address of the account they are about.` : ""}
      </p>
    </Card>
  );
}
