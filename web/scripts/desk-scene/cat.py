"""The cat: a brown tabby munchkin with white chest and legs, asleep on its paws. Shape in catshape.py, the way it lies in catsleep.py, coat in catcoat.py (both our own work,
sculpted and painted by hand from measurements); this file turns them into what the site needs:

    python cat.py <workDir> model [faces] [step]   mesh, UVs, fur length and direction -> cat.npz, cat.json
    python cat.py <workDir> albedo [size]          the coat's colours -> cat-coat.png
    python cat.py <workDir> pack <outDir>          the site's pictures and the streams for pack-cat.mjs

`bake.py` measures the light on it (group `cat`), and `pack.py` writes the site's files.

Rest pose (metres, before SCALE): standing on y = 0, nose towards +z, x sideways. The head turns on one bone.
"""
import json
import math
import os
import sys

import numpy as np

import catcoat as K
import catshape as S
import catsleep as Z
from catshape import U, step

ASLEEP = os.environ.get('CAT') != 'stand'  # CAT=stand: the standing cat the shape was measured on
FIELD = Z.cat if ASLEEP else S.cat
SCALE = 1.25
# On the desk: origin between the feet, and how the body is turned (0 = towards the viewer, positive = to the right).
AT, TURN = (-0.65, 0.75, 0.04), math.radians(40)
if ASLEEP:
    AT, TURN = (-0.655, 0.75, 0.0), math.radians(86)
HEAD = S.HC * U
NECK = S.NECK * U
EYE_R = S.EYE_R * U
_AX = S.AX
EYE_C = S.EYE_C * U
# How it holds its head, as in the front three-quarter picture: turned about NECK, then moved.
POSE = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catpose.json')))
POSE = dict(R=np.array(POSE['R']), move=tuple(POSE['move']))
if ASLEEP:
    POSE = dict(R=Z.HEAD_R, move=tuple(((Z.HEAD_AT - S.NECK + Z.HEAD_R @ (S.NECK - S.HC)) * U).tolist()))


def to_rest(p, part=None, prefer=4):
    """Places of the pose (units) -> places on the standing cat with its head straight, and the turn of directions there."""
    if not ASLEEP:
        return p, np.repeat(np.eye(3)[None], len(p), 0)
    q, M = Z.back(p, prefer)
    if part is not None:
        k = part == 1
        q[k], M[k] = Z.head_back(p[k]), Z.HEAD_R
    return q, M


def blended(what, p, part, n):
    """what(places on the standing cat, turn, normals) for every place; in the neck a mixture of head and body."""
    out = np.asarray(what(*to_rest(p, part), n))
    if ASLEEP:
        w = Z.headness(p)
        b = np.nonzero((w > 0.001) & (w < 0.999) & (part != 1))[0]
        if len(b):
            f = [np.asarray(what(*to_rest(p[b], part[b], far), n[b])) for far in (-400, 400)]
            k = w[b].reshape((-1,) + (1,) * (out.ndim - 1))
            out[b] = f[0] * (1 - k) + f[1] * k
    return out


def unpose(p, w, turn_only=False):
    """The vertex shader turns the head by POSE: this is the way back, for places (units) or directions."""
    if not ASLEEP:
        return p
    w = w[:, None, None]
    A = np.eye(3)[None] * (1 - w) + Z.HEAD_R[None] * w
    b = p if turn_only else p - w[:, 0] * (S.NECK + np.array(POSE['move']) / U - Z.HEAD_R @ S.NECK)
    return np.linalg.solve(A, b[:, :, None])[:, :, 0]


# ---------------------------------------------------------------- lids

LID_R = S.EYE_R + 1.4
LID_TOP, LID_LOW = (math.radians(-20), math.radians(92)), (math.radians(-80), math.radians(-18))


def lids():
    """Upper and lower lids, closed: shells round the eyeball. Returns verts, faces and per vertex the lid's id (1 right, -1
    left; upper lids +-1, lower ones +-2)."""
    V_, F_, I_ = [], [], []
    for side in (1, -1):
        for kind, (a0, a1) in ((1, LID_TOP), (2, LID_LOW)):
            na, nb = 9, 13
            i0 = len(V_)
            for i in range(na):
                for j in range(nb):
                    b = math.radians(-82 + 164 * j / (nb - 1))
                    bend = math.radians(-9) * math.cos(b) ** 2 + math.radians(7) * math.sin(b)
                    a = (a0 + bend + (a1 - a0 - bend) * i / (na - 1)) if kind == 1 else (a0 + (a1 + bend - a0) * i / (na - 1))
                    p = S.EYE_C + (LID_R - (0.4 if kind == 2 else 0)) * (S.RIGHT * math.sin(b) + S.UP * math.cos(b) * math.sin(a) + S.AX * math.cos(b) * math.cos(a))
                    V_.append((p[0] * side, p[1], p[2]))
                    I_.append(side * kind)
            for i in range(na - 1):
                for j in range(nb - 1):
                    q = [i0 + i * nb + j, i0 + i * nb + j + 1, i0 + (i + 1) * nb + j + 1, i0 + (i + 1) * nb + j]
                    F_.append(q if side > 0 else q[::-1])
    return np.array(V_), F_, np.array(I_)


