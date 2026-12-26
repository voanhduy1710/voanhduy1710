"""Helpers for the views from the window (views.py, abroad.py): the command line, sky, fog, meshes, stars, moon, render.

    python views.py|abroad.py <workDir> <name> <out.png> [width] [samples]

The window shows the picture's middle: the left pane spans about 0.2 to 0.49 of its width, the right pane 0.51 to 0.8.
"""
import os
import random
import sys

import bpy
import numpy as np

from lib import *  # noqa: F403

work, NAME, out = os.path.abspath(sys.argv[1]), sys.argv[2], os.path.abspath(sys.argv[3])
W = int(sys.argv[4]) if len(sys.argv) > 4 else 700
spp = int(sys.argv[5]) if len(sys.argv) > 5 else 24
ASPECT = 2048 / 1544
H = int(round(W / ASPECT))
rnd = random.Random(7)
nrg = np.random.default_rng(7)
s = reset(int(os.environ.get('THREADS', '6')))


# ---------------------------------------------------------------- helpers

def vnoise(x, y, seed=0):
    """Smooth value noise in [0, 1] on arrays."""
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)

    def h(a, b):
        n = (a * 374761393 + b * 668265263 + seed * 1442695041) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535
    return (h(xi, yi) * (1 - fx) + h(xi + 1, yi) * fx) * (1 - fy) + (h(xi, yi + 1) * (1 - fx) + h(xi + 1, yi + 1) * fx) * fy


def fbm(x, y, seed=0, octaves=5, ridged=False):
    x, y = np.asarray(x, float), np.asarray(y, float)
    a, t, n = 0.5, 0, 0
    for o in range(octaves):
        v = vnoise(x * 2 ** o + 17.3 * o, y * 2 ** o - 9.1 * o, seed + o)
        t = t + a * ((1 - np.abs(2 * v - 1)) ** 2 if ridged else v)
        n += a
        a *= 0.5
    return t / n


def sky(stops, strength=1.0):
    """Vertical gradient; stops = [(sin of elevation, colour)]."""
    s['sky'] = [q for p, c in stops for q in (p, *lin(c)[:3])]
    s['sky_strength'] = strength
    w = bpy.data.worlds.new('sky')
    s.world = w
    w.use_nodes = True
    nt = w.node_tree
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    r = nt.nodes.new('ShaderNodeValToRGB')
    e = r.color_ramp.elements
    e[0].position, e[0].color = stops[0][0], lin(stops[0][1])
    e[1].position, e[1].color = stops[-1][0], lin(stops[-1][1])
    for p, c in stops[1:-1]:
        e.new(p).color = lin(c)
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], r.inputs[0])
    nt.links.new(r.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = strength


def fog(m, color, near, far, most=0.95, strength=1.0):
    """Mixes a material towards a haze colour with the distance from the camera."""
    nt = m.node_tree
    o = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    src = o.inputs[0].links[0].from_socket
    cd = nt.nodes.new('ShaderNodeCameraData')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.interpolation_type = 'SMOOTHSTEP'
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value, mr.inputs['To Max'].default_value = near, far, most
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs[0].default_value = lin(color)
    e.inputs[1].default_value = strength
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(cd.outputs['View Distance'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], mix.inputs[0])
    nt.links.new(src, mix.inputs[1])
    nt.links.new(e.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], o.inputs[0])
    return m


def water(color='#050d18', rough=0.06, scale=0.55, strength=0.35, stretch=(0.35, 1.5, 1), dist=0.12):
    m = principled('water', color, rough, Specular_IOR_Level=0.6)
    noise_bump(m, scale, strength, dist, stretch, 5)
    return m


