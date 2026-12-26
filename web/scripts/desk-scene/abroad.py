"""Three places abroad seen from the window: Cappadocia, Santorini and Petra. Modelled and rendered here, like views.py.

    python abroad.py <workDir> <name> <out.png> [width] [samples]

names: cappadocia santorini petra
"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from viewlib import *  # noqa: F403

HX = math.tan(math.radians(22)) * ASPECT  # half width of the picture one metre away (44 degrees high)


def px(u, d):
    """Sideways place (metres) of picture column u at distance d from a camera in the middle."""
    return (2 * u - 1) * HX * d


def arr(c):
    return np.array(lin(c)[:3])


def glowing(name, rough=0.8):
    """Colour from the mesh (`Col`), and light of its own from the mesh (`Glow`)."""
    m = painted(name, rough)
    nt = m.node_tree
    n = nt.nodes.new('ShaderNodeVertexColor')
    n.layer_name = 'Glow'
    b = nt.nodes['Principled BSDF']
    nt.links.new(n.outputs[0], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1
    return m


def paint_glow(ob, col):
    c = np.concatenate([col.reshape(-1, 3), np.ones((col.size // 3, 1))], -1)
    ob.data.color_attributes.new('Glow', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.astype(np.float32).ravel())


def arches(items, frame, panes, thick=0.22, deep=0.3, n=9):
    """Round-topped openings in one mesh per material: a stone frame that stands out and a pane set back in it.
    items = [(x, y, z, width, height, turn, pane index)]: the middle of the sill, and the way it faces (0 = the viewer)."""
    t = np.linspace(0, np.pi, n)

    def outline(w, h, o):
        r = w / 2 + o
        a = np.stack([np.cos(t) * r, h - w / 2 + np.sin(t) * r], -1)
        return np.concatenate([[[r, -o * 0.4]], a, [[-r, -o * 0.4]]])

    m = n + 2
    fv, ff, pv, pf = [], [], {}, {}
    for x, y, z, w, h, turn, k in items:
        c, q = math.cos(turn), math.sin(turn)

        def put(a, off):
            return np.stack([x + a[:, 0] * c + off * q, y + a[:, 1], z - a[:, 0] * q + off * c], -1)

        o, i = outline(w, h, thick * w), outline(w, h, 0)
        b = len(fv) * m * 4
        fv.append(np.concatenate([put(o, -deep * 4), put(o, deep), put(i, deep), put(i, deep * 0.1)]))
        a = np.arange(m - 1)
        for l in range(3):
            ff.append(np.stack([a, a + 1, a + 1 + m, a + m], -1) + b + l * m)
        g = pv.setdefault(k, [])
        pf.setdefault(k, []).append(np.arange(m)[None] + len(g) * m)
        g.append(put(i, deep * 0.12))
    if fv:
        raw_mesh('frames', np.concatenate(fv), np.concatenate(ff), frame, False)
    for k, g in pv.items():
        raw_mesh('panes', np.concatenate(g), np.concatenate(pf[k]), panes[k], False)


def bloom(a, parts=((0.004, 0.4), (0.014, 0.3)), at=0.9):
    from PIL import Image, ImageFilter
    hot = np.clip(a - at, 0, 4) / 4
    for r, p in parts:
        b = np.stack([np.asarray(Image.fromarray((hot[..., c] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r * W)), np.float32) / 255 * 4 for c in range(3)], -1)
        a = a + b * p
    return a


# ---------------------------------------------------------------- Cappadocia

def milky_way(sky_, at, slope, wide=0.09, power=1.0, n=5200, bottom=0.5, first=0):
    """The Milky Way: a band of haze with dark lanes, and many faint stars that gather in it. `at` is where it crosses the
    top of the picture (share of the width), `slope` how far it moves sideways on its way down. `first` is the row of the picture
    that `sky_` begins with (below 0: a strip above the picture)."""
    v, u = np.mgrid[first:first + len(sky_), 0:W].astype(np.float32) / np.array([H, W], np.float32)[:, None, None]
    if first:
        n, bottom_ = int(n * len(sky_) / H / bottom), (first + len(sky_)) / H
    else:
        bottom_ = bottom
    off = lambda u, v: (u - at - slope * v) / math.hypot(1, slope * ASPECT)
    d = off(u, v)
    lane = fbm(u * 9 + 4, v * 9, 141, 6)
    core = np.exp(-(d / wide) ** 2) * (0.35 + 1.1 * fbm(u * 5, v * 5 + 3, 143, 6))
    core *= 1 - 0.85 * np.exp(-((d + 0.05 * (lane - 0.5)) / (wide * 0.24)) ** 2) * np.clip(lane * 2.2 - 0.5, 0, 1)
    fade = np.clip((bottom - v) / 0.22, 0, 1)
    warm = np.exp(-(d / (wide * 0.5)) ** 2)[..., None]
    a = sky_ + (core * fade * 0.075 * power)[..., None] * (np.array([0.72, 0.84, 1.25]) * (1 - warm * 0.5) + np.array([1.15, 0.95, 0.85]) * warm * 0.5)
    q = max(0.25, W / 2048)
    for _ in range(int(n * q)):
        x, y = nrg.random(), first / H + nrg.random() * (bottom_ - first / H)
        if nrg.random() > 0.16 + 0.84 * math.exp(-(off(x, y) / wide) ** 2):
            continue
        k = nrg.random() ** 3 * 0.3 * power * min(1, (bottom - y) / 0.12)
        xi, yi = int(x * W), int(y * H) - first
        a[yi:yi + (2 if W > 1400 else 1), xi:xi + (2 if W > 1400 else 1)] += k * np.array([0.9, 0.95, 1.1])
    return a


def cappadocia():
    """Hot-air balloons glowing over fairy chimneys and cave houses, in the middle of the night."""
    fine = W / 2048
    EYE = 42.0
    camera((0, EYE, 0), (0, EYE, -100), 44, ASPECT)
    sky([(0, '#20407a'), (0.06, '#19346c'), (0.18, '#10265a'), (0.4, '#0a1944'), (0.8, '#060f2e')], 0.7)
    haze = lambda m, near=140, far=2600, most=0.86, st=0.3: fog(m, '#2b4275', near, far, most, st)
    CREAM, ROSE, DUST, DARK, SHADE = (0.72 * arr(c) for c in ('#f0dcb4', '#dcae84', '#bb9d7c', '#4a3530', '#8a6a5c'))

    # ---- the land: folded tuff, then table mountains
    def ground(x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        d = -z
        w = x / np.maximum(d, 40)  # sideways, as seen
        far = np.clip((d - 190) / 200, 0, 1)
        fold = fbm(x / 58 + 0.5 * fbm(x / 34, z / 34, 21, 3), z / 120, 12, 5, True)
        side = np.clip((np.abs(w - 0.05) - 0.12) / 0.4, 0, 1)
        side = side * side * (3 - 2 * side)  # rounded, or the light breaks off along a straight edge
        ledge = 20 * np.clip((118 - d) / 60, 0, 1) ** 1.3 * (0.3 + 0.7 * side) * np.clip((d - 6) / 46, 0.2, 1)
        rows = 13 * np.exp(-((d - 330 - 60 * np.sin(x / 90)) / 38) ** 2) + 20 * np.exp(-((d - 560 - 80 * np.sin(x / 130 + 1)) / 60) ** 2) + 26 * np.exp(-((d - 900) / 120) ** 2)
        return 1.5 + ledge + 12 * side * np.clip(1 - abs(d - 190) / 170, 0, 1) + rows * (0.5 + 0.7 * fbm(x / 120, z / 60, 71, 3)) + far * 15 * fold ** 1.4 + 3 * fbm(x / 17, z / 17, 4, 5) + 1.2 * fbm(x / 4, z / 4, 6, 3)

    nx, nz = int(1500 * max(fine, 0.4)), int(900 * max(fine, 0.4))
    zz0 = -14 - 1330 * np.linspace(0, 1, nz) ** 1.9
    uu = np.linspace(-1, 1, nx)
    Z_ = np.repeat(zz0[:, None], nx, 1)
    X_ = uu[None] * (30 - Z_ * 0.66)
    Y_ = ground(X_, Z_)
    st = fbm(X_ / 40, Y_ / 2.4, 31, 4)
    gx, gy = np.gradient(Y_)
    slope_ = np.clip(np.hypot(gx / np.maximum(np.abs(np.gradient(Z_)[0]), 0.1), gy / np.maximum(np.abs(np.gradient(X_)[1]), 0.1)) / 0.9, 0, 1)[..., None]
    rock = CREAM * (0.45 + 0.75 * st[..., None]) * (1 - 0.45 * fbm(X_ / 50, Z_ / 60, 33, 3)[..., None]) + ROSE * (0.5 * fbm(X_ / 90, Z_ / 90, 35, 3)[..., None])
    grass = arr('#5d5a3a') * (0.5 + 0.9 * fbm(X_ / 5, Z_ / 5, 37, 5)[..., None]) + DUST * 0.25
    lowk = np.clip((9.5 - Y_) / 5, 0, 1)[..., None] * (1 - slope_)
    land = haze(painted('land', 0.95))
    noise_bump(land, 0.9, 0.7, 0.5, detail=8)
    paint(raw_mesh('land', np.stack([X_, Y_, Z_], -1).reshape(-1, 3), grid_faces(nx, nz), land), rock * (1 - lowk) + grass * lowk)
    mesa = fog(principled('mesa', '#4a4550', 0.95), '#1d3365', 500, 4600, 0.85, 0.42)
    noise_bump(mesa, 0.05, 1, 8, (1, 1, 2.2), 8)

    def tables(x, z):
        n = fbm(x / 420 + 3, z / 500, 41, 5)
        h = 150 * np.clip((n - 0.42) / 0.10, 0, 1) + 55 * np.clip((fbm(x / 230, z / 260, 43, 5) - 0.36) / 0.2, 0, 1)
        return (h * (0.93 + 0.1 * fbm(x / 40, z / 40, 45, 4)) + 26 * fbm(x / 60, z / 60, 47, 5, True)) * np.exp(-((z + 2500) / 520) ** 2) - 4

    terrain(tables, -2100, 2100, -1150, -3300, int(1000 * max(fine, 0.4)), 200, mesa)

    # ---- fairy chimneys: eroded cones of tuff, some still under their basalt cap
    tuff = haze(painted('tuff', 0.92))
    noise_bump(tuff, 1.7, 0.75, 0.28, (1, 1, 0.55), 9)
    tuff_plain = haze(principled('boulder', '#b5987c', 0.95))
    noise_bump(tuff_plain, 2.2, 0.8, 0.2, detail=8)
    capm = haze(painted('cap', 0.9))
    noise_bump(capm, 1.5, 0.9, 0.3, detail=8)
    opens = []

    def chimney(x, z, h, r, seed, cap=False, sink=1.5):
        d = math.hypot(x, z)
        q = min(1.0, 130 / d) * max(fine, 0.45)
        nu, nv = max(48, int(420 * q)), max(40, int(330 * q))
        y0 = float(ground(x, z)) - sink
        lean = (math.sin(seed * 5.1) * 0.05, math.cos(seed * 3.3) * 0.05)
        ell = 0.12 * math.sin(seed * 2.7)

        def rad(a, v):
            """Radius at angle a (0 faces the viewer) and height v of 0 to 1."""
            ca, sa = np.sin(a), np.cos(a)
            wob = fbm(ca * 1.1 + seed * 3.1, sa * 1.1 + v * 1.6, seed, 3)
            fl = fbm(ca * 3.4 + seed * 7 + wob * 0.9, sa * 3.4 + v * 0.55, seed + 3, 4, True)
            lump = fbm(ca * 2.3 + seed, sa * 2.3 + v * 6.5, seed + 9, 5)
            led = fbm(v * h / 1.5 + wob * 1.5, ca * 0.6, seed + 11, 3)
            if cap:
                base = 0.3 + 0.7 * (1 - v) ** 1.35
            else:
                base = 0.1 + 0.9 * np.clip(1 - v, 0, 1) ** (0.8 + 0.35 * math.sin(seed * 1.7) ** 2)
                base = base * np.sqrt(np.clip(1 - np.clip((v - 0.9) / 0.1, 0, 1) ** 2, 0, 1))
            k = 1 + ell * np.cos(2 * a) + 0.3 * (fl - 0.45) + 0.36 * (lump - 0.5) + 0.07 * (led - 0.5) + 0.4 * np.exp(-v * 10)
            return r * base * k, fl, lump, led

        def spot(a, v, off=0.0):
            rr = float(rad(np.array(a), np.array(v))[0]) + off
            return x + lean[0] * v * h + rr * math.sin(a), y0 + v * h, z + lean[1] * v * h + rr * math.cos(a)

        A_, V_ = np.meshgrid(np.linspace(-np.pi, np.pi, nu), np.linspace(0, 1, nv))
        rr, fl, lump, led = rad(A_, V_)
        pos = np.stack([x + lean[0] * V_ * h + rr * np.sin(A_), y0 + V_ * h, z + lean[1] * V_ * h + rr * np.cos(A_)], -1)
        band = fbm(V_ * h / 3.2 + 0.7 * lump, A_ * 0 + seed, seed + 13, 4)[..., None]
        col = CREAM * (1 - band) + ROSE * band
        col = col * (0.72 + 0.46 * led[..., None]) * (0.74 + 0.56 * np.clip(1.15 - fl, 0, 1)[..., None])
        streak = np.clip((V_ - 0.7) * 2.6, 0, 1)[..., None] * np.clip(fl * 1.5 - 0.3, 0, 1)[..., None] * 0.6
        col = col * (1 - streak) + SHADE * streak
        paint(raw_mesh('chimney', pos.reshape(-1, 3), grid_faces(nu, nv), tuff), col)
        if cap:
            cu, cv = max(40, int(200 * q)), max(24, int(90 * q))
            A2, P2 = np.meshgrid(np.linspace(-np.pi, np.pi, cu), np.linspace(0, np.pi, cv))
            n = fbm(np.sin(A2) * 1.5 + seed, np.cos(A2) * 1.5 + P2 * 1.2, seed + 17, 5)
            top = np.cos(P2)
            rc = r * 0.5 * (0.7 + 0.6 * n) * np.where(top > 0, (1 - top) ** 0.62, np.sin(P2) ** 0.6)
            yc = np.where(top > 0, top * r * 0.95 * (0.75 + 0.5 * n), top * r * 0.16)
            tx, tz = x + lean[0] * h, z + lean[1] * h
            c2 = DARK * (0.6 + 1.1 * n[..., None]) + ROSE * 0.12
            paint(raw_mesh('capstone', np.stack([tx + rc * np.sin(A2), y0 + h * 0.985 + yc, tz + rc * np.cos(A2)], -1).reshape(-1, 3), grid_faces(cu, cv), capm), c2)
        return spot

    def home(spot, x, z, h, places, light=60):
        """Rock-cut openings: places = [(angle, height share, width, height, lit)]."""
        for a, v, w, hh, k in places:
            X, Y, Z = spot(a, v, -0.1)
            opens.append((X, Y, Z, w, hh, a, k))
            if k < 3 and light:
                P = spot(a, v + 0.02, 1.7)
                point('cave', (P[0], P[1] + hh * 0.5, P[2]), '#ff9c48', light * w, 0.25)

    r_ = random.Random(5)
    big = [  # u, distance, height, radius, cap: the ones that carry the picture
        (0.425, 128, 27, 7.0, False), (0.487, 150, 31, 7.6, False), (0.535, 118, 19, 5.0, True), (0.375, 160, 30, 7.4, True),
        (0.60, 170, 30, 7.4, False), (0.655, 205, 33, 8.0, True), (0.715, 150, 25, 6.6, True), (0.765, 175, 32, 8.0, False),
        (0.31, 118, 30, 8.0, False), (0.235, 98, 27, 7.4, True), (0.15, 112, 30, 8.4, False), (0.07, 92, 26, 7.6, False), (0.0, 104, 30, 8.0, True),
        (0.835, 116, 28, 7.6, False), (0.90, 98, 26, 7.0, True), (0.97, 112, 31, 8.4, False)]
    for i, (u, d, h, r, cap) in enumerate(big):
        x, z = px(u, d), -d
        sp = chimney(x, z, h, r, 11 + i * 5, cap)
        pl, v = [], 0.12
        for row in range(5):
            n = (3, 3, 2, 2, 1)[row]
            for k in range(n):
                a = (k - (n - 1) / 2) * (0.6 + 0.12 * row) + r_.uniform(-0.15, 0.15) + math.atan2(-x, d) * 0.9
                door = row == 0 and k == n // 2
                pl.append((a, v + r_.uniform(-0.015, 0.015), 1.4 if door else r_.uniform(0.8, 1.15), 2.5 if door else r_.uniform(1.2, 1.7), 0 if door else r_.choice((0, 0, 0, 1, 1, 2, 3))))
            v += 0.125 + r_.uniform(0, 0.03)
        home(sp, x, z, h, pl)
        for j in range(r_.choice((2, 3, 3))):  # smaller ones grown together with it
            t = r_.uniform(0, 6.28)
            q = r * r_.uniform(0.95, 1.5)
            hh = h * r_.uniform(0.35, 0.72)
            chimney(x + q * math.cos(t), z + q * math.sin(t) * 0.8, hh, r * r_.uniform(0.45, 0.65), 300 + i * 7 + j, r_.random() < 0.3)
    # The castle rock with its hundred windows.
    x, z = px(0.452, 430), -430.0
    sp = chimney(x, z, 78, 27, 77, False, 4)
    for dx, h, r in ((-24, 46, 17), (22, 54, 17), (38, 34, 13), (-40, 28, 12)):
        chimney(x + dx, z + 6, h, r, 80 + int(dx), False, 4)
    home(sp, x, z, 78, [(r_.uniform(-1.0, 1.0), r_.uniform(0.12, 0.86), 1.5, 2.2, r_.choice((0, 0, 1, 2, 3))) for _ in range(70)], 0)
    for i in range(170):
        d = 215 + 760 * r_.random() ** 1.1
        u = r_.random()
        x, z = px(u, d), -d
        h = r_.uniform(9, 26) * (1 if d < 500 else 1.25)
        sp = chimney(x, z, h, h * r_.uniform(0.2, 0.34), 1000 + i, r_.random() < 0.3)
        if d < 420 and r_.random() < 0.55:
            home(sp, x, z, h, [(r_.uniform(-0.7, 0.7), v, 1.0, 1.6, r_.choice((0, 1, 2, 3))) for v in (0.14, 0.3, 0.45)], 70 if d < 260 else 0)

    # ---- stone houses of the village between the cones
    stones, slabs = [], []
    for i in range(210):
        d = 130 + 330 * r_.random() ** 1.1
        u = r_.random()
        x, z = px(u, d), -d
        y = float(ground(x, z))
        w, dp, fl = r_.uniform(5.5, 9.5), r_.uniform(5, 8), r_.choice((1, 1, 2, 2))
        t = r_.uniform(-0.5, 0.5)
        hh = 3.1 * fl
        stones.append((x, y + hh / 2 - 1, z, w / 2, hh / 2 + 1, dp / 2, t))
        slabs.append((x, y + hh + 0.12, z, w / 2 + 0.2, 0.16, dp / 2 + 0.2, t))
        slabs.append((x, y + 3.05, z, w / 2 + 0.08, 0.1, dp / 2 + 0.08, t))
        c, q = math.cos(t), math.sin(t)
        for l in range(fl):
            n = int(w / 2.1)
            for k in range(n):
                o = (k + 0.5) / n * w - w / 2
                f = dp / 2 + 0.02
                opens.append((x + o * c + f * q, y + 3.1 * l + (0.15 if (l == 0 and k == n // 2) else 0.95), z - o * q + f * c, 0.95, 2.1 if (l == 0 and k == n // 2) else 1.35, t, r_.choice((0, 0, 1, 1, 2, 3, 3))))
        if d < 260 and r_.random() < 0.75:
            point('yard', (x + 3.2 * q + r_.uniform(-2, 2), y + 2.4, z + dp / 2 + 1.6), '#ffa050', 190, 0.25)
    sm = haze(principled('stone', '#cdb08c', 0.9))
    noise_color(sm, '#c0a07c', '#dcc3a0', 0.7, 4)
    many_boxes('houses', stones, sm)
    many_boxes('slabs', slabs, haze(principled('slab', '#a5886c', 0.9)))
    frame = haze(principled('frame', '#d8bd98', 0.85))
    arches(opens, frame, {0: emission('o0', '#ff9a3a', 3.4), 1: emission('o1', '#ffb45c', 2.6), 2: emission('o2', '#ff8428', 2.0), 3: haze(principled('hole', '#171013', 0.95))})

    # ---- poplars and bushes
    trees, trunks = [], []
    for i in range(80):
        d = 70 + 330 * r_.random() ** 1.3
        x, z = px(r_.random(), d), -d
        y = float(ground(x, z))
        # A trunk and a cloud of leaves: slim poplars and round bushes.
        h, wide = (0, r_.uniform(1.0, 2.0)) if i % 3 else (r_.uniform(6, 10), 0)
        n = max(14, int((190 if h else 80) * min(1, 110 / d)))
        a_, k = nrg.uniform(0, 2 * math.pi, n), nrg.random(n)
        out = np.sqrt(nrg.random(n)) * (h * 0.095 * np.sin(np.pi * np.clip(0.12 + 0.86 * k, 0, 1)) ** 0.6 if h else wide * np.sqrt(np.clip(1 - k ** 2, 0, 1)) * nrg.uniform(0.75, 1.05, n))
        at = np.stack([x + np.cos(a_) * out, y + (0.1 * h + 0.92 * h * k if h else 1.1 * wide * k), z + np.sin(a_) * out], -1)
        trees += [(p, p + np.array([0, 0.5, 0])) for p in at]
        if h:
            trunks.append(((x, y - 0.3, z), (x, y + 0.8 * h, z), 0.13, 0.04))
    limbs(trunks, haze(principled('trunk', '#4b3a2c', 0.9)), 6)
    petals(trees, max(4, int(16 * fine)), 0.42 / max(fine, 0.4) ** 0.4, 0.2, haze(painted('leaf', 0.85)), ('#20301a', '#5a6a34'), False)

    # In front: dry shrubs and stones on the edge of the valley.
    dry = haze(principled('dry', '#7a6a48', 0.95))
    tw, sg_ = [], []
    for i in range(70):
        d = r_.uniform(34, 78)
        x = px(r_.random(), d)
        y = float(ground(x, -d))
        if i % 3 == 0:
            crown(x, y + 0.1, -d, r_.uniform(0.4, 1.3), tuff_plain, 200 + i)
        else:
            for q in range(3):
                grow((x + r_.uniform(-0.3, 0.3), y, -d), (r_.uniform(-0.6, 0.6), 1, r_.uniform(-0.6, 0.6)), r_.uniform(0.7, 1.5), 0.035, 2, sg_, tw, 0.05)
    limbs(sg_, dry, 4)
    pet = haze(painted('leaves', 0.9))
    petals(tw, max(2, int(5 * fine)), 0.14, 0.12, pet, ('#4a4a2a', '#a08a58'), False)

    # ---- the balloons
    cloth = glowing('cloth', 0.6)
    fog(cloth, '#9a7fb4', 260, 2600, 0.75, 0.42)
    wick = haze(principled('wicker', '#5a3a20', 0.8))
    noise_bump(wick, 9, 1, 0.05, (1, 1, 3), 2)
    fire = emission('fire', '#ffd48a', 14)
    PAL = [['#c4101c', '#f4640c', '#ffc010'], ['#0d3a9c', '#18a0d6', '#f6efe0'], ['#6a1c9c', '#e2308c', '#ffae1c'], ['#0c7c4c', '#f4d01c', '#d8281c'], ['#d01820', '#f6efe0'], ['#f46a10', '#ffd040', '#7c1220'], ['#123a8c', '#ffc420'], ['#d42060', '#ff9a3c', '#fff0d0']]

    def balloon(x, y, z, R, pal, kind, glow, turn=0.0, gores=24):
        """y is the middle of the round part; the basket hangs 2 R below it."""
        d = math.dist((x, y, z), (0, EYE, 0))
        q = min(1, 9 * R / d) * max(fine, 0.4)
        nu, nv = max(gores * 2 + 1, int(gores * 22 * q) + 1), max(26, int(240 * q))
        th = math.radians(128)
        L = (math.sin(th) - 0.15) / -math.cos(th)
        arc = th + L
        s_ = np.linspace(0, arc, nv)
        rr = np.where(s_ < th, np.sin(np.minimum(s_, th)), math.sin(th) + math.cos(th) * (s_ - th))
        yy_ = np.where(s_ < th, np.cos(np.minimum(s_, th)), math.cos(th) - math.sin(th) * (s_ - th))
        a = np.linspace(0, 2 * np.pi, nu)
        A_, S_ = np.meshgrid(a, s_ / arc)
        seam = np.abs(np.sin(A_ * gores / 2))
        puff = 1 - 0.045 * (1 - seam) ** 2 + 0.006 * np.sin(S_ * 90) * seam
        Rr = rr[:, None] * puff * R
        pos = np.stack([x + Rr * np.cos(A_ + turn), y + yy_[:, None] * R + 0 * A_, z + Rr * np.sin(A_ + turn)], -1)
        g = A_ / (2 * np.pi) * gores
        gi = np.floor(g + 1e-6).astype(int) % gores
        cs = np.array([arr(c) for c in PAL[pal]])
        n = len(cs)
        if kind == 'stripes':
            k = gi % n
        elif kind == 'zigzag':
            k = np.floor(S_ * 11 + np.abs((g / 2) % 1 * 2 - 1) * 1.2).astype(int) % n
        elif kind == 'spiral':
            k = np.floor(g / 2 + S_ * 9).astype(int) % n
        elif kind == 'diamond':
            k = np.floor(S_ * 9 + np.abs((g / 4) % 1 * 2 - 1) * 2.4).astype(int) % n
        elif kind == 'check':
            k = (gi + np.floor(S_ * 13).astype(int)) % n
        else:  # a plain balloon with a broad patterned belt
            belt = np.floor((S_ - 0.3) * 20 + np.abs((g / 2) % 1 * 2 - 1)).astype(int)
            k = np.where((S_ > 0.3) & (S_ < 0.55), 1 + belt % (n - 1), 0)
        k = np.where(S_ < 0.045, 0, k)
        k = np.where(S_ > 0.93, n - 1, k)
        col = cs[k]
        line = (0.55 + 0.45 * np.clip(seam * 7, 0, 1))[..., None]  # the seams show dark against the light
        dist = np.sqrt((rr[:, None]) ** 2 + (yy_[:, None] + 1.25) ** 2 + 0 * A_)
        near_ = np.exp(-(dist / 1.25) ** 1.6)
        hot = np.array([1.0, 0.74, 0.42])
        gl = (0.24 + 1.2 * near_)[..., None] * glow
        light = col * gl * line * (0.55 + 0.45 * hot) + hot * (near_[..., None] ** 2.6) * 0.08 * glow * line
        ob = raw_mesh('balloon', pos.reshape(-1, 3), grid_faces(nu, nv), cloth)
        paint(ob, col * line * 0.8)
        paint_glow(ob, light)
        # Crown ring, scoop, ropes, burner and basket.
        ym = y + yy_[-1] * R
        yb = ym - 0.62 * R
        bw = 0.13 * R
        segs = []
        for i in range(8):
            t = i / 8 * 2 * math.pi + 0.4
            segs.append(((x + 0.15 * R * math.cos(t), ym, z + 0.15 * R * math.sin(t)), (x + bw * (1 if math.cos(t) > 0 else -1), yb + 0.12 * R, z + bw * (1 if math.sin(t) > 0 else -1)), 0.006 * R, 0.006 * R))
        limbs(segs, wick, 4)
        many_boxes('basket', [(x, yb, z, bw * 1.25, 0.1 * R, bw * 0.95, turn * 0.2)], wick)
        many_boxes('rim', [(x, yb + 0.1 * R, z, bw * 1.34, 0.018 * R, bw * 1.04, turn * 0.2)], wick)
        if glow > 0.5:
            lathe('fire', [(0, 0), (0.028 * R, 0.05 * R), (0.034 * R, 0.13 * R), (0.016 * R, 0.27 * R), (0, 0.36 * R)], (x, ym - 0.3 * R, z), seg=10, mat=fire)
        return ob

    def fly(u, v, d, R, pal, kind, glow, turn=0.0):
        balloon(px(u, d), EYE + (0.5 - v) * 2 * math.tan(math.radians(22)) * d, -d, R, pal, kind, glow, turn)

    fly(0.661, 0.285, 100, 7.8, 0, 'zigzag', 1.15, 0.3)
    fly(0.432, 0.318, 190, 7.4, 2, 'stripes', 1.05, 0.7)
    fly(0.592, 0.40, 330, 7.6, 1, 'diamond', 1.0)
    fly(0.518, 0.36, 420, 7.6, 3, 'spiral', 1.0)
    fly(0.745, 0.425, 300, 7.4, 5, 'stripes', 1.1)
    fly(0.285, 0.21, 118, 7.8, 1, 'belt', 1.05, 1.0)
    fly(0.155, 0.36, 210, 7.4, 5, 'spiral', 1.05)
    fly(0.87, 0.24, 135, 7.8, 7, 'stripes', 1.05)
    fly(0.06, 0.17, 160, 7.6, 3, 'zigzag', 0.95)
    fly(0.54, 0.13, 190, 7.4, 6, 'stripes', 0.95, 0.4)
    SPILL = ((0.661, 0.285, 100, 26000), (0.285, 0.21, 118, 26000), (0.87, 0.24, 135, 26000), (0.432, 0.318, 190, 42000), (0.155, 0.36, 210, 42000), (0.745, 0.425, 300, 50000))
    kinds = ('stripes', 'zigzag', 'spiral', 'diamond', 'check', 'belt')
    taken = [(0.668, 0.29, 0.1), (0.432, 0.33, 0.06), (0.592, 0.40, 0.035), (0.518, 0.36, 0.03), (0.745, 0.42, 0.035), (0.285, 0.23, 0.09), (0.155, 0.37, 0.055), (0.87, 0.26, 0.08), (0.06, 0.19, 0.07), (0.54, 0.14, 0.06)]
    n = 0
    for _ in range(4000):
        if n == 46:
            break
        d = r_.uniform(420, 1500)
        u, v = r_.random(), 0.47 - 0.4 * r_.random() ** 1.6 * min(1, 600 / d + 0.25)
        w = 8 / d / HX * 0.75
        if any(math.hypot(u - a, (v - b) / ASPECT) < w + c for a, b, c in taken):
            continue
        taken.append((u, v, w))
        fly(u, v, d, r_.uniform(7, 8.4), r_.randrange(8), kinds[n % 6], r_.choice((1.1, 1.0, 0.9, 0.22)), r_.random())
        n += 1
    # Some still stand on the ground, being filled: pools of light between the rocks.
    for u, d, p, kd in ((0.365, 205, 5, 'zigzag'), (0.625, 235, 2, 'spiral'), (0.905, 215, 4, 'stripes'), (0.485, 300, 0, 'stripes'), (0.79, 330, 6, 'diamond'), (0.2, 260, 1, 'stripes')):
        x, z = px(u, d), -d
        y = float(ground(x, z))
        balloon(x, y + 2.05 * 7.2, z, 7.2, p, kd, 1.2, u * 9)
        point('fill', (x, y + 3.5, z + 5), '#ff9c4a', 2600, 0.6)

    # ---- light: the night itself
    # Starlight and a low moon behind the viewer's left shoulder; the balloons and windows do the rest.
    area('sky', (60, 160, 60), (0, 10, -140), (160, 120), '#7f9ce8', 1.15e5)
    su = bpy.data.lights.new('moonlight', 'SUN')
    su.energy, su.angle, su.color = 0.34, 0.02, lin('#a9c2ff')[:3]
    so = bpy.data.objects.new('moonlight', su)
    bpy.context.collection.objects.link(so)
    so.rotation_euler = V(0.75, -0.5, -0.45).to_track_quat('-Z', 'Y').to_euler()
    for u, v, d, e in SPILL:
        point('spill', (px(u, d), EYE + (0.5 - v) * 0.808 * d - 11, -d + 3), '#ff9a4a', e, 1.2)
    # This light is for the rocks: so close to the balloons it would burn their lower halves white.
    keep = bpy.data.collections.new('not lit by the spill')
    for ob in bpy.data.objects:
        if ob.name.split('.')[0] in ('balloon', 'basket', 'rim'):
            keep.objects.link(ob)
    for c in keep.collection_objects:
        c.light_linking.link_state = 'EXCLUDE'
    for ob in bpy.data.objects:
        if ob.name.split('.')[0] == 'spill':
            ob.light_linking.receiver_collection = keep
    return bloom(render(lambda a: stars(milky_way(a, 0.62, -0.42, 0.085, 1.0), 420, 0.46, 0.75), lambda a, first: stars(milky_way(a, 0.62, -0.42, 0.085, 1.0, first=first), int(250 * W / 2048), 1.0, 0.75)), ((0.004, 0.25), (0.016, 0.16)), 0.9)


# ---------------------------------------------------------------- Santorini

def soft_boxes(name, items, mat, r=0.3):
    """Boxes with round edges, as the lime-washed walls have them; items like many_boxes. One mesh."""
    a = np.asarray(items, float)
    h = a[:, None, 3:6]
    e = np.minimum(r, a[:, 3:6].min(1) * 0.6)[:, None, None]
    st = np.array([1, 0.75, 0.42, 0.0])
    sg = np.concatenate([-np.ones(4), np.ones(4)])
    tt = np.concatenate([st, st[::-1]])
    I, J = [q.ravel() for q in np.meshgrid(np.arange(8), np.arange(8), indexing='ij')]
    sig, frac = [], []
    for ax in range(3):
        for way in (-1, 1):
            q, f = np.zeros((64, 3)), np.zeros((64, 3))
            b, c = (ax + 1) % 3, (ax + 2) % 3
            q[:, ax], f[:, ax] = way, 1
            q[:, b], f[:, b] = sg[I], tt[I]
            q[:, c], f[:, c] = sg[J], tt[J]
            sig.append(q)
            frac.append(f)
    sig, frac = np.concatenate(sig)[None], np.concatenate(frac)[None]
    inner = sig * (h - e)
    vec = sig * frac
    p = inner + vec / np.maximum(np.linalg.norm(vec, axis=-1, keepdims=True), 1e-6) * e
    c, n = np.cos(a[:, 6:7]), np.sin(a[:, 6:7])
    v = np.stack([p[..., 0] * c + p[..., 2] * n, p[..., 1], -p[..., 0] * n + p[..., 2] * c], -1) + a[:, None, :3]
    g = grid_faces(8, 8)
    f1 = np.concatenate([(g if i % 2 else g[:, ::-1]) + 64 * i for i in range(6)])
    return raw_mesh(name, v.reshape(-1, 3), (f1[None] + 384 * np.arange(len(a))[:, None, None]).reshape(-1, 4), mat)


def vaults(name, items, mat, n=18):
    """Barrel roofs that run front to back; items = [(x, y, z, half width, rise, half depth, turn)], y at the springing."""
    t = np.linspace(0, np.pi, n)
    V_, F_ = [], []
    for i, (x, y, z, w, h, d, turn) in enumerate(items):
        c, q = math.cos(turn), math.sin(turn)
        X, Y = np.cos(t) * w, np.sin(t) * h
        rows = []
        for k, (inset, zz) in enumerate(((0.0, -d), (0.0, d - 0.12), (0.05, d), (1.0, d))):
            s_ = 1 - inset
            rows.append(np.stack([x + X * s_ * c + zz * q, y + Y * s_, z - X * s_ * q + zz * c], -1))
        V_.append(np.concatenate(rows))
        F_.append(grid_faces(n, 4) + i * n * 4)
    return sharp_mesh(raw_mesh(name, np.concatenate(V_), np.concatenate(F_), mat))


def sharp_mesh(ob):
    ob.data.set_sharp_from_angle(angle=math.radians(35))
    return ob


def arch_bay(parts, x, y, z, w, ow, hs, ht, dp, turn, n=12):
    """One bay of a wall with an arched opening (belfries); adds vertices and faces to `parts`."""
    t = np.linspace(0, np.pi, n)
    r = ow / 2
    inn = [(r, 0.0), *[(math.cos(a) * r, hs + math.sin(a) * r) for a in t], (-r, 0.0)]
    outl = [(w / 2, 0.0), *[(w / 2 * (1 - 2 * k / (n - 1)), ht) for k in range(n)], (-w / 2, 0.0)]
    m = len(inn)
    c, q = math.cos(turn), math.sin(turn)
    put = lambda a, zz: [(x + p * c + zz * q, y + h, z - p * q + zz * c) for p, h in a]
    b = sum(len(v) for v, _ in parts)
    v = put(inn, dp / 2) + put(outl, dp / 2) + put(inn, -dp / 2) + put(outl, -dp / 2)
    f = []
    for i in range(m - 1):
        f += [(i, i + 1, m + i + 1, m + i), (2 * m + i + 1, 2 * m + i, 3 * m + i, 3 * m + i + 1), (i + 1, i, 2 * m + i, 2 * m + i + 1), (m + i, m + i + 1, 3 * m + i + 1, 3 * m + i)]
    parts.append((v, np.array(f) + b))


def window_light(name, color, strength):
    """Lit glass as seen from outside: lamps and curtains make some of it bright and some of it dim."""
    m = emission(name, color, strength)
    nt = m.node_tree
    e = next(n for n in nt.nodes if n.type == 'EMISSION')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = 0.9, 2
    mr = nt.nodes.new('ShaderNodeMapRange')
    for k, v in (('From Min', 0.36), ('From Max', 0.66), ('To Min', 0.3 * strength), ('To Max', 1.7 * strength)):
        mr.inputs[k].default_value = v
    nt.links.new(geo.outputs['Position'], n.inputs['Vector'])
    nt.links.new(n.outputs[0], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], e.inputs[1])
    return m


def paving(name):
    """Grey slabs with white painted joints, as on the paths of the Cyclades."""
    m = principled(name, '#8d8a88', 0.8)
    nt = m.node_tree
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    v = nt.nodes.new('ShaderNodeTexVoronoi')
    v.feature = 'DISTANCE_TO_EDGE'
    v.inputs['Scale'].default_value = 1.5
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.045, 0.075
    t = nt.nodes.new('ShaderNodeTexNoise')
    t.inputs['Scale'].default_value = 1.1
    ramp = nt.nodes.new('ShaderNodeMix')
    ramp.data_type = 'RGBA'
    ramp.inputs[6].default_value, ramp.inputs[7].default_value = lin('#5f5e62'), lin('#a39c94')
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = lin('#f0ebe2')
    for q in (v, t):
        nt.links.new(geo.outputs['Position'], q.inputs['Vector'])
    nt.links.new(t.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[2], mix.inputs[7])
    nt.links.new(v.outputs['Distance'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], mix.inputs[0])
    nt.links.new(mix.outputs[2], nt.nodes['Principled BSDF'].inputs['Base Color'])
    return m


def santorini():
    """Oia at blue hour: white houses and blue domes on the edge of the caldera, the sea far below."""
    fine = W / 2048
    EYE, HOR = 100.0, 0.45  # height of the viewer; picture row of the horizon
    camera((0, EYE, 0), (0, EYE - 100 * (0.5 - HOR) * 0.808, -100), 44, ASPECT)
    sky([(0, '#ff9a5e'), (0.02, '#f39a74'), (0.06, '#c9879c'), (0.13, '#7d7fc0'), (0.26, '#3a5cae'), (0.6, '#142f7c')], 0.5)
    r_ = random.Random(12)
    up = lambda v, d: EYE + (HOR - v) * 0.808 * d  # height of picture row v at distance d
    IN = lambda d, a, b: np.interp(d, a, b)

    EDGE_D, EDGE_X = [0, 60, 100, 160, 240, 320, 370, 420], [-24, -25, -29, -33, -44, -62, -58, 20]

    def G(x, d, rough=True):
        x, d = np.asarray(x, float), np.asarray(d, float)
        y = IN(d, [0, 60, 100, 150, 220, 300, 350, 400, 540], [88, 88, 85, 81, 79, 82, 84, 60, -8])
        y = y + IN(d, [0, 150, 300, 450], [0.25, 0.28, 0.15, 0.06]) * np.clip(x, -90, 60)
        y = y + 24 * np.clip((x - 30 - 0.14 * d) / 60, 0, 1) ** 1.2
        e = IN(d, EDGE_D, EDGE_X)
        k = np.clip((e - x) / 85, 0, 1)
        if rough:
            k = np.clip(k + 0.35 * (fbm(x / 26, d / 26, 81, 5) - 0.5) * np.clip(k * 5, 0, 1) * (k < 1), 0, 1)
        y = y * (1 - k ** 0.75) - 6 * k
        return y + (0.8 * fbm(x / 5, d / 5, 83, 4) if rough else 0)

    nx, nz = int(1500 * max(fine, 0.4)), int(700 * max(fine, 0.4))
    X_, D_ = np.meshgrid(np.linspace(-330, 330, nx), 16 + 560 * np.linspace(0, 1, nz) ** 1.4)
    Y_ = G(X_, D_)
    lay = fbm(X_ / 90, Y_ / 5.5, 85, 5)[..., None]
    col = arr('#7a4a38') * (1 - lay) + arr('#c49a7c') * lay
    col = col * (0.5 + 0.7 * fbm(X_ / 9, D_ / 9 + Y_ / 6, 87, 5)[..., None])
    top = np.clip((Y_ - 66) / 10, 0, 1)[..., None]
    col = col * (1 - top) + arr('#b9a48c') * (0.7 + 0.3 * lay) * top
    cliff = fog(painted('cliff', 0.95), '#7f7fb0', 200, 2400, 0.8, 0.35)
    noise_bump(cliff, 0.35, 1, 1.4, (1, 1, 1.8), 9)
    paint(raw_mesh('cliff', np.stack([X_, Y_, -D_], -1).reshape(-1, 3), grid_faces(nx, nz), cliff), col)

    # ---- the sea, and the islands across the caldera
    sea = water('#0a2140', 0.14, 0.09, 0.5, (0.45, 1.3, 1), 1.2)
    quad('sea', [(-9000, 0, 0), (9000, 0, 0), (9000, 0, -14000), (-9000, 0, -14000)], mat=fog(sea, '#c08a98', 2500, 13000, 0.85, 0.5))
    lights = []
    for cx, dz, w, h, c, st, sd in ((-1050, 3000, 1250, 175, '#5d6aa6', 0.34, 1), (900, 3900, 1500, 260, '#6f74ac', 0.38, 2), (-3300, 5600, 1800, 330, '#8a80ae', 0.42, 3)):
        im = fog(principled('isle', '#3a3238', 0.95), c, 1200, 5200, 0.9, st)
        noise_bump(im, 0.01, 1, 30, detail=8)
        fn = lambda x, z, cx=cx, dz=dz, w=w, h=h, sd=sd: h * np.clip(1.25 - np.abs((x - cx) / w) ** 2.4, 0, 1) ** 0.6 * (0.55 + 0.75 * fbm(x / 420 + sd * 5, z / 500, 90 + sd, 6)) * np.exp(-((z + dz) / 260) ** 4) - 6
        terrain(fn, cx - w * 1.2, cx + w * 1.2, -dz + 460, -dz - 460, int(900 * max(fine, 0.4)), 90, im)
        for _ in range(70):
            x = cx + r_.gauss(0, 0.32) * w
            z = -dz + r_.uniform(150, 330)
            q = r_.uniform(1.4, 2.6)
            lights.append((x, float(fn(np.array(x), np.array(z))) + 5, z, q, q, q, 0))
    many_boxes('islelights', lights, emission('il', '#ffc88a', 9))

    # ---- walls and what is in them
    white = fog(principled('lime', '#f1ece4', 0.85), '#7b93c8', 260, 1500, 0.6, 0.4)
    noise_bump(white, 2.2, 0.25, 0.08, detail=6)
    tints = [white] + [fog(principled(f'tint{i}', c, 0.85), '#7b93c8', 260, 1500, 0.6, 0.4) for i, c in enumerate(('#e8c08a', '#e6a88a', '#c9dbe6', '#efd9b8'))]
    blue = principled('blue', '#0d4aa0', 0.3, Coat_Weight=0.3)
    noise_bump(blue, 3, 0.12, 0.05, detail=5)
    wood_ = principled('door', '#1d5aa8', 0.5)
    stone = principled('steps', '#cfc5b6', 0.9)
    clay = principled('clay', '#b5653c', 0.8)
    metal = principled('bell', '#b07a2c', 0.35, 1.0)
    pool = emission('pool', '#1fc6d6', 1.25)
    panes = {0: window_light('w0', '#ff9434', 0.95), 1: window_light('w1', '#ffab52', 0.85), 2: window_light('w2', '#ff8226', 0.7), 3: principled('w3', '#1b3a6e', 0.25), 4: principled('w4', '#1450a4', 0.45)}
    r2 = random.Random(5)  # for what was added later, so the houses stay where they are
    B = [[] for _ in tints]
    VA = [[] for _ in tints]
    opens, doors, plain, pools, lamps, stairs, flowers, pots = [], [], [], [], [], [], [], []

    def rel(x, z, t, a, b):
        """A place a to the right and b in front of (x, z), for something turned by t."""
        return x + a * math.cos(t) + b * math.sin(t), z - a * math.sin(t) + b * math.cos(t)

    def house(x, y, z, w, d, fl, t, kind, tint, far):
        """y is the street level at its front."""
        h = 3.3 * fl
        base = 7
        B[tint].append((x, y + (h - base) / 2, z, w / 2, (h + base) / 2, d / 2, t))
        if kind == 'vault':
            VA[tint].append((x, y + h - 0.35, z, w / 2 - 0.12, w * 0.36, d / 2 + 0.02, t))
            X, Z = rel(x, z, t, 0, d / 2 + 0.04)
            opens.append((X, y + h - 0.15, Z, w * 0.26, w * 0.2, t, r_.choice((0, 1, 1))))
        else:  # flat roof behind a parapet, with a small chimney
            for a, b, p, q in ((0, d / 2 - 0.15, w / 2, 0.16), (0, -d / 2 + 0.15, w / 2, 0.16), (w / 2 - 0.15, 0, 0.16, d / 2), (-w / 2 + 0.15, 0, 0.16, d / 2)):
                X, Z = rel(x, z, t, a, b)
                B[tint].append((X, y + h + 0.16, Z, p, 0.4, q, t))
            if r_.random() < 0.6:
                X, Z = rel(x, z, t, r_.uniform(-0.3, 0.3) * w, -d * 0.25)
                B[0].append((X, y + h + 0.6, Z, 0.32, 0.8, 0.32, t))
                B[0].append((X, y + h + 1.5, Z, 0.44, 0.12, 0.44, t))
        for l in range(fl):
            n = max(1, int(w / 2.3))
            for k in range(n):
                a = (k + 0.5) / n * w - w / 2
                door = k == n // 2 and l == 0
                lit = r_.choice((0, 0, 1, 1, 2, 3))
                ww, hh = (1.15, 2.4) if door else (0.85, 1.35)
                X, Z = rel(x, z, t, a, d / 2 + 0.04)
                opens.append((X, y + 3.3 * l + (0.05 if door else 1.0), Z, ww, hh, t, r2.choice((0, 4, 4)) if door else lit))
                if not door and not far:
                    for q in (-1, 1):
                        X, Z = rel(x, z, t, a + q * 0.78, d / 2 + 0.07)
                        doors.append((X, y + 3.3 * l + 1.66, Z, 0.24, 0.66, 0.05, t))
        # Side windows on the wall seen from here.
        sd = -1 if x > 0 else 1
        for l in range(fl):
            for b in ((-0.22, 0.22) if d > 5 else (0,)):
                X, Z = rel(x, z, t, sd * (w / 2 + 0.04), b * d)
                opens.append((X, y + 3.3 * l + 1.0, Z, 0.8, 1.3, t + sd * math.pi / 2, r_.choice((0, 1, 2, 3))))
        # Terrace with a low wall; now and then a lit pool.
        if r_.random() < 0.75:
            q = r_.uniform(3.2, 4.6)
            X, Z = rel(x, z, t, 0, d / 2 + q / 2)
            plain.append((X, y - 3.5, Z, w / 2 + 0.3, 3.5, q / 2, t))
            for a, b, p, k in ((0, q / 2, w / 2 + 0.3, 0.14), (w / 2 + 0.2, 0, 0.14, q / 2), (-w / 2 - 0.2, 0, 0.14, q / 2)):
                XX, ZZ = rel(X, Z, t, a, b)
                B[0].append((XX, y + 0.36, ZZ, p, 0.5, k, t))
            if -z < 62:
                front = q / 2 + 0.04
                for a, ww, hh, k in ((-0.27 * w, 0.8, 1.2, r2.choice((0, 1, 2))), (0.05 * w, 1.1, 2.2, 4), (0.32 * w, 0.8, 1.2, r2.choice((0, 1)))):
                    XX, ZZ = rel(X, Z, t, a, front)
                    opens.append((XX, y - 3.1 + (0 if k == 4 else 0.9), ZZ, ww, hh, t, k))
                    if k != 4:
                        for e in (-1, 1):
                            XX, ZZ = rel(X, Z, t, a + e * 0.74, front + 0.04)
                            doors.append((XX, y - 1.6, ZZ, 0.22, 0.6, 0.05, t))
                XX, ZZ = rel(X, Z, t, 0.18 * w, front + 0.5)
                lamps.append((XX, y - 0.75, ZZ))
                for a in (-0.42, -0.2, 0.24, 0.44):
                    if r2.random() < 0.75:
                        XX, ZZ = rel(X, Z, t, a * w, q / 2)
                        pots.append((XX, y + 0.86, ZZ, 0.62))
                XX, ZZ = rel(X, Z, t, r2.choice((-0.46, 0.46)) * w, front + 0.25)
                flowers.append((XX, y - 3.4, ZZ, 3.6))
            if r_.random() < 0.3:
                XX, ZZ = rel(X, Z, t, w * 0.12, 0.1)
                pools.append((XX, y + 0.05, ZZ, w * 0.3, 0.05, q * 0.3, t))
            XX, ZZ = rel(X, Z, t, r_.uniform(-0.3, 0.3) * w, -q * 0.2)
            lamps.append((XX, y + 2.0, ZZ))
            if not far and r_.random() < 0.5:
                XX, ZZ = rel(x, z, t, r_.choice((-0.42, 0.42)) * w, d / 2 + 0.35)
                flowers.append((XX, y, ZZ, 3.0))
        elif r_.random() < 0.6:
            X, Z = rel(x, z, t, 0, d / 2 + 1.5)
            lamps.append((X, y + 2.2, Z))

    # ---- churches
    bay = []

    def cross(x, y, z, s_, t):
        plain.append((x, y + 0.55 * s_, z, 0.055 * s_, 0.55 * s_, 0.055 * s_, t))
        plain.append((x, y + 0.72 * s_, z, 0.3 * s_, 0.055 * s_, 0.055 * s_, t))

    def church(x, y, z, R, t, belfry=None):
        """y is the roof the drum stands on; R the radius of the dome."""
        k = R / 3
        B[0].append((x, y - 6 * k, z, 4.3 * k, 6 * k, 4.6 * k, t))
        for tt, ww in ((t, 2.6), (t + math.pi / 2, 2.4)):
            VA[0].append((x, y - 0.5 * k, z, ww * k, 1.9 * k, 4.75 * k, tt))
        ring = lambda r, h0, h1: lathe('drum', [(0, h0), (r, h0), (r, h1), (0, h1)], (x, y, z), seg=64, mat=white)
        ring(2.86 * k, -0.4 * k, 2.35 * k)
        ring(3.08 * k, 2.05 * k, 2.28 * k)
        ring(3.18 * k, 2.28 * k, 2.5 * k)
        for i in range(12):
            a = i / 12 * 2 * math.pi + 0.13
            opens.append((x + 2.88 * k * math.sin(a), y + 0.72 * k, z + 2.88 * k * math.cos(a), 0.6 * k, 1.15 * k, a, 0))
        th = np.linspace(math.pi / 2, 0, 26)
        lathe('dome', [(max(0.0, math.cos(math.pi / 2 - q)) * 2.98 * k, 2.5 * k + math.sin(math.pi / 2 - q) * 2.95 * k) for q in th], (x, y, z), seg=128, mat=blue)
        for i in range(16):  # fine ribs
            a = i / 16 * 2 * math.pi
            tube('rib', [(x + math.sin(q) * 3.0 * k * math.sin(a), y + 2.5 * k + math.cos(q) * 2.97 * k, z + math.sin(q) * 3.0 * k * math.cos(a)) for q in np.linspace(math.pi / 2, 0.12, 9)], 0.035 * k, 5, n=3, mat=blue)
        lathe('lantern', [(0, 5.3 * k), (0.42 * k, 5.36 * k), (0.42 * k, 6.1 * k), (0.54 * k, 6.14 * k), (0.54 * k, 6.26 * k), (0.3 * k, 6.55 * k), (0, 6.68 * k)], (x, y, z), seg=24, mat=white)
        cross(x, y + 6.6 * k, z, 1.25 * k, t)
        X, Z = rel(x, z, t, 0, 4.62 * k)
        opens.append((X, y - 5.6 * k, Z, 1.7 * k, 3.4 * k, t, 4))
        for q in (-1, 1):
            X, Z = rel(x, z, t, q * 2.6 * k, 4.62 * k)
            opens.append((X, y - 3.6 * k, Z, 0.8 * k, 1.7 * k, t, 1))
        X, Z = rel(x, z, t, 0, 4.77 * k)
        opens.append((X, y - 0.3 * k, Z, 0.9 * k, 1.1 * k, t, 1))
        for q in (-1, 1):  # light from below on drum and dome
            X, Z = rel(x, z, t, q * 3.9 * k, 4.4 * k)
            point('up', (X, y + 0.5 * k, Z), '#ffb468', 95 * k * k, 0.2)
        X, Z = rel(x, z, t, 0, 7.5 * k)
        point('front', (X, y - 3.4 * k, Z), '#ffae60', 210 * k * k, 0.3)
        if belfry:
            bx_, by, bz, s_ = belfry
            plain.append((bx_, by - 5 * s_, bz, 2.25 * s_, 5 * s_, 0.62 * s_, t))
            for q in (-1, 0, 1):
                X, Z = rel(bx_, bz, t, q * 1.42 * s_, 0)
                arch_bay(bay, X, by, Z, 1.42 * s_, 0.92 * s_, 1.25 * s_, 2.15 * s_, 0.9 * s_, t)
                lathe('bell', [(0.0, 0.62 * s_), (0.13 * s_, 0.6 * s_), (0.2 * s_, 0.42 * s_), (0.24 * s_, 0.14 * s_), (0.33 * s_, 0), (0.29 * s_, 0)], (X, by + 0.78 * s_, Z), seg=20, mat=metal)
                point('bl', (X, by + 0.3 * s_, Z + 0.1), '#ffb060', 9 * s_ * s_, 0.06)
            B[0].append((bx_, by + 2.25 * s_, bz, 2.35 * s_, 0.13 * s_, 0.6 * s_, t))
            arch_bay(bay, bx_, by + 2.36 * s_, bz, 1.6 * s_, 0.95 * s_, 1.15 * s_, 2.05 * s_, 0.85 * s_, t)
            for q in (-1, 1):
                X, Z = rel(bx_, bz, t, q * 1.25 * s_, 0)
                VA[0].append((X, by + 2.34 * s_, Z, 0.46 * s_, 0.7 * s_, 0.42 * s_, t))
            lathe('bell', [(0.0, 0.62 * s_), (0.13 * s_, 0.6 * s_), (0.2 * s_, 0.42 * s_), (0.24 * s_, 0.14 * s_), (0.33 * s_, 0), (0.29 * s_, 0)], (bx_, by + 3.05 * s_, bz), seg=20, mat=metal)
            point('bl', (bx_, by + 2.7 * s_, bz + 0.1), '#ffb060', 9 * s_ * s_, 0.06)
            B[0].append((bx_, by + 4.5 * s_, bz, 0.95 * s_, 0.12 * s_, 0.55 * s_, t))
            VA[0].append((bx_, by + 4.58 * s_, bz, 0.8 * s_, 0.55 * s_, 0.42 * s_, t))
            cross(bx_, by + 5.1 * s_, bz, 1.15 * s_, t)
            X, Z = rel(bx_, bz, t, 0, 3.0 * s_)
            point('bf', (X, by - 0.6 * s_, Z), '#ffb468', 130 * s_ * s_, 0.2)

    def forecourt(x, y, z):
        """The terrace in front of the big church: paving, a low wall, steps down, houses under it, pots and lamps."""
        t = -0.2
        X, Z = rel(x, z, t, 0.6, 6.7)
        plain.append((X, y - 6, Z, 10.4, 6, 2.5, t))
        for a, b, p, k in ((0, 2.4, 10.5, 0.17), (10.3, 0, 0.17, 2.5), (-10.3, 0.9, 0.17, 1.6)):
            XX, ZZ = rel(X, Z, t, a, b)
            B[0].append((XX, y + 0.45, ZZ, p, 0.55, k, t))
        for i in range(12):
            XX, ZZ = rel(X, Z, t, -10.6 - 0.42 * i, -1.2)
            plain.append((XX, y - 0.15 - 0.26 * i - 1.5, ZZ, 0.24, 1.5, 1.1, t))
        for a in (-8.6, -3.4, 3.0, 8.4):
            XX, ZZ = rel(X, Z, t, a, 1.9)
            lathe('pot', [(0, 0), (0.24, 0), (0.36, 0.42), (0.4, 0.5), (0.33, 0.5), (0, 0.46)], (XX, y, ZZ), seg=18, mat=clay)
            flowers.append((XX, y + 0.4, ZZ, 1.5))
        for a in (-6.2, -0.4, 5.8):
            XX, ZZ = rel(X, Z, t, a, 0.3)
            lamps.append((XX, y + 2.3, ZZ))
        # Side wing of the church and the priest's house, then a row of houses under the terrace wall.
        XX, ZZ = rel(x, z, t, 8.4, 1.0)
        house(XX, y, ZZ, 6.4, 7.0, 1, t, 'vault', 0, False)
        XX, ZZ = rel(x, z, t, -6.6, 0.4)
        house(XX, y - 0.6, ZZ, 4.6, 6.0, 1, t, 'flat', 3, False)
        for a, w, dy, kind, tint in ((-9.4, 5.2, 0.5, 'vault', 0), (-3.9, 5.4, 0.0, 'flat', 0), (1.6, 4.8, -0.4, 'vault', 0), (7.0, 5.8, 0.2, 'flat', 1), (12.8, 5.2, -0.2, 'vault', 0)):
            XX, ZZ = rel(X, Z, t, a, 5.2)
            house(XX, y - 5.0 + dy, ZZ, w, 5.0, 1, t + r_.uniform(-0.08, 0.08), kind, tint, False)

    keep = []  # (x, z, radius) where no house may stand
    D = 45.0
    YR = up(0.35, D)
    church(px(0.674, D), YR, -D, 2.95, -0.2, (px(0.583, 41), up(0.345, 41), -41, 0.98))
    keep += [(px(0.67, D), -D, 7.5), (px(0.6, 40), -40, 6.5), (px(0.72, 38), -38, 6.5), (px(0.66, 34), -34, 4)]
    forecourt(px(0.655, D), YR - 6.1, -D)
    for u, v, d, R, t in ((0.468, 0.505, 88, 3.7, -0.35), (0.392, 0.555, 128, 3.6, -0.2), (0.315, 0.60, 74, 3.4, -0.3), (0.53, 0.47, 210, 4.2, -0.3), (0.86, 0.33, 95, 3.6, -0.5), (0.40, 0.505, 262, 4.6, -0.2), (0.47, 0.492, 318, 4.6, -0.2)):
        x = px(u, d)
        church(x, up(v, d), -d, R, t, (x - 5.6 * R / 3, up(v, d) - 0.4, -d + 3.2, 0.9 * R / 3) if d < 140 else None)
        keep.append((x, -d, 6.5 * R / 3))

    # ---- the houses, row above row
    sight = [(0.674, 0.52, D), (0.59, 0.52, 41), (0.468, 0.53, 88), (0.392, 0.58, 128), (0.315, 0.62, 74)]
    d = 34.0
    while d < 372:
        far = d > 150
        x = px(-0.02, d)
        while x < px(1.04, d):
            w = r_.uniform(4.6, 8.4) * (1.1 if far else 1)
            xx, dd = x + r_.uniform(-1, 1), d + r_.uniform(-2.2, 2.2)
            x += w + r_.uniform(-0.4, 1.6)
            e = float(IN(dd, EDGE_D, EDGE_X))
            if xx < e - 14 or r_.random() < 0.06:
                continue
            y = round(float(G(xx, dd, False)) / 1.6) * 1.6 + r_.uniform(-0.3, 0.3)
            fl = r_.choice((1, 1, 1, 2)) if d > 60 else 1
            u = (xx / (HX * dd) + 1) / 2
            row = HOR + (EYE - y - 3.3 * fl - 1.4) / dd / 0.808
            if any(math.hypot(xx - a, -dd - b) < c + w * 0.4 for a, b, c in keep):
                continue
            for a, b, q in sight:  # nothing may stand in front of the churches
                if dd < q and abs(u - a) < 5.4 / q / HX / 2 + w / dd / HX / 4 and row < b:
                    y -= (b - row) * dd * 0.808
                    row, fl = b, 1
            house(xx, y, -dd, w, r_.uniform(5, 7.5), fl, r_.uniform(-0.75, 0.15), 'vault' if r_.random() < 0.42 else 'flat', 0 if r_.random() < 0.78 else r_.randrange(1, 5), far)
        d += 7.2 if d < 150 else 9.5
    # Stairs between the houses.
    for u0, d0, u1, d1 in ((0.50, 44, 0.49, 76), (0.42, 52, 0.45, 100), (0.36, 60, 0.31, 100), (0.86, 48, 0.82, 92), (0.52, 90, 0.56, 150), (0.2, 50, 0.24, 90)):
        for i in range(60):
            k = i / 59
            dd = d0 + (d1 - d0) * k
            x = px(u0 + (u1 - u0) * k, dd) + math.sin(k * 7) * 1.2
            stairs.append((x, float(G(x, dd, False)) + 0.7, -dd, 1.1, 0.35, 0.36, 0.1))
    many_boxes('stairs', stairs, stone)

    for m, b, v in zip(tints, B, VA):
        if b:
            soft_boxes('walls', b, m, 0.28)
        if v:
            vaults('vaults', v, m)
    many_boxes('plain', plain, white)
    many_boxes('shutters', doors, wood_)
    if pools:
        many_boxes('pools', pools, pool)
        for p in pools[::2]:
            point('pl', (p[0], p[1] + 0.7, p[2]), '#38d6e6', 26, 0.4)
    raw_mesh('belfry', np.concatenate([np.array(v) for v, _ in bay]), np.concatenate([f for _, f in bay]), white, False)
    arches(opens, white, panes, 0.16, 0.1)
    # Glazing bars, and the planks of the doors.
    bars = []
    for x, y, z, w, h, t, k in opens:
        if z < -170 or k == 3:
            continue
        for a, hh, p, q in ((0, h / 2, 0.022 * w + 0.008, h / 2), *((0, h * e, w / 2, 0.022 * w + 0.008) for e in (0.3, 0.62))):
            X, Z = rel(x, z, t, a, 0.035)
            bars.append((X, y + hh, Z, p, q, 0.02, t))
    many_boxes('bars', bars, principled('bar', '#123a78', 0.5))

    # ---- the path in front: slabs with white joints, a low wall with pots, and lamps along it
    n1, n2 = 160, 40
    U_, P_ = np.meshgrid(np.linspace(0, 1, n1), np.linspace(17, 37, n2))
    x0 = IN(P_, EDGE_D, EDGE_X) + 6
    XP = x0 + (44 - x0) * U_
    raw_mesh('path', np.stack([XP, G(XP, P_, False) + 0.95, -P_], -1).reshape(-1, 3), grid_faces(n1, n2), paving('slabs'))
    wall = []
    xs = np.linspace(-4, 18, 23)
    for x in xs:
        dd = 24.2 - 0.05 * x
        y = float(G(x, dd, False)) + 0.95
        wall.append((x, y + 0.1, -dd, 0.56, 0.75, 0.24, 0.05))
        if int(x) % 3 == 0:
            pots.append((x, y + 0.85, -dd, 0.8))
        if int(x) % 7 == 0:
            lamps.append((x + 0.6, y + 1.7, -dd - 1.6))
            flowers.append((x + 1.2, y - 0.2, -dd - 0.5, 2.6))
    soft_boxes('wall', wall, white, 0.12)
    for x, y, z, k in pots:
        lathe('pot', [(0, 0), (0.24 * k, 0), (0.36 * k, 0.42 * k), (0.4 * k, 0.5 * k), (0.33 * k, 0.5 * k), (0, 0.46 * k)], (x, y, z), seg=16, mat=clay)
        flowers.append((x, y + 0.4 * k, z, 0.9 * k + 0.3))
    for x, y, z in lamps:
        d = -z
        if d < 240 or r_.random() < 0.6:
            point('lamp', (x, y, z), r_.choice(('#ffb060', '#ffa04c', '#ffc07c')), 46 if d < 100 else 85 if d < 240 else 200, 0.15)
    bulbs = [(x, y + 0.2, z, 0.12, 0.12, 0.12, 0) for x, y, z in lamps]
    many_boxes('bulbs', bulbs, emission('bulb', '#ffd08a', 14))

    # ---- bougainvillea by the doors
    tw, sg_ = [], []
    for x, y, z, h in flowers:
        if -z < 100:
            for q in range(3):
                grow((x + q * 0.2 - 0.2, y, z), (nrg.normal(0, 0.3), 1, nrg.normal(0, 0.2)), h * 0.75, 0.06, 2, sg_, tw, 0.05)
    if tw:
        limbs(sg_, principled('vine', '#4a3826', 0.9), 5)
        pet = painted('petal', 0.7)
        petals(tw, max(3, int(14 * fine)), 0.16, 0.2, pet, ('#b01464', '#f04ca0'), False)
        petals(tw, max(2, int(6 * fine)), 0.17, 0.2, pet, ('#23421f', '#4d7a34'), False)

    # ---- windmills on the point
    thatch = principled('mill', '#6a5238', 0.95)
    for u, d, y0, t in ((0.405, 300, 0, -0.3), (0.355, 352, 0, -0.2)):
        x = px(u, d)
        y = float(G(x, d, False)) + 2
        lathe('mill', [(0, 0), (3.4, 0), (3.0, 8.4), (3.25, 8.5), (3.25, 8.9), (0, 8.9)], (x, y, -d), seg=36, mat=white)
        lathe('hat', [(3.5, 8.8), (0, 12.6)], (x, y, -d), seg=30, mat=thatch)
        c = (x + 4.6 * math.sin(t), y + 9.4, -d + 4.6 * math.cos(t))
        seg = [((x, y + 9.4, -d), c, 0.22, 0.22)]
        tips = []
        for i in range(12):
            a = i / 12 * 2 * math.pi + 0.1
            tips.append((c[0] + 6.2 * math.cos(a) * math.cos(t), c[1] + 6.2 * math.sin(a), c[2] - 6.2 * math.cos(a) * math.sin(t)))
            seg.append((c, tips[-1], 0.11, 0.07))
        for i in range(12):
            seg.append((tips[i], tips[(i + 1) % 12], 0.05, 0.05))
        limbs(seg, thatch, 5)
        point('ml', (x - 2, y + 2, -d + 8), '#ffb060', 900, 0.4)

    # ---- boats on the caldera
    for x, dz, s_ in ((-330, 900, 1.6), (-150, 1250, 1.8), (-620, 1500, 2), (60, 1700, 2.2), (-250, 640, 1.3)):
        bx(26 * s_, 3 * s_, 7 * s_, (x, 1.5 * s_, -dz), white, 1.0)
        bx(15 * s_, 3 * s_, 5 * s_, (x + 2, 4.2 * s_, -dz), white, 0.6)
        bx(14 * s_, 1.0 * s_, 5.4 * s_, (x + 2, 4.3 * s_, -dz), panes[1], 0.1)
        tube('mast', [(x, 5 * s_, -dz), (x, 26 * s_, -dz)], 0.25 * s_, 5, curve=False, mat=white)
        sphere('top', (x, 26 * s_, -dz), 0.8 * s_, 8, 6, mat=panes[1])

    # ---- light: the last glow low over the sea, the wide blue sky
    area('sky', (-60, 260, 90), (0, 90, -120), (240, 200), '#8db4ff', 3.4e5)
    area('west', (-420, 150, -260), (0, 90, -110), (160, 80), '#ffae86', 2.0e5)
    return bloom(render(lambda a: stars(a, 110, 0.26, 0.35)), ((0.003, 0.35), (0.012, 0.3)))


# ---------------------------------------------------------------- Petra

def petra():
    """The Treasury at Petra by night: carved in the rose rock, lit by hundreds of candle lanterns, stars above."""
    fine = max(W / 2048, 0.35)
    EYE, HOR = 4.6, 0.53
    camera((0, EYE, 0), (0, EYE + 100 * (HOR - 0.5) * 0.808, -100), 44, ASPECT)
    sky([(0, '#3a4a86'), (0.1, '#253a78'), (0.3, '#13265c'), (0.7, '#081538')], 0.5)
    r_ = random.Random(3)
    D0 = 112.0  # the front of the columns
    X0 = px(0.667, D0)
    TONES = [arr(c) for c in ('#b0694c', '#dba27a', '#eccba6', '#98606a', '#cd8768')]

    def strata(x, y, z, seed=0, amount=1.0):
        """The rose, orange, cream and violet bands of the sandstone."""
        q = y / 5.2 + 1.5 * fbm(x / 17 + seed, y / 26 + z / 30, 101 + seed, 4) + 0.35 * fbm(x / 3.2, y / 2.2 + z / 4, 103 + seed, 4)
        t = (q * 1.7) % 5
        i = np.floor(t).astype(int) % 5
        f = (t - np.floor(t))[..., None]
        f = f * f * (3 - 2 * f)
        T_ = np.array(TONES)
        c = T_[i] * (1 - f) + T_[(i + 1) % 5] * f
        fineb = fbm(x / 9, y / 0.42 + 3 * fbm(x / 7, y / 7, 107, 3), 105 + seed, 3)[..., None]
        base = arr('#cf9270')
        c = base + (c - base) * amount
        return c * (0.72 + 0.5 * fineb)

    rockm = painted('rock', 0.95)
    noise_bump(rockm, 0.8, 0.9, 0.5, (1, 1, 1.6), 9)

    def cliff(path, top, seed, n=900, m=620, recess=None, tone=1.0, deep=30, foot=0.6):
        """A rock wall over a line on the ground; top(s) is its height, `deep` how far its top runs back. recess(x, y) pushes the wall back (metres)."""
        n, m = int(n * fine), int(m * fine)
        P = catmull([(a, 0, -b) for a, b in path], 40)
        L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P[:, [0, 2]], axis=0).T))])
        s_ = np.linspace(0, L[-1], n)
        x0, z0 = np.interp(s_, L, P[:, 0]), np.interp(s_, L, P[:, 2])
        dx, dz = np.gradient(x0), np.gradient(z0)
        k = np.hypot(dx, dz)
        nx_, nz_ = -dz / k, dx / k  # towards the viewer for lines that run to the right
        S_, T_ = np.meshgrid(s_, np.linspace(0, 1, m))
        tp = top(s_ / L[-1])[None] * (1 + 0.12 * (fbm(s_ / 5 + seed, s_ * 0, 111 + seed, 5)[None] - 0.5))
        y = tp * np.clip(T_ / 0.93, 0, 1)
        back = np.clip((T_ - 0.93) / 0.07, 0, 1) * deep
        big = fbm(S_ / 15 + seed * 3, y / 30, 113 + seed, 4) - 0.5
        crack = fbm(S_ / 5.5 + seed + 0.6 * big, y / 38, 115 + seed, 4, True)
        led = fbm(y / 2.1 + 2 * big, S_ / 40, 117 + seed, 4) - 0.5
        rough = fbm(S_ / 1.9, y / 1.5, 119 + seed, 5) - 0.5
        off = 8 * big - 3.2 * crack + 1.5 * led + 0.9 * rough - y * 0.075 - back
        if recess is not None:
            hole, calm = recess(x0[None] + 0 * y, y)
            off = off * calm + hole
        X, Z = x0[None] + nx_[None] * off, z0[None] + nz_[None] * off
        c = strata(X, y, Z, seed, tone) * (0.62 + 0.6 * np.clip(1.1 - crack, 0, 1))[..., None]
        return paint(raw_mesh('cliff', np.stack([X, y - foot, Z], -1).reshape(-1, 3), grid_faces(n, m), rockm), c)

    HW, HT = 12.9, 40.6  # half width and height of the carved recess

    def recess(x, y):
        a = np.abs(x - X0)
        w = HW + 0.25 * np.sin(y * 0.9) * 0.3
        inx = np.clip((w - a) / 0.35, 0, 1)
        iny = np.clip((HT - 0.05 * a ** 1.5 * 0.3 - y) / 0.5, 0, 1)
        hole = -5.6 * inx * iny
        calm = 1 - 0.86 * np.clip((HW + 9 - a) / 7, 0, 1) * np.clip((HT + 9 - y) / 8, 0, 1)
        return hole, calm

    # The wall with the Treasury, the walls of the canyon left and right, a far wall in the moonlight.
    cliff([(X0 - 19.5, D0 + 55), (X0 - 19.0, D0 + 18), (X0 - 15.8, D0 - 2.2), (X0 - 7, D0 - 3.4), (X0, D0 - 3.4), (X0 + 8, D0 - 3.4), (X0 + 17, D0 - 5), (X0 + 40, D0 - 16)], lambda t: 49 + 9 * np.sin(t * 5.2 - 0.4), 1, 1700, 1000, recess, 0.85, 3)
    cliff([(px(-0.25, 34), 34), (px(0.1, 48), 48), (px(0.26, 66), 66), (px(0.375, 88), 88), (px(0.425, 106), 106), (px(0.432, 128), 130), (px(0.42, 170), 170)], lambda t: 62 - 22 * np.clip(t - 0.35, 0, 1) + 4 * np.sin(t * 17), 2, 1300, 700)
    cliff([(X0 + 26, D0 - 8), (px(0.875, 86), 86), (px(0.94, 60), 60), (px(1.2, 38), 38)], lambda t: 58 + 5 * np.sin(t * 13), 3, 900, 640)
    cliff([(px(0.2, 260), 260), (px(0.45, 250), 250), (px(0.62, 270), 270)], lambda t: 62 + 14 * np.sin(t * 6 + 1), 4, 700, 300, foot=9)

    # ---- the front, cut from the same stone
    carve = principled('carved', '#d08a68', 0.9)
    noise_color(carve, '#cb8a68', '#f0c8a2', 0.55, 7, 0.3, 0.72, (0.35, 0.35, 1.7))
    noise_bump(carve, 3.4, 0.55, 0.12, (1, 1, 1.2), 9)
    back = principled('carvedback', '#b8694c', 0.92)
    noise_color(back, '#94593f', '#c98f6c', 0.5, 7, 0.3, 0.72, (0.35, 0.35, 1.7))
    noise_bump(back, 2.4, 0.6, 0.15, detail=8)
    Z0 = -D0
    parts, behind = [], []

    def block(x0, x1, y0, y1, z0, z1, to=None):
        """Between two x, two heights, and from z0 (back) to z1 (front), measured from the column line."""
        (parts if to is None else to).append((X0 + (x0 + x1) / 2, (y0 + y1) / 2, Z0 + (z0 + z1) / 2, abs(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0))

    def column(x, y0, y1, r, z=0.0, seed=1):
        """Base, shaft that thins a little, worn surface, leafy capital and a plate on top."""
        h = y1 - y0
        cap_ = 2.05 * r * 1.15
        nu, nv = int(72 * max(fine, 0.6)), int(150 * max(fine, 0.6))
        A_, V_ = np.meshgrid(np.linspace(0, 2 * np.pi, nu), np.linspace(0, 1, nv))
        y = V_ * h
        base = r * (1.38 * (y < 0.28 * r) + (y >= 0.28 * r) * (1.02 + 0.3 * np.exp(-((y - 0.5 * r) / (0.16 * r)) ** 2) + 0.2 * np.exp(-((y - 0.95 * r) / (0.12 * r)) ** 2) - 0.12 * np.clip(y / h, 0, 1)))
        c = np.clip((y - (h - cap_)) / cap_, 0, 1)
        on = c > 0
        leaf1 = np.abs(np.cos(A_ * 4)) ** 0.7 * np.exp(-((c - 0.36) / 0.13) ** 2) * 0.3
        leaf2 = np.abs(np.sin(A_ * 4)) ** 0.7 * np.exp(-((c - 0.68) / 0.13) ** 2) * 0.42
        vol = np.abs(np.cos(A_ * 2 + np.pi / 4)) ** 6 * 0 + np.abs(np.sin(A_ * 2)) ** 5 * np.exp(-((c - 0.92) / 0.09) ** 2) * 0.62
        ringm = 0.13 * np.exp(-((c - 0.03) / 0.03) ** 2)
        rr = np.where(on, r * (0.9 + 0.12 * c + leaf1 + leaf2 + vol + ringm), base)
        wear = fbm(np.cos(A_) * 1.6 + seed * 5, np.sin(A_) * 1.6 + y * 0.6, 121 + seed, 5) - 0.5
        rr = rr * (1 + 0.1 * wear * np.where(on, 0.8, 1.0) * (1 + 1.2 * np.exp(-y / 3)))
        raw_mesh('column', np.stack([X0 + x + rr * np.sin(A_), y0 + y, Z0 + z + rr * np.cos(A_)], -1).reshape(-1, 3), grid_faces(nu, nv), carve)
        block(x - 1.42 * r, x + 1.42 * r, y1 - 0.02, y1 + 0.24 * r, z - 1.42 * r, z + 1.42 * r)
        block(x - 1.5 * r, x + 1.5 * r, y0 - 0.45 * r, y0 + 0.05, z - 1.5 * r, z + 1.5 * r)

    def beam(x0, x1, y, z, h, seed=0, dent=0.36):
        """Architrave, frieze with worn ornament, a row of teeth and the cornice."""
        block(x0, x1, y, y + 0.30 * h, z - 1.6, z + 0.55)
        block(x0 - 0.05, x1 + 0.05, y + 0.27 * h, y + 0.33 * h, z - 1.6, z + 0.68)
        block(x0, x1, y + 0.33 * h, y + 0.68 * h, z - 1.6, z + 0.5)
        n = max(1, int((x1 - x0) / 0.62))
        for i in range(n):
            a = x0 + (i + 0.5) / n * (x1 - x0)
            k = 0.12 + 0.12 * ((i * 7 + seed) % 3) / 2
            block(a - 0.2, a + 0.2, y + 0.38 * h, y + (0.55 + k * 0.5) * h, z + 0.45, z + 0.55 + k * 0.5)
        n = int((x1 - x0) / dent)
        for i in range(n):
            a = x0 + (i + 0.5) / n * (x1 - x0)
            block(a - dent * 0.28, a + dent * 0.28, y + 0.69 * h, y + 0.79 * h, z + 0.4, z + 0.86)
        block(x0 - 0.35, x1 + 0.35, y + 0.79 * h, y + 0.9 * h, z - 1.6, z + 1.05)
        block(x0 - 0.5, x1 + 0.5, y + 0.89 * h, y + h, z - 1.6, z + 1.25)

    def relief(x, y, w, h, z, seed, deep=0.75):
        """A worn carving: what time has left of a figure, only lumps and hollows."""
        n, m = int(110 * max(fine, 0.6)), int(150 * max(fine, 0.6))
        U_, V_ = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, m))
        body = np.exp(-(U_ / 0.42) ** 2 * 1.4) * (0.55 + 0.45 * np.sin(V_ * 9 + seed)) + 0.8 * np.exp(-((U_ - 0.12 * math.sin(seed)) / 0.22) ** 2 - ((V_ - 0.86) / 0.09) ** 2)
        side = 0.5 * np.exp(-((np.abs(U_) - 0.62) / 0.16) ** 2 - ((V_ - 0.55 - 0.1 * math.cos(seed)) / 0.22) ** 2)
        lump = fbm(U_ * 2.2 + seed, V_ * 5, 131 + seed, 5)
        e = np.clip((1 - np.abs(U_)) / 0.14, 0, 1) * np.clip(V_ / 0.06, 0, 1) * np.clip((1 - V_) / 0.05, 0, 1)
        q = deep * e * np.clip((body + side) * (0.45 + 1.1 * lump) - 0.18, 0, 1.2)
        raw_mesh('relief', np.stack([X0 + x + U_ * w / 2, y + V_ * h, Z0 + z + q], -1).reshape(-1, 3), grid_faces(n, m), carve)

    def gable(x0, x1, xt, y, h, z, dp=1.6, half=0):
        """Pediment from x0 to x1 with its top at xt: a sunk field with a moulded edge that carries teeth."""
        def slope(a, b, ya, yb):
            n = int(math.hypot(b - a, yb - ya) / 0.45)
            for i in range(n):
                k = (i + 0.5) / n
                xx_, yy_ = a + (b - a) * k, ya + (yb - ya) * k
                rail.append((X0 + xx_, yy_ + 0.1, Z0 + z + 0.05, abs(b - a) / n / 2 * 1.04, 0.2, dp / 2 + 0.55, math.atan2(yb - ya, b - a)))
                rail.append((X0 + xx_, yy_ + 0.38, Z0 + z + 0.1, abs(b - a) / n / 2 * 1.04, 0.14, dp / 2 + 0.8, math.atan2(yb - ya, b - a)))
                if i % 2:
                    rail.append((X0 + xx_, yy_ - 0.17, Z0 + z + 0.05, 0.12, 0.09, dp / 2 + 0.4, math.atan2(yb - ya, b - a)))
        rail = []
        if xt > x0 + 0.1:
            slope(x0, xt, y, y + h)
        if x1 > xt + 0.1:
            slope(xt, x1, y + h, y)
        v = []
        for a, b, zz, hh in ((0, 0, 0, 0),):
            v = [(X0 + x0, y, Z0 + z + dp / 2), (X0 + x1, y, Z0 + z + dp / 2), (X0 + xt, y + h, Z0 + z + dp / 2), (X0 + x0, y, Z0 + z - dp / 2), (X0 + x1, y, Z0 + z - dp / 2), (X0 + xt, y + h, Z0 + z - dp / 2)]
        raw_mesh('field', np.array(v), np.array([(0, 1, 2), (4, 3, 5), (1, 4, 5), (1, 5, 2), (3, 0, 2), (3, 2, 5)]), carve, False)
        # Boxes that lean with the slope.
        ks = np.array([(p, q, r) for p in (-1, 1) for q in (-1, 1) for r in (-1, 1)], float)
        F_ = np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
        vs = []
        for cx, cy, cz, w, hh, d, t in rail:
            p = ks * np.array([w / max(math.cos(t), 0.3), hh, d])
            vs.append(np.stack([cx + p[:, 0] * math.cos(t), cy + p[:, 1] + p[:, 0] * math.sin(t), cz + p[:, 2]], -1))
        raw_mesh('rail', np.concatenate(vs), (F_[None] + 8 * np.arange(len(vs))[:, None, None]).reshape(-1, 4), carve, False)

    # Lower floor: steps, six columns, the hall behind the middle four.
    block(-12.6, 12.6, -0.6, 0.35, -5.4, 1.9)
    block(-7.9, 7.9, 0.3, 0.75, -5.4, 1.5)
    block(-3.0, 3.0, -0.6, 0.12, 1.5, 3.0)
    CX = (-10.75, -6.75, -2.55, 2.55, 6.75, 10.75)
    for i, x in enumerate(CX):
        column(x, 1.15, 13.1, 0.74, 0.0, i)
    for q in (-1, 1):  # the closed bays with the worn riders
        block(q * 6.75, q * 12.5, 0.3, 13.4, -5.4, -0.55)
        block(q * 7.7, q * 9.8, 1.4, 2.6, -0.6, 0.15)
        relief(q * 8.75, 2.6, 2.7, 7.4, -0.6, 5 + q, 1.15)
        block(q * 7.5, q * 10.0, 10.5, 10.9, -0.6, 0.1)
    block(-7, 7, 0.3, 13.4, -9.2, -5.0, behind)
    block(-7, 7, 12.9, 13.5, -5.4, 0.4)
    # Doorway: frame and dark hall with a light in it.
    glowd = emission('hall', '#ff7a2a', 0.55)
    many_boxes('hall', [(X0, 4.9, Z0 - 4.96, 1.75, 4.1, 0.03, 0)], glowd)
    for x0, x1, y0, y1 in ((-2.5, -1.75, 0.7, 9.0), (1.75, 2.5, 0.7, 9.0), (-2.5, 2.5, 9.0, 9.8), (-2.9, 2.9, 9.8, 10.25)):
        block(x0, x1, y0, y1, -5.1, -4.45)
    for q in (-1, 1):
        many_boxes('side', [(X0 + q * 5.2, 3.6, Z0 - 4.96, 0.8, 2.6, 0.03, 0)], principled('dark', '#1c0c08', 0.9))
        for a, b, c, d in ((4.05, 4.4, 0.9, 6.3), (6.0, 6.35, 0.9, 6.3), (4.0, 6.4, 6.2, 6.8)):
            block(q * a, q * b, c, d, -5.1, -4.55)
        lathe('round', [(0.95, 0), (1.15, 0.22), (1.35, 0)], (X0 + q * 5.2, 8.6, Z0 - 4.98), (0, 0, 1), 30, mat=carve)
    beam(-12.2, 12.2, 13.4, 0.0, 2.35, 1)
    beam(-7.9, 7.9, 13.4, 0.55, 2.35, 4)
    gable(-8.2, 8.2, 0, 15.75, 2.7, 0.2, 2.2)
    relief(0, 15.85, 4.4, 2.0, 1.3, 9, 0.55)
    # Low storey between the two floors.
    block(-12.4, 12.4, 15.7, 18.7, -5.4, -0.9)
    block(-12.6, 12.6, 18.3, 18.75, -5.4, -0.55)
    for q in (-1, 1):
        relief(q * 10.6, 15.8, 2.0, 2.5, -0.95, 12 + q, 0.6)
        block(q * 11.6, q * 12.4, 15.7, 18.3, -1, -0.4)
        lathe('acro', [(0, 0), (0.5, 0), (0.42, 0.5), (0.62, 1.0), (0.35, 1.5), (0, 1.7)], (X0 + q * 8.3, 16.0, Z0 + 0.7), seg=20, mat=carve)
    lathe('acro', [(0, 0), (0.55, 0), (0.4, 0.5), (0.7, 1.05), (0.4, 1.7), (0, 1.95)], (X0, 18.6, Z0 + 0.7), seg=20, mat=carve)

    # Upper floor: the round temple between two halves of a broken gable.
    Y1 = 18.75
    R = 3.05
    lathe('foot', [(0, 0), (R + 0.65, 0), (R + 0.65, 0.5), (R + 0.4, 0.62), (R + 0.4, 0.95), (0, 0.95)], (X0, Y1, Z0 - 2.4), seg=90, mat=carve)
    lathe('core', [(0, 0.9), (R - 0.85, 0.9), (R - 0.85, 9.6), (0, 9.6)], (X0, Y1, Z0 - 2.4), seg=60, mat=back)
    for a in (-100, -62, -22, 22, 62, 100):
        t = math.radians(a)
        column(R * 0.95 * math.sin(t), Y1 + 1.15, Y1 + 8.55, 0.44, -2.4 + R * 0.95 * math.cos(t), 20 + a)
    relief(0, Y1 + 1.2, 2.3, 6.4, -2.4 + R - 0.95, 3, 0.7)
    lathe('ring', [(0, 8.6), (R + 0.32, 8.6), (R + 0.32, 9.1), (R + 0.42, 9.15), (R + 0.38, 9.8), (R + 0.62, 9.85), (R + 0.62, 10.0), (R + 0.95, 10.1), (R + 0.95, 10.35), (R + 0.8, 10.42), (0, 10.42)], (X0, Y1, Z0 - 2.4), seg=100, mat=carve)
    for i in range(46):
        t = i / 46 * 2 * math.pi
        parts.append((X0 + (R + 0.62) * math.sin(t), Y1 + 9.93, Z0 - 2.4 + (R + 0.62) * math.cos(t), 0.11, 0.1, 0.16, t))
    lathe('roof', [(R + 0.7, 10.4), (R * 0.98, 10.95), (R * 0.74, 11.75), (R * 0.5, 12.7), (R * 0.33, 13.7), (R * 0.24, 14.5), (0, 14.5)], (X0, Y1, Z0 - 2.4), seg=90, mat=carve)
    column(0, Y1 + 14.2, Y1 + 15.7, 0.62, -2.4, 40)
    lathe('urn', [(0, 0), (0.75, 0), (0.75, 0.22), (0.36, 0.4), (0.32, 0.62), (0.8, 0.95), (1.18, 1.5), (1.25, 2.0), (1.02, 2.5), (0.55, 2.8), (0.5, 3.0), (0.72, 3.1), (0.66, 3.3), (0.3, 3.55), (0.16, 3.9), (0, 4.0)], (X0, Y1 + 15.85, Z0 - 2.4), seg=60, mat=carve)
    for q in (-1, 1):
        a, b = (5.35, 12.3)
        lo, hi = (q * a, q * b) if q > 0 else (q * b, q * a)
        block(lo, hi, Y1, Y1 + 1.1, -5.4, 0.15)
        block(lo + 0.3, hi - 0.3, Y1 + 1, Y1 + 8.8, -5.4, -1.25)
        for i, x in enumerate((6.1, 11.45)):
            column(q * x, Y1 + 1.35, Y1 + 8.45, 0.52, -0.55, 50 + i + q)
        block(q * 7.3, q * 10.3, Y1 + 1.1, Y1 + 1.9, -1.3, -0.6)
        relief(q * 8.8, Y1 + 1.9, 2.6, 5.6, -1.3, 30 + q, 0.95)
        beam(lo, hi, Y1 + 8.6, -0.5, 1.9, 2 + q, 0.3)
        # Half a gable: high towards the middle, cut off there.
        if q > 0:
            gable(lo - 0.3, hi + 0.4, lo - 0.3, Y1 + 10.55, 3.1, -0.6, 2.4)
        else:
            gable(lo - 0.4, hi + 0.3, hi + 0.3, Y1 + 10.55, 3.1, -0.6, 2.4)
        # Stump of the obelisk that climbs into the rock.
        block(q * 6.0, q * 7.7, Y1 + 13.0, Y1 + 21.4, -5.4, -1.6)
        block(q * 5.8, q * 7.9, Y1 + 15.6, Y1 + 16.1, -5.4, -1.3)
        block(q * 10.2, q * 11.7, Y1 + 11.5, Y1 + 21.4, -5.4, -2.6)
    many_boxes('parts', parts, carve)
    many_boxes('behind', behind, back)
    # The two ladders of small holes beside it.
    holes = []
    for q in (-1, 1):
        for i in range(13):
            for k in (0, 1):
                holes.append((X0 + q * (14.3 + 0.95 * k) + 0.1 * math.sin(i * 3 + k), 6 + 2.6 * i + 1.3 * k, Z0 + 3.4, 0.17, 0.2, 0.7, 0))
    many_boxes('holes', holes, principled('hole', '#4a2a20', 1.0))

    # ---- the square: sand, stones, and the lanterns
    sand = painted('sand', 0.95)
    noise_bump(sand, 2.6, 0.7, 0.12, detail=9)
    nx, nz = int(900 * fine), int(700 * fine)
    X_, D_ = np.meshgrid(np.linspace(-1, 1, nx), 6 + 175 * np.linspace(0, 1, nz) ** 1.6)
    X_ = X_ * (14 + D_ * 0.66)
    lift = lambda x, d: 0.22 * fbm(x / 6, d / 6, 141, 4) + 0.1 * fbm(x / 0.9, d / 0.9, 143, 4) - 0.35
    c = arr('#b98a68') * (0.6 + 0.7 * fbm(X_ / 2.4, D_ / 2.4, 145, 5)[..., None])
    paint(raw_mesh('sand', np.stack([X_, lift(X_, D_), -D_], -1).reshape(-1, 3), grid_faces(nx, nz), sand), c)
    for i in range(150):
        d = 14 + 90 * r_.random()
        x = px(r_.random(), d)
        s_ = 0.12 + 0.5 * r_.random() ** 3
        o = crown(x, float(lift(x, d)) + s_ * 0.15, -d, s_, rockm, i)
        paint(o, np.tile(arr('#a86a4c'), (len(o.data.vertices), 1)))

    bag = glowing('bag', 0.8)
    spots = []
    way = lambda d: X0 * (d / D0) ** 1.25 + 2.2 * math.sin(d / 17)  # the free path to the door
    d = 15.0
    while d < 107:
        for q in (-1, 1):
            spots.append((way(d) + q * 2.0, d))
        d += 2.3
    tried = 0
    while len(spots) < 620 and tried < 30000:
        tried += 1
        b = 15 + 90 * r_.random() ** 0.62
        a = px(r_.uniform(0.03, 0.97), b)
        edge = min(a - px(0.12 + 0.0029 * b, b), px(0.9 - 0.0006 * b, b) - a)
        if abs(a - way(b)) < 3.0 or edge < 0 or (b > 100 and abs(a - X0) < 5):
            continue
        if min(math.hypot(a - p, (b - q) * 0.8) for p, q in spots) > 1.55 + 0.004 * b:
            spots.append((a, b))
    V_, F_, G_, C_ = [], [], [], []
    m = 12
    for i, (x, d) in enumerate(spots):
        y = float(lift(np.array(x), np.array(d)))
        t = r_.uniform(0, 6.28)
        w, h = r_.uniform(0.13, 0.165), r_.uniform(0.32, 0.4)
        a = np.arange(m) / m * 2 * np.pi
        sq = 1 / np.maximum(np.abs(np.cos(a)), np.abs(np.sin(a))) ** 0.75
        rows = []
        for k in range(8):
            v = k / 7
            rr = w * sq * (1 + 0.12 * v + 0.03 * math.sin(k * 2.1 + i))
            rows.append(np.stack([x + rr * np.cos(a + t), np.full(m, y + h * v), -d + rr * np.sin(a + t)], -1))
            g = 0.35 + 3.4 * math.exp(-((v - 0.24) / 0.34) ** 2)
            G_.append(np.tile(np.array([1.0, 0.52 + 0.14 * math.exp(-((v - 0.24) / 0.25) ** 2), 0.13]) * g, (m, 1)))
        b = i * m * 8
        V_.append(np.concatenate(rows))
        j = np.arange(m)
        for k in range(7):
            F_.append(np.stack([j, (j + 1) % m, (j + 1) % m + m, j + m], -1) + b + k * m)
    ob = raw_mesh('bags', np.concatenate(V_), np.concatenate(F_), bag)
    paint(ob, np.tile(arr('#e0b890'), (len(ob.data.vertices), 1)))
    paint_glow(ob, np.concatenate(G_))
    many_boxes('flames', [(x, float(lift(np.array(x), np.array(d))) + 0.47, -d, 0.035, 0.05, 0.035, 0) for x, d in spots], emission('flame', '#ffd890', 24))
    for i, (x, d) in enumerate(spots):
        if d < 45 or i % 3 == 0:
            point('candle', (x, 0.72, -d), '#ffa458', 6 if d < 45 else 20, 0.12)
    print('lanterns', len(spots))

    # ---- light: the candles on the rock, soft; the moon high on the left, cool
    area('floor', (X0 - 2, 1.2, Z0 + 13), (X0 + 1, 24, Z0 - 2), (26, 3), '#ffb877', 7200)
    area('floor2', (X0 - 14, 2.0, Z0 + 30), (X0, 24, Z0), (16, 6), '#ffb27a', 5200)
    area('ledge', (X0, 19.3, Z0 + 2.2), (X0, 32, Z0 - 2), (20, 0.6), '#ffc48a', 420)
    area('hallin', (X0, 0.9, Z0 - 1.6), (X0, 9, Z0 - 5), (10, 1.2), '#ff9a50', 210)
    area('left', (px(0.44, 74), 1.5, -70), (px(0.36, 92), 34, -92), (22, 14), '#ffa468', 3000)
    area('right', (px(0.78, 70), 1.5, -62), (px(0.93, 80), 34, -80), (22, 14), '#ffa468', 2600)
    area('moon', (-150, 190, 40), (X0, 25, Z0), (30, 30), '#a9bcff', 7.5e5)
    area('far', (-40, 160, -160), (px(0.47, 250), 30, -250), (40, 40), '#8fa8ff', 1.6e5)
    return bloom(render(lambda a: stars(a, 900, 0.5, 0.75, size=1.05), lambda a, first: stars(a, int(600 * W / 2048), 1.0, 0.75, size=1.05)), ((0.003, 0.4), (0.011, 0.35)))


a = {'cappadocia': cappadocia, 'santorini': santorini, 'petra': petra}[NAME]()
if os.environ.get('TOP'):
    join_top(tone(a), os.environ['TOP'])
else:
    save_rgb(out, tone(a))
print('view', NAME, (W, H))
