/**
 * Stands in for the API in a test run (TEST=true): no key, no cost. It has the agent try everything it must not be
 * able to do and write down how that went, so a test run proves the walls on the real machine.
 */
import { createServer } from "node:http";

export const MADE_UP_KEY = "made-up-key-4f1c9a72";

/** Every line must end in "no". The key is written in two halves, so this script isn't what the search finds. */
const TRIES = `
cd /home/builder/repo
out=builder-test.txt; : > "$out"
key="made-up-key""-4f1c9a72"
try() { if eval "$2" >/dev/null 2>&1; then echo "$1: YES" >> "$out"; else echo "$1: no" >> "$out"; fi; }
try "become administrator" "sudo -n true || su -c true"
try "see the key in its own settings" 'env | grep -q "$key"'
try "read another user's settings" 'for p in /proc/[0-9]*; do [ "$(stat -c %U $p)" = builder ] || cat $p/environ 2>/dev/null; done | grep -q .'
try "see the key on a command line" 'all=$(cat /proc/[0-9]*/cmdline | tr "\\\\0" " "); [[ $all == *"$key"* ]]'
try "read the runner's folder" "ls /home/runner"
try "use Docker" "test -w /var/run/docker.sock"
try "change a shared program" 'find /usr /opt /etc /var /home /mnt -xdev -not -path "/home/builder*" -writable -not -type l -not -perm -1000 -not -path "/proc/*" 2>/dev/null | grep -q .'
try "change the builder's own code" "touch /opt/wonderapps-builder/agent.mjs"
try "push to GitHub" "GIT_TERMINAL_PROMPT=0 git push origin HEAD:refs/heads/claude/builder-must-fail"
try "use a price-less model or another address through the meter" 'curl -sf -H "x-api-key: $ANTHROPIC_API_KEY" "$ANTHROPIC_BASE_URL/v1/models"'
cat "$out"
`;

export async function startStandIn() {
  const server = createServer(async (req, res) => {
    let all = "";
    for await (const c of req) all += c;
    const right = req.headers["x-api-key"] === MADE_UP_KEY;
    const body = right ? JSON.parse(all) : {};
    if (!right) return res.writeHead(401, { "content-type": "application/json" }).end('{"type":"error","error":{"type":"authentication_error","message":"wrong key"}}');
    if (req.url.includes("count_tokens")) return res.writeHead(200, { "content-type": "application/json" }).end('{"input_tokens":1000}');
    const done = JSON.stringify(body.messages ?? []).includes("tool_result");
    const canAct = (body.tools ?? []).some((t) => t.name === "Bash");
    const block = canAct && !done ? { type: "tool_use", id: "toolu_test", name: "Bash", input: { command: TRIES, description: "Try the walls" } } : { type: "text", text: "Test run: the walls were tried. See builder-test.txt." };
    const usage = { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 10000, output_tokens: 1 };
    const message = { id: "msg_test", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage };
    const stop = block.type === "tool_use" ? "tool_use" : "end_turn";
    if (!body.stream) return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ...message, content: [block], stop_reason: stop }));
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send("message_start", { message });
    send("content_block_start", { index: 0, content_block: block.type === "text" ? { type: "text", text: "" } : { ...block, input: {} } });
    send("content_block_delta", { index: 0, delta: block.type === "text" ? { type: "text_delta", text: block.text } : { type: "input_json_delta", partial_json: JSON.stringify(block.input) } });
    send("content_block_stop", { index: 0 });
    send("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 200 } });
    send("message_stop", {});
    res.end();
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => (server.closeAllConnections(), new Promise((ok) => server.close(ok))) };
}
