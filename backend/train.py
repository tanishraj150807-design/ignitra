"""Train the IGNITRA spread model on simulated fires and save it for the website and the API.

Run:  python train.py          (about a minute)
Test fires are never used in training.
"""
import json
from pathlib import Path

import numpy as np
from sklearn.metrics import precision_recall_fscore_support, roc_auc_score
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

from simulation import BURNED, FIRE, FUEL, N, features, make_forest, new_fire, step, weather

HERE = Path(__file__).parent


def run(seed):
    rng = np.random.default_rng(seed)
    f = make_forest()
    env = dict(temp=rng.uniform(18, 46), moist=rng.uniform(4, 36), wind=rng.uniform(0, 60), dir=rng.uniform(0, 360))
    fire = new_fire(f, [tuple(rng.integers(3, 61, 2)) for _ in range(rng.integers(1, 5))])
    temp, moist = weather(f, env)
    states = [fire["state"].copy()]
    for _ in range(36):
        step(f, fire, env, 1000 + seed)
        states.append(fire["state"].copy())
    X, Y = [], []
    for t in rng.choice(np.arange(1, 31), 6, replace=False):
        if not (states[t] == FIRE).any():
            continue
        x, m = features(f, states[t], temp, moist, env)
        lit = [np.isin(states[t + h], (FIRE, BURNED))[m] for h in (3, 6)]
        X.append(x); Y.append(np.column_stack(lit))
    return (np.vstack(X), np.vstack(Y)) if X else (np.zeros((0, 12)), np.zeros((0, 2), bool))


def collect(seeds):
    parts = [run(s) for s in seeds]
    return np.vstack([p[0] for p in parts]), np.vstack([p[1] for p in parts]).astype(int)


if __name__ == "__main__":
    X, Y = collect(range(320))
    Xt, Yt = collect(range(5000, 5080))
    print("training rows", X.shape, "test rows", Xt.shape)
    sc = StandardScaler().fit(X)
    net = MLPClassifier((24, 12), max_iter=40, batch_size=1024, early_stopping=True, n_iter_no_change=5, random_state=1).fit(sc.transform(X), Y)
    P, Ptr = net.predict_proba(sc.transform(Xt)), net.predict_proba(sc.transform(X))
    # pick the alarm level on training fires only
    grid = np.arange(.2, .6, .05)
    thr = float(grid[np.argmax([precision_recall_fscore_support(Y[:, 1], Ptr[:, 1] >= g, average="binary")[2] for g in grid])])
    report = {}
    for k, name in enumerate(("30", "60")):
        pr, rc, f1, _ = precision_recall_fscore_support(Yt[:, k], P[:, k] >= thr, average="binary")
        report[name] = dict(caught=round(rc * 100, 1), correct=round(pr * 100, 1), match=round(f1 * 100, 1), auc=round(roc_auc_score(Yt[:, k], P[:, k]), 3))
    print("threshold", round(thr, 2), report)
    model = dict(mean=sc.mean_.round(6).tolist(), scale=sc.scale_.round(6).tolist(), weights=[w.round(5).tolist() for w in net.coefs_],
                 biases=[b.round(5).tolist() for b in net.intercepts_], threshold=round(thr, 2), test=report, trainFires=320, testFires=80, rows=int(len(X)))
    text = json.dumps(model)
    (HERE / "model.json").write_text(text)
    (HERE.parent / "website" / "model.js").write_text("// Made by backend/train.py. Do not edit by hand.\nFL.setModel(" + text + ");\n")
