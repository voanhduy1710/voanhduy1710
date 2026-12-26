"""The same cat asleep: lying half curled on the desk, head on its paws. Made of the same shapes as the standing one (catshape.py):
every place of the sleeping body is led back to its place on the standing cat, and shape and coat are read there.
Units and axes as in catshape.py; y = 0 is the desk."""
import numpy as np
import catshape as C
from catshape import cone, ell, smin, step

# The back is bent to an arc: middle of the arc to its right, body lower and wider than standing.
R0, SHORT, WIDE, LOW, SINK = 330.0, 0.80, 1.10, 0.80, 118.0


def _rot(y, p, r):
    cy, sy, cp, sp, cr, sr = np.cos(y), np.sin(y), np.cos(p), np.sin(p), np.cos(r), np.sin(r)
    return np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])


def arc(z, u=0.0, y=0.0):
    """Place on the lying body: z along the standing cat, u to its right (inside the bend), y up."""
    f = (z + 100) * SHORT / R0
    r = R0 - u
    return np.array([r * np.cos(f) - R0, y, r * np.sin(f)])


# Head: chin on the forepaws, turned a little further round than the neck, nose slightly down.
_f = (215 + 100) * SHORT / R0
HEAD_R = _rot(-_f - np.radians(4), np.radians(7), np.radians(5))
HEAD_AT = arc(236.0, 6.0, 131.0)
_d = np.array([-np.sin(_f), 0, np.cos(_f)])   # forwards, at the head
_l = np.array([np.cos(_f), 0, np.sin(_f)])  # to its left

# The forelegs lie under the head, the paws look out in front of the chin.
_c = HEAD_AT * [1, 0, 1]
ARM = [[_c + _l * (s * 62) - _d * 120 + [0, 40, 0], _c + _l * (s * 47) - _d * 5 + [0, 33, 0], _c + _l * (s * 38) + _d * 74 + [0, 30, 0]] for s in (1, -1)]
PAWS = [(_c + _l * (s * 37) + _d * 100, -np.degrees(_f) - s * 5) for s in (1, -1)]
HIND = (arc(-150, 128), -np.degrees((-150 + 100) * SHORT / R0) - 8)

_T = [arc(-405, 8, 78), arc(-440, 45, 52), arc(-425, 120, 33), arc(-360, 172, 27), arc(-270, 190, 26), arc(-170, 190, 25), arc(-85, 186, 24), arc(-15, 176, 23), arc(35, 158, 22)]
TAIL = C.catmull([tuple(p) for p in _T])


def tail_at(p):
    from scipy.spatial import cKDTree
    d, i = cKDTree(TAIL).query(p, workers=2)
    return d, i / (len(TAIL) - 1), i


