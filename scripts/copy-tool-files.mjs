// Files some tools load by address at run time, so they have to be in public/: pdf.js's worker, fonts, CJK
// maps and image decoders (Sign PDF), the model runner (Remove background), and the text reader with its two languages
// (Image to Word and Excel). Runs after every install;
// the copies aren't committed.
import { cpSync, rmSync } from "node:fs";

for (const dir of ["public/pdfjs", "public/cutout/run", "public/reader"]) rmSync(dir, { recursive: true, force: true });
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
cpSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdfjs/pdf.worker.min.mjs");

cpSync("node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs", "public/cutout/run/runner.mjs");
cpSync("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "public/cutout/run/runner.wasm");

cpSync("node_modules/tesseract.js/dist/worker.min.js", "public/reader/worker.js");
cpSync("node_modules/tesseract.js/LICENSE.md", "public/reader/LICENSE.txt");
for (const kind of ["", "-simd", "-relaxedsimd"]) cpSync(`node_modules/tesseract.js-core/tesseract-core${kind}-lstm.wasm.js`, `public/reader/tesseract-core${kind}-lstm.wasm.js`);
for (const lang of ["eng", "hin"]) cpSync(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`, `public/reader/${lang}.traineddata.gz`);
