"""The other views from the window (the Hanoi lake is city.py), all modelled and rendered here, all at night or dusk so
they fit the baked light of the room.

    python views.py <workDir> <name> <out.png> [width] [samples]

names: rain halong sapa hoian fuji beach aurora neon
The window shows the picture's middle: the left pane spans about 0.2 to 0.49 of its width, the right pane 0.51 to 0.8.
"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector

from viewlib import *  # noqa: F403


# ---------------------------------------------------------------- the views

def rain():
    """An old-quarter street in the rain: narrow houses, wet asphalt, lamps and lanterns."""
    camera((0.6, 5.2, 13), (0.35, 3.9, -30), 42, ASPECT)
    sky([(0, '#33415f'), (0.12, '#1c2945'), (0.5, '#0a1226')], 0.6)
    haze = lambda m: fog(m, '#2b3448', 25, 120, 0.9, 0.55)
    road = principled('road', '#0b0d12', 0.16, Specular_IOR_Level=0.7)
    noise_bump(road, 1.3, 0.25, 0.05, (1, 0.35, 1), 6)
    quad('road', [(-60, 0, 14), (60, 0, 14), (60, 0, -170), (-60, 0, -170)], mat=haze(road))
    pave = haze(principled('pave', '#2a2622', 0.3))
    for sx in (-1, 1):
        bx(3, 0.18, 180, (sx * 5.6, 0.09, -76), pave)
    walls = [haze(principled('w', c, 0.75)) for c in ('#c59a4a', '#b98a57', '#8f9f8a', '#a8a08c', '#c4a878', '#7f8f98')]
    wood_ = haze(principled('wood', '#3a2114', 0.6))
    roof = haze(principled('roof', '#5a2c1c', 0.75))
    trim = haze(principled('trim', '#d8cdb4', 0.8))
    glow = [haze(emission('g', c, p)) for c, p in (('#ff9a3c', 1.05), ('#ffb055', 0.85), ('#ff8a30', 0.95), ('#6f94b8', 0.3))]
    dark = haze(principled('dk', '#10141c', 0.15))
    awn = [haze(principled('a', c, 0.7)) for c in ('#7e2420', '#1f4a44', '#8a5a22', '#24375c')]
    red = silk('red', '#ff2008', 1.15)
    yel = silk('yel', '#ff8c14', 1.3)
    cap = principled('cap', '#2a1a0c', 0.5)
    for sx in (-1, 1):
        z = 9.0
        i = 0
        while z > -120:
            d = rnd.uniform(3.6, 5.2)
            floors = rnd.choice([2, 3, 3, 4])
            h = 3.4 + (floors - 1) * 3.0
            m = rnd.choice(walls)
            x = sx * 7.1 + sx * rnd.uniform(-0.15, 0.25)
            fx = x - sx * 3.0  # the street face
            zc = z - d / 2
            bx(6, h, d - 0.06, (x + 0, h / 2, zc), m)
            # Ground floor: an open shop front with light, under an awning.
            lit = rnd.random() < 0.72
            g = rnd.choice(glow[:3]) if lit else dark
            bx(0.1, 2.5, d * 0.78, (fx - sx * 0.02, 1.4, zc), g)
            for k in range(4):
                bx(0.12, 2.5, 0.09, (fx - sx * 0.05, 1.4, zc + (k / 3 - 0.5) * d * 0.78), wood_)
            bx(0.16, 0.24, d * 0.9, (fx - sx * 0.06, 2.8, zc), trim)
            a = place(box('aw', 1.5, 0.06, d * 0.88, 0.02, mat=rnd.choice(awn)), (0, 0, 0), rz=sx * 0.3)
            place(a, (fx - sx * 0.7, 2.95, zc))
            if lit:
                point('sl', (fx - sx * 1.0, 1.9, zc), '#ffa050', 90, 0.3)
            for f in range(1, floors):
                y = 3.4 + (f - 1) * 3.0
                on = rnd.random() < 0.45
                bx(0.08, 1.75, d * 0.44, (fx - sx * 0.01, y + 1.35, zc), rnd.choice(glow) if on else dark)
                for q in (-1, 1):
                    bx(0.07, 1.8, d * 0.15, (fx - sx * 0.09, y + 1.35, zc + q * d * 0.3), wood_ if i % 2 else awn[1])
                bx(0.2, 0.12, d * 0.96, (fx - sx * 0.05, y + 0.02, zc), trim)
                if rnd.random() < 0.7:
                    bx(0.75, 0.1, d * 0.8, (fx - sx * 0.36, y + 0.3, zc), trim)
                    for k in range(9):
                        bx(0.035, 0.8, 0.035, (fx - sx * 0.7, y + 0.72, zc + (k / 8 - 0.5) * d * 0.78), wood_, 0.004)
                    bx(0.05, 0.05, d * 0.8, (fx - sx * 0.7, y + 1.13, zc), wood_, 0.004)
            if rnd.random() < 0.6:
                r_ = place(box('roof', 7.4, 0.16, d + 0.1, 0.03, mat=roof), (0, 0, 0), rz=-sx * 0.3)
                place(r_, (x - sx * 0.2, h + 0.9, zc))
            else:
                bx(6.3, 0.5, d, (x, h + 0.25, zc), trim)
            if rnd.random() < 0.85:
                n = rnd.choice([1, 2, 3])
                for k in range(n):
                    lantern(fx - sx * (0.95 + 0.1 * k), 3.9 - 0.1 * (k % 2), zc + (k - (n - 1) / 2) * 1.0, 0.3, rnd.choice([red, red, yel]), cap)
            z -= d
            i += 1
    # Street lamps, crowns of trees over the pavement, power lines, lantern strings across the street.
    pole = haze(principled('pole', '#181a1e', 0.5, 0.6))
    for z, sx in ((-4, 1), (-17, -1), (-31, 1), (-46, -1), (-64, 1), (-84, -1)):
        tube('pole', [(sx * 4.4, 0, z), (sx * 4.4, 5.8, z), (sx * 4.1, 6.5, z), (sx * 3.1, 6.6, z)], 0.07, 8, mat=pole)
        sphere('bulb', (sx * 3.0, 6.45, z), (0.24, 0.14, 0.24), 14, 8, mat=emission('lb', '#ffc27a', 26))
        point('pl', (sx * 3.0, 6.1, z), '#ffb463', 420, 0.25)
    for k in range(5):
        z = -6 - k * 13
        n = 9
        for i in range(n):
            t = i / (n - 1)
            lantern(-4 + 8 * t, 6.9 - 1.0 * math.sin(math.pi * t), z, 0.27, [red, yel, silk('or', '#ff4a0c', 1.2)][(i + k) % 3], cap)
        tube('string', [(-4 + 8 * t / 8, 7.25 - 1.0 * math.sin(math.pi * t / 8), z) for t in range(9)], 0.015, 5, mat=pole)
    for k in range(7):
        y = 7.8 + rnd.random() * 1.4
        x = 3.7 + rnd.random() * 0.8
        tube('wire', [(x, y, 12), (x, y - 0.5, -8), (x, y, -28), (x, y - 0.5, -48), (x, y, -70)], 0.018, 5, mat=pole)
    leafm = haze(principled('tree', '#1c3a22', 0.8))
    noise_bump(leafm, 3, 1, 0.3)
    noise_color(leafm, '#0f2614', '#2f5a2c', 1.6)
    for x, y, z, r in ((-5.4, 7.6, -11, 2.3), (-4.4, 8.6, -13, 1.8), (5.3, 8.2, -24, 2.5), (-5.2, 8.4, -40, 2.4), (5.0, 8.0, -55, 2.6)):
        crown(x, y, z, r * 1.05, leafm, int(z) % 50)
        tube('trunk', [(x, 0, z), (x + 0.1, 4, z), (x, y, z)], 0.17, 8, mat=pole)
    area('sky', (0, 26, 0), (0, 0, -25), (18, 50), '#7f9ccf', 2600)
    a = render()
    # Rain: thin slanted streaks, brighter in front of the lamps.
    from PIL import Image, ImageDraw, ImageFilter
    lum = np.asarray(Image.fromarray((np.clip(a.mean(-1), 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(W / 45)), np.float32) / 255
    k = W / 2048
    for layer, (n, ln, wd, p) in enumerate(((1500, 34, 1, 0.16), (520, 80, 2, 0.13))):
        im = Image.new('L', (W, H))
        dr = ImageDraw.Draw(im)
        for _ in range(n):
            x, y, q = nrg.random() * W, nrg.random() * H, nrg.uniform(0.6, 1.3) * ln * k
            dr.line((x, y, x - q * 0.12, y + q), fill=int(nrg.uniform(90, 255)), width=max(1, round(wd * k)))
        r_ = np.asarray(im.filter(ImageFilter.GaussianBlur(0.7 * k)), np.float32) / 255
        a = a + (r_ * p * (0.35 + 2.2 * lum))[..., None] * np.array([0.85, 0.93, 1.0])
    return a


def halong():
    """Limestone islands in a calm bay, two junks with lamps."""
    camera((0, 20, 0), (0, 12.5, -100), 44, ASPECT)
    sky([(0, '#5d6f9c'), (0.05, '#3d5488'), (0.16, '#1d3566'), (0.45, '#0a1836')], 0.8)
    haze = '#3a5080'
    quad('sea', [(-900, 0, 20), (900, 0, 20), (900, 0, -1500), (-900, 0, -1500)], mat=fog(water('#06121e', 0.07, 0.4, 0.3, (0.3, 1.4, 1)), haze, 350, 1500, 0.8, 0.5))
    rock = principled('rock', '#6b6f68', 0.9)
    by_slope(rock, '#2c5a30', '#777a72', 0.02, 0.3, 0.95, 0.16)
    noise_bump(rock, 0.35, 1.0, 1.6, (1, 1, 0.45), 8)
    fog(rock, haze, 180, 1050, 0.93, 0.55)

    def karst(x, z, r, h, seed):
        nu, nv = 120, 70
        t = np.linspace(0, 2 * np.pi, nu)
        v = np.linspace(0, 1, nv)
        T_, V_ = np.meshgrid(t, v)
        cx, cy = np.cos(T_), np.sin(T_)
        dome = np.where(V_ < 0.62, 1.0 - 0.16 * V_, 0.9 * np.sqrt(np.clip(1 - ((V_ - 0.62) / 0.38) ** 2, 0, 1)))
        peak = np.where(V_ < 0.5, 1.0 - 0.3 * V_, 0.85 * np.clip(1 - ((V_ - 0.5) / 0.5) ** 1.7, 0, 1) ** 0.72)
        mix = 0.35 + 0.6 * ((seed * 0.618) % 1)
        prof = dome * mix + peak * (1 - mix)
        n = fbm(cx * 1.6 + seed * 3.1, cy * 1.6 + V_ * 1.1, seed, 5) - 0.5
        n2 = fbm(cx * 6 + seed, cy * 6 + V_ * 2.2, seed + 9, 4, True) - 0.5
        rr = r * prof * (1 + 1.0 * n + 0.2 * n2)
        # Undercut at the waterline.
        rr *= 1 - 0.09 * np.exp(-((V_ * h - 1.2) / 1.0) ** 2)
        y = V_ * h * (1 + 1.0 * (fbm(cx * 1.5 * prof + seed, cy * 1.5 * prof, seed + 4, 5) - 0.5) * V_)
        raw_mesh('karst', np.stack([x + cx * rr, y - 0.5, z + cy * rr * 0.8], -1).reshape(-1, 3), grid_faces(nu, nv), rock)

    k = 0
    for x, z, r, h in ((-62, -265, 26, 62), (-92, -290, 24, 44), (-34, -300, 17, 40), (52, -330, 22, 60), (78, -315, 26, 78), (110, -340, 24, 52), (-150, -330, 34, 82), (165, -380, 38, 88)):
        karst(x, z, r, h, k)
        k += 1
    for i in range(16):
        x = -330 + 660 * i / 15 + rnd.uniform(-16, 16)
        karst(x, -560 - rnd.random() * 160, rnd.uniform(20, 38), rnd.uniform(34, 92), k)
        k += 1
    for i in range(20):
        karst(-640 + 1280 * i / 19 + rnd.uniform(-20, 20), -980 - rnd.random() * 120, rnd.uniform(34, 60), rnd.uniform(50, 120), k)
        k += 1
    hull = principled('hull', '#4a2814', 0.55)
    sail = principled('sail', '#a4432a', 0.8, Emission_Strength=0.1)
    sail.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = lin('#c0522c')
    cabin = principled('cabin', '#7a4a26', 0.6)
    lit = emission('lit', '#ffb45c', 7)

    def junk(x, z, sc, ry):
        ps = []
        n = 24
        vs = []
        for i in range(n + 1):
            t = i / n * 2 - 1
            w = 1.55 * (1 - abs(t) ** 3.2) + 0.12
            sheer = 1.5 + 0.9 * abs(t) ** 2.4
            for px, py in ((-w, sheer), (-w * 0.72, 0.1), (0, -0.35), (w * 0.72, 0.1), (w, sheer)):
                vs.append((t * 7.4, py, px))
        fs = [[i * 5 + j, i * 5 + j + 1, (i + 1) * 5 + j + 1, (i + 1) * 5 + j] for i in range(n) for j in range(4)]
        fs += [[i * 5 + 4, i * 5, (i + 1) * 5, (i + 1) * 5 + 4] for i in range(n)]
        ps.append(mesh_obj('hull', vs, fs, hull, smooth=False))
        for y, w, d in ((2.35, 8.4, 2.3), (3.95, 6.0, 2.0)):
            ps.append(place(box('cab', w, 1.35, d, 0.05, mat=cabin), (-0.4, y, 0)))
            for q in range(int(w / 1.05)):
                ps.append(place(box('win', 0.6, 0.62, d + 0.08, 0.02, mat=lit), (-0.4 - w / 2 + 0.75 + q * 1.05, y + 0.05, 0)))
            ps.append(place(box('deck', w + 1.1, 0.14, d + 0.7, 0.03, mat=hull), (-0.4, y + 0.75, 0)))
        for mx, mh in ((-3.9, 10.5), (0.4, 13.0), (4.6, 9.5)):
            ps.append(tube('mast', [(mx, 1.5, 0), (mx, mh + 0.7, 0)], 0.09, 8, curve=False, mat=hull))
            w = mh * 0.33
            g = 7
            v2 = []
            for i in range(g):
                t = i / (g - 1)
                y = 4.6 + (mh - 4.6) * t
                spread = w * (0.62 + 0.5 * math.sin(t * 2.5 + 0.35)) * (1 - 0.42 * t)
                for j in range(7):
                    u = j / 6
                    v2.append((mx - spread * 0.42 + spread * 1.25 * u, y + 0.7 * u * t, 0.35 * math.sin(u * 3.1)))
            f2 = [[i * 7 + j, i * 7 + j + 1, (i + 1) * 7 + j + 1, (i + 1) * 7 + j] for i in range(g - 1) for j in range(6)]
            ps.append(mesh_obj('sail', v2, f2, sail, fix=False))
            for i in range(g):
                a, b = v2[i * 7], v2[i * 7 + 6]
                ps.append(tube('batten', [(a[0], a[1], 0.02), (b[0], b[1], 0.02)], 0.05, 5, curve=False, mat=hull))
        for q in range(9):
            ps.append(sphere('bulb', (-6.6 + q * 1.65, 5.35 - 0.35 * math.sin(q * 1.57) ** 2, 1.4), 0.13, 8, 6, mat=lit))
        for p in ps:
            p.data.transform(Matrix.Scale(sc, 4))
            place(p, (x, 0, z), ry)
        c, si = math.cos(ry), math.sin(ry)
        for q in (-4, 0, 4):
            point('jl', (x + q * sc * c, 3.4 * sc, z - q * sc * si + 3.4 * sc), '#ffb260', 420 * sc * sc, 0.5)

    junk(-13, -122, 1.25, 0.35)
    junk(37, -205, 1.15, -0.45)
    area('moon', (240, 300, -80), (0, 20, -380), (60, 60), '#b9ccff', 1.5e6)
    area('front', (-260, 160, 120), (0, 30, -340), (90, 90), '#8fa8dc', 9e5)
    a = render()
    return moon(stars(a, 70, 0.3, 0.4, (0.645, 0.2, 0.05)), 0.645, 0.2, 0.024)


def sapa():
    """Flooded rice terraces at dusk, mist in the valley, a few lit houses."""
    camera((0, 62, 40), (0, 38, -100), 44, ASPECT)
    sky([(0, '#f0a070'), (0.07, '#d08494'), (0.17, '#8a74b0'), (0.36, '#4660a0'), (0.75, '#2c4484')], 0.8)

    def hills(x, z):
        base = 6 + 44 * fbm(x / 120 + 3, z / 105, 21, 3) + 0.05 * np.maximum(-z - 60, 0) + 0.0011 * (x - 5) ** 2 * np.clip((-z - 20) / 160, 0, 1)
        return base + 5 * fbm(x / 34, z / 34, 5, 3)

    step = 2.3

    def terraces(x, z):
        h = hills(x, z) / step
        f = h - np.floor(h)
        e = np.clip((f - 0.84) / 0.16, 0, 1)
        lip = 0.16 * np.exp(-((f - 0.8) / 0.045) ** 2)
        return (np.floor(h) + e * e * (3 - 2 * e) + lip) * step

    m = principled('paddy', '#2f5a2c', 0.8)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    by_slope(m, '#1a1c1c', '#3d5f2c', 0.95, 0.995)
    # Flat parts are water.
    g = nt.nodes.new('ShaderNodeNewGeometry')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.97, 0.998
    mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 0.85, 0.05
    nt.links.new(g.outputs['Normal'], sp.inputs[0])
    nt.links.new(sp.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], b.inputs['Roughness'])
    b.inputs['Specular IOR Level'].default_value = 0.9
    fog(m, '#8d7ea6', 130, 400, 0.92, 0.5)
    terrain(terraces, -230, 230, 60, -330, 1500, 1300, m, True)
    # Ridges behind.
    for i, (z, top, c, st) in enumerate(((-440, 92, '#5a5f94', 0.4), (-640, 138, '#7a70a4', 0.46), (-920, 200, '#a083a6', 0.52))):
        rm = fog(principled('ridge', '#22304a', 0.9), c, 100, 500 + i * 160, 0.9, st)
        terrain(lambda x, zz, i=i, top=top, z=z: top * (0.35 + 0.75 * fbm(x / (170 + 60 * i) + i * 5, zz / 300, 31 + i, 6)) * np.exp(-((zz - z) / 90) ** 2) - 6, -700, 700, z + 160, z - 160, 420, 60, rm)
    wall = principled('hut', '#4a2f1c', 0.8)
    thatch = principled('thatch', '#5c4a30', 0.95)
    lit = emission('lit', '#ffb050', 8)
    tree = principled('tr', '#1f3a22', 0.9)
    fog(tree, '#7d6f92', 140, 430, 0.7, 0.42)
    noise_bump(tree, 1.2, 1, 0.8)
    for x, z, ry in ((-19, -56, 0.35), (-29, -64, 0.1), (-12, -86, 0.6), (31, -92, -0.4), (22, -70, -0.2), (39, -120, -0.3), (-46, -112, 0.4)):
        y = float(terraces(np.array(x), np.array(z))) + 0.3
        ps = [place(box('hut', 7, 3.2, 5, 0.05, mat=wall), (0, 2.4, 0))]
        for q in (-2.1, 0, 2.1):
            ps.append(place(box('w', 1.05, 1.2, 5.1, 0.02, mat=lit), (q, 2.5, 0)))
        ps.append(mesh_obj('roof', [(-4.6, 3.7, 3.7), (4.6, 3.7, 3.7), (4.6, 3.7, -3.7), (-4.6, 3.7, -3.7), (-3.1, 7.0, 0), (3.1, 7.0, 0)], [[0, 1, 5, 4], [2, 3, 4, 5], [1, 2, 5], [3, 0, 4]], thatch, smooth=False))
        for q in (-3, 3):
            for w_ in (-2, 2):
                ps.append(tube('stilt', [(q, -2, w_), (q, 1, w_)], 0.14, 6, curve=False, mat=wall))
        for p in ps:
            place(p, (x, y, z), ry)
        point('hl', (x + 1, y + 2.6, z + 5), '#ffac55', 900, 0.4)
        for q in range(5):
            tx, tz = x + rnd.choice([-1, 1]) * rnd.uniform(6, 10), z - rnd.uniform(0, 7)
            ty = float(terraces(np.array(tx), np.array(tz)))
            for _ in range(5):
                sphere('t', (tx + rnd.uniform(-1.2, 1.2), ty + rnd.uniform(1.6, 4.6), tz + rnd.uniform(-1.2, 1.2)), rnd.uniform(1.0, 1.9), 10, 7, mat=tree)
    area('sun', (60, 90, -700), (0, 20, -80), (300, 80), '#ffab80', 6e6)
    area('cool', (-120, 240, 140), (0, 10, -120), (120, 120), '#9db0f0', 3.2e6)
    a = render()
    # Bands of mist in the valley.
    f = fbm(xx / W * 4 + 2, yy / H * 16, 3, 5)
    for v, wd, p in ((0.35, 0.035, 0.36), (0.43, 0.02, 0.2)):
        band = np.exp(-((yy / H - v - 0.015 * np.sin(xx / W * 9)) / wd) ** 2) * np.clip(f * 2 - 0.55, 0, 1) * p
        a = a * (1 - band[..., None]) + band[..., None] * np.array([0.36, 0.30, 0.42])
    return stars(a, 40, 0.1, 0.3)


def hoian():
    """Hoi An: yellow river-front houses, silk lanterns, boats and paper lights on the water."""
    camera((0, 5.6, 7), (0, 4.0, -30), 45, ASPECT)
    sky([(0, '#3a4a78'), (0.1, '#24396a'), (0.5, '#0a1836')], 0.7)
    quad('river', [(-90, 0, 30), (90, 0, 30), (90, 0, -24), (-90, 0, -24)], mat=water('#06101a', 0.07, 1.6, 0.32, (0.4, 1.5, 1), 0.06))
    stone = principled('quay', '#5b5044', 0.85)
    noise_color(stone, '#463c33', '#75695a', 2.2)
    bx(180, 1.5, 6, (0, 0.55, -26.5), stone, 0.05)
    cols = ('#e0a53a', '#e6b24e', '#d5943a', '#e8c06a', '#cf8f45')
    wood_ = principled('wood', '#4a2613', 0.6)
    tile = principled('tile', '#6a3524', 0.8)
    noise_bump(tile, 4.2, 0.9, 0.12, (1, 0.05, 0.05), 1)
    noise_color(tile, '#4a2418', '#87482f', 1.4)
    trim = principled('trim', '#efe0ba', 0.8)
    inn = [emission('in', c, p) for c, p in (('#ff9a3c', 0.95), ('#ffb055', 0.8), ('#ff8a30', 0.85))]
    dark = principled('dk', '#141a26', 0.2)
    green = principled('sh', '#2f5d55', 0.6)
    silks = [silk('s', c, p) for c, p in (('#ff2008', 1.3), ('#ff7a0c', 1.4), ('#ffb818', 1.3), ('#1690ff', 1.2), ('#ff2f78', 1.2), ('#2fc860', 0.9), ('#9a48ff', 1.3))]
    cap = principled('cap', '#2a1a0c', 0.5)
    x = -58.0
    i = 0
    while x < 58:
        w = rnd.uniform(6.4, 9.2)
        two = rnd.random() < 0.72
        h = 6.6 if two else 4.0
        cx, zf = x + w / 2, -31.0
        wall = principled('wall', rnd.choice(cols), 0.8)
        noise_color(wall, *rnd.choice([('#c98a2e', '#e6b048'), ('#d79a3c', '#efc063'), ('#b97f35', '#dba24a')]), 0.7)
        bx(w - 0.08, h, 8, (cx, 1.3 + h / 2, zf - 4), wall, 0.03)
        nb = 3
        for k in range(nb):
            bxx = cx + (k - 1) * w * 0.3
            lit = rnd.random() < 0.8
            bx(w * 0.19, 2.5, 0.12, (bxx, 1.3 + 1.35, zf + 0.02), rnd.choice(inn) if lit else dark)
            for q in (-1, 1):
                bx(w * 0.045, 2.6, 0.16, (bxx + q * w * 0.115, 2.65, zf + 0.08), wood_, 0.01)
            bx(w * 0.26, 0.16, 0.2, (bxx, 4.02, zf + 0.08), wood_, 0.01)
            if two:
                on = rnd.random() < 0.5
                bx(w * 0.13, 1.45, 0.1, (bxx, 6.2, zf + 0.02), rnd.choice(inn) if on else dark)
                for q in (-1, 1):
                    bx(w * 0.075, 1.5, 0.1, (bxx + q * w * 0.108, 6.2, zf + 0.06), green if i % 2 else wood_, 0.01)
        for q in (0, 1):
            bx(0.24, h, 0.2, (x + 0.12 + q * (w - 0.24), 1.3 + h / 2, zf + 0.06), trim, 0.02)
        # Lean-to roof over the pavement, then the main roof.
        def slope(y0, y1, z0, z1, over):
            mesh_obj('roof', [(x - over, y0, z0), (x + w + over, y0, z0), (x + w + over, y1, z1), (x - over, y1, z1), (x - over, y0 - 0.2, z0), (x + w + over, y0 - 0.2, z0), (x + w + over, y1 - 0.2, z1), (x - over, y1 - 0.2, z1)],
                     [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [3, 7, 4, 0]], tile, smooth=False)
        if two:
            slope(4.3, 5.0, zf + 1.7, zf, 0.05)
        slope(1.3 + h - 0.1, 1.3 + h + 2.3, zf + 0.9, zf - 4, 0.1)
        bx(w + 0.1, 0.28, 0.5, (cx, 1.3 + h + 2.35, zf - 4), trim, 0.05)
        point('hl', (cx, 3.3, zf + 2.6), '#ffb05a', 330, 0.4)
        point('up', (cx, 6.2, zf + 3.4), '#ffb868', 420, 0.5)
        n = 5
        for k in range(n):
            lantern(x + (k + 0.5) * w / n, 3.75 - 0.25 * (k % 2), zf + 1.9, 0.36, rnd.choice(silks), cap)
        x += w
        i += 1
    # Lantern strings on poles along the quay.
    pole = principled('pole', '#1e1712', 0.6)
    for k in range(9):
        px = -44 + k * 11
        tube('pole', [(px, 1.2, -24.4), (px, 7.4, -24.4)], 0.09, 8, curve=False, mat=pole)
        for row, (y0, sag) in enumerate(((7.2, 1.0), (6.0, 0.8))):
            for j in range(1, 8):
                t = j / 8
                lantern(px + 11 * t, y0 - sag * math.sin(math.pi * t), -24.4, 0.34, silks[(j * 3 + k + row * 2) % 7], cap)
            tube('line', [(px + 11 * t / 6, y0 + 0.36 - sag * math.sin(math.pi * t / 6), -24.4) for t in range(7)], 0.02, 5, mat=pole)
    # Palms and trees behind the roofs.
    crownm = principled('tree', '#1b3522', 0.9)
    noise_bump(crownm, 1.5, 1, 0.6)
    for k in range(26):
        tx, ty, tr = -50 + k * 4 + rnd.uniform(-1.5, 1.5), rnd.uniform(9.5, 13.5), rnd.uniform(1.6, 2.8)
        crown(tx, ty, -44 - rnd.random() * 4, tr * 1.25, crownm, k)
    # Boats with lanterns, and paper lights drifting.
    hull = principled('hull', '#5a3018', 0.6)
    for bxx, bz, ry in ((-4.6, -14, 0.35), (5.6, -16, -0.3), (-14, -19, 0.12), (14, -14, -0.2), (0.6, -21, 0.05)):
        ps, vs = [], []
        n = 20
        for q in range(n + 1):
            t = q / n * 2 - 1
            wd = 0.72 * (1 - abs(t) ** 2.6) + 0.04
            up = 0.42 + 0.75 * abs(t) ** 3
            for a_, b_ in ((-wd, up), (-wd * 0.6, -0.08), (wd * 0.6, -0.08), (wd, up)):
                vs.append((t * 3.6, b_, a_))
        ps.append(mesh_obj('hull', vs, [[q * 4 + j, q * 4 + j + 1, (q + 1) * 4 + j + 1, (q + 1) * 4 + j] for q in range(n) for j in range(3)], hull, smooth=False))
        for q in (-1.5, 1.5):
            for r in (-0.6, 0.6):
                ps.append(tube('p', [(q, 0.3, r), (q, 2.1, r)], 0.035, 6, curve=False, mat=wood_))
        arc = [(math.cos(math.pi * k / 10), math.sin(math.pi * k / 10)) for k in range(11)]
        ps.append(mesh_obj('canopy', [(sx, 2.05 + 0.42 * b_, 0.75 * a_) for sx in (-1.8, 1.8) for a_, b_ in arc], [[k, k + 1, 12 + k, 11 + k] for k in range(10)], wood_, fix=False))
        for q in range(5):
            for r in (-0.75, 0.75):
                l0 = len(bpy.data.objects)
                lantern(0, 0, 0, 0.2, silks[(q * 2 + (r > 0)) % 7], cap)
                for o in bpy.context.collection.objects[-4:]:
                    place(o, (-1.7 + q * 0.85, 1.72, r))
                    ps.append(o)
        for p in ps:
            place(p, (bxx, 0, bz), ry)
        point('bl', (bxx, 1.3, bz), '#ffb05a', 55, 0.3)
    for k in range(80):
        fx, fz = rnd.uniform(-22, 22), rnd.uniform(-22, -5)
        c = silks[rnd.choice([0, 1, 1, 2, 2, 4])]
        lathe('paper', [(0.16, 0.0), (0.21, 0.02), (0.26, 0.26), (0.23, 0.27)], (fx, 0.02, fz), seg=6, mat=c)
    area('night', (-30, 50, 40), (0, 4, -30), (50, 30), '#9db4f0', 26000)
    a = render()
    return moon(stars(a, 60, 0.2, 0.4, (0.645, 0.1, 0.05)), 0.645, 0.1, 0.021)


def fuji():
    """Mount Fuji at dusk behind a red pagoda, with cherry trees in bloom and a small town below."""
    camera((0, 75, 0), (0, 73.4, -100), 44, ASPECT)
    sky([(0, '#ffb78a'), (0.05, '#f0a694'), (0.13, '#b48fb4'), (0.26, '#6f78b4'), (0.45, '#3f5596'), (0.8, '#24386f')], 0.62)
    # ---- the mountain, built round its axis: a concave cone with gullies, snow that runs down in them
    cx, cz, top, foot = -145.0, -3000.0, 610.0, 2300.0
    nt_, nr_ = 2600, 620
    t = np.linspace(0, 2 * np.pi, nt_)
    r = np.linspace(0, 1, nr_) ** 1.25
    T_, R_ = np.meshgrid(t, r)
    ex, ez = np.cos(T_), np.sin(T_)
    wob = fbm(ex * 5 + 9, ez * 5 + R_ * 1.5, 3, 4)
    g1 = fbm(ex * 13 + R_ * 1.1 + wob * 1.2, ez * 13 - R_ * 0.8, 41, 5, True)
    g2 = fbm(ex * 38 + wob * 2, ez * 38 + R_ * 3, 47, 4, True)
    rock = fbm(ex * R_ * 60, ez * R_ * 60, 53, 6)
    crater = 0.043
    q = np.clip((R_ - crater) / (1 - crater), 0, 1)
    h = top * ((1 - q) ** 3.1 * 0.62 + (1 - q) ** 8 * 0.38)
    rim = top * (0.05 * (fbm(ex * 3 + 4, ez * 3, 8, 4) - 0.45) - 0.05 * np.clip(1 - R_ / (crater * 0.9), 0, 1))
    cut = np.clip(q * 7, 0, 1) * np.exp(-q * 3.2)
    h = h + rim * np.exp(-q * 24) - top * cut * (0.085 * (1 - g1) + 0.028 * (1 - g2)) + top * 0.012 * (rock - 0.5) * np.clip(q * 12, 0.2, 1)
    line = h / top + 0.3 * (0.52 - g1) + 0.13 * (0.5 - g2) + 0.12 * (wob - 0.5) + 0.05 * (rock - 0.5)
    sn = np.clip((line - 0.5) / 0.07, 0, 1)
    snowc, rockc, wood = (np.array(lin(c)[:3]) for c in ('#eef0f6', '#4a4458', '#26324a'))
    low = np.clip((0.33 - h / top + 0.1 * (rock - 0.5)) / 0.12, 0, 1)[..., None]
    col = (rockc * (0.7 + 0.6 * rock[..., None])) * (1 - low) + wood * (0.75 + 0.5 * rock[..., None]) * low
    col = col * (1 - sn[..., None]) + snowc * sn[..., None]
    fm = fog(painted('fuji', 0.85), '#a88bae', 1700, 5200, 0.62, 0.5)
    paint(raw_mesh('fuji', np.stack([cx + ex * R_ * foot, h - 6, cz + ez * R_ * foot], -1).reshape(-1, 3), grid_faces(nt_, nr_), fm), col)
    # Wooded hills between the town and the mountain, one behind the other.
    for i, (z, hh, c, st, far) in enumerate(((-2350, 95, '#6b6a92', 0.42, 3000), (-1900, 62, '#55597f', 0.36, 2900))):
        hm = fog(principled('hill', '#26352f', 0.95), c, 300, far, 0.86, st)
        noise_bump(hm, 0.06, 1, 6, detail=8)
        lift = (lambda x: 0.25 + 1.0 * np.clip((np.abs(x + 110) - 330) / 900, 0, 1)) if i == 0 else (lambda x: 0.12 + 1.15 * np.clip((x - 250) / 800, 0, 1) + 0.9 * np.clip((-x - 950) / 500, 0, 1))
        terrain(lambda x, zz, i=i, z=z, hh=hh, lift=lift: hh * lift(x) * (0.35 + 1.1 * fbm(x / 210 + i * 7, zz / 210, 61 + i, 7)) * np.exp(-((zz - z) / 190) ** 2) + 3 * fbm(x / 9, zz / 9, 5, 3) - 4, -2300, 2300, z + 380, z - 380, 1500, 160, hm)
    # ---- the town on the plain
    haze = ('#8a7fa2', 350, 2600, 0.8, 0.42)
    plain = fog(principled('plain', '#20262c', 0.95), *haze)
    noise_color(plain, '#1b2320', '#34363a', 0.03, 8)
    quad('plain', [(-2600, 0, -100), (2600, 0, -100), (2600, 0, -2700), (-2600, 0, -2700)], mat=plain)
    walls = [fog(principled(f'wall{i}', c, 0.8), *haze) for i, c in enumerate(('#b9ada0', '#8f8a8c', '#cfc6b8', '#7d6a5c'))]
    roofs = [fog(principled(f'roof{i}', c, 0.6), *haze) for i, c in enumerate(('#2a303c', '#3d3f49', '#4e3a38', '#2f4148'))]
    glow = [emission('win0', '#ffb45e', 5.5), emission('win1', '#ffd9a0', 4.5), emission('win2', '#cfe0ff', 3.0)]
    W_, R2, L_ = [[] for _ in walls], [([], []) for _ in roofs], [[] for _ in glow]
    lamps, bushes = [], []
    ang = 0.13  # streets run a little askew
    ca, sa = math.cos(ang), math.sin(ang)

    def world(a, b):
        return a * ca + b * sa, -a * sa + b * ca

    def house(a, b, w, d, fl, kind):
        x, z = world(a, b)
        if z > -165 or abs(x) > 140 + -z * 0.66:
            return
        hh = 2.9 * fl
        k = rnd.randrange(4)
        W_[k].append((x, hh / 2, z, w / 2, hh / 2, d / 2, ang))
        if kind == 'home':
            e, up = 0.55, rnd.uniform(1.6, 2.6)
            along = rnd.random() < 0.6
            hw, hd = w / 2 + e, d / 2 + e
            v = [(-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd)] + ([(-hw * 0.72, up, 0), (hw * 0.72, up, 0)] if along else [(0, up, hd * 0.72), (0, up, -hd * 0.72)])
            f = [(0, 1, 5), (0, 5, 4), (2, 3, 4), (2, 4, 5), (1, 2, 5), (3, 0, 4)] if along else [(0, 1, 4), (1, 2, 5), (1, 5, 4), (2, 3, 5), (3, 0, 4), (3, 4, 5)]
            vs, fs = R2[rnd.randrange(4)]
            n0 = len(vs)
            vs += [(x + p * ca + q_ * sa, hh + y - 0.1, z - p * sa + q_ * ca) for p, y, q_ in v]
            fs += [(i0 + n0, i1 + n0, i2 + n0) for i0, i1, i2 in f]
        else:
            W_[k].append((x, hh + 0.5, z, w / 2 + 0.15, 0.25, d / 2 + 0.15, ang))
            W_[k].append((x + 1, hh + 1.6, z, 1.6, 1.2, 1.4, ang))
        cols = max(2, int(w / 2.6))
        for l in range(fl):
            for i in range(cols):
                if rnd.random() < (0.46 if kind == 'home' else 0.55):
                    p, o = (i + 0.5) / cols * w - w / 2 + rnd.uniform(-0.15, 0.15), d / 2 + 0.06
                    L_[rnd.choice((0, 0, 0, 1, 1, 2))].append((x + p * ca + o * sa, 2.9 * l + 1.55, z - p * sa + o * ca, rnd.uniform(0.45, 0.8), rnd.uniform(0.45, 0.65), 0.04, ang))

    for ia in range(-105, 106):
        for ib in range(8, 99):
            a, b = ia * 15.5, -ib * 17.0
            near = -b < 900
            if (ia % 7 == 0) or (ib % 6 == 0):
                if rnd.random() < 0.5 and (ia % 7 == 0 or ia % 2 == 0):
                    x, z = world(a + rnd.uniform(-2, 2), b)
                    if z < -165 and abs(x) < 140 + -z * 0.66:
                        lamps.append((x, 6.2, z, 0.22, 0.22, 0.22, 0))
                continue
            u = rnd.random()
            if u < 0.13:
                x, z = world(a, b)
                if z < -165 and abs(x) < 120 + -z * 0.62:
                    bushes.append((x, z))
                continue
            if u > 0.965:
                house(a, b, rnd.uniform(13, 24), rnd.uniform(9, 12), rnd.randint(4, 8), 'flat')
            elif near or u < 0.8:
                house(a + rnd.uniform(-1.5, 1.5), b + rnd.uniform(-2, 2), rnd.uniform(7.5, 11.5), rnd.uniform(7, 10), rnd.choice((1, 2, 2, 2)), 'home')
    for m, it in zip(walls, W_):
        many_boxes('walls', it, m)
    for m, (vs, fs) in zip(roofs, R2):
        raw_mesh('roofs', vs, fs, m, False)
    for m, it in zip(glow, L_):
        many_boxes('windows', it, m)
    many_boxes('lamps', lamps, emission('lamp', '#ffc27a', 26))
    # Glow of the streets on the houses.
    for x, z in ((-120, -330), (60, -420), (-330, -620), (260, -700), (-60, -800), (-700, -1100), (600, -1200), (-200, -1300)):
        area('town', (x, 90, z), (x, 0, z - 40), (260, 200), '#ffb878', 6.5e4 * (z / -400) ** 1.2)
    # The road towards the mountain.
    road = []
    for i in range(78):
        z = -260 - i * 17
        x = -30 - i * 3.9 + 26 * math.sin(i / 17)
        road += [(x - 5, 7, z, 0.3, 0.3, 0.3, 0), (x + 5, 7, z, 0.3, 0.3, 0.3, 0)]
        if i % 2:
            road.append((x + rnd.uniform(-3, 3), 1, z + rnd.uniform(-7, 7), 0.35, 0.3, 0.3, 0))
    many_boxes('road', road, emission('roadlight', '#ffb668', 30))

    # ---- the hill we stand on, the terrace and the trees
    def slope(x, z):
        d = -z
        y = 65.2 - 62 * np.clip((d - 57) / 95, 0, 1) ** 0.85 - 6.5 * np.clip((-x + 1 - 0.1 * d) / 16, 0, 1) * np.clip(d / 26, 0, 1)
        y = y + 5.0 * np.clip((x - 17) / 14, 0, 1)
        return y + 1.1 * (fbm(x / 7, z / 7, 71, 4) - 0.5) * np.clip(np.hypot(x - 8.7, z + 45) / 8 - 0.7, 0, 1)

    grass = principled('grass', '#33432b', 0.95)
    noise_color(grass, '#28351f', '#5a5236', 0.6, 8)
    noise_bump(grass, 3.0, 1, 0.3, detail=8)
    fog(grass, '#6d6788', 90, 700, 0.6, 0.3)
    terrain(slope, -120, 120, 6, -170, 500, 420, grass)
    bark = principled('bark', '#3a2a26', 0.9)
    noise_bump(bark, 9, 0.8, 0.04, (1, 1, 0.3), 6)

    def leafy(name):
        m = painted(name, 0.75)
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Subsurface Weight'].default_value = 0.35
        b.inputs['Subsurface Radius'].default_value = (0.05, 0.03, 0.03)
        return m

    pink, green = leafy('pink'), leafy('green')
    PINK, PALE, GREEN = ('#eaa9bd', '#fdeaee'), ('#f1bfcd', '#fff5f5'), ('#22381f', '#5d7038')

    def tree(x, z, h, mat, tones, per, size, five=True, depth=4, lean=(0, 0)):
        segs, tw = [], []
        y = float(slope(np.array(x), np.array(z))) - 0.2
        p = np.array([x, y, z])
        d = np.array([lean[0], 1.0, lean[1]]) + nrg.normal(0, 0.08, 3) * [1, 0, 1]
        for _ in range(3):
            q_ = p + d / np.linalg.norm(d) * h * 0.09
            segs.append((p, q_, h * 0.034, h * 0.03))
            p, d = q_, d + nrg.normal(0, 0.14, 3)
        for k in range(5):
            w = k / 5 * 2 * np.pi + nrg.random()
            grow(p, np.array([math.cos(w) * 0.8, 0.75, math.sin(w) * 0.8]) / 1.36, h * 0.36, h * 0.02, depth - 1, segs, tw, 0.12)
        limbs(segs, bark, 6)
        petals(tw, per, size, 0.055 * h / 6 + size * 0.5, mat, tones, five)

    # Trees in bloom below the terrace and beside the pagoda.
    for x, z, h in ((-23, -52, 9), (-15, -46, 8.5), (-8.5, -52, 8.5), (-2.4, -44, 6.4), (-29, -66, 10), (-13, -66, 9), (-4, -62, 7.5), (1.8, -56, 6.6), (18.5, -52, 9), (23, -43, 8.5), (17.5, -64, 8), (28, -58, 10)):
        tree(x, z, h, pink, PALE if rnd.random() < 0.5 else PINK, 26, 0.085)
    for x, z, h in ((31, -78, 14), (38, -70, 13), (24, -84, 12), (45, -86, 15), (-39, -80, 11), (33, -95, 14)):
        tree(x, z, h, green, GREEN, 60, 0.2, False)
    # Grass, a stone path to the steps, and petals on the ground.
    n = 260000
    gz = -16 - 62 * nrg.random(n) ** 0.8
    gx = -14 + 46 * nrg.random(n)
    gy = slope(gx, gz)
    hh = nrg.uniform(0.05, 0.17, n) * (0.5 + fbm(gx / 3, gz / 3, 12, 3))
    w = nrg.random(n) * 2 * np.pi
    dx, dz = np.cos(w) * 0.012, np.sin(w) * 0.012
    bend = nrg.normal(0, 0.05, (n, 2))
    v = np.stack([np.stack([gx - dx, gy - 0.02, gz - dz], -1), np.stack([gx + dx, gy - 0.02, gz + dz], -1), np.stack([gx + bend[:, 0], gy + hh, gz + bend[:, 1]], -1)], 1)
    blade = fog(painted('blade', 0.8), '#6d6788', 90, 700, 0.6, 0.3)
    tone_ = np.array(lin('#31451f')[:3]) + (np.array(lin('#7d8443')[:3]) - np.array(lin('#31451f')[:3])) * (nrg.random((n, 1)) ** 1.5)
    paint(raw_mesh('blades', v.reshape(-1, 3), np.arange(3 * n).reshape(-1, 3), blade, False), np.repeat(tone_, 3, 0))
    flag = principled('flag', '#77716a', 0.85)
    noise_color(flag, '#565049', '#97908a', 1.1, 8)
    path = []
    for i in range(26):
        k = i / 25
        x, z = 6.3 - 5.2 * k + 1.4 * math.sin(k * 5), -38.8 + 23 * k
        for q in (-0.75, 0.0, 0.75):
            jx, jz = x + q + rnd.uniform(-0.06, 0.06), z + rnd.uniform(-0.1, 0.1)
            path.append((jx, float(slope(np.array(jx), np.array(jz))) + 0.03, jz, rnd.uniform(0.29, 0.36), 0.05, rnd.uniform(0.34, 0.42), rnd.uniform(-0.12, 0.12)))
    many_boxes('path', path, flag)
    n = 26000
    fx, fz = -14 + 44 * nrg.random(n), -16 - 50 * nrg.random(n)
    keep = fbm(fx / 5, fz / 5, 19, 3) > 0.42
    fx, fz = fx[keep], fz[keep]
    n = len(fx)
    fy = slope(fx, fz) + 0.09
    w = nrg.random(n) * 2 * np.pi
    a_, b_ = np.stack([np.cos(w), 0.25 * np.sin(w * 3), np.sin(w)], -1) * 0.035, np.stack([-np.sin(w), 0.2 * np.cos(w * 2), np.cos(w)], -1) * 0.024
    c = np.stack([fx, fy, fz], -1)
    paint(raw_mesh('fallen', np.stack([c - a_, c + b_, c + a_, c - b_], 1).reshape(-1, 3), np.arange(4 * n).reshape(-1, 4), pink, False), np.broadcast_to(np.array(lin('#f6cfd8')[:3]), (4 * n, 3)).copy())
    # Boughs close by, across the bottom of the window and at its right edge.
    for at, way, ln in (((-9.6, 67.2, -13), (0.86, 0.3, -0.2), 2.7), ((-6.4, 67.5, -12.4), (0.5, 0.62, -0.1), 1.9), ((1.2, 66.8, -13), (0.75, 0.45, -0.1), 2.2), ((-2.6, 66.9, -12), (-0.35, 0.55, 0), 1.9), ((9.4, 70.4, -13), (-0.55, 0.62, 0), 2.5), ((8.6, 67.4, -12.5), (-0.6, 0.4, 0), 2.0)):
        segs, tw = [], []
        w = np.array(way) / np.linalg.norm(way)
        grow(at, w, ln, 0.06, 3, segs, tw, 0.05)
        limbs(segs, bark, 8)
        petals(tw, 34, 0.034, 0.045, pink, PALE)

    # ---- the pagoda
    red = principled('red', '#b3261a', 0.45)
    noise_color(red, '#9a1d14', '#c5341f', 1.6, 6)
    white = principled('plaster', '#e9dfd0', 0.85)
    tile = principled('tile', '#33414a', 0.5)
    noise_color(tile, '#28343c', '#4a5a62', 1.4, 7)
    dark = principled('dark', '#2a1a16', 0.7)
    gold = principled('gold', '#b98a3c', 0.35, 0.9)
    stone = principled('stone', '#8a857e', 0.9)
    noise_color(stone, '#6d6963', '#a19b92', 1.2, 8)
    paper = emission('paper', '#ffb866', 4.2)
    px, pz, tw_ = 8.5, -45.0, 0.42
    y0 = 65.4
    cp, sp_ = math.cos(tw_), math.sin(tw_)
    B = {k: [] for k in ('red', 'white', 'dark', 'gold', 'stone', 'paper', 'tile')}

    def put(kind, x, y, z, w, h_, d, side=0):
        """A box on side 0..3 of the tower (x along the wall, z out from the middle), full sizes."""
        for sd in ((side,) if side is not None else range(4)):
            t_ = tw_ + sd * math.pi / 2
            c, n = math.cos(t_), math.sin(t_)
            B[kind].append((px + x * c + z * n, y, pz - x * n + z * c, w / 2, h_ / 2, d / 2, t_))

    put('stone', 0, y0 - 0.4, 0, 9.4, 1.6, 9.4)
    put('stone', 0, y0 + 0.5, 0, 8.4, 0.35, 8.4)
    for k in range(5):
        put('stone', 0, y0 - 0.9 + 0.26 * k, 6.0 - 0.33 * k, 2.4, 0.26, 0.5)
    y = y0 + 0.7
    for f in range(5):
        w = 2.55 - 0.23 * f  # half width of the wall
        e = w + 1.75 - 0.1 * f  # half width of the eaves
        hh = 2.25 if f == 0 else 1.62
        put('white', 0, y + hh / 2, 0, 2 * w - 0.12, hh, 2 * w - 0.12)
        for sd in range(4):
            # Posts, beams, the middle door and barred windows beside it.
            for i in range(4):
                put('red', -w + 2 * w * i / 3, y + hh / 2, w, 0.2, hh, 0.2, sd)
            for yy_, th in ((0.1, 0.18), (hh * 0.74, 0.13), (hh - 0.08, 0.2)):
                put('red', 0, y + yy_, w + 0.02, 2 * w + 0.25, th, 0.16, sd)
            put('paper', 0, y + hh * 0.41, w - 0.02, 2 * w / 3 - 0.24, hh * 0.56, 0.1, sd)
            for i in range(-2, 3):
                put('dark', i * (2 * w / 3 - 0.24) / 5, y + hh * 0.41, w + 0.05, 0.045, hh * 0.56, 0.05, sd)
            put('dark', 0, y + hh * 0.41, w + 0.05, 2 * w / 3 - 0.24, 0.05, 0.05, sd)
            for q_ in (-1, 1):
                put('paper', q_ * 2 * w / 3, y + hh * 0.45, w - 0.03, 2 * w / 3 - 0.55, hh * 0.3, 0.08, sd)
                for i in range(6):
                    put('red', q_ * 2 * w / 3 + (i - 2.5) * (2 * w / 3 - 0.5) / 6, y + hh * 0.45, w + 0.03, 0.05, hh * 0.32, 0.06, sd)
            # Balcony with its railing.
            if f:
                b_ = w + 0.62
                put('red', 0, y - 0.02, b_ - 0.3, 2 * b_, 0.1, 0.62, sd)
                for yy_ in (0.24, 0.42, 0.6):
                    put('red', 0, y + yy_, b_, 2 * b_ + (0.3 if yy_ == 0.6 else 0), 0.05, 0.05, sd)
                for i in range(9):
                    put('red', -b_ + 2 * b_ * i / 8, y + 0.3, b_, 0.07, 0.62, 0.07, sd)
                for q_ in (-1, 1):
                    put('gold', q_ * b_, y + 0.7, b_, 0.11, 0.1, 0.11, sd)
        y += hh
        # Brackets step out under the eaves, with white between them.
        for l in range(3):
            o = w + 0.22 + 0.3 * l
            for sd in range(4):
                put('red', 0, y + 0.1 + 0.2 * l, o, 2 * o + 0.1, 0.09, 0.13, sd)
                for i in range(7):
                    put('red' if l != 1 else 'white', -o + 2 * o * i / 6, y + 0.02 + 0.2 * l, o - 0.12, 0.17, 0.12, 0.42, sd)
        y += 0.62
        # Rafters: two rows, pale at their ends.
        for sd in range(4):
            n = 34
            for i in range(n):
                p = -e + 0.12 + (2 * e - 0.24) * i / (n - 1)
                up = 0.34 * abs(p / e) ** 3.2
                ln = e - max(w, abs(p) * 0.98) + 0.05
                if ln > 0.15:
                    put('red', p, y + up - 0.02, e - ln / 2 - 0.08, 0.075, 0.085, ln, sd)
                    put('gold', p, y + up - 0.02, e - 0.06, 0.08, 0.09, 0.03, sd)
        # Roof: four curved slopes with raised corners, ribs of tiles, thick ridges at the corners.
        s_top = (2.55 - 0.23 * (f + 1)) + 0.35 if f < 4 else 0.35
        rise = 1.12 if f < 4 else 2.3

        def roof(a_, t_, off=0.0):
            hs = e + (s_top - e) * t_
            yy_ = y + 0.1 + rise * (0.62 * t_ + 0.38 * t_ ** 2.4) + 0.4 * np.abs(a_) ** 3.2 * (1 - t_) ** 2 + off
            return a_ * hs, yy_, hs

        na, nb = 61, 22
        A_, T2 = np.meshgrid(np.linspace(-1, 1, na), np.linspace(0, 1, nb))
        for sd in range(4):
            t0 = tw_ + sd * math.pi / 2
            c, n = math.cos(t0), math.sin(t0)
            to = lambda X, Y, Z: np.stack([px + X * c + Z * n, Y, pz - X * n + Z * c], -1)
            raw_mesh('roof', to(*roof(A_, T2)).reshape(-1, 3), grid_faces(na, nb), tile)
            raw_mesh('soffit', to(*roof(A_, T2 * 0.42, -0.13)).reshape(-1, 3), grid_faces(na, nb), red)
            # Edge board.
            ed = np.stack([to(*roof(np.linspace(-1, 1, na), np.zeros(na), 0.03)), to(*roof(np.linspace(-1, 1, na), np.zeros(na), -0.14))])
            raw_mesh('edge', ed.reshape(-1, 3), grid_faces(na, 2), dark)
            seg = []
            nrib = 30
            for i in range(nrib):
                a_ = -1 + 2 * (i + 0.5) / nrib
                tt = np.linspace(0, 1, 9)
                x_, y_, z_ = roof(np.full(9, a_), tt, 0.03)
                keep = to(x_, y_, z_)
                seg += [(keep[j], keep[j + 1], 0.045, 0.045) for j in range(8)]
            tt = np.linspace(0, 1, 13)
            ridge = to(*roof(np.ones(13), tt, 0.09))
            seg += [(ridge[j], ridge[j + 1], 0.11, 0.1) for j in range(12)]
            limbs(seg, tile, 6)
            tip = ridge[0]
            B['gold'].append((tip[0], tip[1] - 0.42, tip[2], 0.06, 0.13, 0.06, t0))  # wind bell
        for sd in range(4):
            t0 = tw_ + sd * math.pi / 2 + math.pi / 4
            for r_ in (w + 0.75,):
                point('eave', (px + math.sin(t0) * r_ * 1.25, y - 0.75, pz + math.cos(t0) * r_ * 1.25), '#ff9a48', 75, 0.12)
            t0 -= math.pi / 4
            point('eave', (px + math.sin(t0) * (w + 0.9), y - 0.7, pz + math.cos(t0) * (w + 0.9)), '#ffa050', 85, 0.12)
        y += rise + 0.1
    # Spire with nine rings.
    lathe('spire', [(0.42, 0), (0.42, 0.3), (0.2, 0.42), (0.34, 0.62), (0.07, 0.75), (0.06, 5.0), (0, 5.05)], (px, y - 0.15, pz), seg=20, mat=gold)
    for i in range(9):
        r_ = 0.42 - 0.022 * i
        yy_ = y + 1.0 + 0.3 * i
        lathe('ring', [(r_ - 0.07, -0.05), (r_, -0.05), (r_, 0.05), (r_ - 0.07, 0.05), (r_ - 0.07, -0.05)], (px, yy_, pz), seg=24, mat=gold)
        B['gold'].append((px, yy_, pz, r_ - 0.03, 0.02, 0.025, 0.4))
        B['gold'].append((px, yy_, pz, 0.025, 0.02, r_ - 0.03, 0.4))
    sphere('jewel', (px, y + 4.3, pz), 0.17, 16, 10, mat=gold)
    sphere('jewel', (px, y + 4.75, pz), 0.12, 16, 10, mat=gold)
    for k, m in (('red', red), ('white', white), ('dark', dark), ('gold', gold), ('stone', stone), ('paper', paper)):
        many_boxes(k, B[k], m)
    # Lanterns on posts along the terrace.
    lm = emission('stonelamp', '#ffc070', 14)
    for x, z in ((2.2, -39.5), (4.6, -37.4), (14.2, -38.5), (0.6, -43.5)):
        yb = float(slope(np.array(x), np.array(z)))
        ps = [(x, yb + 0.7, z, 0.13, 0.75, 0.13, 0.4), (x, yb + 1.45, z, 0.32, 0.06, 0.32, 0.4), (x, yb + 2.05, z, 0.4, 0.07, 0.4, 0.4), (x, yb + 2.2, z, 0.24, 0.1, 0.24, 0.4)]
        many_boxes('post', ps, stone)
        many_boxes('light', [(x, yb + 1.75, z, 0.2, 0.22, 0.2, 0.4)], lm)
        point('ll', (x, yb + 1.8, z + 0.6), '#ffb060', 45, 0.15)

    # ---- light: the last sun from the left, a broad cool sky, lanterns under the near boughs
    su = bpy.data.lights.new('sun', 'SUN')
    su.energy, su.angle, su.color = 5.5, 0.03, lin('#ffc2a4')[:3]
    so = bpy.data.objects.new('sun', su)
    bpy.context.collection.objects.link(so)
    so.rotation_euler = V(0.86, -0.2, -0.5).to_track_quat('-Z', 'Y').to_euler()
    area('sky', (-30, 150, 60), (0, 62, -50), (120, 120), '#b4bdf5', 8.5e4)
    area('front', (6, 71, 6), (2, 67, -14), (12, 3), '#ffcf9a', 420)
    area('foot', (4, 74, -24), (4, 62, -48), (14, 4), '#ffc48c', 1500)
    a = render()
    # Evening mist at the foot of the mountain.
    f = fbm(xx / W * 5 + 2, yy / H * 22, 3, 5)
    free = np.clip((yy / H - 0.3) / 0.1, 0, 1) * np.exp(-((yy / H - 0.485) / 0.035) ** 2) * np.clip(f * 2 - 0.6, 0, 1) * 0.2
    behind = np.clip((0.62 - xx / W) / 0.03, 0, 1)
    free = free * behind
    a = a * (1 - free[..., None]) + free[..., None] * np.array([0.42, 0.33, 0.42])
    return a


def beach():
    """A tropical beach by moonlight: palms, a beach hut with string lights, surf."""
    camera((0, 5.4, 16), (0, 4.2, -40), 44, ASPECT)
    sky([(0, '#4a679c'), (0.05, '#30508c'), (0.18, '#173264'), (0.5, '#081634')], 0.8)
    sea = water('#06202e', 0.2, 0.8, 0.9, (0.3, 1.6, 1), 0.3)
    quad('sea', [(-900, 0, -8), (900, 0, -8), (900, 0, -1600), (-900, 0, -1600)], mat=fog(sea, '#30508c', 300, 1600, 0.75, 0.45))
    sand = principled('sand', '#c9ab7c', 0.95)
    noise_color(sand, '#ad8f63', '#d9bd8d', 0.6)
    noise_bump(sand, 1.6, 0.7, 0.12, detail=8)

    def shore(x, z):
        e = -9.5 + 2.6 * np.sin(x / 11 + 0.5) + 0.05 * x
        return np.clip((z - e) * 0.085, -0.6, 6) + 0.25 * fbm(x / 3, z / 3, 6, 4) * np.clip((z - e) / 4, 0, 1)

    terrain(shore, -70, 70, 18, -30, 420, 300, sand)
    # Foam lines along the shore.
    foam = principled('foam', '#dfe9f2', 0.6, Emission_Strength=0.12)
    foam.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = lin('#a9c4e6')
    for off, w_ in ((-0.6, 0.34), (-2.6, 0.2), (-5.2, 0.26), (-9.5, 0.2)):
        xs = np.linspace(-70, 70, 700)
        e = -9.5 + 2.6 * np.sin(xs / 11 + 0.5) + 0.05 * xs + off + 0.55 * (fbm(xs / 3.5, xs * 0 + off, 3, 4) - 0.5) * 2
        t = w_ * np.clip(fbm(xs / 2.2, xs * 0 + off * 3, 9, 3) * 2.4 - 0.55, 0, 1.4)
        v = np.concatenate([np.stack([xs, xs * 0 + 0.05, e + t], -1), np.stack([xs, xs * 0 + 0.05, e - t], -1)])
        raw_mesh('foam', v, grid_faces(700, 2), foam)
    trunk = principled('trunk', '#5b4632', 0.9)
    noise_bump(trunk, 3.2, 1, 0.15, (0.1, 0.1, 1.6), 2)
    frond = principled('frond', '#2f6b32', 0.55)
    noise_color(frond, '#1d4a24', '#4a8a3c', 0.9)

    def palm(x, z, h, lean, seed):
        r = random.Random(seed)
        y = float(shore(np.array(x), np.array(z)))
        pts = [(x + lean * h * t ** 1.9, y + h * t, z + 0.4 * math.sin(t * 2)) for t in (0, 0.25, 0.5, 0.75, 1)]
        tube('trunk', pts, lambda t: 0.27 - 0.13 * t, 12, mat=trunk)
        tip = Vector(pts[-1])
        vs, fs, n = [], [], 0
        for k in range(19):
            a = k * 2.39996
            el = 0.95 - 1.35 * (k / 18) + r.uniform(-0.1, 0.1)
            L = r.uniform(3.2, 4.3)
            d = Vector((math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)))
            side = Vector((-math.sin(a), 0, math.cos(a)))
            spine = []
            for i in range(27):
                t = i / 26
                p = tip + d * (L * t) + Vector((0, -1.9 * t * t * (0.7 + 0.5 * math.cos(el)), 0))
                spine.append(p)
            for i in range(1, 26):
                t = i / 26
                ln = 1.05 * math.sin(math.pi * min(1, t * 0.86 + 0.1)) ** 0.7
                tang = (spine[i + 1] - spine[i - 1]).normalized()
                for q in (-1, 1):
                    root = spine[i]
                    tipp = root + side * q * ln * 0.8 + tang * ln * 0.5 + Vector((0, -ln * r.uniform(0.35, 0.6), 0))
                    w_ = tang * 0.058
                    vs += [tuple(root - w_), tuple(root + w_), tuple((root + tipp) / 2 + w_ * 0.9 + Vector((0, 0.05, 0))), tuple(tipp), tuple((root + tipp) / 2 - w_ * 0.9 + Vector((0, 0.05, 0)))]
                    fs.append([n, n + 1, n + 2, n + 3, n + 4])
                    n += 5
            tube('sp', [tuple(spine[0]), tuple(spine[13]), tuple(spine[26])], 0.025, 5, n=6, mat=frond)
        mesh_obj('fronds', vs, fs, frond, smooth=False, fix=False)
        for k in range(5):
            sphere('nut', tuple(tip + Vector((r.uniform(-0.3, 0.3), -0.3, r.uniform(-0.3, 0.3)))), 0.16, 10, 8, mat=trunk)

    for x, z, h, lean, sd in ((-8.7, -3.4, 9.6, 0.24, 1), (-10.6, -1.6, 7.2, -0.12, 2), (-14, -5, 9.8, 0.1, 3), (10.6, -3.6, 8.6, -0.2, 4), (12.6, -1.4, 6.6, 0.12, 5), (17, -5, 9.4, -0.06, 6), (-20, -3, 8, 0.1, 7)):
        palm(x, z, h, lean, sd)
    # The hut.
    wood_ = principled('wood', '#6a4426', 0.7)
    th = principled('thatch', '#7a6238', 0.95)
    noise_bump(th, 9, 1, 0.12, (1, 1, 0.12), 3)
    lit = emission('lit', '#ffb85c', 9)
    hx, hz = -5.0, -4.4
    hy = float(shore(np.array(hx), np.array(hz)))
    bx(4.4, 0.2, 3.4, (hx, hy + 0.5, hz), wood_)
    for q in (-2, 2):
        for w_ in (-1.5, 1.5):
            tube('post', [(hx + q, hy - 0.5, hz + w_), (hx + q, hy + 3.1, hz + w_)], 0.09, 8, curve=False, mat=wood_)
    lathe('roof', [(3.1, 2.75), (2.9, 2.95), (1.6, 4.05), (0.35, 5.0), (0, 5.15)], (hx, hy, hz), seg=28, mat=th)
    bx(3.4, 1.0, 0.3, (hx, hy + 1.1, hz + 1.2), wood_)
    bx(3.8, 0.1, 0.6, (hx, hy + 1.65, hz + 1.25), wood_)
    lantern(hx, hy + 2.45, hz + 0.2, 0.3, silk('hl', '#ffa030', 5), wood_)
    point('hut', (hx, hy + 2.3, hz + 0.9), '#ffb05a', 230, 0.3)
    point('hut2', (hx + 0.6, hy + 4.6, hz + 6), '#ffb872', 260, 0.6)
    ends = [(hx + 2.4, hy + 2.8, hz + 1.5), (1.2, 3.4, -4.0), (4.9, 3.5, -3.6), (9.3, 4.2, -3.4)]
    for px, py, pz in ends[1:3]:
        tube('pole', [(px, -0.2, pz), (px, py + 0.1, pz)], 0.05, 6, curve=False, mat=wood_)
    for a_, b_ in zip(ends, ends[1:]):
        for k in range(10):
            t = (k + 0.5) / 10
            p = [a_[i] + (b_[i] - a_[i]) * t for i in range(3)]
            p[1] -= 0.55 * math.sin(math.pi * t)
            sphere('bulb', tuple(p), 0.07, 10, 8, mat=lit)
            if k % 3 == 1:
                point('bp', (p[0], p[1] - 0.15, p[2]), '#ffb866', 9, 0.1)
        tube('wire', [(a_[0] + (b_[0] - a_[0]) * t / 6, a_[1] + (b_[1] - a_[1]) * t / 6 - 0.55 * math.sin(math.pi * t / 6) + 0.07, a_[2] + (b_[2] - a_[2]) * t / 6) for t in range(7)], 0.012, 5, mat=wood_)
    # A small boat on the sand and two far islands.
    isl = fog(principled('isl', '#182c30', 0.95), '#30508c', 200, 1500, 0.8, 0.4)
    for x, z, r, h in ((-190, -900, 150, 62), (330, -1100, 210, 80), (60, -1250, 120, 34)):
        terrain(lambda px, pz, x=x, z=z, r=r, h=h: h * np.exp(-((px - x) / r) ** 2 * 2.2 - ((pz - z) / 60) ** 2) * (0.7 + 0.6 * fbm(px / 40, pz / 40, 5, 5)) - 2, x - r * 2, x + r * 2, z + 120, z - 120, 160, 30, isl)
    # Moon on the water: a real light, low behind the sea.
    d = Vector((0.23, 0.24, -1)).normalized() * 1500
    o = sphere('moonlight', tuple(d), 26, 24, 16, mat=emission('ml', '#ffe9c4', 60))
    o.visible_camera = False
    area('key', (120, 170, -170), (0, 2, -6), (30, 30), '#bcd0ff', 1.6e5)
    area('soft', (-50, 60, 60), (0, 2, -10), (40, 40), '#86a4e4', 22000)
    a = render()
    sky_free = (a.mean(-1) < 0.5).astype(np.float32)
    return moon(stars(a, 90, 0.38, 0.4, (0.665, 0.165, 0.05)), 0.665, 0.165, 0.023, mask=sky_free)


def aurora():
    """Snow mountains over a frozen lake with northern lights."""
    camera((0, 16, 0), (0, 14.5, -100), 44, ASPECT)
    sky([(0, '#28496a'), (0.08, '#17325a'), (0.3, '#0a1a3a'), (0.6, '#050d22')], 0.7)
    snow = principled('snow', '#dfe8f4', 0.75)
    by_slope(snow, '#e6eef8', '#39465c', 0.52, 0.72, 0.35, 0.03)
    noise_bump(snow, 0.06, 0.7, 5, detail=9)
    fog(snow, '#1c3a60', 200, 1500, 0.7, 0.5)

    def mount(x, z):
        r = fbm(x / 260 + 1.3, z / 240 + 4, 15, 7, True)
        peaks = 205 * np.exp(-((x + 78) / 120) ** 2) + 165 * np.exp(-((x - 150) / 110) ** 2) + 120 * np.exp(-((x - 20) / 70) ** 2) + 170 * np.exp(-((x + 330) / 130) ** 2) + 190 * np.exp(-((x - 400) / 140) ** 2)
        env = np.exp(-((z + 640) / 170) ** 2)
        return (peaks * (0.42 + 0.95 * r) + 60 * r) * env * 0.5 - 5

    terrain(mount, -760, 760, -330, -980, 1100, 460, snow)
    ice = principled('ice', '#0b1c2c', 0.12, Specular_IOR_Level=0.7)
    noise_bump(ice, 0.12, 0.25, 0.3, (1, 1, 1), 7)
    quad('ice', [(-900, 0, 20), (900, 0, 20), (900, 0, -520), (-900, 0, -520)], mat=ice)
    bank = principled('bank', '#dbe6f4', 0.8)
    noise_bump(bank, 0.3, 0.6, 0.6, detail=6)

    def shore(x, z):
        near = 4.4 * np.clip((np.abs(x + 4 - 7 * np.exp(-((z + 78) / 26) ** 2)) - 22 - 8 * fbm(z / 20, x * 0 + 2, 5, 3)) / 40, 0, 1) ** 0.8 * np.clip((z + 200) / 60, 0, 1)
        far = 9 * np.exp(-((z + 330) / 40) ** 2)
        return near * 2.2 + far - 0.35 + 0.5 * fbm(x / 9, z / 9, 3, 4)

    terrain(shore, -330, 330, 5, -380, 560, 420, bank)
    pm = principled('pine', '#17322c', 0.9)
    by_slope(pm, '#c9d8ea', '#122a25', 0.42, 0.72)
    fog(pm, '#1c3a60', 150, 900, 0.6, 0.5)
    pts = []
    for _ in range(5200):
        z = -28 - rnd.random() ** 1.2 * 320
        x = rnd.uniform(-1, 1) * (36 + -z * 0.62)
        y = float(shore(np.array(x), np.array(z)))
        if y < 1.3 or (abs(x + 16) < 12 and -92 < z < -52):
            continue
        pts.append((x, y - 0.3, z, rnd.uniform(6, 13)))
    pines(pts, pm)
    # Cabin on the left shore.
    wall = principled('log', '#4c2f1c', 0.8)
    noise_bump(wall, 2.4, 0.8, 0.1, (0.05, 0.05, 1), 1)
    lit = emission('lit', '#ffb04c', 10)
    cap = principled('cap', '#e8f0fa', 0.8)
    cx, cz = -13.5, -78
    cy = max(0.4, float(shore(np.array(cx), np.array(cz))))
    ps = [place(box('cab', 8, 3.4, 6, 0.05, mat=wall), (0, 1.8, 0)), mesh_obj('g', [(-4, 3.5, 2.95), (4, 3.5, 2.95), (0, 6.6, 2.95), (-4, 3.5, -2.95), (4, 3.5, -2.95), (0, 6.6, -2.95)], [[0, 1, 2], [5, 4, 3]], wall, smooth=False)]
    for q in (-1, 1):
        ps.append(place(place(box('r', 6.0, 0.5, 7.4, 0.2, mat=cap), (0, 0, 0), rz=-q * 0.66), (q * 2.15, 5.15, 0)))
    for q, w_, h_, y_ in ((-2.3, 1.4, 1.4, 2.1), (2.3, 1.4, 1.4, 2.1), (0, 1.2, 2.5, 1.5)):
        ps.append(place(box('w', w_, h_, 0.1, 0.02, mat=lit), (q, y_, 3.02)))
        ps.append(place(box('f', 0.09, h_, 0.14, 0.01, mat=wall), (q, y_, 3.06)))
    for p in ps:
        place(p, (cx, cy, cz), 0.3)
    point('c1', (cx + 2, cy + 2.2, cz + 7), '#ffac52', 1500, 0.4)
    # Curtains of light: tall ribbons that glow at their lower edge, green to violet.
    am = bpy.data.materials.new('aurora')
    am.use_nodes = True
    nt = am.node_tree
    nt.nodes.clear()
    at = nt.nodes.new('ShaderNodeVertexColor')
    at.layer_name = 'Col'
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs[1].default_value = 1.0
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    add = nt.nodes.new('ShaderNodeAddShader')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(at.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], add.inputs[0])
    nt.links.new(tr.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], o.inputs[0])
    s.cycles.transparent_max_bounces = 24
    green, teal, violet = np.array([0.10, 1.0, 0.42]), np.array([0.05, 0.62, 0.75]), np.array([0.52, 0.14, 0.86])
    for i, (z, y0, hh, amp, ph, p) in enumerate(((-1500, 300, 520, 170, 0.0, 1.0), (-1750, 420, 640, 210, 1.7, 0.7), (-2100, 330, 700, 260, 3.6, 0.5), (-1350, 480, 460, 120, 5.0, 0.42))):
        nu, nv = 1500, 40
        u = np.linspace(0, 1, nu)
        x = -1700 + 3400 * u
        zc = z + amp * np.sin(u * 9 + ph) + amp * 0.45 * np.sin(u * 23 + ph * 2)
        base = y0 + 90 * np.sin(u * 5 + ph) + 40 * np.sin(u * 13 + ph)
        ray = 0.35 + 0.95 * fbm(u * 60, u * 0 + i, 50 + i, 4) ** 1.5 * (0.5 + 0.9 * fbm(u * 260, u * 0 + i, 60 + i, 2))
        env = np.clip(fbm(u * 4.5 + ph, u * 0, 70 + i, 2) * 2.3 - 0.45, 0, 1)
        v = np.linspace(0, 1, nv)
        U, V_ = np.meshgrid(u, v)
        pos = np.stack([np.broadcast_to(x, U.shape) + 120 * V_, base[None] + hh * V_ * (0.7 + 0.6 * ray[None]), np.broadcast_to(zc, U.shape)], -1)
        fall = np.clip(V_ / 0.07, 0, 1) * np.exp(-V_ * 3.0) * np.clip((1 - V_) / 0.3, 0, 1)
        mixv = np.clip(V_ * 1.9, 0, 1)[..., None]
        col = np.where(mixv < 0.5, green + (teal - green) * mixv * 2, teal + (violet - teal) * (mixv * 2 - 1))
        c = col * (fall * ray[None] * env[None] * p)[..., None]
        ob = raw_mesh('aur', pos.reshape(-1, 3), grid_faces(nu, nv), am)
        ca = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set('color', np.concatenate([c, np.ones((*c.shape[:2], 1))], -1).astype(np.float32).ravel())
        ob.visible_shadow = False
    area('glow', (-60, 420, -300), (0, 0, -420), (300, 200), '#7ff0c0', 7e5)
    area('moon', (-300, 260, 60), (30, 60, -600), (60, 60), '#b9ccff', 1.7e6)
    return stars(render(), 420, 0.36, 0.5, size=1.0)


def neon():
    """A dense skyline with neon edges, seen across the water."""
    camera((0, 17, 0), (0, 21, -100), 44, ASPECT)
    sky([(0, '#7a2f8c'), (0.06, '#4b2a86'), (0.2, '#1d1f5c'), (0.55, '#090c2c')], 0.6)
    quad('bay', [(-600, 0, 10), (600, 0, 10), (600, 0, -190), (-600, 0, -190)], mat=water('#05070f', 0.08, 0.6, 0.4, (0.35, 1.5, 1), 0.12))
    quad('land', [(-700, 0.8, -186), (700, 0.8, -186), (700, 0.8, -900), (-700, 0.8, -900)], mat=principled('land', '#0a0b14', 0.9))
    haze = '#43237a'
    fc = [fog(facade(f'f{i}', b, l, cw, ch, w_, p), haze, 230, 620, 0.8, 0.4) for i, (b, l, cw, ch, w_, p) in enumerate((
        ('#1c2340', 0.34, 1.9, 2.7, '#ffcf8a', 0.3), ('#221c44', 0.26, 1.6, 2.5, '#8fd6ff', 0.32), ('#181e38', 0.42, 2.2, 3.0, '#ffe2b4', 0.24), ('#2a1d44', 0.3, 1.7, 2.6, '#ff9ad2', 0.28)))]
    neons = [fog(emission('n', c, p), haze, 260, 700, 0.7, 0.4) for c, p in (('#ff2bbd', 7), ('#19e3ff', 7), ('#8a4bff', 8), ('#ffb02e', 6), ('#22ffb0', 5))]
    dark = fog(principled('dk', '#12152a', 0.5), haze, 230, 620, 0.8, 0.4)

    def tower(x, z, w, d, h, kind, m, n1, n2):
        y = 0.8
        if kind == 0:  # plain slab with lit edges
            bx(w, h, d, (x, y + h / 2, z), m)
            for q in (-1, 1):
                bx(0.35, h, 0.35, (x + q * w / 2, y + h / 2, z + d / 2), n1)
            bx(w + 0.4, 0.5, d + 0.4, (x, y + h, z), n1)
        elif kind == 1:  # setbacks
            for k, (sw, a, b) in enumerate(((1, 0, 0.55), (0.76, 0.55, 0.82), (0.5, 0.82, 1))):
                bx(w * sw, h * (b - a), d * sw, (x, y + h * (a + b) / 2, z), m)
                bx(w * sw + 0.5, 0.45, d * sw + 0.5, (x, y + h * b, z), n1 if k % 2 else n2)
            tube('mast', [(x, y + h, z), (x, y + h * 1.17, z)], 0.3, 6, curve=False, mat=dark)
            sphere('tip', (x, y + h * 1.17, z), 0.6, 8, 6, mat=neons[0])
        elif kind == 2:  # round tower with rings
            lathe('round', [(0, 0), (w / 2, 0), (w / 2, h * 0.94), (w * 0.4, h), (0, h)], (x, y, z), seg=36, mat=m)
            for k in range(5):
                lathe('ring', [(w / 2 + 0.02, -0.25), (w / 2 + 0.3, -0.25), (w / 2 + 0.3, 0.25), (w / 2 + 0.02, 0.25)], (x, y + h * (0.3 + 0.16 * k), z), seg=36, mat=n2)
        else:  # slab with a tall glowing sign (blank bands, no text)
            bx(w, h, d, (x, y + h / 2, z), m)
            for k in range(6):
                bx(w * 0.16, h * 0.05, 0.4, (x - w * 0.3, y + h * (0.45 + 0.075 * k), z + d / 2 + 0.2), neons[(k + int(abs(x))) % 5])
            bx(w * 0.5, 0.4, 0.4, (x + w * 0.1, y + h * 0.92, z + d / 2 + 0.2), n2)

    layout = [(-23, -232, 13, 88), (-8, -262, 14, 66), (-38, -250, 15, 58), (-55, -240, 13, 74), (9, -240, 11, 50), (27, -236, 14, 96), (43, -255, 13, 70), (58, -238, 15, 54), (75, -262, 14, 84), (-73, -258, 14, 92), (-92, -240, 15, 60), (94, -244, 15, 66), (-112, -262, 16, 80), (113, -255, 15, 92), (17, -300, 16, 82), (-30, -310, 16, 104), (48, -315, 16, 110), (-62, -320, 17, 112), (82, -325, 17, 98)]
    for i, (x, z, w, h) in enumerate(layout):
        tower(x, z, w, w * 0.9, h, (1, 3, 2, 0)[i % 4], fc[i % 4], neons[(i * 2) % 5], neons[(i * 2 + 1) % 5])
    for i in range(74):
        x = -210 + 420 * i / 73 + rnd.uniform(-3, 3)
        near = i % 2
        z = (-206 if near else -350) - rnd.random() * 22
        h = rnd.uniform(9, 30) if near else rnd.uniform(40, 96)
        w = rnd.uniform(6, 11)
        bx(w, h, 9, (x, 0.8 + h / 2, z), fc[(i * 3) % 4])
        if near and rnd.random() < 0.75:
            bx(w * rnd.uniform(0.35, 0.8), rnd.uniform(0.5, 1.5), 0.3, (x, 0.8 + h * rnd.uniform(0.6, 0.95), z + 4.8), rnd.choice(neons))
        elif rnd.random() < 0.4:
            bx(w + 0.3, 0.5, 9.3, (x, 0.8 + h, z), rnd.choice(neons))
    # Waterfront: rail of lights and an elevated line with a lit train.
    for i in range(120):
        sphere('l', (-150 + 300 * i / 119, 2.6, -188), 0.3, 8, 6, mat=neons[3] if i % 3 else neons[1])
    bx(420, 1.0, 3.4, (0, 9.5, -197), dark)
    for i in range(26):
        bx(1.2, 9, 1.4, (-160 + i * 13, 5, -197), dark)
    bx(420, 0.22, 0.2, (0, 10.1, -195.2), neons[1])
    for k in range(6):
        bx(13.4, 2.6, 2.6, (-52 + k * 14, 11.6, -197), dark, 0.3)
        bx(12.4, 0.95, 2.7, (-52 + k * 14, 11.8, -197), neons[3])
    area('mag', (-60, 40, -120), (0, 30, -240), (60, 30), '#ff4bd0', 60000)
    area('cy', (80, 40, -120), (20, 30, -240), (60, 30), '#33d6ff', 60000)
    a = render()
    a = moon(stars(a, 40, 0.18, 0.3, (0.655, 0.09, 0.05)), 0.655, 0.09, 0.017, (1.0, 0.86, 0.94), 2.2, 1.0, mask=(a.mean(-1) < 0.12).astype(np.float32))
    # Bloom of the neon.
    from PIL import Image, ImageFilter
    hot = np.clip(a - 0.9, 0, 4) / 4
    for r, p in ((0.004, 0.55), (0.014, 0.5)):
        b = np.stack([np.asarray(Image.fromarray((hot[..., c] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r * W)), np.float32) / 255 * 4 for c in range(3)], -1)
        a = a + b * p
    return a


a = {'rain': rain, 'halong': halong, 'sapa': sapa, 'hoian': hoian, 'fuji': fuji, 'beach': beach, 'aurora': aurora, 'neon': neon}[NAME]()
save_rgb(out, tone(a))
print('view', NAME, (W, H))
