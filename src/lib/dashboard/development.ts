import { totalsFor, type PortfolioTotals } from "@/content/progress";
import { getLatestProgress, getTrackerMeta } from "@/lib/content/load";
import { currentName, storedKey } from "@/lib/app-key";
import { restRpc } from "@/lib/content/supabase";
import { fetchSourceFile } from "@/lib/github-source";

/**
 * Development progress per product. Numbers come only from the latest snapshot WonderApps
 * recorded (the daily progress cron); with none recorded the section shows no numbers, never
 * zeros. The progress files themselves are copied into the database by the same runs
 * (private.progress_documents, migration 0011) and shown from there. Only a deployment without
 * the write key (local runs), or a file not copied yet, reads the source directly.
 */

const GH = "https://github.com/luvchakra";
const RAW = "https://raw.githubusercontent.com/luvchakra";

export type DevDoc = { label: string; repo: string; path: string };

/** Which files make up each product's development section, in reading order. */
export const DEV_SOURCES: Record<string, { repo: string; docs: DevDoc[] }> = {
  wonderhome: {
    repo: "wonder-home",
    docs: [
      { label: "Where the whole application stands", repo: "wonder-home", path: "docs/PROGRESS.md" },
      { label: "Live progress log", repo: "wonder-home", path: "tracking/PROGRESS.md" },
    ],
  },
  wonderworks: {
    repo: "wonder-works",
    docs: [
      { label: "Progress by epic", repo: "wonder-works", path: "docs/PROGRESS.md" },
      { label: "Implementation tracker (every requirement)", repo: "wonder-works", path: "docs/IMPLEMENTATION_TRACKER.md" },
    ],
  },
  wondercreator: {
    repo: "wonder-creator",
    docs: [{ label: "Progress by capability", repo: "wonder-creator", path: "docs/progress.md" }],
  },
  wonderark: {
    repo: "founder-collab",
    docs: [{ label: "Progress tracker (every backlog)", repo: "founder-collab", path: "docs/PROGRESS-TRACKER.md" }],
  },
  wonderid: {
    repo: "wonder-agent",
    docs: [
      { label: "IGA and Agent ID: live progress", repo: "wonder-agent", path: "docs/WonderID/progress/PROGRESS.md" },
      { label: "Programme rollup (every module)", repo: "wonder-agent", path: "docs/PROGRESS.md" },
    ],
  },
};

export const rawUrl = (d: DevDoc) => `${RAW}/${d.repo}/main/${d.path}`;
export const blobUrl = (d: DevDoc) => `${GH}/${d.repo}/blob/main/${d.path}`;

const TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; text: string }>();

async function fetchText(url: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return { ok: true, text: hit.text };
  try {
    const text = await fetchSourceFile(url);
    cache.set(url, { at: Date.now(), text });
    return { ok: true, text };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 160) : "fetch failed" };
  }
}

type StoredDoc = { source: string; body: string; fetched_at: string };
const sourceOf = (d: DevDoc) => `${d.repo}/${d.path}`;

export type DocResult = { source: string; ok: boolean; error?: string };

/** Copies every progress file into the database. A file that can't be read keeps its last copy. */
export async function recordDocuments(writeKey: string): Promise<DocResult[]> {
  return Promise.all(
    Object.entries(DEV_SOURCES).flatMap(([slug, { docs }]) =>
      docs.map(async (doc): Promise<DocResult> => {
        const source = sourceOf(doc);
        try {
          const body = await fetchSourceFile(rawUrl(doc));
          if (!body.trim()) throw new Error("the file is empty");
          await restRpc("record_progress_document", { write_key: writeKey, p_source: source, p_product: storedKey(slug), p_body: body });
          return { source, ok: true };
        } catch (e) {
          return { source, ok: false, error: (e instanceof Error ? e.message : "failed").slice(0, 200) };
        }
      }),
    ),
  );
}

/** The stored copies for one product; `head` keeps only the start of each file. Empty without a write key. */
async function storedDocs(slug: string, head: number | null): Promise<Map<string, StoredDoc>> {
  const key = process.env.PROGRESS_WRITE_KEY;
  if (!key) return new Map();
  try {
    const rows = await restRpc<StoredDoc[]>("progress_documents", { write_key: key, p_product: storedKey(slug), p_head: head });
    return new Map(rows.map((r) => [r.source, r]));
  } catch (e) {
    console.error(`[development] ${slug} stored files unavailable:`, e instanceof Error ? e.message : e);
    return new Map();
  }
}

