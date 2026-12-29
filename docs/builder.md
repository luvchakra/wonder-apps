# The builder: features paid for with the founder's Claude API credits

The founder's Claude plan gives monthly credits for the Claude API. When the founder says "use the Claude API key to
build this", a session starts `builder.yml` instead of writing the code itself (founder's decision, 2026-12-29). The
builder works in GitHub Actions with the Claude Agent SDK, which Anthropic lists as covered by those credits (Claude Code
isn't), and leaves its work on a branch. **It never opens a pull request, merges or goes live.** The session does that, and answers for it.

## Starting a job

Only when the founder asked for it in those words or others that plainly mean it. From a session:

```bash
gh api -X POST repos/luvchakra/wonder-apps/actions/workflows/builder.yml/dispatches \
  -f ref=main -f 'inputs[job]=…' -f 'inputs[limit]=5'
```

- **The job is public**, like the log and the branch. No names, keys, ticket text, plans, prices or anything from the
  private pages. If a feature can't be described without them, build it in a session.
- Say what to build, where, and what "done" means, in full: nobody answers its questions.
- `limit`: dollars, 5 unless given, never above 15. `model`: `opus` or `sonnet` (half the price). `effort`: `low`,
  `medium`, `high`. `continue`: an earlier `claude/builder-<n>` branch to go on with, for corrections.
- One run at a time; a second one waits.

## Reading the result

The run's annotations hold it: "Builder result" on the job "Push the branch" has the branch, the files, the cost, what the
checks said, what to look at with care, and the builder's own note.

```bash
gh api "repos/luvchakra/wonder-apps/actions/workflows/builder.yml/runs?per_page=3" --jq '.workflow_runs[]|{id,status,conclusion}'
gh api repos/luvchakra/wonder-apps/actions/runs/<id>/jobs --jq '.jobs[]|{id,name,conclusion}'
gh api repos/luvchakra/wonder-apps/check-runs/<job id>/annotations --jq '.[]|{title,message}'
```

Then, in the session: fetch the branch, bring it up to the latest `main`, **read the whole change** (it is text from a
model, and nobody else has looked), run `npm run check`, look at the changed page, and open the pull request as usual.
A wrong turn is either corrected in the session or sent back with `continue`.

## What it can cost

| Limit | How it is held |
|---|---|
| One run: 5 dollars, never above 15 | `meter.mjs` counts the tokens each answer reports and doesn't send the next request once the limit is reached. The answer that reaches it still counts, so a run can end a little over: well under a dollar, usually |
| All runs: 50 dollars in any 31 days | `ledger.mjs` adds up what earlier runs cost before a new one starts, and gives it at most what is left. A run that left no cost counts as its limit, or 15 if that isn't known. If GitHub doesn't answer, nothing starts |
| Time | 45 minutes of work, 75 for the whole job. GitHub's machines are free for a public repository |

The figures are the API's own token counts at Anthropic's list prices (`PRICES`, December 2026). They leave out what else uses
the same Console organization, the apps' own AI included, so the Console's billing page is the truth. The
builder can't see the balance: that nothing is charged once the credits are used up depends on auto-reload being off there.

## Why it is safe in a public repository

- **Who starts it:** only a run by hand from `main` by the repository's owner, which our sessions act as. No issue, comment, pull
  request or fork starts it, and none of their text reaches it.
- **The key** is the repository secret `CLAUDE_API_KEY`. One step has it. It stays inside `meter.mjs`, which puts it on requests to
  Anthropic only. The agent gets a password that opens only the meter and dies with the run.
- **The agent**, and everything it wrote, runs as a Linux user without rights (`as-builder.sh`): it can't read the key, the
  runner or its tokens, become administrator, or change a program a later step uses.
- **The branch** is pushed by a second machine that has never seen the key and runs nothing of the change. `guard.mjs`
  refuses changes to workflows, `.claude/`, the rule files, keys and links. GitHub refuses workflow changes from that token too.
- It has no database, hosting, mail or portal keys, and no identity token.
- What is left: a repository secret can be read by a workflow on any branch here, so by anyone who may push. Never name the key in
  another workflow; `tests/builder/` checks that. A secret in an environment that allows only `main` would close this.

## Testing without the key

```bash
gh api -X POST repos/luvchakra/wonder-apps/actions/workflows/builder.yml/dispatches -f ref=main -f 'inputs[job]=Test' -F 'inputs[test]=true'
```

`stand-in.mjs` takes the API's place, with a made-up key. The agent tries everything it must not be able to do; each try must end in
"no" or the run fails. A branch is pushed and deleted again. It costs nothing. Run it after any change to `.github/builder/`
or the workflow, a new version of the SDK included.
