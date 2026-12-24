"""Validate the release decision and detect a stale or truncated model bundle."""

import hashlib
import json
from pathlib import Path


def verified_report(root: Path):
    report = json.loads((root / "report.json").read_text())
    decision = report["decision"]
    if (
        not decision["passed"]
        or not decision["checks"]
        or not all(c["pass"] and c["value"] >= c["minimum"] for c in decision["checks"])
    ):
        raise RuntimeError("Release has not passed its quality gates")
    files = report["files"]
    if not {"model.safetensors", "tokenizer.json", "config.json"} <= files.keys():
        raise RuntimeError("Incomplete model manifest")
    for name, digest in files.items():
        if name != Path(name).name:
            raise RuntimeError("Invalid manifest path")
        with (root / "model" / name).open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise RuntimeError(f"Checksum mismatch for {name}")
    return report