export type Fact = { label: string; value: string };

const FACT_KEYS = /last updated|current|next|phase/i;

/** A headline, not a changelog: the latest entry only (logs append "Earlier — …"), trimmed for a card. */
export function brief(text: string, max = 240): string {
  const latest = text.split(/\s+Earlier(?:\s+(?:the same day|—|-|:))/)[0].trim();
  return latest.length > max ? `${latest.slice(0, max - 1).trimEnd()}…` : latest;
}

/**
 * The short key/value table some trackers open with (WonderID's "Current phase / Next story",
 * WonderHome's "Current module / Current story"). Only the first two-column table near the top,
 * only the rows worth a headline, values trimmed for a card.
 */
export function keyFacts(md: string): Fact[] {
  const lines = md.split("\n").slice(0, 80);
  const out: Fact[] = [];
  let inTable = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith("|")) {
      if (inTable && out.length) break;
      inTable = false;
      continue;
    }
    const cells = t.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    if (cells.length !== 2) {
      if (inTable && out.length) break;
      continue;
    }
    inTable = true;
    const [k, v] = cells;
    if (!k || /^:?-+:?$/.test(k) || /^(metric|key)$/i.test(k) || !FACT_KEYS.test(k)) continue;
    const value = v.replace(/`/g, "").replace(/\*\*/g, "");
    out.push({ label: k, value: brief(value) });
  }
  return out;
}

export type DevSection = {
  slug: string;
  /** Null only when no snapshot has been recorded for the product. */
  totals: PortfolioTotals | null;
  /** The day the numbers were recorded (the latest stored progress snapshot). */
  recordedOn: string | null;
  lastUpdated: string | null;
  currentFocus: string | null;
  /** What this product's count includes, from the site's copy (`tracker` document). */
  counts: string | null;
  facts: Fact[];
  /** When the numbers were last read from the product's tracker. */
  readAt: string | null;
  docs: { doc: DevDoc; markdown: string | null; error: string | null; readAt: string }[];
};

/** `head` limits each file to its start, for pages that only need the headline facts. */
export async function loadDevSection(slug: string, head: number | null = null): Promise<DevSection | null> {
  const src = DEV_SOURCES[slug];
  if (!src) return null;
  const stored = await storedDocs(slug, head);
  const docs = await Promise.all(
    src.docs.map(async (doc) => {
      const copy = stored.get(sourceOf(doc));
      if (copy) return { doc, markdown: currentName(copy.body), error: null, readAt: copy.fetched_at };
      const r = await fetchText(rawUrl(doc));
      return { doc, markdown: r.ok ? currentName(r.text) : null, error: r.ok ? null : r.error, readAt: new Date().toISOString() };
    }),
  );

  // Numbers: the latest snapshot WonderApps recorded (the progress recorder parses the same file
  // with the same parser as /appstracker).
  const recorded = await getLatestProgress()
    .then((m) => m.get(slug) ?? null)
    .catch(() => null);
  const totals: PortfolioTotals | null = recorded?.rows.length ? totalsFor(recorded.rows) : null;
  const recordedOn = recorded?.snapshot.captured_on ?? null;
  let lastUpdated: string | null = recorded?.snapshot.source_last_updated ?? null;
  const currentFocus: string | null = recorded?.snapshot.current_focus ?? null;

  const counts = await getTrackerMeta()
    .then((all) => all.find((t) => t.slug === slug)?.meta.methodology ?? null)
    .catch(() => null);

  const facts = docs.flatMap((d) => (d.markdown ? keyFacts(d.markdown) : []));
  const updatedFact = facts.find((f) => /last updated/i.test(f.label));
  if (updatedFact && (!lastUpdated || updatedFact.value > lastUpdated)) lastUpdated = updatedFact.value.slice(0, 10);

  return {
    slug,
    totals,
    recordedOn,
    readAt: recorded?.snapshot.captured_at ?? null,
    lastUpdated,
    currentFocus: currentFocus ? brief(currentFocus) : null,
    counts,
    facts: facts.filter((f) => !/last updated/i.test(f.label)),
    docs,
  };
}
