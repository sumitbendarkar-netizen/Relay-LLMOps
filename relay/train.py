"""Run the same CPU-friendly model search locally and in GitHub Actions."""

import hashlib
import json
import os
import random
import subprocess
import time
import tomllib
from datetime import datetime, timezone
from pathlib import Path

import mlflow
import torch
from transformers import Adafactor, set_seed

from relay.model import encode, load, predict
from relay.quality import decide, evaluate, load_data, selection_key

OUT = Path("artifacts")
BUNDLE = OUT / "model"


def score(tokenizer, model, rows):
    return evaluate(rows, predict(tokenizer, model, [r["query"] for r in rows]))


def fit_epoch(model, tokenizer, optimizer, rows, batch_size):
    model.train()
    shuffled = random.sample(rows, len(rows))
    losses = []
    for start in range(0, len(rows), batch_size):
        batch = shuffled[start : start + batch_size]
        x = encode(tokenizer, [r["query"] for r in batch])
        y = tokenizer(
            text_target=[r["answer"] for r in batch], padding=True, return_tensors="pt"
        ).input_ids
        y[y == tokenizer.pad_token_id] = -100
        optimizer.zero_grad(set_to_none=True)
        loss = model(**x, labels=y, use_cache=False).loss
        if not torch.isfinite(loss):
            raise ArithmeticError("Training diverged")
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        losses.append(round(loss.item(), 5))
    return losses


def train(cfg, data, source, rev):
    best = None
    trials = []
    for index, lr in enumerate(cfg["learning_rates"], 1):
        set_seed(cfg["seed"])
        tokenizer, model = load(source, rev)
        name = f"Trial {index:02d}"
        with mlflow.start_run(run_name=name, nested=True) as run:
            mlflow.log_params(
                {"lr": lr, "optimizer": "Adafactor", "batch_size": cfg["batch_size"]}
            )
            optimizer = Adafactor(
                model.parameters(), lr=lr, relative_step=False, scale_parameter=False
            )
            trial = {
                "name": name,
                "lr": lr,
                "run": run.info.run_id,
                "loss": [],
                "history": [],
            }
            for epoch in range(1, cfg["epochs"] + 1):
                losses = fit_epoch(
                    model, tokenizer, optimizer, data["train"], cfg["batch_size"]
                )
                trial["loss"].extend(losses)
                scores, _ = score(tokenizer, model, data["validation"])
                trial["history"].append(scores)
                avg = sum(losses) / len(losses)
                mlflow.log_metrics(
                    {"loss": avg, **{f"val_{k}": v for k, v in scores.items()}},
                    step=epoch,
                )
                print(name, epoch, round(avg, 4), scores, flush=True)
                if best is None or selection_key(scores) > selection_key(
                    best["validation"]
                ):
                    best = {"index": index - 1, "epoch": epoch, "validation": scores}
                    model.save_pretrained(BUNDLE, safe_serialization=True)
                    tokenizer.save_pretrained(BUNDLE)
            trials.append(trial)
            del optimizer, model
    return best, trials


def git_revision():
    result = subprocess.run(
        ["git", "rev-parse", "HEAD"], capture_output=True, text=True
    )
    return result.stdout.strip() or "local"


def main():
    started = time.perf_counter()
    config = tomllib.loads(Path("config.toml").read_text())
    cfg = config["training"]
    torch.set_num_threads(cfg["threads"])
    OUT.mkdir(exist_ok=True)
    # Never leave a passing manifest next to a failed or partial new checkpoint.
    (OUT / "report.json").unlink(missing_ok=True)
    data, manifest = load_data(Path("data"))
    source = config["model"]["name"]
    rev = config["model"]["revision"]
    if local := os.getenv("RELAY_BASE_DIR"):
        source = Path(local)
        rev = None
    revision = git_revision()
    mlflow.set_tracking_uri(os.getenv("MLFLOW_TRACKING_URI", "sqlite:///mlflow.db"))
    mlflow.set_experiment("Relay Support Desk")
    with mlflow.start_run(run_name="Support Desk") as run:
        mlflow.log_params(
            {
                **cfg,
                **config["model"],
                "data_version": manifest["version"],
                "commit": revision,
            }
        )
        mlflow.log_dict(manifest, "dataset.json")
        mlflow.log_artifact("config.toml")
        tokenizer, base = load(source, rev)
        params = sum(p.numel() for p in base.parameters())
        baseline = {}
        for split in ("test", "canary"):
            baseline[split], baseline[split + "_rows"] = score(
                tokenizer, base, data[split]
            )
        del base
        best, trials = train(cfg, data, source, rev)
        tokenizer, winner = load(BUNDLE)
        metrics, examples = score(tokenizer, winner, data["test"])
        canary, probes = score(tokenizer, winner, data["canary"])
        decision = decide(metrics, canary, baseline["canary"], config["gates"])
        report = {
            "id": run.info.run_id,
            "commit": revision,
            "number": os.getenv("GITHUB_RUN_NUMBER"),
            "finished": datetime.now(timezone.utc).isoformat(),
            "seconds": round(time.perf_counter() - started, 1),
            "model": config["model"],
            "parameters": params,
            "training": cfg,
            "dataset": manifest,
            "trials": trials,
            "best": best,
            "metrics": metrics,
            "baseline": baseline,
            "examples": examples,
            "canary": canary,
            "probes": probes,
            "decision": decision,
            "files": {
                p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                for p in BUNDLE.iterdir()
                if p.is_file()
            },
        }
        (OUT / "report.json").write_text(json.dumps(report, indent=2) + "\n")
        mlflow.log_metrics(
            {
                **metrics,
                "canary_accuracy": canary["accuracy"],
                "baseline_accuracy": baseline["test"]["accuracy"],
            }
        )
        mlflow.set_tag("release", "approved" if decision["passed"] else "blocked")
        mlflow.log_artifact(str(OUT / "report.json"))
        if os.getenv("RELAY_LOG_WEIGHTS") == "1":
            mlflow.log_artifacts(str(BUNDLE), "model")
        print(
            json.dumps(
                {k: report[k] for k in ("metrics", "canary", "decision")}, indent=2
            )
        )
        if not decision["passed"]:
            raise SystemExit("Quality gate failed. Release blocked.")


if __name__ == "__main__":
    main()
