// Sharpens one piece of a picture at a time. The page starts several of these, one per processor core, and
// hands each the same files, so they are fetched once. Allowed WebAssembly by its own policy in next.config.ts.
import * as runner from "../cutout/run/runner.mjs";

let session;
addEventListener("message", async ({ data: { wasm, model, input, w, h } }) => {
  try {
    if (wasm) {
      runner.env.wasm.numThreads = 1;
      runner.env.wasm.wasmBinary = wasm;
      runner.env.logLevel = "error";
      session = await runner.InferenceSession.create(model);
      return postMessage({ ready: true });
    }
    const { y } = await session.run({ x: new runner.Tensor("float32", input, [1, 3, h, w]) });
    postMessage({ output: y.data }, [y.data.buffer]);
  } catch (error) {
    postMessage({ failed: String(error) });
  }
});
