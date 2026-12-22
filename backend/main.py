"""IGNITRA backend: serves the website, the AI prediction and the fire simulation.

Run:  uvicorn main:app --port 8000      then open http://localhost:8000
"""
import io
import json
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from simulation import BURNED, ENV0, FIRE, N, features, make_forest, new_fire, step

HERE = Path(__file__).parent
DATA = HERE / "data"
MODEL = json.loads((HERE / "model.json").read_text())
app = FastAPI(title="IGNITRA", description="Wildfire simulation and spread prediction")


def spread_chance(X):
    """Run the network trained by train.py (scikit-learn MLPClassifier) on feature rows."""
    x = (X - np.array(MODEL["mean"])) / np.array(MODEL["scale"])
    last = len(MODEL["weights"]) - 1
    for k, (w, b) in enumerate(zip(MODEL["weights"], MODEL["biases"])):
        x = x @ np.array(w) + np.array(b)
        x = np.maximum(x, 0) if k < last else 1 / (1 + np.exp(-x))
    return x


def dataset_file():
    files = sorted(DATA.glob("*.csv"))
    return files[0] if files else None


Cells = Field(min_length=N * N, max_length=N * N)


class Snapshot(BaseModel):
    state: list[int] = Cells
    temperature: list[float] = Cells
    moisture: list[float] = Cells
    vegetation: list[float] = Cells
    elevation: list[float] = Cells
    slope: list[float] = Cells
    wind: float = Field(ge=0, le=150)
    dir: float


class Scenario(BaseModel):
    temp: float = ENV0["temp"]
    moist: float = ENV0["moist"]
    wind: float = Field(ENV0["wind"], ge=0, le=150)
    dir: float = ENV0["dir"]
    seed: int = Field(42, ge=0, le=1_000_000)
    steps: int = Field(36, ge=1, le=144)
    starts: list[tuple[int, int]] = [(39, 9), (22, 24)]


@app.get("/api/health")
def health():
    f = dataset_file()
    return dict(status="ok", model="ready", threshold=MODEL["threshold"], test=MODEL["test"], dataset=f.name if f else None)


@app.get("/api/dataset", response_class=PlainTextResponse)
def dataset():
    f = dataset_file()
    if not f:
        raise HTTPException(404, "Put the hackathon CSV file in backend/data")
    out = io.StringIO()
    pd.read_csv(f).to_csv(out, index=False)
    return out.getvalue()


@app.post("/api/predict")
def predict(s: Snapshot):
    """Chance of each cell catching fire within 30 and 60 minutes."""
    g = lambda a: np.array(a, float).reshape(N, N)
    forest = dict(elev=g(s.elevation), slope=g(s.slope), veg=g(s.vegetation))
    X, m = features(forest, np.array(s.state).reshape(N, N), g(s.temperature), g(s.moisture), dict(wind=s.wind, dir=s.dir))
    p30, p60 = np.zeros((N, N)), np.zeros((N, N))
    if len(X):
        P = spread_chance(X)
        p30[m], p60[m] = P[:, 0], np.maximum(P[:, 0], P[:, 1])
    return dict(p30=p30.ravel().tolist(), p60=p60.ravel().tolist())


@app.post("/api/simulate")
def simulate(s: Scenario):
    """Run a fire without crews and return its size every 10 minutes."""
    if any(not (0 <= r < N and 0 <= c < N) for r, c in s.starts):
        raise HTTPException(422, "Start cells must be inside the 64 x 64 grid")
    f, env = make_forest(), dict(temp=s.temp, moist=s.moist, wind=s.wind, dir=s.dir)
    fire, rows = new_fire(f, s.starts), []
    for k in range(s.steps + 1):
        rows.append(dict(minutes=k * 10, burning=int((fire["state"] == FIRE).sum()), burned=int((fire["state"] == BURNED).sum())))
        if k < s.steps:
            step(f, fire, env, s.seed)
    return dict(source="simulation", history=rows, state=fire["state"].ravel().tolist())


app.mount("/", StaticFiles(directory=HERE.parent / "website", html=True), name="website")
