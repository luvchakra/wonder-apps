// Finds the subject of a picture. Runs away from the page, and is the only code on the site allowed to use
// WebAssembly (its own Content-Security-Policy in next.config.ts). It fetches only the files beside it.
import * as runner from "./run/runner.mjs";

const fetched = async (name) => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

const session = (async () => {
  const [wasm, model] = await Promise.all([fetched("./run/runner.wasm"), fetched("./model.onnx")]);
  runner.env.wasm.numThreads = 1;
  runner.env.wasm.wasmBinary = wasm;
  runner.env.logLevel = "error";
  return runner.InferenceSession.create(model);
})();
session.then(
  () => postMessage({ ready: true }),
  (error) => postMessage({ failed: String(error) }),
);

addEventListener("message", async ({ data: { input, side } }) => {
  try {
    const run = await session;
    // The first output is the finished mask; the others are the steps on the way to it.
    const [name] = run.outputNames;
    const result = await run.run({ [run.inputNames[0]]: new runner.Tensor("float32", input, [1, 3, side, side]) }, [name]);
    postMessage({ output: result[name].data });
  } catch (error) {
    postMessage({ failed: String(error) });
  }
});
