import { build } from "esbuild";
import { mkdir, copyFile, cp, readFile, writeFile } from "node:fs/promises";

const read = (path) => readFile(path, "utf8");
const report = JSON.parse(await read("artifacts/report.json"));
if (!report.decision.passed || !report.browser?.decision.passed)
  throw Error("Release is not approved");
await mkdir("site", { recursive: true });
for (const path of ["index.html", "logo.svg", "style.css"])
  await copyFile("web/" + path, "site/" + path);
await copyFile("artifacts/report.json", "site/report.json");
await cp("artifacts/browser", "site/model", { recursive: true });
await copyFile(
  "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  "site/geist.woff2",
);
await copyFile(
  "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
  "site/ort-wasm-simd-threaded.wasm",
);
await copyFile(
  "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
  "site/ort-wasm-simd-threaded.mjs",
);
const licenses = [
  "NOTICE",
  "LICENSE",
  "web/onnx-license.txt",
  ...["lucide", "@fontsource-variable/geist", "@huggingface/tokenizers"].map(
    (n) => "node_modules/" + n + "/LICENSE",
  ),
];
await writeFile(
  "site/NOTICE.txt",
  (await Promise.all(licenses.map(read))).join("\n\n"),
);
await build({
  entryPoints: ["web/app.js", "web/worker.js"],
  bundle: true,
  outdir: "site",
  format: "esm",
  platform: "browser",
  minify: true,
  target: "es2022",
  loader: { ".json": "json" },
});