WIDE, TALL = 1.32, 1.16  # closed, the lids reach this much further over the face than the ball they slide on


def seam(x):
    """Where the closed lids meet, in the plane of the eye: a shallow curve, a little lower outside."""
    x = np.clip(x / WIDE / LID_R, -1, 1)
    c = np.sqrt(1 - x * x)
    return TALL * LID_R * c * np.sin(math.radians(-19) + math.radians(-9) * c * c + math.radians(7) * x)


SLIDE = 0.42  # the sleeping cat opens its eyes this far and no further


def shut(v, lift=0.0, upper=None):
    """The way of the lids' points to where they lie when the eye is closed: flat on the face, as if there were no socket.
    With `lift` (0..1) the lids stay on the face and only their edges draw apart, over the eyeball."""
    s = S.mir(v)
    x, y, z = S.eye_plane(s)
    x, y = x * WIDE, y * TALL
    if lift:
        sm, w = seam(x), S.EYE_W + 1.5
        rr = (w ** 2 + S.EYE_H ** 2) / (2 * S.EYE_H)
        half = np.sqrt(np.maximum(rr ** 2 - x ** 2, 0)) - rr + S.EYE_H  # half the height of the opening here
        # Sleepy and content: the upper edge in a low arch, not falling to the nose, the lower lid pushed up a little.
        arc = np.maximum(1 - (x / (w - 1.5)) ** 2, 0)
        level = -2.2 - 0.06 * x
        up, low = level + 12 * lift * arc - sm, level - 4.6 * arc - sm
        top, bottom = np.maximum(half, 0) + 0.05 * x + 7, -np.maximum(half, 0) + 0.05 * x - 7
        y = y + np.where(upper, up * np.clip((top - y) / (top - sm), 0, 1), low * np.clip((y - bottom) / (sm - bottom), 0, 1))
    q = S.EYE_C + S.RIGHT * x[:, None] + S.UP * y[:, None]
    o, _ = S.eye_opening(q)
    out = 0.7 + 1.5 * np.sqrt(np.clip(-o / 14, 0, 1)) - 5.0 * step(7.0, 10.5, o)
    d, e = np.full((2, len(s)), 60.0)
    for _ in range(90):
        d = d - 0.6 * S.head(q + S.AX * d[:, None], False, False)
        e = np.maximum(e - 0.6 * S.head(q + S.AX * e[:, None]), -40)
    # Beyond the opening never under the real skin, or its dark rim would show.
    d = d + np.maximum(e - d, 0) * step(-1.5, 1.0, o)
    d = d + out
    if lift:
        d = np.maximum(d, np.where(o < 1, np.sqrt(np.maximum((S.EYE_R + 1.3) ** 2 - x ** 2 - y ** 2, 0)), -99))  # in front of the ball
    return (q + S.AX * d[:, None] - s) * np.stack([np.where(v[:, 0] < 0, -1.0, 1.0), np.ones(len(v)), np.ones(len(v))], -1)


