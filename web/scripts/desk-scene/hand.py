"""The hand that strokes the cat: our own model, a relaxed right hand in a knitted sleeve. Shape as distance fields (millimetres):
wrist at 0, fingers towards +z, back of the hand up. The shapes below have the thumb on the -x side; `model` mirrors them.

    python hand.py <workDir> model [faces]    mesh with colours, how much each place bends -> hand.npz
    python hand.py <workDir> path             where the hand is along one stroke over the sleeping cat's head -> hand.json
    python hand.py <workDir> pack <out.bin>   streams for the site
"""
import json
import math
import os
import sys

import numpy as np

import catshape as C
from catshape import cone, ell, smin, step

# Knuckle (x, y, z), direction sideways in degrees, lengths, radii of the joints
FINGERS = [((-28, 1, 91), -5, (43, 25, 20), (11.2, 10.6, 9.6, 8.6)), ((-8.5, 3.5, 96), -1.5, (47, 28, 21), (11.4, 10.8, 9.8, 8.7)),
           ((11, 2, 91), 3, (43, 26, 21), (10.9, 10.3, 9.4, 8.4)), ((28, -2, 81), 9, (34, 20, 18), (9.8, 9.1, 8.3, 7.5))]
CURL = [(13, 17, 11), (11, 18, 12), (13, 20, 13), (15, 21, 13)]
THUMB = [(-19, -4, 14), (-41, -11, 47), (-54, -15, 80), (-59, -18, 107)]
THUMB_R = [14.5, 13.2, 12.0, 9.6]


def _chain(k, bend=1.0):
    at, side, ln, _ = FINGERS[k]
    p, a, out = np.array(at, float), 0.0, [np.array(at, float)]
    for n, c in zip(ln, CURL[k]):
        a += math.radians(c) * bend
        s = math.radians(side)
        p = p + n * np.array([math.sin(s) * math.cos(a), -math.sin(a), math.cos(s) * math.cos(a)])
        out.append(p)
    return out


CHAINS = [_chain(k) for k in range(4)]


def nail(p, a, b, r):
    """Distance to the nail of the last phalanx a-b: a small plate on top of it."""
    f = (b - a) / np.linalg.norm(b - a)
    s = np.cross([0, 1, 0], f)
    s /= np.linalg.norm(s)
    u = np.cross(f, s)
    q = (p - (b - f * r * 0.25 + u * r * 0.72)) @ np.stack([s, u, f], 1)
    return ell(q, (0, 0, 0), (r * 0.76, r * 0.40, r * 1.0))


