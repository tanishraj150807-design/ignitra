"""IGNITRA fire simulation in NumPy. Mirrors website/engine.js cell for cell.

Grid 64 x 64, one cell = 100 m x 100 m, one step = 10 minutes.
"""
import numpy as np

N, STEP_MIN = 64, 10
FUEL, FIRE, BURNED, OUT, WATER, BREAK = range(6)
ENV0 = dict(temp=36.0, moist=12.0, wind=26.0, dir=65.0)
MASK = np.uint64(0xFFFFFFFF)
NEAR = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]


def chance(seed, t, i):
    """Repeatable random numbers in [0, 1): same seed, same fire."""
    u = np.uint64
    i = np.asarray(i, dtype=np.uint64)
    x = (u(seed) * u(374761393) + u(t + 1) * u(668265263) + (i + u(1)) * u(1103515245)) & MASK
    x = ((x ^ (x >> u(13))) * u(1274126177)) & MASK
    x = ((x ^ (x >> u(15))) * u(2246822519)) & MASK
    return (x ^ (x >> u(16))).astype(np.float64) / 4294967296.0


CELL = np.arange(N * N).reshape(N, N)


def make_forest():
    r, c = np.mgrid[0:N, 0:N].astype(float)
    x, y = c / 63, r / 63
    elev = (1400 + 380 * np.sin(3.1 * x + .5) * np.cos(2.6 * y - .7) + 170 * np.sin(7.3 * x - 4.1 * y + 1.2)
            + 90 * np.cos(11.7 * y + 5.3 * x) + 45 * np.sin(19 * x + 2) * np.sin(17 * y + 1))
    d_river = np.abs(c - (45 + 6 * np.sin(r / 9) + 2.5 * np.sin(r / 4 + 1)))
    lake = ((c - 13) / 4.6) ** 2 + ((r - 50) / 3.2) ** 2
    water = (d_river < .75) | (lake < 1)
    veg = np.clip(60 + 24 * np.sin(5.2 * x + 3.7 * y) + 17 * np.cos(9.1 * y - 6.3 * x + 1) + 16 * (chance(7, 0, CELL) - .5), 6, 98)
    veg[water] = 0
    t_bump = 1.6 * np.sin(6.1 * x + 2.2 * y) - .0065 * (elev - 1400)
    m_bump = 5 * np.sin(4.3 * y - 2.9 * x + .8) + 9 * np.exp(-d_river / 2.5) + 7 * np.exp(-np.maximum(0, lake - 1) / 1.5)
    gy, gx = np.gradient(elev, 100.0)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    return dict(elev=elev, slope=slope, veg=veg, water=water, t_bump=t_bump, m_bump=m_bump)


def weather(f, env):
    temp = env["temp"] + f["t_bump"]
    moist = np.clip(env["moist"] + f["m_bump"] - .2 * (env["temp"] - 30), 2, 80)
    return temp, moist


def shift(a, dr, dc, fill=0.0):
    """Value of the cell at (-dr, -dc) from each cell, so sources push towards (dr, dc)."""
    out = np.full_like(a, fill)
    out[max(dr, 0):N + min(dr, 0), max(dc, 0):N + min(dc, 0)] = a[max(-dr, 0):N + min(-dr, 0), max(-dc, 0):N + min(-dc, 0)]
    return out


def wind_vec(env):
    a = np.radians(env["dir"])
    return -np.cos(a), np.sin(a)


def ignition(f, state, temp, moist, env):
    """Chance that each unburned cell catches fire in the next 10 minutes."""
    burning = (state == FIRE).astype(float)
    wr, wc = wind_vec(env)
    stay = np.ones((N, N))
    base = (.075 * (.2 + f["veg"] / 100) * np.minimum(1.6, np.exp(-.06 * (moist - 12))) * np.maximum(.5, 1 + .02 * (temp - 28)))
    for dr, dc in NEAR:
        d = np.hypot(dr, dc)
        src = shift(burning, dr, dc)
        rise = np.degrees(np.arctan((f["elev"] - shift(f["elev"], dr, dc)) / (100 * d)))
        q = (base * np.exp(.036 * env["wind"] * (dr * wr + dc * wc) / d) * np.exp(.025 * np.clip(rise, -20, 30)) * (.7 if d > 1 else 1))
        stay *= 1 - src * np.minimum(.9, q)
    return np.where(state == FUEL, 1 - stay, 0)


def new_fire(f, starts):
    state = np.where(f["water"], WATER, FUEL).astype(np.uint8)
    for r, c in starts:
        if state[r, c] == FUEL:
            state[r, c] = FIRE
    return dict(state=state, age=np.zeros((N, N), np.uint8), t=0)


def step(f, fire, env, seed):
    """Move the fire forward by 10 minutes."""
    temp, moist = weather(f, env)
    s, age = fire["state"], fire["age"]
    p = ignition(f, s, temp, moist, env)
    burning = s == FIRE
    age[burning] += 1
    catch = (p > 0) & (chance(seed, fire["t"], CELL) < p)
    s[burning & (age >= 3 + np.floor(f["veg"] / 34))] = BURNED
    s[catch] = FIRE
    age[catch] = 0
    fire["t"] += 1


FEATURES = ["fire close by", "fire around", "downwind (near)", "downwind (wide)", "distance to fire", "wind speed", "wind x downwind",
            "uphill from fire", "temperature", "moisture", "vegetation", "slope"]


def features(f, state, temp, moist, env, reach=6):
    burning = (state == FIRE).astype(float)
    wr, wc = wind_vec(env)
    s1, s3, a1, a3, up = (np.zeros((N, N)) for _ in range(5))
    dm = np.full((N, N), 99.0)
    for dr in range(-reach, reach + 1):
        for dc in range(-reach, reach + 1):
            if not (dr or dc):
                continue
            d = np.hypot(dr, dc)
            al, e1, e3 = (dr * wr + dc * wc) / d, np.exp(-d / 1.2), np.exp(-d / 3)
            src = shift(burning, dr, dc)
            s1 += e1 * src; s3 += e3 * src; a1 += e1 * al * src; a3 += e3 * al * src
            up += e1 * src * np.clip((f["elev"] - shift(f["elev"], dr, dc)) / d, -60, 60)
            dm = np.where((src > 0) & (d < dm), d, dm)
    m = (state == FUEL) & (dm < 99)
    k, w = m.sum(), env["wind"] / 60
    X = np.column_stack([np.log1p(4 * s1[m]), np.log1p(s3[m]), a1[m] / s1[m], a3[m] / s3[m], dm[m], np.full(k, w), a1[m] / s1[m] * w,
                         up[m] / s1[m] / 60, temp[m], moist[m], f["veg"][m], f["slope"][m]])
    return X, m