def shut_normal(p):
    """The face's own direction there, on both sides."""
    g = np.stack([S.head(p + e, False, False) - S.head(p - e, False, False) for e in np.eye(3) * 1.5], -1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def pose_points(m):
    """Vertices as the cat stands on the desk (rest space). The lids are measured closed: that is when they are seen."""
    p, w = m['pos'], m['head'][:, None]
    h = (p + m['dshut'] - NECK) @ POSE['R'].T + NECK + np.array(POSE['move'])
    return p * (1 - w) + h * w


def to_desk(p):
    c, s = math.cos(TURN), math.sin(TURN)
    q = np.asarray(p, float) * SCALE
    return np.stack([q[..., 0] * c + q[..., 2] * s + AT[0], q[..., 1] + AT[1], -q[..., 0] * s + q[..., 2] * c + AT[2]], -1)


def lie(p, n, M=None):
    """Direction of the fur in the surface."""
    c = K.comb(p)
    if M is not None:
        c = np.einsum('nij,nj->ni', M, c)
    c = c - n * (c * n).sum(1, keepdims=True)
    return c / np.maximum(np.linalg.norm(c, axis=1, keepdims=True), 1e-6)


def coat(p, part, n):
    """Colour (linear) at places in units. `part`: 0 fur, 1 lids."""
    turned = lambda M, n: np.einsum('nji,nj->ni', M, n)
    c = blended(lambda q, M, m: K.coat(q, lie(q, turned(M, m))), p, part, n)
    p, M = to_rest(p, part)
    n = turned(M, n)
    k = part == 1
    if k.any() and ASLEEP:
        # The site's cat: the lids wear the coat of the face round them, and only where they meet is a soft dark line.
        q = S.mir(p[k])
        x, y, _ = S.eye_plane(q)
        c[k] = K.coat(p[k], lie(p[k], n[k]), lid=True)
        d = y - seam(x)
        t = step(29, 14, np.abs(x + 1.5))
        line = np.maximum(np.exp(-(d / (0.7 + 0.9 * t)) ** 2) * (0.35 + 0.55 * t), 0.35 * np.exp(-(np.minimum(d, 0) / 3.5) ** 2) * (d < 0) * t)
        c[k] = K.mixc(c[k], K.LINE, line * step(31, 24, np.abs(x)))
    elif k.any():
        # Lids: the colour of the face round them, dark along the edge.
        x, y, z = S.eye_plane(S.mir(p[k]))
        a = np.arctan2(y, z)
        edge = step(0.075, 0.02, np.abs(a - math.radians(-19) + math.radians(9) * np.clip(1 - (x / LID_R) ** 2, 0, 1) - x / LID_R * math.radians(7)))
        c[k] = K.mixc(np.repeat(np.array([[.40, .32, .26]]), k.sum(), 0), K.LINE, edge * 0.9)
    return c


# ---------------------------------------------------------------- build

def model(work, faces=26000, res=2.4):
    import bpy  # first: it provides bmesh
    import bmesh

    v, f = S.polygonise(res, FIELD, Z.LO, Z.HI) if ASLEEP else S.polygonise(res)
    print('field', len(v), 'verts')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new('cat')
    me.from_pydata([(a, -c, b) for a, b, c in v], [], f.tolist())
    ob = bpy.data.objects.new('cat', me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    # Fewer triangles where nothing happens, more in the face, the ears and the paws.
    g = ob.vertex_groups.new(name='keep')
    q, _ = to_rest(v)
    s = S.mir(q)
    hw = Z.head_weight(v) if ASLEEP else S.head_weight(v)
    face = step(255, 300, s[:, 2]) * hw
    a, b, c, e, _ = S.ear_parts(s)
    ears = (step(-8, -3, e) * (np.abs(c + 15) < 36)) * hw * 0.8
    paws = step(75, 55, q[:, 1]) * 0.75
    fine = np.maximum(step(60, 42, np.linalg.norm(s - S.EYE_AT, axis=1)), step(12, 4, S.mouth(s[:, 0], s[:, 1])) * (s[:, 2] > 285))
    w = np.clip(np.maximum(np.maximum(face * 0.7, ears), np.maximum(paws, fine)), 0.2, 1)
    for lvl in np.unique(np.round(w, 1)):
        g.add(np.nonzero(np.round(w, 1) == lvl)[0].tolist(), float(1 - lvl * 0.94), 'REPLACE')
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.vertex_group = 'keep'
    dec.vertex_group_factor = 1.0
    dec.ratio = faces / len(f)
    bpy.ops.object.modifier_apply(modifier='dec')
    ob.vertex_groups.clear()
    n0 = len(me.vertices)
    lv, lf, lid = lids()
    lv0 = lv
    if ASLEEP:
        lv = (lv - S.HC) @ Z.HEAD_R.T + Z.HEAD_AT
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    nw = [bm.verts.new((a, -c, b)) for a, b, c in lv]
    for x in lf:
        bm.faces.new([nw[i] for i in x])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    bm.to_mesh(me)
    bm.free()
    part = np.zeros(len(me.vertices), int)
    part[n0:] = 1
    lidid = np.zeros(len(me.vertices), int)
    lidid[n0:] = lid
    co = np.array([(a.co.x, a.co.z, -a.co.y) for a in me.vertices])
    tri = np.array([list(p.vertices) for p in me.polygons])
    out_c = np.zeros_like(co)
    for sd in (1, -1):
        out_c[(lidid * sd) > 0] = S.EYE_C * [sd, 1, 1]
    posed = co
    co = np.where(part[:, None] == 1, to_rest(co, part)[0], co)  # the lids are made on the straight head
    fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]])
    fc = co[tri].mean(1)
    flip = (part[tri[:, 0]] > 0) & ((fn * (fc - out_c[tri[:, 0]])).sum(1) < 0)
    tri[flip] = tri[flip][:, ::-1]
    # Unwrap: flat charts, packed with room round each.
    mesh2 = bpy.data.meshes.new('cat2')
    mesh2.from_pydata([(a, -c, b) for a, b, c in co], [], tri.tolist())
    ob.data = mesh2
    for p in mesh2.polygons:
        p.use_smooth = True
    mesh2.uv_layers.new(name='bake')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(48), island_margin=0.0)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    # More of the picture for the face.
    uv = np.array([tuple(u.uv) for u in mesh2.uv_layers['bake'].data]).reshape(-1, 3, 2)
    rest, M = to_rest(posed, part)
    c = rest[tri].mean(1)
    big = 1.0 + 0.55 * step(230, 290, c[:, 2]) * (S.head_weight(c) > 0.5) - 0.35 * (c[:, 1] < 60)
    # One factor per chart, or its edges would tear.
    parent = {}

    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for i, t in enumerate(tri):
        ks = [(int(t[k]), round(float(uv[i, k, 0]), 6), round(float(uv[i, k, 1]), 6)) for k in range(3)]
        for k in ks[1:]:
            parent[find(k)] = find(ks[0])
    chart = [find((int(t[0]), round(float(uv[i, 0, 0]), 6), round(float(uv[i, 0, 1]), 6))) for i, t in enumerate(tri)]
    ids = {}
    chart = np.array([ids.setdefault(k, len(ids)) for k in chart])
    fac = np.array([big[chart == k].max() if len(chart) else 1 for k in range(len(ids))])
    uv = uv * fac[chart][:, None, None]
    mesh2.uv_layers['bake'].data.foreach_set('uv', uv.astype(np.float32).ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.003, shape_method='CONVEX')
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.array([tuple(u.uv) for u in mesh2.uv_layers['bake'].data]).reshape(-1, 3, 2)
    print('charts', len(ids))
    # Normals from the shape itself: smooth on few triangles.
    nrm = np.concatenate([np.stack([FIELD(q + np.eye(3)[k]) - FIELD(q - np.eye(3)[k]) for k in range(3)], -1) for q in np.array_split(posed, 6)])
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    k = part == 1
    nrm[k] = (co[k] - out_c[k]) / np.linalg.norm(co[k] - out_c[k], axis=1, keepdims=True)
    nposed = np.where(k[:, None] & ASLEEP, nrm @ Z.HEAD_R.T, nrm)
    hw = Z.head_weight(posed) if ASLEEP else S.head_weight(co)
    hw[k] = 1
    if ASLEEP:
        td, tt, _ = Z.tail_at(posed)
        tw = step(44, 34, td) * step(0.45, 1.0, tt)
    else:
        td, tt, _ = S.tail_at(co)
        tw = step(66, 42, td) * step(0.02, 0.2, tt) * (co[:, 2] < -400)
    tw[k] = 0
    a, b, c, e, _ = S.ear_parts(S.mir(rest))
    ew = step(-14, -4, e) * (np.abs(c + 12) < 38) * step(-46, 8, b) * hw * np.sign(rest[:, 0])
    ew[k] = 0
    ds = np.zeros_like(co)
    ds[k] = shut(co[k])
    if ASLEEP:
        # Lids count as they lie closed: that is how light and coat meet them.
        lying = co[k] + ds[k]
        nrm[k] = shut_normal(lying)
        nposed[k] = nrm[k] @ Z.HEAD_R.T
        posed[k] = (lying - S.HC) @ Z.HEAD_R.T + Z.HEAD_AT
        rest, M = to_rest(posed, part)
        # The file has them half open, and the way from there to closed.
        co[k] = co[k] + shut(co[k], 0.5, np.abs(lidid[k]) == 1)
        ds[k] = lying - co[k]
    ln = blended(lambda q, M, m: K.fur(q), posed, part, nposed)
    x, y, _ = S.eye_plane(S.mir(rest[k]))
    ln[k] = 3.4 * step(0.8, 3.5, np.abs(y - seam(x))) if ASLEEP else 0
    cm = blended(lambda q, M, m: lie(q, m, M), posed, part, nposed)
    if ASLEEP:
        j = ~k
        co[j], nrm[j] = unpose(posed[j], hw[j]), unpose(nposed[j], hw[j], True)
        cm = unpose(cm, hw, True)
        nrm, cm = [a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9) for a in (nrm, cm)]
    np.savez(f'{work}/cat.npz', posed=posed * U, nposed=nposed, pos=co * U, tri=tri, uv=uv, part=part, lid=lidid, head=hw, tail=tt * tw, ear=ew, dshut=ds * U, fur=ln * U, comb=cm, nrm=nrm)
    # Whiskers: places in units on the head (right side; mirrored).
    wh = []
    r = np.random.default_rng(5)
    for sd in (1, -1):
        for x, y, tx, ty, tz in WHISKERS:
            line = np.array([(x, y, q) for q in np.arange(375, 300, -0.5)], float)
            z = line[np.argmax(S.head(line) < 0.5), 2]
            j = r.normal(size=3) * [6, 9, 5]
            A, B = np.array([x, y, z], float), np.array([tx, ty, tz], float) + j
            M = (A + B) / 2 + np.array([0, 8 + r.uniform(-3, 5), 5])
            wh.append([[float(q) for q in p * [sd * U, U, U]] for p in (A, M, B)])
    with open(f'{work}/cat.json', 'w') as fh:
        json.dump(dict(
            at=AT, turn=TURN, scale=SCALE, neck=NECK.tolist(), headAt=HEAD.tolist(), eyes=[(EYE_C * [s_, 1, 1]).tolist() for s_ in (1, -1)], eyeR=EYE_R, eyeAxis=S.AX.tolist(), lidSlide=SLIDE if ASLEEP else 0, lidAxis=S.RIGHT.tolist(),
            earBase=((S.EAR_O + S.EAR_Y * -44) * U).tolist(), tailRoot=(S.TAIL[0] * U).tolist(), whiskers=np.round(wh, 5).tolist(),
            pose=dict(rotation=POSE['R'].tolist(), move=list(POSE['move'])),
        ), fh)
    print('model', len(co), 'verts', len(tri), 'tris')