def skin(p):
    d = np.full(len(p), 1e3)
    # Middle hand: one bone per finger, the balls of the thumb and of the little finger.
    for (at, _, _, r) in FINGERS:
        at = np.array(at, float)
        d = smin(d, cone(p, at * [0.62, 1, 0] + [0, -1, 6], at + [0, -3.5, -2], 14.5, r[0] + 1.6), 13)
    d = smin(d, ell(p, (-25, -9, 40), (17, 15, 33)), 12)
    d = smin(d, ell(p, (22, -8, 38), (16, 14, 36)), 12)
    # The hollow of the palm.
    d = -smin(-d, ell(p, (0, -27, 62), (24, 14, 34)), 9)
    # Wrist and forearm, flat.
    q = p * [1, 1.32, 1]
    d = smin(d, cone(q, np.array([0, 0, 8.0]), np.array([0, -2, -60.0]), 27, 30), 12)
    for k in range(4):
        c, r = CHAINS[k], FINGERS[k][3]
        f = np.full(len(p), 1e3)
        for i in range(3):
            f = smin(f, cone(p, c[i], c[i + 1], r[i], r[i + 1]), 2.0)
        # Soft pads on the inner side, flatter backs, and joints that are a little wider than what lies between them.
        for i in range(3):
            g = (c[i + 1] - c[i]) / np.linalg.norm(c[i + 1] - c[i])
            w = np.cross(g, [1, 0, 0])
            w = w * (1 if w[1] < 0 else -1)
            m = c[i] * 0.45 + c[i + 1] * 0.55
            f = smin(f, np.linalg.norm(p - m - w * 2.6 - g * np.clip((p - m) @ g, -5, 5)[:, None], axis=1) - r[i + 1] * 0.90, 5)
        # Knuckles stand out a little.
        f = smin(f, ell(p, c[1] + [0, 1.4, 0], (r[1] * 0.93, r[1] * 0.93, r[1] * 1.05)), 3)
        f = np.minimum(f, nail(p, c[2], c[3], r[3]) + 0.25)
        d = smin(d, f, 5.0)
        d = smin(d, ell(p, c[0] + [0, 3.2, -1], (8.6, 8.6, 10)), 7)
        # Sinews on the back of the hand.
        d = d - 0.7 * np.exp(-((p[:, 0] - (c[0][0] * (0.55 + 0.45 * p[:, 2] / 92))) / 3.0) ** 2) * step(10, 50, p[:, 2]) * step(92, 74, p[:, 2]) * (p[:, 1] > 0)
    t = np.full(len(p), 1e3)
    T = [np.array(a, float) for a in THUMB]
    for i in range(3):
        t = smin(t, cone(p, T[i], T[i + 1], THUMB_R[i], THUMB_R[i + 1]), 3)
    t = np.minimum(t, nail(p, T[2], T[3], THUMB_R[3]) + 0.3)
    return smin(d, t, 9)


def sleeve(p):
    """Loose knitted sleeve with a ribbed cuff, long enough to leave every view."""
    z = -p[:, 2]
    a = np.arctan2(p[:, 1] * 1.2, p[:, 0])
    r = np.hypot(p[:, 0], (p[:, 1] + 1) * 1.2)
    R = 35 + 19 * step(24, 90, z) + 0.030 * np.maximum(z - 90, 0)
    folds = 2.2 * np.sin(z / 17 + 1.6 * np.sin(a + 0.6) + 0.7 * np.sin(z / 41)) * step(70, 120, z)
    rib = 0.9 * np.cos(a * 22) * step(76, 62, z)
    d = np.abs(r - R - folds - rib + 2.5) - 2.5
    return np.maximum(np.maximum(d, 24 - z), z - 560)


def hand(p):
    s = p.shape[:-1]
    p = p.reshape(-1, 3)
    d = np.full(len(p), 60.0)
    a, b = p[:, 2] > -72, p[:, 2] < -10
    d[a] = skin(p[a])
    d[b] = np.minimum(d[b], sleeve(p[b]))
    return d.reshape(s)


