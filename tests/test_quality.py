import json
from pathlib import Path

import pytest

from relay.quality import SPLITS, decide, evaluate, load_data, selection_key
from relay.release import verified_report


def test_manifest_stable_and_separate():
    rows, manifest = load_data(Path("data"))
    assert set(rows) == set(SPLITS)
    assert manifest == load_data(Path("data"))[1]
    assert all(manifest["splits"][s]["rows"] == len(rows[s]) for s in SPLITS)


@pytest.mark.parametrize("value", ["", "{}", "not json"])
def test_bad_data(tmp_path, value):
    (tmp_path / "train.jsonl").write_text(value)
    with pytest.raises(ValueError):
        load_data(tmp_path)


def test_overlap(tmp_path):
    for name, q in zip(SPLITS, ["Question", "  QUESTION "]):
        (tmp_path / f"{name}.jsonl").write_text(json.dumps(dict(query=q, answer="yes")))
    with pytest.raises(ValueError, match="Duplicate"):
        load_data(tmp_path)


def test_metrics():
    rows = [{"answer": "Track your order in purchase history."}]
    perfect, _ = evaluate(rows, [rows[0]["answer"]])
    assert set(perfect.values()) == {100}
    assert (
        evaluate(rows, ["  TRACK your   ORDER in purchase history. "])[0]["accuracy"]
        == 100
    )
    wrong, _ = evaluate(rows, ["nothing"])
    assert wrong["accuracy"] == 0
    assert selection_key(perfect) > selection_key(wrong)
    with pytest.raises(ValueError):
        evaluate(rows, [])


def test_canary_veto_and_inclusive_thresholds():
    scores = dict(accuracy=80, bleu=75, rouge_l=90)
    gates = dict(**scores, canary_accuracy=60, max_canary_drop=0)
    assert decide(scores, scores, scores, gates)["passed"]
    assert not decide(scores, {"accuracy": 79}, scores, gates)["passed"]
    assert not decide({**scores, "bleu": 74}, scores, scores, gates)["passed"]
    assert not decide(scores, {"accuracy": 59}, {"accuracy": 30}, gates)["passed"]


def test_reject_blocked_release(tmp_path):
    (tmp_path / "report.json").write_text('{"decision":{"passed":false}}')
    with pytest.raises(RuntimeError, match="quality gates"):
        verified_report(tmp_path)
