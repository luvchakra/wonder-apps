/**
 * Looks at the files a job changed before they are pushed (docs/builder.md). Runs in the push job, from main, and
 * never runs anything of the change itself.
 *
 *   node guard.mjs <repository with the change staged> <report.json> <branch>
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const NEVER = [/^\.github\//, /^\.claude\//, /(^|\/)(CLAUDE|AGENTS)\.md$/, /(^|\/)\.env(?!\.example$)/, /(^|\/)\.git(modules|attributes)$/, /(^|\/)\.npmrc$/, /^scripts\/release\.mjs$/];
const LOOK = [
  [/(^|\/)package(-lock)?\.json$/, "packages"],
  [/^supabase\//, "the database"],
  [/^(vercel\.json|next\.config\.ts|src\/proxy\.ts)$/, "how the site is served"],
  [/^src\/lib\/(dashboard\/(auth|session)|connections|releases)/, "sign-in, keys or releases"],
  [/privacy|legal|terms/i, "legal text"],
  [/^scripts\//, "scripts that run on our machines"],
];

/** `git diff --raw` lines as [mode, path]. A link or a repository inside this one is never taken. */
export function look(files) {
  const refused = files.filter(([mode, path]) => !["100644", "100755", "000000"].includes(mode) || NEVER.some((r) => r.test(path))).map(([, path]) => path);
  return { refused, careful: LOOK.filter(([r]) => files.some(([, path]) => r.test(path))).map(([, what]) => what) };
}

export const annotation = (kind, title, text) => `::${kind} title=${title}::${text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [repo, reportFile, branch] = process.argv.slice(2);
  const raw = execFileSync("git", ["-C", repo, "diff", "--cached", "--raw", "--no-renames", "-z"], { encoding: "utf8", maxBuffer: 64 << 20 }).split("\0");
  const files = [];
  for (let i = 0; i + 1 < raw.length; i += 2) files.push([raw[i].split(" ")[1], raw[i + 1]]);
  const { refused, careful } = look(files);
  const report = JSON.parse(readFileSync(reportFile, "utf8"));
  const push = files.length > 0 && refused.length === 0;
  const text = JSON.stringify({ branch: push ? branch : null, files: files.map(([, p]) => p).slice(0, 60), refused, careful, ...report }, null, 1);
  console.log(annotation(refused.length || report.problem ? "warning" : "notice", "Builder result", text));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Cost: $${report.dollars} of $${report.limit}. ${report.problem || "Finished."} Checks: ${report.checks}. ${push ? `Branch: ${branch}` : "Nothing to push."}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `push=${push}\n`);
}