def colour(p, n):
    """Linear colours: skin with redder knuckles, tips and palm; nails; dark blue-grey wool."""
    base = np.repeat(np.array([[0.47, 0.305, 0.228]]), len(p), 0)
    mix = lambda a, b, t: a * (1 - t[:, None]) + np.array(b) * t[:, None]
    warm = np.zeros(len(p))
    nails = np.zeros(len(p))
    for c, r in [(CHAINS[k], FINGERS[k][3]) for k in range(4)] + [([np.array(a, float) for a in THUMB], THUMB_R)]:
        warm += 0.45 * np.exp(-(np.linalg.norm(p - c[1], axis=1) / 11) ** 2) + 0.35 * np.exp(-(np.linalg.norm(p - c[2], axis=1) / 9) ** 2) + 0.8 * np.exp(-(np.linalg.norm(p - c[3], axis=1) / 10) ** 2)
        warm += 0.4 * np.exp(-(np.linalg.norm(p - c[0], axis=1) / 12) ** 2)
        nails = np.maximum(nails, step(0.9, 0.1, nail(p, c[-2], c[-1], r[-1])) * (n[:, 1] > 0.1))
    warm += 0.5 * step(0, -0.7, n[:, 1])
    c = mix(base, (0.48, 0.255, 0.19), np.clip(warm, 0, 1) * 0.6)
    # Creases over the joints, the fold round the nail, and the nail with its pale edge.
    fold = np.zeros(len(p))
    for h, r in [(CHAINS[k], FINGERS[k][3]) for k in range(4)] + [([np.array(a, float) for a in THUMB], THUMB_R)]:
        for i in range(len(h) - 3, len(h) - 1):
            g = (h[i + 1] - h[i - 1]) / np.linalg.norm(h[i + 1] - h[i - 1])
            z, off = (p - h[i]) @ g, np.linalg.norm(p - h[i], axis=1)
            fold = np.maximum(fold, 0.55 * np.maximum(np.exp(-((z - 1.6) / 1.1) ** 2), np.exp(-((z + 2.4) / 1.1) ** 2)) * step(r[i] * 1.7, r[i] * 1.2, off))
        e = nail(p, h[-2], h[-1], r[-1])
        fold = np.maximum(fold, 0.6 * np.exp(-((e - 1.0) / 0.9) ** 2) * (n[:, 1] > -0.1))
    c = mix(c, (0.30, 0.155, 0.11), np.clip(fold, 0, 0.6) * step(0.05, 0.45, n[:, 1]) * 0.75)
    c = mix(c, (0.62, 0.43, 0.37), nails)
    k = sleeve(p) < skin(p)
    a, z = np.arctan2(p[:, 1] * 1.2, p[:, 0]), -p[:, 2]
    knit = 0.80 + 0.20 * np.cos(a * 22) * step(76, 62, z) + 0.12 * step(62, 80, z) * np.cos(a * 34) * np.cos(z / 2.6 + np.pi * (np.floor(a * 34 / np.pi) % 2))
    c[k] = (np.array([[0.052, 0.062, 0.082]]) * knit[:, None])[k]
    return c, k


LO, HI = np.array([-92.0, -80.0, -580.0]), np.array([92.0, 80.0, 212.0])


