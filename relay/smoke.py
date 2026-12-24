"""Exercise an actual checkpoint through the ASGI app after training."""

from fastapi.testclient import TestClient
from relay.api import app

with TestClient(app) as client:
    assert client.get("/health").json()["status"] == "ready"
    assert client.get("/metrics").json()["decision"]["passed"]
    sample = next(row for row in app.state.report["examples"] if row["correct"])
    result = client.post("/predict", json={"query": sample["query"]})
    result.raise_for_status()
    assert result.json()["answer"] == sample["prediction"], result.json()
    print(sample["query"], result.json())