def body_back(p):
    """Sleeping body -> standing body."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    f = np.arctan2(z, R0 + x)
    r = np.hypot(z, R0 + x)
    zs = R0 * f / SHORT - 100
    u = (r - R0) / WIDE
    # The neck comes down to the desk with the head.
    down = 128 * step(70, 235, zs)
    return np.stack([u, (y + down) / LOW + SINK, zs], -1)


def head_back(p):
    return (p - HEAD_AT) @ HEAD_R + C.HC


def _trunk(q):
    s = C.mir(q)
    d = C.trunk(q)
    d = smin(d, ell(s, (78, 226, 84), (60, 112, 104)), 58)
    # Folded hind legs: the knee stands out at the side.
    b = ell(s, (84, 232, -262), (72, 118, 128))
    b = smin(b, ell(s, (112, 178, -196), (46, 70, 74)), 26)
    return smin(d, b, 20)


def parts(p):
    d = _trunk(body_back(p)) * 0.80
    h = np.full(len(p), 1e3)
    near = np.linalg.norm(p - HEAD_AT, axis=1) < 260
    h[near] = C.head(head_back(p[near]))
    td, tt, ti = tail_at(p)
    t = td - np.interp(ti, np.arange(len(TAIL)), np.interp(np.linspace(0, 1, len(TAIL)), np.linspace(0, 1, len(C.TAIL_R)), C.TAIL_R)) * 0.95
    a = np.full(len(p), 1e3)
    k = p[:, 1] < 130
    q = p[k]
    e = np.full(len(q), 1e3)
    for (A, B, D), (at, turn) in zip(ARM, PAWS):
        g = smin(cone(q, A, B, 42, 35), cone(q, B, D, 35, 31), 10)
        e = smin(e, smin(g, C.paw(q, (at[0], at[2]), turn, 45, 41, 36), 9), 6)  # soft where the paws touch
    at, turn = HIND
    e = np.minimum(e, C.paw(q, (at[0], at[2]), turn, 52, 38, 26, 0.6))
    a[k] = e
    return d, h, t, a


def cat(p):
    s = p.shape[:-1]
    p = p.reshape(-1, 3)
    d, h, t, a = parts(p)
    d = smin(d, t, 12)
    d = smin(d, a, 9)
    q = body_back(p)
    d = smin(d, h, 7 + 50 * step(300, 215, head_back(p)[:, 2]))
    return np.maximum(d, -p[:, 1]).reshape(s)


LO, HI = np.array([-330.0, -6.0, -400.0]), np.array([190.0, 330.0, 420.0])


def head_weight(p):
    """1 on the head, 0 on the body, soft in the neck."""
    s = head_back(p)
    d, h, t, a = parts(p)
    w = step(150, 215, s[:, 2]) * step(26, 6, h)
    return w * step(-4, 6, a - h) * step(-4, 6, t - h)


def headness(p):
    """Which coat a place wears: 1 the head's, 0 the body's, blended over the neck."""
    d, h, t, a = parts(p)
    return step(34, -20, h - np.minimum(d, t))


def back(p, prefer=4):
    """Places on the standing cat, and how a direction there turns into one here (N, 3, 3)."""
    d, h, t, a = parts(p)
    q = body_back(p)
    f = -np.arctan2(p[:, 2], R0 + p[:, 0])
    M = np.zeros((len(p), 3, 3))
    M[:, 0, 0], M[:, 0, 2], M[:, 1, 1], M[:, 2, 0], M[:, 2, 2] = np.cos(f), np.sin(f), 1, -np.sin(f), np.cos(f)
    k = h < np.minimum(np.minimum(d, t), a) + prefer
    q[k], M[k] = head_back(p[k]), HEAD_R
    # The lying body bulges elsewhere: every place goes to the nearest one on the standing cat's skin, where the marks are.
    b = ~k
    e = q[b]
    for _ in range(3):
        g = np.stack([C.body(e + i) - C.body(e - i) for i in np.eye(3)], -1) / 2
        e = e - np.clip(C.body(e), -40, 40)[:, None] * g / np.maximum((g * g).sum(1, keepdims=True), 0.3)
    q[b] = e
    td, tt, ti = tail_at(p)
    k = (t < np.minimum(d, a)) & (tt > 0.03)
    j = np.clip(np.round(tt * (len(C.TAIL) - 1)).astype(int), 1, len(C.TAIL) - 2)
    i = np.clip(ti, 1, len(TAIL) - 2)
    unit = lambda v: v / np.linalg.norm(v, axis=1, keepdims=True)
    T0, T1 = unit(C.TAIL[j + 1] - C.TAIL[j - 1]), unit(TAIL[i + 1] - TAIL[i - 1])

    def frame(T):
        side = unit(np.cross(np.tile([0.0, 1, 0], (len(T), 1)) + 0.01 * T[:, ::-1], T))
        return np.stack([side, np.cross(T, side), T], -1)
    F = frame(T1) @ np.swapaxes(frame(T0), 1, 2)
    q[k] = C.TAIL[j][k] + np.einsum('nji,nj->ni', F, p - TAIL[i])[k]
    M[k] = F[k]
    # Forelegs and paws: white, the way the fur runs from elbow to paw.
    k = (a < np.minimum(np.minimum(d, t), h)) | (a < 2)
    q[k] = np.stack([60 + 0 * q[k, 0], np.where(a[k] < 50, np.clip(30 + 0.9 * np.linalg.norm((p[k] - (_c + _d * 100)) * [1, 0, 1], axis=1), 20, 85), 60), np.full(k.sum(), 100.0)], 1)
    turn = _rot(-_f, np.radians(-90), 0)
    M[k] = turn
    return q, M
