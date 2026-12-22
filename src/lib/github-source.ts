import "server-only";

/**
 * Reads one product source file from GitHub, given its raw.githubusercontent.com URL.
 *
 * With `GITHUB_SOURCE_TOKEN` set (a fine-grained token, Contents: read-only) the file is read
 * through GitHub's authenticated API. Without it, or when GitHub refuses the token, the raw URL
 * is read directly. The token goes only to api.github.com and never into an error or a log line.
 */

const RAW_URL = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/;
const TIMEOUT_MS = 8000;

/** The contents API address of a raw file URL, or null when it isn't one. */
export function contentsUrl(raw: string): string | null {
  const m = RAW_URL.exec(raw);
  return m ? `https://api.github.com/repos/${m[1]}/${m[2]}/contents/${m[4]}?ref=${encodeURIComponent(m[3])}` : null;
}

export async function fetchSourceFile(raw: string): Promise<string> {
  const token = process.env.GITHUB_SOURCE_TOKEN?.trim();
  const api = token ? contentsUrl(raw) : null;
  if (api) {
    try {
      const res = await fetch(api, {
        headers: { Accept: "application/vnd.github.raw+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (res.ok) return await res.text();
      console.warn("[github-source] authenticated read refused, trying the raw URL", { status: res.status });
    } catch {
      console.warn("[github-source] authenticated read failed, trying the raw URL");
    }
  }
  const res = await fetch(raw, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
  return res.text();
}
