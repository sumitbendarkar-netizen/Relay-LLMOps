from fastapi.testclient import TestClient
from relay import api


def test_api(monkeypatch):
    monkeypatch.setattr(
        api,
        "verified_report",
        lambda _: dict(id="a1", metrics={}, canary={}, decision={}),
    )
    monkeypatch.setattr(api, "load", lambda _: ("tokenizer", "model"))
    monkeypatch.setattr(api, "predict", lambda t, m, q: [q[0] + "!"])
    with TestClient(api.create_app()) as client:
        assert client.get("/health").json()["run"] == "a1"
        assert client.get("/metrics").status_code == 200
        for query in [" ", "x" * 301]:
            assert client.post("/predict", json={"query": query}).status_code == 422
        assert client.post("/predict", json={"query": "Hi"}).json() == {
            "answer": "Hi!",
            "run": "a1",
        }
