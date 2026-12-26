"""Hanoi at night for the window: Hoan Kiem Lake with Turtle Tower, trees, street lights and a calm skyline.

    python city.py <workDir> <out.png> [width] [samples]

Rendered once as a flat plate that sits behind the window. The moon is the NASA LROC colour map (public domain).
"""
import os
import random
import sys

import bpy
import numpy as np

from lib import *  # noqa: F403

work, out = map(os.path.abspath, sys.argv[1:3])
W = int(sys.argv[3]) if len(sys.argv) > 3 else 700
spp = int(sys.argv[4]) if len(sys.argv) > 4 else 32
ASPECT = 7.5 / 4.6  # the plate is 7.5 x 4.6 m behind the window
rnd = random.Random(5)
s = reset(int(os.environ.get('THREADS', '6')))
cam = camera((0, 26, 0), (0, 25.2, -100), 38.8, ASPECT)

# Sky: deep blue, a little lighter and warmer near the city.
w = bpy.data.worlds.new('sky')
s.world = w
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes['Background']
tc = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
ramp = nt.nodes.new('ShaderNodeValToRGB')
els = ramp.color_ramp.elements
els[0].position, els[0].color = 0.0, lin('#2c4a78')
els[1].position, els[1].color = 0.3, lin('#0b1c3c')
e = els.new(0.08)
e.color = lin('#1b3766')
nt.links.new(tc.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], ramp.inputs[0])
nt.links.new(ramp.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 0.75

# Water.
water = principled('water', '#050d18', 0.06, Specular_IOR_Level=0.6)
nw = water.node_tree
geo = nw.nodes.new('ShaderNodeNewGeometry')
mp = nw.nodes.new('ShaderNodeMapping')
mp.inputs['Scale'].default_value = (0.35, 1.5, 1)
n1 = node(water, 'ShaderNodeTexNoise', Scale=0.55, Detail=5)
bump = node(water, 'ShaderNodeBump', Strength=0.35, Distance=0.12)
nw.links.new(geo.outputs['Position'], mp.inputs['Vector'])
nw.links.new(mp.outputs[0], n1.inputs['Vector'])
nw.links.new(n1.outputs[0], bump.inputs['Height'])
nw.links.new(bump.outputs[0], nw.nodes['Principled BSDF'].inputs['Normal'])
quad('water', [(-600, 0, 0), (600, 0, 0), (600, 0, -330), (-600, 0, -330)], mat=water)
bank = principled('bank', '#0b140e', 0.95)
quad('bank', [(-700, 0.6, -330), (700, 0.6, -330), (700, 0.6, -1200), (-700, 0.6, -1200)], mat=bank)

# Trees along the shore: lumpy crowns, lit from below by the lamps.
tree = principled('tree', '#1c3420', 0.9)
noise_bump(tree, 0.7, 1.0, 1.2)
noise_color(tree, '#0f2115', '#2a4a28', 0.4)


def crown(x, y, z, r, k):
    o = sphere('t', (x, y, z), (r * 1.15, r * 0.85, r), 14, 10, mat=tree)
    for v in o.data.vertices:
        d = 1 + 0.2 * math.sin(v.co.x * 1.3 + k) * math.sin(v.co.z * 1.7 + k * 2) * math.sin(v.co.y * 1.1 + k)
        c = V(x, y, z)
        v.co = c + (v.co - c) * d


for i in range(190):
    x = -330 + 660 * (i + rnd.random()) / 190
    z = -340 - rnd.random() * 40
    r = rnd.uniform(6, 11)
    crown(x, r * 0.9 + rnd.uniform(3, 7), z, r, i)

# Street lamps and their light.
for i in range(74):
    x = -300 + 600 * (i + 0.95 * rnd.random()) / 74
    z = -333 - rnd.random() * 3
    y = rnd.uniform(3.6, 5.2)
    sphere('lamp', (x, y, z), rnd.uniform(0.35, 0.62), 10, 8, mat=emission('l', rnd.choice(['#ffb45a', '#ffc57a', '#ff9f45']), rnd.uniform(16, 34)))
    if i % 2 == 0:
        point('lp', (x, y + 1, z + 2.5), '#ffb060', 2600, 0.6)

# Buildings: plain volumes with a window grid; a share of the windows is lit.


def facade(name, base, lit, cw, ch, warm):
    m = principled(name, base, 0.8)
    nt = m.node_tree
    g = nt.nodes.new('ShaderNodeNewGeometry')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(g.outputs['Position'], sp.inputs[0])

    def math_(op, a, b=None):
        q = nt.nodes.new('ShaderNodeMath')
        q.operation = op
        nt.links.new(a, q.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)):
                q.inputs[1].default_value = b
            else:
                nt.links.new(b, q.inputs[1])
        return q.outputs[0]

    ux = math_('ADD', sp.outputs['X'], sp.outputs['Y'])
    u = math_('DIVIDE', ux, cw)
    v = math_('DIVIDE', sp.outputs['Z'], ch)
    fu, fv = math_('FRACT', u), math_('FRACT', v)
    inside = math_('MULTIPLY', math_('MULTIPLY', math_('GREATER_THAN', fu, 0.24), math_('LESS_THAN', fu, 0.76)), math_('MULTIPLY', math_('GREATER_THAN', fv, 0.3), math_('LESS_THAN', fv, 0.78)))
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(math_('FLOOR', u), comb.inputs[0])
    nt.links.new(math_('FLOOR', v), comb.inputs[1])
    wn = nt.nodes.new('ShaderNodeTexWhiteNoise')
    nt.links.new(comb.outputs[0], wn.inputs['Vector'])
    on = math_('LESS_THAN', wn.outputs['Value'], lit)
    power = math_('MULTIPLY', math_('MULTIPLY', inside, on), math_('ADD', math_('MULTIPLY', wn.outputs['Value'], 6 / max(lit, 0.01)), 1.2))
    b = nt.nodes['Principled BSDF']
    b.inputs['Emission Color'].default_value = lin(warm)
    nt.links.new(math_('MULTIPLY', power, 0.42), b.inputs['Emission Strength'])
    return m


