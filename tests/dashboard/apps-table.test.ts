import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppsTable } from "../../src/components/dashboard/AppsTable";
import type { AppSnapshot } from "../../src/lib/dashboard/types";
import type { PlansState } from "../../src/lib/plans/store";
import { filterTickets, parseView } from "../../src/lib/plans/ticket-lists";
import type { Ticket } from "../../src/lib/plans/tickets";

const ticket = (id: string, more: object) => ({ id, app: "wise", title: id, status: "todo", who: "claude", pri: 2, updatedAt: "2026-12-28T00:00:00Z", ...more }) as unknown as Ticket;
const issues = [ticket("wise-1", {}), ticket("wise-2", { who: "both", status: "you" }), ticket("wise-3", { who: "you", parked: true }), ticket("wise-4", { who: "you", status: "done" })];

test("every number on the overview opens the list behind it, with the same count for tickets", () => {
  const snap = { slug: "waysofwise", status: "ok", fetchedAt: "2026-12-29T02:07:00Z", results: Object.fromEntries([["total-accounts", 7], ["new-accounts", 5], ["mau", 4]].map(([id, value]) => [id, { id, kind: "stat", value, prev: null }])) } as unknown as AppSnapshot;
  const plans = { state: "ok", plans: { issues } } as unknown as PlansState;
  const roll = { users: 7, newUsers: 5, mau: 4 } as unknown as Parameters<typeof AppsTable>[0]["roll"];
  const html = renderToStaticMarkup(createElement(AppsTable, { snaps: { waysofwise: snap }, roll, plans, releases: { state: "off" } as never, range: "7d" }));
  const links = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1].replaceAll("&amp;", "&"), m[2]]);
  const at = (href: string) => links.find(([h]) => h === href)?.[1];
  assert.deepEqual(
    ["/dashboard/users?app=wise", "/dashboard/users?app=wise&show=new&range=7d", "/dashboard/users?app=wise&show=active&range=7d", "/dashboard/tickets?app=wise", "/dashboard/tickets?app=wise&owner=you&status=active", "/dashboard/users", "/dashboard/users?show=new&range=7d", "/dashboard/tickets"].map(at),
    ["7", "5", "4", "3", "1 needs you", "7", "5", "3"],
  );
  const ctx = { apps: [{ id: "wise", name: "The Ways of the Wise" }], today: "2026-12-29" };
  const listed = (q: string) => filterTickets(issues, parseView(new URLSearchParams(q), ctx), "", ctx).length;
  assert.deepEqual([listed("app=wise"), listed("app=wise&owner=you&status=active")], [3, 1]);
});
