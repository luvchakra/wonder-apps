/**
 * Counts how the public site is used, from the visitor's browser. What is sent is exactly what is below:
 * the page's own path, the kind of website the visitor came from, a tool step or the app that was opened.
 * Never a file's name, size or content, never an identifier, and nothing is stored on the device.
 * The server (api/usage) turns each message into a daily total.
 */
const PRIVATE = /^\/(dashboard|ticket-answer|careers\/status)(\/|$)/;

/** Automated browsers (our tests, the release checks) are not visitors. */
const counting = () => !navigator.webdriver && !PRIVATE.test(location.pathname);

const post = (event: Record<string, string>) => navigator.sendBeacon?.("/api/usage", new Blob([JSON.stringify(event)], { type: "application/json" }));

/**
 * Views wait here until someone touches the screen, moves the mouse, scrolls with it or presses a key. Programs that only
 * open a link, such as the checks video and mail services run on links people post, never do, so they aren't counted.
 */
let waiting: Record<string, string>[] | null = [];
const SIGNS = ["pointerdown", "pointermove", "touchstart", "wheel", "keydown"];

function person(e?: Event) {
  if (e && !e.isTrusted) return;
  for (const s of SIGNS) removeEventListener(s, person, true);
  const views = waiting ?? [];
  waiting = null;
  views.forEach(post);
}

/** Starts looking for that first sign. Called once, when the first page is shown. */
export function watchForPerson() {
  if (waiting) for (const s of SIGNS) addEventListener(s, person, { capture: true, passive: true });
}

function send(event: Record<string, string>) {
  if (!counting()) return;
  if (event.kind !== "view") person(); // a tool step or a click is itself a sign
  if (waiting) waiting.push(event);
  else post(event);
}

const SITES: [RegExp, string][] = [
  [/(^|\.)(chatgpt|openai|claude|perplexity|copilot\.microsoft|gemini\.google)(\.|$)/, "AI assistants"],
  [/^mail\.|android\.gm$|(^|\.)outlook\.|(^|[^a-z])(e-?mail|newsletter|gmail)([^a-z]|$)/, "Email"],
  [/(^|\.)google(\.|$)|googlequicksearchbox/, "Google"],
  [/(^|\.)(bing|duckduckgo|yahoo|ecosia|yandex|baidu)(\.|$)|^search\.brave/, "Other search engines"],
  [/(^|\.)(youtube|youtu)(\.|$)/, "YouTube"],
  [/(^|\.)instagram(\.|$)/, "Instagram"],
  [/(^|\.)(facebook|fb)(\.|$)/, "Facebook"],
  [/(^|\.)(linkedin|lnkd)(\.|$)/, "LinkedIn"],
  [/(^|\.)(whatsapp|wa\.me)(\.|$)/, "WhatsApp"],
  [/(^|\.)(twitter|x\.com|t\.co)(\.|$)|^x$/, "X"],
  [/(^|\.)reddit(\.|$)/, "Reddit"],
  [/(^|\.)wonderapps\.biz$/, "Our own apps"],
];

/** Short names Instagram and Facebook put in the tags they add themselves. */
const SHORT: Record<string, string> = { ig: "instagram", fb: "facebook" };

/** The kind of website a visitor came from. The address itself stays in the browser. */
export function sourceOf(referrer: string, search: string): string {
  const raw = (new URLSearchParams(search).get("utm_source") ?? "").toLowerCase();
  const tag = SHORT[raw] ?? raw;
  let host = "";
  try {
    host = new URL(referrer).host.toLowerCase();
  } catch {
    // No referrer: typed, bookmarked, or an app that doesn't say.
  }
  for (const from of [tag, host]) {
    const site = from && SITES.find(([re]) => re.test(from));
    if (site) return site[1];
  }
  return host || tag ? "Other websites" : "Direct or unknown";
}

let first = true;
let steps = new Set<string>();
/** For this visit only, and gone with the page: the kind of website it came from, and the last tool used. */
let cameFrom = "";
let lastTool = "";

/** A page was shown. The first page after arriving from outside also counts as a visit; a reload doesn't. */
export function countView(path: string) {
  steps = new Set();
  const arrived = first && (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "navigate";
  first = false;
  const inside = document.referrer.startsWith(`${location.origin}/`);
  if (arrived && !inside) cameFrom = sourceOf(document.referrer, location.search);
  send({ kind: "view", page: path, ...(arrived && !inside ? { source: cameFrom } : {}) });
}

/** A free tool was given a file, showed an error with it, or saved its result. Each counts once per opened page. */
export function countTool(step: "file" | "failed" | "done") {
  if (steps.has(step) || (step === "failed" && !steps.has("file"))) return;
  const page = location.pathname;
  const after = !steps.size && lastTool !== page ? lastTool : "";
  steps.add(step);
  lastTool = page;
  send({ kind: step, page, ...(cameFrom ? { source: cameFrom } : {}), ...(after ? { after } : {}) });
}

/** A link to one of our apps was opened. */
export function countLink(href: string) {
  const [, ours, own] = /^https:\/\/(?:(home|works|creator|ark|id)\.wonderapps\.biz|(waysofwise)\.com)(?:\/|$)/.exec(href) ?? [];
  const app = ours ?? own;
  if (app) send({ kind: "click", page: location.pathname, app });
}