mats = [facade('f0', '#33435c', 0.2, 2.6, 3.4, '#ffc87e'), facade('f1', '#3d4c66', 0.3, 3.2, 3.6, '#ffd9a0'), facade('f2', '#2b3a54', 0.13, 2.4, 3.2, '#ffbf70')]
layout = [(-190, 26, 38), (-150, 20, 34), (-128, 24, 26), (-97, 30, 44), (-68, 20, 26), (-42, 26, 36), (-17, 17, 25), (4, 20, 50), (27, 20, 27), (50, 24, 19), (74, 20, 25), (97, 26, 41), (126, 24, 30), (155, 28, 47), (192, 24, 32)]
for i, (x, bw, h) in enumerate(layout):
    z = -470 - rnd.random() * 60
    k = 1.35
    m = mats[i % 3]
    place(box('b', bw * k, h * k, 24, 0.3, mat=m), (x * k, h * k / 2, z))
    roof = principled('roof', '#3a4760', 0.8)
    place(box('r', bw * k * 0.5, 5, 12, 0.2, mat=roof), (x * k + rnd.uniform(-3, 3), h * k + 2.5, z))
for i in range(46):
    x = -300 + 600 * i / 46 + rnd.uniform(-5, 5)
    h = rnd.uniform(14, 34)
    place(box('b', rnd.uniform(11, 22), h, 14, 0.2, mat=mats[i % 3]), (x, h / 2, -415 - rnd.random() * 40))
area('citymoon', (-120, 320, 60), (0, 20, -420), (60, 60), '#9db8ff', 1.5e6)

# Turtle Tower on its islet.
stone = principled('stone', '#d9b98a', 0.85)
noise_color(stone, '#b58f62', '#ead0a2', 0.9)
trim = principled('trim', '#c79c67', 0.85)
glow = emission('inner', '#ffa640', 1.7)
TX, TZ, SC = -10.6, -215, 2.45


def T(x, y, z):
    return (TX + x * SC, 1.3 + y * SC, TZ + z * SC)


def arch_wall(w, h, n, aw, ah, y0, z, turn):
    """Wall of width w with n arched openings; `turn` = quarter turns about the tower axis."""
    seg = 8
    vs, fs = [], []

    def add(poly):
        i = len(vs)
        for x, y in poly:
            px, pz = x, z
            for _ in range(turn):
                px, pz = pz, -px
            vs.append(T(px, y0 + y, pz))
        fs.append(list(range(i, i + len(poly))))

    cell_ = w / n
    for k in range(n):
        x0 = -w / 2 + k * cell_
        cx = x0 + cell_ / 2
        l, r = cx - aw / 2, cx + aw / 2
        spring = ah - aw / 2
        add([(x0, 0), (l, 0), (l, h), (x0, h)])
        add([(r, 0), (x0 + cell_, 0), (x0 + cell_, h), (r, h)])
        arc = [(cx + aw / 2 * math.cos(math.pi * (1 - i / seg)), spring + aw / 2 * math.sin(math.pi * (1 - i / seg))) for i in range(seg + 1)]
        add([(l, h)] + [(l, spring)] + arc[1:-1] + [(r, spring), (r, h)])
    mesh_obj('aw', vs, fs, stone, smooth=False)


def tier(y, w, d, h, nx, nz, aw, ah):
    arch_wall(w, h, nx, aw, ah, y, d / 2, 0)
    arch_wall(w, h, nx, aw, ah, y, d / 2, 2)
    arch_wall(d, h, nz, aw, ah, y, w / 2, 1)
    arch_wall(d, h, nz, aw, ah, y, w / 2, 3)
    core = box('core', (w - 1.3) * SC, (h - 0.2) * SC, (d - 1.3) * SC, 0.02, mat=glow)
    place(core, T(0, y + h / 2, 0))
    for oy, ex, th in ((h, 0.55, 0.22), (h + 0.22, 0.95, 0.14), (h + 0.36, 0.35, 0.3)):
        place(box('cornice', (w + ex) * SC, th * SC, (d + ex) * SC, 0.03, mat=trim), T(0, y + oy + th / 2, 0))
    for cx in (-1, 1):
        for cz in (-1, 1):
            place(box('post', 0.42 * SC, 0.75 * SC, 0.42 * SC, 0.03, mat=trim), T(cx * w / 2, y + h + 0.8, cz * d / 2))


