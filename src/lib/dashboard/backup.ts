import "server-only";

/**
 * Whether last night's database backup worked, for the daily alert email. A run counts only when
 * the copy was stored, fetched back, restored and matched (.github/workflows/backup-nightly.yml),
 * so "the last success is recent" is the whole question. It also catches a night that never ran,
 * which GitHub's own failure email can't.
 */

const WORKFLOW = "luvchakra/wonder-apps/actions/workflows/backup-nightly.yml";
/** The backup runs at 20:15 UTC and this check at about 02:40, so one missed night is over a day old. */
const MAX_AGE_HOURS = 26;
const TIMEOUT_MS = 8000;

/** A sentence for the alert email, or null when the last backup is recent. */
export async function backupProblem(now = Date.now()): Promise<string | null> {
  const token = process.env.GITHUB_SOURCE_TOKEN?.trim();
  try {
    const res = await fetch(`https://api.github.com/repos/${WORKFLOW}/runs?status=success&branch=main&per_page=1`, {
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const body = (await res.json()) as { workflow_runs?: { created_at?: string }[] };
    if (!Array.isArray(body.workflow_runs)) throw new Error("unexpected answer");
    const last = Date.parse(body.workflow_runs[0]?.created_at ?? "");
    if (Number.isNaN(last)) return "Database backup: no backup has ever succeeded.";
    const hours = Math.floor((now - last) / 3_600_000);
    return hours < MAX_AGE_HOURS ? null : `Database backup: last night's backup failed or didn't run. The last good copy is ${hours} hours old.`;
  } catch (e) {
    console.error("[backup] could not check the last backup:", e instanceof Error ? e.message : "failed");
    return "Database backup: could not check whether last night's backup worked.";
  }
}
