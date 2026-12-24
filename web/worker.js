import * as ort from "onnxruntime-web/wasm";
import { Tokenizer } from "@huggingface/tokenizers";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", self.location.href).href;

async function download(name) {
  const response = await fetch("model/" + name);
  if (!response.ok) throw Error("Cannot load " + name);
  if (name.endsWith(".json")) return response.json();
  const reader = response.body.getReader(),
    chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    self.postMessage({ bytes: value.length });
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function load() {
  const session = async (name) =>
    ort.InferenceSession.create(await download(name + ".onnx"), {
      executionProviders: ["wasm"],
    });
  const [tok, config, encoder, decoder] = await Promise.all([
    download("tokenizer.json"),
    download("tokenizer_config.json"),
    session("encoder"),
    session("decoder"),
  ]);
  return { tokenizer: new Tokenizer(tok, config), encoder, decoder };
}

function tensor(ids) {
  return new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [
    1,
    ids.length,
  ]);
}

let ready;
self.onmessage = async ({ data }) => {
  try {
    const { tokenizer, encoder, decoder } = await (ready ??= load());
    self.postMessage({ ready: true });
    const start = performance.now();
    const { ids } = tokenizer.encode(
      "Answer this customer support question in one sentence: " + data.trim(),
    );
    if (ids.at(-1) !== 1) ids.push(1);
    if (ids.length > 96) ids.splice(95, ids.length - 95, 1);
    const { memory } = await encoder.run({ ids: tensor(ids) });
    const tokens = [0];
    for (let i = 0; i < 24; i++) {
      const { next } = await decoder.run({ tokens: tensor(tokens), memory });
      const token = Number(next.data[0]);
      if (token === 1) break;
      tokens.push(token);
    }
    self.postMessage({
      answer: tokenizer
        .decode(tokens.slice(1), { skip_special_tokens: true })
        .trim(),
      ms: Math.round(performance.now() - start),
    });
  } catch (error) {
    ready = null;
    self.postMessage({ error: String(error.message || error) });
  }
};
