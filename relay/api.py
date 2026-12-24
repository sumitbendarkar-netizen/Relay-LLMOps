"""FastAPI service for a single, immutable, approved model."""

import os
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock

import torch
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, StringConstraints
from typing import Annotated

from relay.model import load, predict
from relay.release import verified_report


class Request(BaseModel):
    query: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ]


class Prediction(BaseModel):
    answer: str
    run: str


def create_app():
    lock = Lock()

    @asynccontextmanager
    async def lifespan(app):
        root = Path(os.getenv("RELAY_ARTIFACTS", "artifacts"))
        app.state.report = verified_report(root)
        torch.set_num_threads(2)
        app.state.model = load(root / "model")
        yield

    app = FastAPI(title="Relay · Support Desk", version="1.0", lifespan=lifespan)

    @app.get("/health")
    def health():
        return {"status": "ready", "run": app.state.report["id"]}

    @app.get("/metrics")
    def metrics():
        report = app.state.report
        return {k: report[k] for k in ("id", "metrics", "canary", "decision")}

    @app.post("/predict", response_model=Prediction)
    def generate(body: Request):
        with lock:
            text = predict(*app.state.model, [body.query])[0]
        return Prediction(answer=text, run=app.state.report["id"])

    if Path("site/index.html").exists():
        app.mount("/", StaticFiles(directory="site", html=True), name="dashboard")
    else:

        @app.get("/")
        def home():
            return {
                "service": "Relay · Support Desk",
                "docs": "/docs",
                "health": "/health",
            }

    return app


app = create_app()
