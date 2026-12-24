"""Data provenance, offline evaluation and the release policy."""

import hashlib
import json
from pathlib import Path
from statistics import mean

import sacrebleu
from rouge_score.rouge_scorer import RougeScorer

SPLITS = ("train", "validation", "test", "canary")


def normalize(s: str) -> str:
    return " ".join(s.casefold().split())


def load_data(folder: Path):
    seen, data, manifest = set(), {}, {}
    for split in SPLITS:
        raw = (folder / f"{split}.jsonl").read_bytes()
        rows = [json.loads(line) for line in raw.splitlines()]
        if not rows:
            raise ValueError(f"Empty {split} split")
        for r in rows:
            if not isinstance(r, dict) or any(
                not isinstance(r.get(k), str) or not r[k].strip()
                for k in ("query", "answer")
            ):
                raise ValueError(f"Malformed {split} example")
            key = normalize(r["query"])
            if key in seen:
                raise ValueError(f"Duplicate query in {split}: {key}")
            seen.add(key)
        data[split] = rows
        manifest[split] = {"rows": len(rows), "sha256": hashlib.sha256(raw).hexdigest()}
    digest = hashlib.sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()
    return data, {"splits": manifest, "version": digest}


def evaluate(rows, predictions):
    if not rows or len(predictions) != len(rows):
        raise ValueError("Expected one prediction per example")
    rouge = RougeScorer(["rougeL"], use_stemmer=True)
    details = []
    for row, pred in zip(rows, predictions, strict=True):
        details.append(
            {
                **row,
                "prediction": pred,
                "correct": normalize(pred) == normalize(row["answer"]),
                "rouge_l": round(
                    100 * rouge.score(row["answer"], pred)["rougeL"].fmeasure, 4
                ),
            }
        )
    scores = {
        "bleu": sacrebleu.corpus_bleu(
            predictions, [[r["answer"] for r in rows]], use_effective_order=True
        ).score,
        "rouge_l": mean(x["rouge_l"] for x in details),
        "accuracy": 100 * mean(x["correct"] for x in details),
    }
    return {k: round(v, 4) for k, v in scores.items()}, details


def selection_key(scores):
    return tuple(scores[k] for k in ("accuracy", "rouge_l", "bleu"))


def decide(scores, canary, baseline, gates):
    checks = []
    for key in ("accuracy", "bleu", "rouge_l", "canary_accuracy", "canary_delta"):
        if key == "canary_delta":
            observed, minimum = (
                canary["accuracy"] - baseline["accuracy"],
                -gates["max_canary_drop"],
            )
        elif key == "canary_accuracy":
            observed, minimum = canary["accuracy"], gates[key]
        else:
            observed, minimum = scores[key], gates[key]
        checks.append(
            {
                "metric": key,
                "value": observed,
                "minimum": minimum,
                "pass": observed >= minimum,
            }
        )
    return {"passed": all(c["pass"] for c in checks), "checks": checks}