def model(work, faces=16000):
    import bpy
    v, f = C.polygonise(1.7, hand, LO, HI)
    me = bpy.data.meshes.new('hand')
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new('hand', me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    g = ob.vertex_groups.new(name='keep')
    w = np.where(v[:, 2] > -10, 1.0, np.where(v[:, 2] > -130, 0.35, 0.03))
    for x in np.unique(w):
        g.add(np.nonzero(w == x)[0].tolist(), float(1 - x * 0.9), 'REPLACE')
    d = ob.modifiers.new('dec', 'DECIMATE')
    d.vertex_group, d.vertex_group_factor, d.ratio = 'keep', 1.0, faces / len(f)
    bpy.ops.object.modifier_apply(modifier='dec')
    co = np.array([tuple(a.co) for a in me.vertices])
    tri = np.array([list(p.vertices) for p in me.polygons])
    fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]])
    e = np.eye(3) * 0.6
    n = np.stack([hand(co + e[k]) - hand(co - e[k]) for k in range(3)], -1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    bad = (fn * n[tri].mean(1)).sum(1) < 0
    tri[bad] = tri[bad][:, ::-1]
    c, wool = colour(co, n)
    ao = np.ones(len(co))
    for dist in (5, 12, 24):
        ao -= 0.25 * np.clip(1 - hand(co + n * dist) / dist, 0, 1)
    # How much each place follows the fingers when they give way (0 at the knuckles .. 1 at the tips).
    bend = np.where(wool, 0, step(70, 185, co[:, 2]) * (co[:, 0] > -44))
    co, n, tri = co * [-1, 1, 1], n * [-1, 1, 1], tri[:, ::-1]
    np.savez(f'{work}/hand.npz', pos=co, tri=tri, nrm=n, col=c, ao=np.clip(ao, 0.2, 1), bend=bend, wool=wool)
    print('hand', len(co), 'verts', len(tri), 'tris')


# ---------------------------------------------------------------- the way over the head

BEND_Z = 74.0  # from here on the fingers give way


def bent(p, w, curl):
    """The fingers laid round what they touch: turned about the knuckles, more towards the tips."""
    a = curl * w
    y, z = p[:, 1], p[:, 2] - BEND_Z
    return np.stack([p[:, 0], y * np.cos(a) - z * np.sin(a), y * np.sin(a) + z * np.cos(a) + BEND_Z], 1)


# On the straight head, in its middle: from the forehead over the crown to the neck.
WAY = [(0, 512, 303), (0, 523, 285), (0, 530, 258), (0, 531, 230), (0, 527, 200), (0, 517, 172), (0, 503, 150), (0, 490, 128)]
# Where the arm comes from, in the room: from the right, over the keyboard, a little from the front and from above.
ARM_FROM = (0.95, 0.30, 0.30)
TOUCH = np.array([2.0, -13.0, 84.0])  # this place of the hand (mm) lies on the way


def path(work, cat='sw', n=17):
    """Position and turn of the hand for each step of the way, on the sleeping cat: it lies on as much of it as it can and enters nowhere."""
    os.environ['CAT'] = 'sleep'
    import cat as K
    import catsleep as Z
    from scipy.ndimage import gaussian_filter1d
    from scipy.spatial import cKDTree
    m = np.load(f'{work}/hand.npz')
    k = np.flatnonzero((m['pos'][:, 2] > -40))[::4]
    V, W, palm = m['pos'][k], m['bend'][k], (m['nrm'][k][:, 1] < -0.5) & (m['pos'][k][:, 2] > 40)
    mm = 0.001 / K.SCALE / K.U  # the hand keeps its real size on the enlarged cat
    b = np.load(f'{cat}/cat.npz')
    j = (b['ear'] == 0) & (b['part'] == 0)  # the ears fold back under the hand
    skin, nrm = b['posed'][j] / K.U, b['nposed'][j]
    tree = cKDTree(skin)

    def field(p):
        d, i = tree.query(p, k=3)
        return np.einsum('nki,nki->nk', p[:, None] - skin[i], nrm[i]).mean(1)
    c, s = math.cos(K.TURN), math.sin(K.TURN)
    a = np.array(ARM_FROM) / np.linalg.norm(ARM_FROM)
    arm = np.array([a[0] * c - a[2] * s, a[1], a[0] * s + a[2] * c])
    w = C.catmull([tuple(x) for x in WAY], 12)
    w = w[np.linspace(0, len(w) - 1, n).round().astype(int)]

    def lay(q, pitch, roll, curl, low=-2.0):
        p = (q - C.HC) @ Z.HEAD_R.T + Z.HEAD_AT
        f = -arm * [1, 0, 1]
        f = f / np.linalg.norm(f)
        x = np.cross([0, 1, 0], f)
        R = np.stack([x, [0, 1, 0], f], 1) @ turn('x', -pitch) @ turn('z', roll)
        X = ((bent(V, W, curl) - TOUCH) * mm) @ R.T + p
        lo, hi = -60.0, 140.0
        for _ in range(9):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if field(X + [0, mid, 0]).min() < low else (lo, mid)
        return p + [0, hi, 0] - R @ TOUCH * mm, R, np.clip(field(X[palm] + [0, hi, 0]), 0, 45).mean()
    out, last = [], None
    for q in w:
        best = None
        span = lambda v, r, st: np.arange(v - r, v + r + 1e-6, st)
        P, L, B = (span(8, 32, 8), span(0, 24, 8), np.linspace(0, 0.9, 4)) if last is None else (span(last[0], 6, 3), span(last[1], 6, 3), np.clip(span(last[2], 0.15, 0.15), 0, 1))
        for x in P:
            for y in L:
                for u in B:
                    o = lay(q, x, y, u)
                    g = o[2] + 0.12 * abs(x) + 0.12 * abs(y) + 3 * u
                    if best is None or g < best[0]:
                        best = (g, x, y, u, o[2])
        last = best[1:4]
        out.append(best[1:])
    o = np.array(out)
    P, L, B = (gaussian_filter1d(o[:, i], 1.5, mode='nearest') for i in range(3))
    done = [lay(q, x, y, u) for q, x, y, u in zip(w, P, L, B)]
    pos = np.array([d[0] for d in done])
    # Calm: no step up or down on the way, and never lower than it may lie.
    pos[:, 1] = np.maximum(gaussian_filter1d(pos[:, 1], 1.2, mode='nearest'), pos[:, 1])
    Q = np.array([quat(d[1]) for d in done])
    json.dump(dict(steps=[[*np.round(a * K.U, 5).tolist(), *np.round(q, 5).tolist(), round(float(b), 3)] for a, q, b in zip(pos, Q, B)], scale=0.001 / K.SCALE, bendZ=BEND_Z,
                   arm=np.round(arm, 4).tolist()), open(f'{work}/hand.json', 'w'))
    for t, h in (('tilt', P), ('roll', L), ('curl', B), ('gap', [d[2] for d in done]), ('height', pos[:, 1])):
        print(t, np.round(h, 1 if t != 'curl' else 2).tolist())


def turn(axis, deg):
    from scipy.spatial.transform import Rotation
    return Rotation.from_euler(axis, deg, degrees=True).as_matrix()


def quat(R):
    from scipy.spatial.transform import Rotation
    q = Rotation.from_matrix(R).as_quat()
    return q if q[3] >= 0 else -q


def pack(work, out):
    """hand.bin: JSON (length first), then positions, normals, colours with the shade in the folds, bend, index."""
    import desklight as D
    m = np.load(f'{work}/hand.npz')
    pos = np.round(m['pos'] / 600 * 32767).astype('<i2')
    parts = [('aPos', np.concatenate([pos, np.round(m['bend'] * 32767).astype('<i2')[:, None]], 1)), ('aNormal', np.concatenate([np.round(m['nrm'] * 127).astype('i1'), np.where(m['wool'], 127, 0).astype('i1')[:, None]], 1)),
             ('aColor', np.concatenate([np.round(np.sqrt(np.clip(m['col'], 0, 1)) * 255).astype('u1'), np.round(m['ao'] * 255).astype('u1')[:, None]], 1)), ('index', m['tri'].reshape(-1, 1).astype('<u4'))]
    meta, blob = [], b''
    for n, a in parts:
        meta.append(dict(name=n, offset=len(blob), count=len(a), stride=a.dtype.itemsize * a.shape[1]))
        blob += a.tobytes()
    open(f'{work}/cat-streams.bin', 'wb').write(blob)
    json.dump(dict(range=0.6, lamps=[[*(np.array(d) / np.linalg.norm(d)).round(4).tolist(), *c] for d, c in D.LAMPS], ambient=D.AMBIENT.tolist(), gain=D.GAIN, **json.load(open(f'{work}/hand.json')), streams=meta), open(f'{work}/cat-streams.json', 'w'))


if __name__ == '__main__':
    work = os.path.abspath(sys.argv[1])
    if sys.argv[2] == 'colour':  # only the colours again, on the mesh that is there
        o = dict(np.load(f'{work}/hand.npz'))
        o['col'] = colour(o['pos'] * [-1, 1, 1], o['nrm'] * [-1, 1, 1])[0]
        np.savez(f'{work}/hand.npz', **o)
    elif sys.argv[2] == 'pack':
        pack(work, None)
    else:
        {'model': model, 'path': path}[sys.argv[2]](work, *(int(a) if a.isdigit() else a for a in sys.argv[3:]))