# Root (x, y; on the skin) and tip, on the right: three rows on the pad, one behind the other.
WHISKERS = [(15, 419, 70, 446, 376), (23, 420, 92, 444, 366), (31, 420, 106, 440, 352),
            (17, 413.5, 76, 426, 380), (25, 414, 98, 424, 366), (33, 414, 112, 422, 350),
            (20, 408, 78, 404, 376), (28, 407.5, 98, 402, 360), (35, 407, 108, 404, 346)]


def rasterise(uv, attr, size):
    """Interpolates per-corner values over a texture; returns the picture and a mask (rows from the top)."""
    out = np.zeros((size, size, attr.shape[-1]))
    mask = np.zeros((size, size), bool)
    P = uv * size
    for t, a in zip(P, attr):
        x0, y0 = np.floor(t.min(0) - 1).astype(int)
        x1, y1 = np.ceil(t.max(0) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size), min(y1, size)
        if x1 <= x0 or y1 <= y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (t[1, 1] - t[0, 1])
        if abs(d) < 1e-9:
            continue
        b = ((gx - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (gy - t[0, 1])) / d
        c = ((t[1, 0] - t[0, 0]) * (gy - t[0, 1]) - (gx - t[0, 0]) * (t[1, 1] - t[0, 1])) / d
        e = 0.6 / max(np.abs(t.max(0) - t.min(0)).max(), 1)
        inn = (b >= -e) & (c >= -e) & (b + c <= 1 + e)
        fresh = inn & ((~mask[y0:y1, x0:x1]) | ((b >= 0) & (c >= 0) & (b + c <= 1)))
        b, c = b[fresh][:, None], c[fresh][:, None]
        out[y0:y1, x0:x1][fresh] = a[0] * (1 - b - c) + a[1] * b + a[2] * c
        mask[y0:y1, x0:x1] |= inn
    return out[::-1], mask[::-1]


def spread(img, mask):
    """Fills the space between the charts with the nearest colour, so smaller mip levels do not go dark."""
    from scipy.ndimage import distance_transform_edt
    i = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[i[0], i[1]]


def albedo(work, size=2048, over=1):
    from concurrent.futures import ThreadPoolExecutor
    from PIL import Image
    m = np.load(f'{work}/cat.npz')
    big = size * over
    t = m['tri']
    a = np.concatenate([m['posed'][t] / U, m['nposed'][t], np.repeat(m['part'][t[:, :1]][:, :, None], 3, 1)], -1)
    # The places behind the texels only change with the mesh.
    memo = f'{work}/texels-{big}.npz'
    if os.path.exists(memo) and os.path.getmtime(memo) > os.path.getmtime(f'{work}/cat.npz'):
        q = np.load(memo)
        pts, mask = q['pts'].astype(float), q['mask']
    else:
        img, mask = rasterise(m['uv'], a, big)
        pts = img[mask]
        np.savez(memo, pts=pts.astype('f4'), mask=mask)
    out = np.zeros((big, big, 3), np.float32)
    with ThreadPoolExecutor(3) as ex:
        out[mask] = np.concatenate(list(ex.map(lambda x: coat(x[:, :3], np.round(x[:, 6]).astype(int), x[:, 3:6] / np.maximum(np.linalg.norm(x[:, 3:6], axis=1, keepdims=True), 1e-6)), np.array_split(pts, 48))))
    out = spread(out, mask)
    if over > 1:
        out = out.reshape(size, over, size, over, 3).mean((1, 3))
    s = np.where(out <= 0.0031308, out * 12.92, 1.055 * out ** (1 / 2.4) - 0.055)
    Image.fromarray((np.clip(s, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{work}/cat-coat.png')
    print('coat', size, 'texture used', round(float(mask.mean()), 2))


def contact(x, z):
    """How much light the desk loses close to the paws and under the belly (0..1), for places on the desk (web metres)."""
    c, s = math.cos(TURN), math.sin(TURN)
    dx, dz = (x - AT[0]) / SCALE, (z - AT[2]) / SCALE
    p = np.stack([dx * c - dz * s, np.zeros_like(x), dx * s + dz * c], -1)
    out = np.zeros(x.shape)
    if ASLEEP:
        # Outlines of the lying cat 5 and 26 units above the desk, and the true distance from them.
        from scipy.ndimage import distance_transform_edt, map_coordinates
        lo, hi = Z.LO - 90, Z.HI + 90
        gx, gz = np.arange(lo[0], hi[0], 2.0), np.arange(lo[2], hi[2], 2.0)
        for h, k, r in ((5, 0.45, 0.005), (26, 0.25, 0.018)):
            g = np.stack(np.meshgrid(gx, [h], gz, indexing='ij'), -1).reshape(-1, 3)
            free = np.concatenate([FIELD(c) for c in np.array_split(g, 8)]).reshape(len(gx), len(gz)) > 0
            d = map_coordinates(distance_transform_edt(free) * 2.0 * U, [(p[..., 0] / U - lo[0]) / 2, (p[..., 2] / U - lo[2]) / 2], order=1, mode='nearest')
            out += np.maximum(k * np.exp(-d / r) - 0.025, 0)
        return np.clip(out, 0, 0.7)
    near = (np.abs(p[..., 0]) < 0.16) & (np.abs(p[..., 2] + 0.05) < 0.34)
    q = p[near]
    paw = S.legs((q + [0, 0.007, 0]) / U) * U
    body = np.minimum(S.body((q + [0, 0.05, 0]) / U), S.legs((q + [0, 0.03, 0]) / U)) * U
    out[near] = 0.62 * np.exp(-np.maximum(paw - 0.0025, 0) / 0.0055) + 0.3 * np.exp(-np.maximum(body, 0) / 0.02)
    return np.clip(out, 0, 0.85)


def add_to_scene(work, mats):
    """Puts the cat into the room (group `cat`), for the light and the shadows. `mats(name)` gives the material."""
    import bpy
    m = np.load(f'{work}/cat.npz')
    col = coat(m['pos'] / U, m['part'], m['nrm'])
    p = to_desk(pose_points(m))
    me = bpy.data.meshes.new('cat')
    me.from_pydata([(a, -c, b) for a, b, c in p], [], m['tri'].tolist())
    ob = bpy.data.objects.new('cat', me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mats('cat'))
    ob['group'] = 'cat'
    # Smooth light on few triangles: without this the edge between light and shadow shows them.
    ob.cycles.shadow_terminator_offset = ob.cycles.shadow_terminator_geometry_offset = 0.15
    for q in me.polygons:
        q.use_smooth = True
    me.uv_layers.new(name='bake').data.foreach_set('uv', m['uv'].astype(np.float32).ravel())
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1))], 1).astype(np.float32).ravel())