tier(0, 6.6, 5.0, 3.2, 3, 2, 1.15, 2.3)
tier(4.0, 5.1, 3.9, 2.7, 3, 2, 0.95, 1.9)
tier(7.5, 3.7, 2.9, 2.2, 1, 1, 1.05, 1.6)
# Top pavilion with a curved roof.
place(box('top', 2.0 * SC, 1.5 * SC, 1.8 * SC, 0.03, mat=stone), T(0, 11.1, 0))
vs, fs = [], []
N = 10
for i in range(5):
    t = i / 4
    half = 1.75 * (1 - t) ** 1.25 + 0.12
    y = 11.8 + 1.35 * t
    for k in range(4 * N):
        side, f = divmod(k, N)
        u = f / N * 2 - 1
        x, z = [(u, 1), (1, -u), (-u, -1), (-1, u)][side]
        lift = 0.42 * abs(u) ** 5 * (1 - t) ** 2
        vs.append(T(x * half, y + lift, z * half * 0.92))
for i in range(4):
    for k in range(4 * N):
        j = (k + 1) % (4 * N)
        fs.append([i * 4 * N + k, i * 4 * N + j, (i + 1) * 4 * N + j, (i + 1) * 4 * N + k])
mesh_obj('toproof', vs, fs, principled('tile', '#8a5a34', 0.8), smooth=False)
place(box('spire', 0.25, 1.1, 0.25, 0.02, mat=trim), T(0, 13.5, 0))
islet = principled('islet', '#1b2a16', 0.95)
noise_bump(islet, 2, 1, 0.4)
sphere('isle', (TX, -0.4, TZ), (33, 3.4, 17), 40, 16, mat=islet)
for i in range(44):
    a = rnd.random() * 6.28
    rr = rnd.uniform(0.62, 0.95)
    crown(TX + math.cos(a) * 29 * rr, 1.7, TZ + math.sin(a) * 15 * rr, rnd.uniform(1.1, 2.5), i)
for x, z, p in ((-15, 12, 1), (15, 12, 1), (0, 17, 0.9)):
    l = area('flood', (TX + x * 1.2, 1.6, TZ + z * 1.2), (TX, 16, TZ), (2.4, 1.2), '#ffb257', 7800 * p)

s.render.resolution_x, s.render.resolution_y = W, int(W / ASPECT)
s.cycles.samples = spp
s.cycles.use_denoising = True
s.cycles.denoiser = 'OPENIMAGEDENOISE'
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.filepath = out + '.exr'
bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(out + '.exr')
im.colorspace_settings.name = 'Non-Color'
a = img_array(im)[..., :3]
H = a.shape[0]
# Moon: the sub-earth disc of the lunar map, orthographic, with a soft glow. Placed for the window composition.
from PIL import Image  # noqa: E402

moon = np.asarray(Image.open(f'{work}/src/moon.jpg').convert('RGB'), np.float32) / 255
mh, mw = moon.shape[:2]
cx, cy, r = 0.64 * W, 0.38 * H, 0.0275 * W
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
dx, dy = (xx - cx) / r, (yy - cy) / r
rr = np.sqrt(dx * dx + dy * dy)
zz = np.sqrt(np.clip(1 - rr ** 2, 0, 1))
lon, lat = np.arctan2(dx, zz), np.arcsin(np.clip(-dy, -1, 1))
sx = np.clip(((lon / (2 * np.pi)) + 0.5) * mw, 0, mw - 1).astype(int)
sy = np.clip((0.5 - lat / np.pi) * mh, 0, mh - 1).astype(int)
disc = moon[sy, sx] ** 1.5 * np.array([1.0, 0.93, 0.8]) * 2.6 + 0.1
cov = np.clip((1 - rr) * r + 0.5, 0, 1)[..., None]
glowc = np.array([0.85, 0.88, 1.0]) * (0.1 * np.exp(-np.maximum(rr - 1, 0) * 1.5) + 0.035 * np.exp(-np.maximum(rr - 1, 0) * 0.35))[..., None]
a = (a + glowc) * (1 - cov) + disc * cov
# A few faint stars, away from the moon and above the roofs.
srng = np.random.default_rng(3)
for _ in range(60):
    x, y = int(srng.random() * W), int(srng.random() ** 1.3 * H * 0.45)
    if rr[y, x] > 2.4:
        a[y, x] += srng.random() ** 2 * 0.35 + 0.05
save_rgb(out, tone(a), quality=86)
