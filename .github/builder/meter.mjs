/**
 * The only thing that holds the API key while the builder works. The agent runs as another user of the machine and
 * talks to this small server with a password made for the run; the server puts the real key on the request, counts
 * what the answer cost and refuses the next request once the run's limit is reached. See docs/builder.md.
 */
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";

/** Dollars per million tokens, from Anthropic's price page on 29 Dec 2026. Small requests are counted at the price for long ones. */
const PRICES = {
  opus: { input: 4, write5m: 5, write1h: 8, read: 0.2, output: 20 },
  sonnet: { input: 2, write5m: 2.5, write1h: 4, read: 0.1, output: 10 },
  haiku: { input: 0.5, write5m: 0.625, write1h: 1, read: 0.05, output: 2.5 },
};

/** A model of another family has no price here, so it isn't allowed at all. */
export const priceOf = (model) => PRICES[Object.keys(PRICES).find((family) => String(model).includes(`-${family}-`))];

export function costOf(model, usage = {}) {
  const p = priceOf(model);
  if (!p) return 0;
  const written = usage.cache_creation_input_tokens ?? 0;
  const hour = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const tokens = (n) => (Number.isFinite(n) ? n : 0);
  return (tokens(usage.input_tokens) * p.input + Math.max(0, written - hour) * p.write5m + hour * p.write1h + tokens(usage.cache_read_input_tokens) * p.read + tokens(usage.output_tokens) * p.output) / 1e6;
}

/**
 * Reads the tokens used out of an answer, whole or streamed. Later figures of a stream replace earlier ones. A stream
 * that broke off never said how much it wrote, so it counts as the most it could have written.
 */
export function usageReader(most = 0) {
  let rest = "";
  let whole = "";
  let finished = false;
  const usage = {};
  const line = (text) => {
    if (!text.startsWith("data:")) return;
    try {
      const event = JSON.parse(text.slice(5));
      if (event.type === "message_delta") finished = true;
      for (const [k, v] of Object.entries(event.message?.usage ?? event.usage ?? {})) if (v !== null) usage[k] = v;
    } catch {
      /* not JSON: nothing to count */
    }
  };
  return {
    add(text, streamed) {
      if (!streamed) return void (whole += text);
      const lines = (rest + text).split("\n");
      rest = lines.pop();
      lines.forEach(line);
    },
    end(streamed) {
      if (streamed) {
        line(rest);
        if (!finished && usage.input_tokens !== undefined) usage.output_tokens = most;
      } else {
        try {
          Object.assign(usage, JSON.parse(whole).usage);
        } catch {
          /* an answer without figures */
        }
      }
      return usage;
    },
  };
}

const ALLOWED = new Set(["/v1/messages", "/v1/messages/count_tokens"]);
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function startMeter({ key, limit, upstream = "https://api.anthropic.com" }) {
  const password = randomBytes(24).toString("hex");
  const spent = { dollars: 0, requests: 0, problem: "" };
  const server = createServer(async (req, res) => {
    const refuse = (status, message) => {
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }));
    };
    try {
      const path = new URL(req.url, "http://meter").pathname;
      const given = String(req.headers["x-api-key"] ?? req.headers.authorization?.replace(/^Bearer /, "") ?? "");
      const chunks = [];
      for await (const c of req) chunks.push(c);
      if (!same(given, password)) return refuse(401, "Wrong password for this run.");
      if (req.method !== "POST" || !ALLOWED.has(path)) return refuse(404, "The builder may only ask for messages.");
      const body = Buffer.concat(chunks);
      const { model, max_tokens } = JSON.parse(body.toString("utf8"));
      if (!priceOf(model)) return refuse(400, "The builder may not use this model.");
      if (spent.dollars >= limit) {
        spent.problem = "The limit for this run was reached.";
        return refuse(400, `The limit of $${limit} for this run was reached.`);
      }

      const headers = { "x-api-key": key, "content-type": "application/json" };
      for (const [k, v] of Object.entries(req.headers)) if (/^(anthropic-|user-agent$|accept$|x-app$|x-stainless-)/.test(k)) headers[k] = String(v);
      const answer = await fetch(upstream + req.url, { method: "POST", headers, body, redirect: "error" });
      const streamed = (answer.headers.get("content-type") ?? "").includes("event-stream");
      const back = {};
      for (const [k, v] of answer.headers) if (/^(content-type|request-id|retry-after|anthropic-ratelimit-.*|x-should-retry)$/.test(k)) back[k] = v;
      res.writeHead(answer.status, back);
      const reader = usageReader(max_tokens);
      const text = new TextDecoder();
      let start = "";
      try {
        for await (const c of answer.body ?? []) {
          const part = text.decode(c, { stream: true });
          if (start.length < 600) start += part;
          reader.add(part, streamed);
          if (!res.destroyed) res.write(c);
        }
      } finally {
        if (path === "/v1/messages") {
          spent.requests++;
          spent.dollars += costOf(model, reader.end(streamed));
        }
        if (!answer.ok) spent.problem = `The API answered ${answer.status}: ${messageIn(start)}`;
        else if (path === "/v1/messages") spent.problem = "";
      }
      res.end();
    } catch (e) {
      spent.problem = `The API couldn't be reached (${e.cause?.code ?? e.name}).`;
      if (res.headersSent) res.destroy();
      else refuse(502, "The API couldn't be reached.");
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, password, spent, stop: () => (server.closeAllConnections(), new Promise((ok) => server.close(ok))) };
}

function messageIn(text) {
  try {
    return JSON.parse(text).error.message.slice(0, 300);
  } catch {
    return "no reason given";
  }
}