LIGHT_MAX = 4.0
CALM = 0.5
POCKET = 0.3


def normals(pos, tri):
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    n = np.zeros_like(pos)
    for k in range(3):
        np.add.at(n, tri[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def near_eye(m):
    """1 on the lids and the edge of the socket, falling to 0 on the face round them."""
    o, ez = S.eye_opening(S.mir(m['pos'] / U))
    return np.where(m['part'] == 1, 1.0, step(7.0, 3.2, o) * (ez > -20) * (m['part'] == 0) * m['head'])


def calm_creases(work, raw):
    """Skin that lies on skin (the lids on the eye, a paw on the chin, the rim of an ear) bakes black or patchy, and the hairs over it
    then show dark rings. There the simple light of desklight.py takes over, brought to the level the bake has round that place."""
    simple = f'{work}/bake_cat.approx.npy'
    if not os.path.exists(simple):
        return raw
    from scipy.spatial import cKDTree
    m = np.load(f'{work}/cat.npz')
    ref, n = np.load(simple).astype(np.float32)[..., :3], len(raw)
    grey = lambda a: a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    vert, first = np.unique(m['tri'].reshape(-1), return_index=True)
    uv = m['uv'].reshape(-1, 2)[first]
    at = lambda a: a[np.clip(((1 - uv[:, 1]) * n).astype(int), 0, n - 1), np.clip((uv[:, 0] * n).astype(int), 0, n - 1)]
    o, ez = S.eye_opening(S.mir(m['pos'][vert] / U))
    face = m['head'][vert] * (ez > -20)
    eye = np.where(m['part'][vert] == 1, 1.0, step(13.0, 7.0, o) * face)
    r = grey(at(raw)) / np.maximum(grey(at(ref)), 1e-4)
    # The level round each place: the middle one of its neighbours that look the same way, the eyes left out.
    ok = np.flatnonzero((eye < 0.02) & (m['part'][vert] == 0))
    p, nr = m['posed'][vert] / U, m['nposed'][vert]
    _, near = cKDTree(np.concatenate([p[ok], nr[ok] * 14], 1)).query(np.concatenate([p, nr * 14], 1), k=48)
    level = np.median(r[ok][near], 1)
    full = np.zeros((len(m['pos']), 2), np.float32)
    full[vert] = np.stack([level, eye], 1)
    a, mask = rasterise(m['uv'], full[m['tri']], n)
    a = spread(a, mask).astype(np.float32)
    want = grey(ref) * a[..., 0]
    have = np.maximum(grey(raw), 1e-4)
    k = np.clip(have, 0.72 * want, 1.45 * want)
    k = k + (want - k) * a[..., 1]
    tint = raw / have[..., None]
    soft = ref / np.maximum(grey(ref), 1e-4)[..., None]
    t = np.maximum(a[..., 1], step(0.5, 0.25, have / np.maximum(want, 1e-4)))[..., None]
    return (tint * (1 - t) + soft * t) * k[..., None]


def smooth_on_skin(work, raw):
    """Evens the light over the skin itself, not over the texture: the texture is cut into many small charts, and the texels at their
    edges are a guess of the bake, which shows as jagged patches."""
    import glob
    from scipy.ndimage import distance_transform_edt
    from scipy.spatial import cKDTree
    q = np.load(max(glob.glob(f'{work}/texels-*.npz'), key=os.path.getmtime))
    n = len(raw)
    j = ((np.arange(n) + 0.5) * len(q['mask']) / n).astype(int)
    mask = q['mask'][np.ix_(j, j)]
    # A texel between the charts, or in one too small to have a middle, belongs to the nearest skin.
    y, x = distance_transform_edt(~q['mask'], return_distances=False, return_indices=True)[:, j[:, None], j[None]]
    pts = q['pts'][(np.cumsum(q['mask'].reshape(-1)) - 1).reshape(q['mask'].shape)[y, x]].astype(np.float32)
    # Place, way it faces and part (skin, lid, eye): only what lies together on the cat is mixed.
    at = np.concatenate([pts[..., :3], pts[..., 3:6] * 9, pts[..., 6:7] * 60], -1)
    inside = distance_transform_edt(mask) > 1.5
    d, near = cKDTree(at[inside]).query(at.reshape(-1, 7), k=28)
    w = np.exp(-0.5 * (d / np.maximum(2.2, 0.6 * d[:, 8:9])) ** 2)[..., None]
    lit = ((raw[inside][near] * w).sum(1) / w.sum(1)).reshape(raw.shape).astype(np.float32)
    if not ASLEEP:
        return lit
    # The pocket between the chin and the paws is deep; without fur in it, it would look like a second mouth.
    m = np.load(f'{work}/cat.npz')
    chin = m['posed'][np.linalg.norm(m['pos'] / U - (0, 362, 306), axis=1) < 14].mean(0) / U
    r = np.linalg.norm(at[..., :3] - chin, axis=-1)
    grey = np.maximum(lit @ np.array([0.2126, 0.7152, 0.0722], np.float32), 1e-3)
    floor = POCKET * step(52.0, 30.0, r)
    return lit + (np.hypot(grey, floor) - grey)[..., None] * np.array([1.12, 0.98, 0.9], np.float32)


def light(work):
    """The light on it (linear), without the thin black slits that folds of the skin leave, and only half as coloured as the
    lamp makes it: under pure lamplight the golden brown turns red."""
    lit = smooth_on_skin(work, calm_creases(work, np.load(f'{work}/bake_cat.npy').astype(np.float32)[..., :3]))
    grey = lit @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    return lit * (1 - CALM) + grey[..., None] * CALM


def streams(work, out):
    """The site's files: mesh streams for pack-cat.mjs, the coat and the light on it (square root, LIGHT_MAX = white)."""
    from PIL import Image
    m = np.load(f'{work}/cat.npz')
    pos, tri = m['pos'], m['tri']
    nrm = m['nrm']
    # One vertex per place in the texture.
    uv = np.round(m['uv'].reshape(-1, 2) * 65535).clip(0, 65535).astype(np.int64)
    key = np.concatenate([tri.reshape(-1, 1), uv], 1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    v = uniq[:, 0]
    rng, fmax = 0.34, 0.024
    i16 = lambda a: np.round(np.clip(a / rng, -1, 1) * 32767).astype('<i2')
    i8 = lambda a: np.round(np.clip(a, -1, 1) * 127).astype('i1')
    u8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype('u1')
    lid = (m['lid'][v] * 8000).astype('<i2')[:, None]
    parts = {
        'index': inv.reshape(-1).astype('<u4')[:, None],
        'aPos': np.concatenate([i16(pos[v]), lid], 1),
        'aShut': np.concatenate([i16(m['dshut'][v]), np.round(m['fur'][v] / fmax * 32767).clip(0, 32767).astype('<i2')[:, None]], 1),
        'aNormal': np.concatenate([i8(nrm[v]), i8(m['ear'][v])[:, None]], 1),
        'aComb': np.concatenate([i8(m['comb'][v]), np.zeros((len(v), 1), 'i1')], 1),
        'aWeight': np.concatenate([u8(m['head'][v])[:, None], u8(m['tail'][v])[:, None], (m['part'][v] * 100).astype('u1')[:, None], u8(near_eye(m)[v])[:, None]], 1),
        'aUv': np.stack([uniq[:, 1], 65535 - uniq[:, 2]], 1).astype('<u2'),
    }
    meta, blob = [], b''
    for name, a in parts.items():
        meta.append(dict(name=name, offset=len(blob), count=len(a), stride=a.dtype.itemsize * a.shape[1]))
        blob += a.tobytes()
    with open(f'{work}/cat-streams.bin', 'wb') as f:
        f.write(blob)
    im = Image.open(f'{work}/cat-coat.png').convert('RGB')
    lit = light(work)
    with open(f'{work}/cat-streams.json', 'w') as f:
        json.dump(dict(range=rng, furMax=fmax, lightMax=LIGHT_MAX, streams=meta), f)
    im.save(f'{out}/cat.webp', quality=86, method=6)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{out}/cat-low.webp', quality=88, method=6)
    e = np.sqrt(np.clip(lit / LIGHT_MAX, 0, 1))
    Image.fromarray((e * 255 + 0.5).astype(np.uint8)).save(f'{out}/catlight.webp', quality=92, method=6)


if __name__ == '__main__':
    work = os.path.abspath(sys.argv[1])
    if sys.argv[2] == 'model':
        model(work, *(f(x) for f, x in zip((int, float), sys.argv[3:])))
    elif sys.argv[2] == 'fur':  # standing cat only: new length and direction on the mesh that is there
        o = dict(np.load(f'{work}/cat.npz'))
        r, was = o['pos'] / U, os.path.getmtime(f'{work}/cat.npz')
        o['fur'] = np.where(o['part'] == 1, 0, K.fur(r)) * U
        o['comb'] = lie(r, o['nrm'])
        np.savez(f'{work}/cat.npz', **o)
        os.utime(f'{work}/cat.npz', (was, was))
    elif sys.argv[2] == 'albedo':
        albedo(work, *(int(x) for x in sys.argv[3:]))
    elif sys.argv[2] == 'pack':
        streams(work, os.path.abspath(sys.argv[3]))