def by_slope(m, flat, steep, lo=0.55, hi=0.8, mottled=0.0, scale=0.2):
    """Colour from the surface slope: `flat` on top, `steep` on cliffs."""
    nt = m.node_tree
    g = nt.nodes.new('ShaderNodeNewGeometry')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ')
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = lo, lin(steep)
    r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = hi, lin(flat)
    nt.links.new(g.outputs['Normal'], sp.inputs[0])
    z = sp.outputs['Z']
    if mottled:
        n = node(m, 'ShaderNodeTexNoise', Scale=scale, Detail=6)
        nt.links.new(g.outputs['Position'], n.inputs['Vector'])
        ma = nt.nodes.new('ShaderNodeMath')
        ma.operation = 'MULTIPLY_ADD'
        ma.inputs[1].default_value = mottled
        nt.links.new(n.outputs[0], ma.inputs[0])
        nt.links.new(z, ma.inputs[2])
        sub = nt.nodes.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        sub.inputs[1].default_value = mottled / 2
        nt.links.new(ma.outputs[0], sub.inputs[0])
        z = sub.outputs[0]
    nt.links.new(z, r.inputs[0])
    nt.links.new(r.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    return m


def raw_mesh(name, v, f, mat, smooth=True):
    """Mesh from arrays (web axes): vertices N x 3, faces M x 3 or M x 4."""
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, np.float32)
    f = np.asarray(f, np.int32)
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1).ravel())
    me.loops.add(f.size)
    me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, f.size, f.shape[1], dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(f), smooth))
    me.materials.append(mat)
    me.update(calc_edges=True)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def grid_faces(nu, nv):
    a = np.arange((nv - 1) * nu).reshape(nv - 1, nu)[:, :-1].ravel()
    return np.stack([a, a + 1, a + nu + 1, a + nu], -1)


def terrain(fn, x0, x1, z0, z1, nx, nz, mat, smooth=True):
    """Height field y = fn(x, z); z0 is the near edge."""
    x, z = np.meshgrid(np.linspace(x0, x1, nx), z0 + (z1 - z0) * np.linspace(0, 1, nz) ** 1.35)
    return raw_mesh('terrain', np.stack([x, fn(x, z), z], -1).reshape(-1, 3), grid_faces(nx, nz), mat, smooth)


def pines(points, mat, layers=6, seg=9):
    """Conifers as ragged stacked cones in one mesh; points = [(x, y, z, height)]."""
    vs, fs, n = [], [], 0
    for x, y, z, h in points:
        for k in range(layers):
            t = k / layers
            r = h * 0.2 * (1 - t) ** 0.85 + h * 0.012
            y0, y1 = y + h * (0.1 + 0.86 * t), y + h * (0.1 + 0.86 * t + 0.3 * (1 - t * 0.55))
            a = np.linspace(0, 2 * np.pi, seg * 2, endpoint=False) + rnd.random() * 6
            rr = r * np.where(np.arange(seg * 2) % 2, 0.62, 1.0) * nrg.uniform(0.82, 1.18, seg * 2)
            dip = np.where(np.arange(seg * 2) % 2, 0.04, 0.0) * h
            vs.append(np.stack([x + np.cos(a) * rr, y0 + dip, z + np.sin(a) * rr], -1))
            vs.append([[x, min(y1, y + h), z]])
            i = np.arange(seg * 2)
            fs.append(np.stack([n + i, n + (i + 1) % (seg * 2), np.full(seg * 2, n + seg * 2)], -1))
            n += seg * 2 + 1
    return raw_mesh('pines', np.concatenate(vs), np.concatenate(fs), mat, False)


