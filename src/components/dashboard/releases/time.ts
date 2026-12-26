/** "26 Dec, 14:05" in the dashboard's time zone. */
export const zoned = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
