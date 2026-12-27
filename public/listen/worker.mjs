// Writes down what is said in one piece of a recording. The recording stays here in the browser; the only
// things fetched are the speech model's files, from the address the page gives. Allowed WebAssembly, and that
// one address, by its own policy in next.config.ts.
import * as runner from "../cutout/run/runner.mjs";
import { choose, END, lastTime, loudness, sentences, silence, spectrogram, START, stuck } from "./speech.mjs";

let encoder;
let decoder;
let words;
let shape;

async function fetched(url, progress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const parts = [];
  let size = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    progress(value.length);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
const joined = async (parts) => new Uint8Array(await new Blob(await Promise.all(parts)).arrayBuffer());

/** Files too large for the host are kept in parts, which list.json names. */
async function load(base) {
  const list = JSON.parse(new TextDecoder().decode(await fetched(`${base}/list.json`, () => {})));
  let done = 0;
  const get = (name) =>
    fetched(`${base}/${name}`, (more) => {
      done += more;
      postMessage({ loaded: Math.min(1, done / list.bytes) });
    });
  const [encoder, decoder, words] = await Promise.all([joined(list.encoder.map(get)), joined(list.decoder.map(get)), joined([get(list.words)])]);
  return { encoder, decoder, words, shape: list.shape };
}

async function open(files) {
  runner.env.wasm.numThreads = 1;
  runner.env.wasm.wasmBinary = await fetched(new URL("../cutout/run/runner.wasm", import.meta.url), () => {});
  runner.env.logLevel = "error";
  encoder = await runner.InferenceSession.create(files.encoder);
  decoder = await runner.InferenceSession.create(files.decoder);
  shape = files.shape;
  words = JSON.parse(new TextDecoder().decode(files.words));
}

const tensor = (type, data, shape) => new runner.Tensor(type, data, shape);
const ids = (list) => tensor("int64", BigInt64Array.from(list, BigInt), [1, list.length]);

/** One look at up to 30 seconds. `reached` is how far into it the model wrote things down, in seconds. */
async function look(sound, offset) {
  const length = sound.length / 16000;
  const { last_hidden_state: heard } = await encoder.run({ input_features: tensor("float32", spectrogram(sound), [1, 80, 3000]) });
  // The memory of what was said so far, empty to begin with.
  let memory = {};
  for (const name of decoder.inputNames.filter((n) => n.startsWith("past_"))) memory[name] = tensor("float32", new Float32Array(0), [1, shape[0], 0, shape[1]]);
  const said = [];
  let input = START;
  const most = Math.min(220, 20 + Math.ceil(length * 9));
  while (said.length < most) {
    const result = await decoder.run({ input_ids: ids(input), encoder_hidden_states: heard, use_cache_branch: tensor("bool", [said.length > 0], [1]), ...memory });
    const { data, dims } = result.logits;
    const size = dims[2];
    const row = (n) => data.slice(n * size, (n + 1) * size);
    if (!said.length && silence(row(0)) > 0.6) return { found: [], reached: 8 };
    const next = choose(row(dims[1] - 1), said);
    memory = Object.fromEntries(
      Object.entries(memory).map(([name, old]) => {
        const now = result[name.replace("past_key_values", "present")];
        // The part about the sound is worked out once, on the first step.
        return [name, name.includes("encoder") && said.length ? old : now];
      }),
    );
    if (next === END) break;
    said.push(next);
    input = [next];
    // Music or noise: leave it out and go on a little further.
    if (stuck(said)) return { found: [], reached: 8 };
  }
  return { found: sentences(said, words, offset, length), reached: lastTime(said) ?? length };
}

/** The model may stop at a pause with speech still to come, so it looks again from there until none is left. */
async function listen(sound, offset) {
  const found = [];
  for (let at = 0; at < sound.length; ) {
    const rest = sound.subarray(at);
    if (loudness(rest).filter((v) => v > 0.015).length < 6) break;
    const { found: more, reached } = await look(rest, offset + at / 16000);
    found.push(...more);
    at += Math.round(Math.max(1, reached) * 16000);
  }
  return found;
}

addEventListener("message", async ({ data }) => {
  try {
    if (data.base || data.files) {
      const files = data.files ?? (await load(data.base));
      await open(files);
      return postMessage({ ready: true, files: data.share ? files : undefined });
    }
    const found = await listen(data.sound, data.from / 16000);
    postMessage({ found });
  } catch (error) {
    postMessage({ failed: String(error) });
  }
});