def facade(name, base, lit, cw, ch, warm, power=0.42):
    """City wall with a window grid, a share of the windows lit (as in city.py)."""
    m = principled(name, base, 0.7)
    nt = m.node_tree
    g = nt.nodes.new('ShaderNodeNewGeometry')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(g.outputs['Position'], sp.inputs[0])

    def op(kind, a, b=None):
        q = nt.nodes.new('ShaderNodeMath')
        q.operation = kind
        nt.links.new(a, q.inputs[0])
        if isinstance(b, (int, float)):
            q.inputs[1].default_value = b
        elif b is not None:
            nt.links.new(b, q.inputs[1])
        return q.outputs[0]

    u = op('DIVIDE', op('ADD', sp.outputs['X'], sp.outputs['Y']), cw)
    v = op('DIVIDE', sp.outputs['Z'], ch)
    fu, fv = op('FRACT', u), op('FRACT', v)
    inside = op('MULTIPLY', op('MULTIPLY', op('GREATER_THAN', fu, 0.2), op('LESS_THAN', fu, 0.8)), op('MULTIPLY', op('GREATER_THAN', fv, 0.28), op('LESS_THAN', fv, 0.78)))
    c = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(op('FLOOR', u), c.inputs[0])
    nt.links.new(op('FLOOR', v), c.inputs[1])
    wn = nt.nodes.new('ShaderNodeTexWhiteNoise')
    nt.links.new(c.outputs[0], wn.inputs['Vector'])
    on = op('MULTIPLY', op('LESS_THAN', wn.outputs['Value'], lit), op('ADD', op('MULTIPLY', wn.outputs['Value'], 6 / max(lit, 0.01)), 1.2))
    b = nt.nodes['Principled BSDF']
    b.inputs['Emission Color'].default_value = lin(warm)
    nt.links.new(op('MULTIPLY', op('MULTIPLY', inside, on), power), b.inputs['Emission Strength'])
    return m


def bx(w, h, d, at, mat, bevel=0.02, ry=0.0):
    return place(box('b', w, h, d, bevel, mat=mat), at, ry)


def lantern(x, y, z, r, mat, cap):
    """Round silk lantern with ribs, caps and a tassel."""
    lathe('lantern', [(0.12 * r, -0.86 * r), (0.62 * r, -0.68 * r), (0.93 * r, -0.3 * r), (r, 0), (0.93 * r, 0.3 * r), (0.62 * r, 0.68 * r), (0.12 * r, 0.86 * r)], (x, y, z), seg=18, mat=mat)
    for q in (-0.92, 0.92):
        lathe('cap', [(0, -0.09 * r), (0.32 * r, -0.09 * r), (0.32 * r, 0.09 * r), (0, 0.09 * r)], (x, y + q * r, z), seg=12, mat=cap)
    tube('tassel', [(x, y - r, z), (x, y - 1.75 * r, z)], 0.07 * r, 5, curve=False, mat=mat)


def crown(x, y, z, r, mat, seed):
    """The leafy head of a tree: a lumpy closed surface."""
    nu, nv = 90, 60
    T_, P_ = np.meshgrid(np.linspace(0, 2 * np.pi, nu), np.linspace(0, np.pi, nv))
    d = np.stack([np.cos(T_) * np.sin(P_), np.cos(P_), np.sin(T_) * np.sin(P_)], -1)
    n = fbm(d[..., 0] * 2.2 + seed * 7, d[..., 1] * 2.2 + d[..., 2] * 1.7, seed, 3) + 0.55 * fbm(d[..., 0] * 9 + seed, d[..., 1] * 9 + d[..., 2] * 7, seed + 5, 3)
    rr = r * (0.35 + 0.85 * n)
    return raw_mesh('crown', (d * rr[..., None] * np.array([1.15, 0.85, 1.0]) + np.array([x, y, z])).reshape(-1, 3), grid_faces(nu, nv), mat)


def silk(name, color, strength):
    """Glowing paper or silk: brighter in the middle, coloured at the edge."""
    m = emission(name, color, strength)
    nt = m.node_tree
    e = next(n for n in nt.nodes if n.type == 'EMISSION')
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.35
    r = nt.nodes.new('ShaderNodeValToRGB')
    hot = [min(1, c * 0.6 + k) for c, k in zip(lin(color)[:3], (0.4, 0.22, 0.08))]
    r.color_ramp.elements[0].color = (*hot, 1)
    r.color_ramp.elements[1].color = lin(color)
    r.color_ramp.elements[1].position = 0.75
    nt.links.new(lw.outputs['Facing'], r.inputs[0])
    nt.links.new(r.outputs[0], e.inputs[0])
    return m


