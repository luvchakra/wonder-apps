import { z } from "zod";

/**
 * Where an answer is wanted: the address of a Claude chat, kept with the records in the private database and never in
 * this repository. A mistyped address is left out, so that it can't hide the record it is on.
 */
export const chatAddress = z.string().max(500).regex(/^https:\/\/claude\.ai\/[^\s"'<>\\]*$/).optional().catch(undefined);

type App = { id: string; chat?: string };
const chatOf = (apps: App[], id: string) => apps.find((a) => a.id === id)?.chat;

/** A ticket's own chat, or else its app's. */
export const ticketChat = (t: { app: string; chat?: string }, apps: App[]) => t.chat ?? chatOf(apps, t.app);

/** An activity's own chat, or else the shared one: marketing for every app is reviewed there. */
export const activityChat = (a: { chat?: string }, apps: App[]) => a.chat ?? chatOf(apps, "hub");
