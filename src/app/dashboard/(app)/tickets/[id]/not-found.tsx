import Link from "next/link";
import { Empty } from "@/components/dashboard/parts";

export default function TicketNotFound() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Ticket not found</h1>
      <Empty>There is no ticket with that number.</Empty>
      <Link href="/dashboard/tickets" className="text-sm underline underline-offset-2">All tickets</Link>
    </div>
  );
}