def open_sky():
    """The sky as the camera sees it, on its own (H x W x 3)."""
    q = np.array(s['sky']).reshape(-1, 4)
    r = np.array(s.camera.matrix_world.to_3x3())
    t = np.tan(s.camera.data.angle / 2)
    x, y = ((xx + 0.5) / W * 2 - 1) * t * ASPECT, (1 - (yy + 0.5) / H * 2) * t
    up = (r[2, 0] * x + r[2, 1] * y - r[2, 2]) / np.sqrt(1 + x * x + y * y)
    return np.stack([np.interp(up, q[:, 0], q[:, k]) for k in (1, 2, 3)], -1) * s['sky_strength']


def shoot(high):
    """Renders and reads the picture back (colour and coverage)."""
    s.render.resolution_x, s.render.resolution_y = W, high
    s.cycles.samples = spp
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.filepath = out + '.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(out + '.exr')
    im.colorspace_settings.name = 'Non-Color'
    a = img_array(im)
    os.remove(out + '.exr')
    return a


TOP = 0.25  # how much a picture grows upwards with the environment variable TOP=<finished picture>
LAP = 24  # rows drawn twice, to blend the two


def render_top(deck):
    """Only a strip above the picture, seen by the same camera: for a view whose rock or stars reach its upper edge. `deck(sky, first row)`
    draws its sky."""
    global H, yy, xx
    up = int(H * TOP)
    c = s.camera.data
    yy, xx = np.mgrid[-up:LAP, 0:W].astype(np.float32)
    sky_ = open_sky()
    c.angle = 2 * np.arctan(np.tan(c.angle / 2) * (H + up) / H)
    c.shift_y = up / 2 / (H + up)
    s.render.use_border = True
    s.render.border_min_x, s.render.border_max_x, s.render.border_max_y, s.render.border_min_y = 0, 1, 1, 1 - (up + LAP) / (H + up)
    a = shoot(H + up)[:up + LAP]
    H = up + LAP
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    return a[..., :3] + deck(sky_, -up) * (1 - a[..., 3:4])


def join_top(strip, whole):
    """Sets the strip (after the tone curve) over the finished picture and saves both as one."""
    from PIL import Image
    old = np.asarray(Image.open(whole).convert('RGB'), np.float32) / 255
    k = np.linspace(0, 1, LAP)[:, None, None]
    print('difference where they meet', float(np.abs(strip[-LAP:] - old[:LAP]).mean()))
    save_rgb(out, np.concatenate([strip[:-LAP], strip[-LAP:] * (1 - k) + old[:LAP] * k, old[LAP:]]))


def render(deck=None, above=None):
    """The picture before the tone curve. With `deck` the sky is left out of the render, drawn by `deck(sky)` (stars, moon)
    and put behind everything, so no star shines through a roof. `above`: the same for the strip over the picture (`render_top`)."""
    s.render.film_transparent = deck is not None
    if os.environ.get('TOP'):
        return render_top(above)
    if os.environ.get('PART'):  # only this part of the picture (left, top, right, bottom in shares), to paste into an older one
        s.render.use_border = True
        q = [float(v) for v in os.environ['PART'].split(',')]
        s.render.border_min_x, s.render.border_max_y, s.render.border_max_x, s.render.border_min_y = q[0], 1 - q[1], q[2], 1 - q[3]
    a = shoot(H)
    if deck is None:
        return a[..., :3]
    return a[..., :3] + deck(open_sky()) * (1 - a[..., 3:4])


yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def stars(a, n, bottom, power=0.4, clear=None, size=1.0):
    """Faint stars above the line `bottom` (share of the height), only where the sky is dark."""
    k = W / 2048
    for _ in range(n):
        x, y = nrg.random() * W, nrg.random() ** 1.2 * H * bottom
        if clear and np.hypot(x - clear[0] * W, y - clear[1] * H) < clear[2] * W:
            continue
        r = max(0.55, (0.55 + nrg.random() ** 6 * 1.2) * size * k * 1.4)
        x0, x1, y0, y1 = int(max(0, x - 4)), int(min(W, x + 5)), int(max(0, y - 4)), int(min(H, y + 5))
        d = np.hypot(xx[y0:y1, x0:x1] - x, yy[y0:y1, x0:x1] - y)
        tint = np.array([1, 0.94, 0.86]) if nrg.random() < 0.4 else np.array([0.84, 0.92, 1])
        a[y0:y1, x0:x1] += (np.exp(-(d / r) ** 2) * (nrg.random() ** 2.2 * power + 0.05))[..., None] * tint
    return a


def moon(a, u, v, size, tint=(1.0, 0.93, 0.8), power=2.6, halo=1.0, mask=None):
    """The NASA lunar colour map as a disc (as in city.py). `mask` = where the sky is free (1) or covered (0)."""
    from PIL import Image
    m = np.asarray(Image.open(f'{work}/src/moon.jpg').convert('RGB'), np.float32) / 255
    mh, mw = m.shape[:2]
    r = size * W
    dx, dy = (xx - u * W) / r, (yy - v * H) / r
    rr = np.sqrt(dx * dx + dy * dy)
    zz = np.sqrt(np.clip(1 - rr ** 2, 0, 1))
    lon, lat = np.arctan2(dx, zz), np.arcsin(np.clip(-dy, -1, 1))
    sx = np.clip((lon / (2 * np.pi) + 0.5) * mw, 0, mw - 1).astype(int)
    sy = np.clip((0.5 - lat / np.pi) * mh, 0, mh - 1).astype(int)
    disc = m[sy, sx] ** 1.5 * np.array(tint) * power + 0.1
    cov = np.clip((1 - rr) * r + 0.5, 0, 1)[..., None]
    if mask is not None:
        cov = cov * mask[..., None]
    g = np.array([0.85, 0.88, 1.0]) * halo * (0.1 * np.exp(-np.maximum(rr - 1, 0) * 1.5) + 0.035 * np.exp(-np.maximum(rr - 1, 0) * 0.35))[..., None]
    return (a + g) * (1 - cov) + disc * cov


def many_boxes(name, items, mat):
    """One mesh of boxes; items = [(x, y, z, half w, half h, half d, turn)] with the middle of each box."""
    a = np.asarray(items, float)
    k = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
    p = k[None] * a[:, None, 3:6]
    c, n = np.cos(a[:, 6:7]), np.sin(a[:, 6:7])
    v = np.stack([p[..., 0] * c + p[..., 2] * n, p[..., 1], -p[..., 0] * n + p[..., 2] * c], -1) + a[:, None, :3]
    f = np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    return raw_mesh(name, v.reshape(-1, 3), (f[None] + 8 * np.arange(len(a))[:, None, None]).reshape(-1, 4), mat, False)


