// Finds the subject of a picture. Runs away from the page, and may use WebAssembly (its own
// Content-Security-Policy in next.config.ts). It fetches only the files beside it and the large model from
// our file host, and sends nothing.
import * as runner from "./run/runner.mjs";

// "fine" sees the photo at 1,024 pixels and keeps hair, straps and fingers. "quick" sees only 320, but is
// small, knows things and animals as well as people, and runs on any phone.
// The host is FILES_HOST in src/content/files-host.ts; a changed model gets a new folder number.
const HOST = "https://wonderapps-files.pages.dev";
const FILES = { fine: [`${HOST}/cutout/1/fine.part1`, `${HOST}/cutout/1/fine.part2`], quick: ["./model.onnx"] };
const FINE_BYTES = 44_227_119;

/** A file from the network. Asks a second time, because a busy host now and then misses one request. */
async function ask(name) {
  const get = async () => {
    const response = await fetch(new URL(name, import.meta.url), { referrerPolicy: "no-referrer" });
    if (!response.ok || !response.body) throw new Error(`${name}: ${response.status}`);
    return response;
  };
  return get().catch(() => new Promise((done) => setTimeout(done, 1500)).then(get));
}

/** One file, or one that is kept in parts, as a whole. */
async function fetched(names, progress) {
  const parts = [];
  let have = 0;
  // Together, so a half that is missing is known at once.
  const responses = await Promise.all(names.map(ask));
  for (const response of responses)
    for (const reader = response.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      have += value.length;
      progress?.(Math.min(0.99, have / FINE_BYTES));
    }
  const whole = new Uint8Array(have);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

let ready;
const prepare = () =>
  (ready ??= fetched(["./run/runner.wasm"]).then((wasm) => {
    // More than one core only where the page is cut off from other sites; leave one for the page itself.
    runner.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    runner.env.wasm.wasmBinary = wasm;
    runner.env.logLevel = "error";
  }));

const sessions = {};
const open = (kind) =>
  (sessions[kind] ??= (async () => {
    const [model] = await Promise.all([fetched(FILES[kind], kind === "fine" ? (part) => postMessage({ progress: part }) : undefined), prepare()]);
    postMessage({ progress: 1 });
    // Without the arena the memory of each step is given back at once: slower by little, and phones cope.
    return runner.InferenceSession.create(model, { enableCpuMemArena: false, enableMemPattern: false });
  })());

addEventListener("message", async ({ data: { kind, input, side } }) => {
  try {
    const session = await open(kind);
    // The first output is the finished mask; the others are the steps on the way to it.
    const [name] = session.outputNames;
    const result = await session.run({ [session.inputNames[0]]: new runner.Tensor("float32", input, [1, 3, side, side]) }, [name]);
    postMessage({ output: result[name].data });
  } catch (error) {
    delete sessions[kind];
    postMessage({ failed: String(error) });
  }
});
