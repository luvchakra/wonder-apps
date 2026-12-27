// Files some tools load by address at run time, so they have to be in public/: pdf.js's worker, fonts, CJK
// maps and image decoders (Sign PDF), and the model runner (Remove background). Runs after every install;
// the copies aren't committed.
import { cpSync, rmSync } from "node:fs";

for (const dir of ["public/pdfjs", "public/cutout/run"]) rmSync(dir, { recursive: true, force: true });
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
cpSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdfjs/pdf.worker.min.mjs");

cpSync("node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs", "public/cutout/run/runner.mjs");
cpSync("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "public/cutout/run/runner.wasm");