def painted(name, rough=0.9):
    """A surface that takes its colour from the mesh (attribute `Col`)."""
    m = principled(name, '#808080', rough)
    n = m.node_tree.nodes.new('ShaderNodeVertexColor')
    n.layer_name = 'Col'
    m.node_tree.links.new(n.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    return m


def paint(ob, col):
    c = np.concatenate([col.reshape(-1, 3), np.ones((col.size // 3, 1))], -1)
    ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.astype(np.float32).ravel())


def limbs(segs, mat, sides=6):
    """Tapered branches in one mesh; segs = [(from, to, radius, radius)]."""
    a, b = np.array([q[0] for q in segs]), np.array([q[1] for q in segs])
    r = np.array([q[2:] for q in segs])
    d = b - a
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    u = np.cross(d, np.where(np.abs(d[:, 1:2]) > 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]]))
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    w = np.cross(d, u)
    t = np.arange(sides) / sides * 2 * np.pi
    ring = u[:, None] * np.cos(t)[None, :, None] + w[:, None] * np.sin(t)[None, :, None]
    v = np.concatenate([a[:, None] + ring * r[:, :1, None], b[:, None] + ring * r[:, 1:, None]], 1)
    i = np.arange(sides)
    f = np.stack([i, (i + 1) % sides, (i + 1) % sides + sides, i + sides], -1)
    return raw_mesh('limbs', v.reshape(-1, 3), (f[None] + 2 * sides * np.arange(len(segs))[:, None, None]).reshape(-1, 4), mat)


def grow(at, way, length, r, depth, segs, twigs, lift=0.1):
    """A branch that bends, thins and splits; fills `segs` (for limbs) and `twigs` (where flowers or leaves sit)."""
    p, d = np.array(at, float), np.array(way, float)
    n = 4
    for k in range(n):
        d = d + nrg.normal(0, 0.17, 3) + np.array([0, lift * 0.35, 0])
        d /= np.linalg.norm(d)
        q = p + d * length / n
        r2 = r * 0.86
        segs.append((p, q, r, r2))
        if depth <= 1:
            twigs.append((p, q))
        p, r = q, r2
        if depth > 0 and k > 0:
            for _ in range(2 if k == n - 1 else 1):
                e = d + nrg.normal(0, 0.62, 3) + np.array([0, lift, 0])
                grow(p, e / np.linalg.norm(e), length * nrg.uniform(0.56, 0.76), r * 0.66, depth - 1, segs, twigs, lift)


def petals(twigs, per, size, spread, mat, tones, five=True):
    """Blossoms (five petals each) or leaves (single blades) in clusters along the twigs, every one turned its own way."""
    a, b = np.array([t[0] for t in twigs]), np.array([t[1] for t in twigs])
    i = np.repeat(np.arange(len(a)), per)
    n = len(i)
    knot = np.round(nrg.random((n, 1)) * 3) / 3  # they sit in bunches
    c = a[i] + (b - a)[i] * knot + nrg.normal(0, spread, (n, 3))
    f = nrg.normal(size=(n, 3)) + np.array([0, 0.3, 0.5])
    f /= np.linalg.norm(f, axis=1, keepdims=True)
    u = np.cross(f, nrg.normal(size=(n, 3)))
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    w = np.cross(f, u)
    m = 5 if five else 1
    s_ = size * nrg.uniform(0.75, 1.2, (n, 1, 1))
    t = np.arange(m) / m * 2 * np.pi
    ax = u[:, None] * np.cos(t)[None, :, None] + w[:, None] * np.sin(t)[None, :, None]
    sd = -u[:, None] * np.sin(t)[None, :, None] + w[:, None] * np.cos(t)[None, :, None]
    up = f[:, None]
    o = c[:, None]
    wide = 0.36 if five else 0.24
    v = np.stack([o + ax * s_ * 0.05, o + ax * s_ * 0.62 + sd * s_ * wide + up * s_ * 0.16, o + ax * s_ + up * s_ * 0.3, o + ax * s_ * 0.62 - sd * s_ * wide + up * s_ * 0.16], 2)
    ob = raw_mesh('petals', v.reshape(-1, 3), np.arange(n * m * 4).reshape(-1, 4), mat, False)
    k = nrg.random((n, 1, 1, 1)) ** 1.4
    lo, hi = (np.array(lin(q)[:3]) for q in tones)
    col = np.broadcast_to(lo + (hi - lo) * k, (n, m, 4, 3)).copy()
    if five:
        col[:, :, 0] *= np.array([0.86, 0.5, 0.6])  # deeper pink at the heart
    paint(ob, col)
    return ob
