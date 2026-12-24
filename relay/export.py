"""Export and re-evaluate a batch-one, greedy, int8 browser model."""

import json
import shutil
import tempfile
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
import onnx
from onnx import numpy_helper, helper

from relay.model import load, prompt
from relay.quality import decide, evaluate
from relay.release import verified_report

ROOT = Path("artifacts")
WEB = ROOT / "browser"


class Encoder(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.encoder = model.encoder

    def forward(self, ids):
        return self.encoder(input_ids=ids, return_dict=False)[0]


class Decoder(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.decoder = model.decoder
        self.projection = model.lm_head

    def forward(self, tokens, memory):
        features = self.decoder(
            input_ids=tokens,
            encoder_hidden_states=memory,
            use_cache=False,
            return_dict=False,
        )[0]
        return self.projection(features[:, -1, :]).argmax(dim=-1)


def export(module, inputs, names, output, axes, name):
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        fp = Path(folder) / "weights.onnx"
        torch.onnx.export(
            module.eval(),
            inputs,
            fp,
            dynamo=False,
            opset_version=17,
            input_names=names,
            output_names=[output],
            dynamic_axes=axes,
        )
        quantize_weights(fp, WEB / f"{name}.onnx")


def quantize_weights(source, destination):
    """INT8 storage with per-channel scales. Keep activations in float32.

    Avoid dynamic activation quantization, which can saturate on some CPUs.
    All dequantization nodes precede their consumers in the serialized graph.
    """
    model = onnx.load(source)
    graph = model.graph
    nodes = []
    for weight in list(graph.initializer):
        if (
            len(weight.dims) != 2
            or min(weight.dims) < 64
            or weight.data_type != onnx.TensorProto.FLOAT
        ):
            continue
        name = weight.name
        data = numpy_helper.to_array(weight)
        # Rows for embedding tables, columns for the linear projections.
        axis = 0 if "embed_tokens" in name else 1
        scale = np.maximum(np.max(np.abs(data), axis=1 - axis) / 127, 1e-10)
        q = (
            np.rint(data / np.expand_dims(scale, 1 - axis))
            .clip(-127, 127)
            .astype(np.int8)
        )
        inputs = [name + suffix for suffix in (".int8", ".scale", ".zero")]
        graph.initializer.remove(weight)
        for a, key in zip(
            [q, scale, np.zeros_like(scale, dtype=np.int8)], inputs, strict=True
        ):
            graph.initializer.append(numpy_helper.from_array(a, key))
        nodes.append(helper.make_node("DequantizeLinear", inputs, [name], axis=axis))
    for node in reversed(nodes):
        graph.node.insert(0, node)
    onnx.checker.check_model(model)
    onnx.save(model, destination)


def main():
    report = verified_report(ROOT)
    torch.set_num_threads(2)
    WEB.mkdir(exist_ok=True)
    tokenizer, model = load(ROOT / "model")
    ids = torch.tensor([[55, 33, 23, 1]])
    export(
        Encoder(model),
        (ids,),
        ["ids"],
        "memory",
        {"ids": {1: "source"}, "memory": {1: "source"}},
        "encoder",
    )
    export(
        Decoder(model),
        (torch.tensor([[0, 33]]), torch.randn(1, 4, model.config.d_model)),
        ["tokens", "memory"],
        "next",
        {"tokens": {1: "target"}, "memory": {1: "source"}},
        "decoder",
    )
    for name in ("tokenizer.json", "tokenizer_config.json"):
        shutil.copyfile(ROOT / "model" / name, WEB / name)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    enc, dec = [
        ort.InferenceSession(
            str(WEB / f"{name}.onnx"), options, providers=["CPUExecutionProvider"]
        )
        for name in ("encoder", "decoder")
    ]

    def generate(query):
        ids = tokenizer(
            prompt(query), return_tensors="np", truncation=True, max_length=96
        ).input_ids
        memory = enc.run(None, {"ids": ids})[0]
        tokens = [0]
        for _ in range(24):
            token = dec.run(
                None, {"memory": memory, "tokens": np.array([tokens], dtype=np.int64)}
            )[0].item()
            if token == tokenizer.eos_token_id:
                break
            tokens.append(token)
        return tokenizer.decode(tokens, skip_special_tokens=True)

    browser = {"bytes": sum(p.stat().st_size for p in WEB.iterdir())}
    for split, key in [("test", "examples"), ("canary", "probes")]:
        rows = report[key]
        predictions = [generate(row["query"]) for row in rows]
        browser[split], browser[key] = evaluate(rows, predictions)
    gates = {c["metric"]: c["minimum"] for c in report["decision"]["checks"]}
    gates["max_canary_drop"] = -gates.pop("canary_delta")
    browser["decision"] = decide(
        browser["test"], browser["canary"], report["baseline"]["canary"], gates
    )
    print("Browser quality", browser["test"], browser["canary"])
    if not browser["decision"]["passed"]:
        raise SystemExit("Quantized model failed the release policy")
    report["browser"] = browser
    (ROOT / "report.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
