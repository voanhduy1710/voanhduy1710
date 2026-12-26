"""The bookshelf over the skills: its own small model and its own textures, so the desk needs no new bake for it.

    python shelf.py <workDir> prepare                    model and unwrap: shelf.blend, shelf-raw.glb
    python shelf.py <workDir> look <out.png> [width] [samples]     quick path-traced look
    python shelf.py <workDir> bake [scale] [samples]     shelf.webp, shelf-low.webp, shelfwall.webp, shelf.glb in <workDir>/shelf

The room's own lights and glowing skills shine on it (scene.py); a warm strip of light over the shelf is added here. `shelfwall` is
the piece of wall behind it with the shelf's shadow and warm light, laid over the baked wall by the site (soft at its edges).
"""
import math
import os
import random
import subprocess
import sys
import time

import bpy  # first: it provides bmesh and mathutils
import bmesh
import numpy as np
from PIL import Image

import bake as B
import scene as S
import spines
from lib import *  # noqa: F403

SIZE = (1536, 1536)
CX, W, D, T = 0.1375, 2.095, 0.176, 0.028  # middle, length, depth and thickness of the board
Y = 2.69  # its upper face; the brackets end above the titles of the skills (their frames reach up to 2.575)
FRONT = S.WALL_Z + D
PATCH = dict(x0=-1.09, x1=1.33, y0=2.5, y1=3.18)  # the piece of wall
G = 'shelf'
VIEWS = [(0.12, 2.2, 3.0), (0.12, 2.3, 6.5), (0, 2.6, 4.35), (-0.44, 2.3, 1.6), (0.68, 2.3, 1.6), (1.735, 2.0, 1.4), (-0.2, 3.0, 5.0), (0.4, 2.0, 5.0)]


def spine_material(key, tmp):
    f = f'{tmp}/spine-{key}.png'
    spines.spine(key).save(f)
    m = principled(f'spine-{key}', '#ffffff', 0.5)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'txt'
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(f)
    t.image.pack()
    t.extension = 'EXTEND'
    nt.links.new(uv.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], b.inputs['Base Color'])
    noise_bump(m, 1500, 0.1, 0.0004)
    b.inputs['Specular IOR Level'].default_value = 0.35
    return m


def book(key, tmp, page, depth=0.138):
    """A hardback standing at the origin: left edge at x 0, foot at y 0, spine at z 0 towards the room. Returns its parts."""
    b = spines.BOOKS[key]
    w, h, t = b['thick'], b['high'], 0.0034
    cloth = principled(f'cloth-{key}', b['cover'], 0.6)
    noise_bump(cloth, 900, 0.12, 0.0005)
    ps = [place(box('cover', t, h, depth, 0.0012, mat=cloth, group=G), (x, h / 2, -depth / 2 - 0.006)) for x in (t / 2, w - t / 2)]
    ps.append(place(box('pages', w - 2 * t - 0.001, h - 0.008, depth - 0.008, 0.0006, mat=page, group=G), (w / 2, h / 2, -depth / 2 - 0.008)))
    # The spine: a flat arch, with a groove where it meets the covers.
    n = 12
    prof = [(0.0008, -0.0065)] + [(w / 2 - (w / 2 - 0.0008) * math.cos(math.pi * i / n), -0.004 + 0.0105 * math.sin(math.pi * i / n) ** 0.7) for i in range(n + 1)] + [(w - 0.0008, -0.0065)]
    ys = [0.0006, 0.002, h - 0.002, h - 0.0006]
    vs, fs = [], []
    for j, y in enumerate(ys):
        pull = 0.0014 if j in (0, 3) else 0
        vs += [(x, y, z - pull) for x, z in prof]
    k = len(prof)
    for j in range(3):
        for i in range(k - 1):
            fs.append([j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i])
    fs.append([i for i in range(k)][::-1])
    fs.append([3 * k + i for i in range(k)])
    ob = mesh_obj('spine', vs, fs, spine_material(key, tmp), G, fix=False)
    # Text and texture space run along the arch, in metres.
    run = np.concatenate([[0], np.cumsum([math.hypot(a[0] - c[0], a[1] - c[1]) for a, c in zip(prof[1:], prof)])])
    uv = ob.data.uv_layers.new(name='txt')
    for l in ob.data.loops:
        i, j = l.vertex_index % k, l.vertex_index // k
        uv.data[l.index].uv = (run[i] / run[-1], ys[j] / h)
    sharp(ob, 50)
    ob['run'], ob['h'] = float(run[-1]), h
    ps.append(ob)
    return ps


def move(parts, at, rz=0.0, ry=0.0):
    for p in parts:
        place(p, at, ry, 0.0, rz)


def fill_books(tmp):
    page = principled('pages', '#e6d8ba', 0.9)
    noise_color(page, '#cbb993', '#f0e6cf', 3, stretch=(160, 1, 1))
    r = random.Random(5)
    z = FRONT - 0.016

    def upright(x, keys, gap=0.0012):
        for k in keys:
            move(book(k, tmp, page), (x, Y, z - r.uniform(0, 0.006)), 0, r.uniform(-0.008, 0.008))
            x += spines.BOOKS[k]['thick'] + gap
        return x

    def leaning(x, key, angle):
        """Its head rests against the book on the left; `x` is that book's right edge."""
        b = spines.BOOKS[key]
        move(book(key, tmp, page), (x + b['high'] * math.sin(angle) + 0.001, Y, z - 0.004), angle)
        return x + b['high'] * math.sin(angle) + b['thick'] * math.cos(angle)

    def flat(x, keys):
        y = Y
        for k, dx in zip(keys, (0, 0.004, 0.012)):
            b = spines.BOOKS[k]
            # Face up: the head of the book to the left, so the title reads from left to right.
            move(book(k, tmp, page), (x + b['high'] + dx, y, z - r.uniform(0, 0.006)), math.pi / 2, r.uniform(-0.01, 0.01))
            y += b['thick'] + 0.0006
        return x + 0.297, y

    x = upright(-0.78, ('hp1', 'hp2', 'hp3', 'hp4', 'hp5', 'hp6', 'hp7'))
    x = leaning(x, 'rules', 0.15)
    globe(x + 0.105)
    x = upright(x + 0.205, ('thinking', 'sapiens', 'atomic'))
    x = upright(x + 0.035, ('ddia', 'fde', 'dwt', 'swd', 'pyda'))
    x, _ = flat(x + 0.03, ('homl', 'dl', 'clean'))
    x = upright(x + 0.026, ('aima',))
    print('books end at', round(x, 3))
    return x


def globe(x):
    """A small desk globe in old map colours on a brass stand."""
    R, z = 0.069, FRONT - 0.082
    im = Image.new('RGB', (1024, 512), '#6f8f8c')
    from PIL import ImageDraw
    d = ImageDraw.Draw(im)
    land = {  # rough outlines, longitude and latitude
        '#d9b775': [[(-168, 66), (-140, 70), (-95, 72), (-80, 63), (-65, 60), (-56, 52), (-66, 44), (-75, 36), (-81, 26), (-90, 30), (-97, 26), (-95, 18), (-87, 16), (-80, 8), (-92, 14), (-105, 20), (-115, 31), (-124, 41), (-128, 51), (-150, 60)]],
        '#c99a5b': [[(-78, 8), (-62, 10), (-50, 0), (-35, -7), (-40, -22), (-54, -34), (-65, -42), (-70, -54), (-74, -45), (-71, -18), (-81, -5)]],
        '#d3a862': [[(-17, 15), (-6, 35), (10, 37), (32, 31), (43, 12), (51, 11), (40, -4), (40, -16), (32, -28), (19, -34), (12, -17), (9, 4), (-8, 5)]],
        '#dfc48c': [[(-9, 37), (-9, 43), (2, 50), (8, 57), (5, 62), (20, 70), (45, 68), (75, 73), (105, 77), (140, 73), (178, 68), (162, 58), (143, 54), (135, 43), (127, 36), (121, 30), (109, 20), (105, 10), (100, 14), (92, 21), (80, 8), (72, 20), (62, 25), (57, 18), (44, 13), (35, 30), (36, 36), (26, 38), (18, 40), (12, 44), (3, 42)]],
        '#cfa263': [[(114, -22), (123, -17), (131, -12), (137, -13), (142, -11), (150, -23), (153, -32), (146, -39), (136, -35), (124, -33), (115, -34)]],
        '#e8dcc0': [[(-50, 60), (-22, 70), (-20, 80), (-55, 82), (-68, 77), (-54, 68)], [(-180, -70), (180, -70), (180, -90), (-180, -90)]],
    }
    at = lambda p: ((p[0] + 180) / 360 * 1024, (90 - p[1]) / 180 * 512)
    for c, polys in land.items():
        for p in polys:
            d.polygon([at(q) for q in p], fill=c, outline='#8a6236')
    for i in range(12):
        d.line([(i * 1024 / 12, 0), (i * 1024 / 12, 512)], fill='#7d9a94', width=1)
    f = f'{TMP}/globe.png'
    im.save(f)
    m = principled('globe', '#ffffff', 0.34, Coat_Weight=0.3)
    nt = m.node_tree
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'txt'
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(f)
    t.image.pack()
    nt.links.new(uvn.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    seg, rings = 40, 24
    vs, fs, uvs = [], [], []
    turn = -0.35  # Europe and Africa to the front
    for i in range(rings + 1):
        th = i / rings * math.pi
        for k in range(seg + 1):
            ph = k / seg * math.tau
            vs.append((R * math.sin(th) * math.sin(ph + turn), R * math.cos(th), R * math.sin(th) * math.cos(ph + turn)))
            uvs.append((k / seg + 0.5, 1 - i / rings))
    for i in range(rings):
        for k in range(seg):
            a = i * (seg + 1) + k
            fs.append([a, a + seg + 1, a + seg + 2, a + 1])
    ob = mesh_obj('globe', vs, fs, m, G, fix=False)
    uv = ob.data.uv_layers.new(name='txt')
    for l in ob.data.loops:
        uv.data[l.index].uv = uvs[l.vertex_index]
    brass = BRASS
    cy = Y + 0.026 + R + 0.012
    ring = tube('arc', [(0 + (R + 0.0065) * math.sin(a), (R + 0.0065) * math.cos(a), 0) for a in np.linspace(-0.05, math.pi + 0.05, 25)], 0.0028, 10, curve=False, mat=brass, group=G)
    pins = [sphere('pin', (0, s * (R + 0.007), 0), 0.0055, 14, 10, mat=brass, group=G) for s in (-1, 1)]
    for p in [ob, ring, *pins]:
        place(p, (x, cy, z), 0, 0, -0.41)
    lathe('foot', [(0, 0), (0.044, 0), (0.045, 0.004), (0.041, 0.009), (0.02, 0.013), (0.009, 0.019), (0.006, 0.03), (0, 0.03)], (x, Y, z), seg=40, mat=brass, group=G)


def pilea(x):
    """A small plant with round leaves in a glazed pot."""
    r = random.Random(11)
    z = FRONT - 0.075
    glaze = principled('glaze', '#d9cdb8', 0.3, Coat_Weight=0.4)
    noise_color(glaze, '#cbbda4', '#e9dfcb', 40)
    lathe('pot', [(0, 0), (0.036, 0), (0.039, 0.004), (0.047, 0.066), (0.049, 0.07), (0.047, 0.074), (0.043, 0.072), (0.042, 0.062), (0, 0.06)], (x, Y, z), seg=44, mat=glaze, group=G)
    lathe('soil', [(0, 0.0645), (0.0425, 0.064)], (x, Y, z), seg=24, mat=principled('soil', '#2a1c12', 0.95), group=G)
    stem = principled('stem', '#6d7a3a', 0.6)
    for i in range(30):
        a = i * 2.4 + r.uniform(-0.3, 0.3)
        k = (i + 0.5) / 30
        reach, up = 0.012 + 0.062 * k ** 0.8, 0.135 - 0.085 * k ** 1.5 + r.uniform(-0.008, 0.008)
        tip = (x + reach * math.cos(a) * 1.05, Y + 0.066 + up, min(z + reach * math.sin(a), FRONT + 0.02))
        tip = (tip[0], tip[1], max(tip[2], S.WALL_Z + 0.03))
        base = (x + 0.012 * math.cos(a), Y + 0.062, z + 0.012 * math.sin(a))
        mid = ((base[0] * 0.55 + tip[0] * 0.45), base[1] + up * 0.75, base[2] * 0.6 + tip[2] * 0.4)
        tube('stem', [base, mid, tip], 0.0011, 5, n=5, cap=False, mat=stem, group=G)
        R = r.uniform(0.016, 0.026) * (1.05 - 0.25 * (1 - k))
        g = r.uniform(0.75, 1.2)
        leafm = principled('leaf', tuple(np.clip(np.array(lin('#4d7a35')[:3]) * g, 0, 1)), 0.38, Coat_Weight=0.15)
        n = 18
        vs, fs = [(0, 0.0, 0)], []
        for q, bend in ((0.5, 0.0016), (1.0, -0.0018)):
            vs += [(R * q * math.cos(c), bend, R * q * math.sin(c)) for c in np.linspace(0, math.tau, n, endpoint=False)]
        for c in range(n):
            fs.append([0, 1 + (c + 1) % n, 1 + c])
            fs.append([1 + c, 1 + (c + 1) % n, 1 + n + (c + 1) % n, 1 + n + c])
        leaf = mesh_obj('leaf', vs, fs, leafm, G)
        # Leaves face the room and the light, the lower ones hang more.
        place(leaf, (0, 0, 0), 0, r.uniform(0.75, 1.2), 0)
        place(leaf, tip, math.atan2(math.cos(a), 1.6) * 0.8, 0, -math.cos(a) * 0.5 * k)


def build(work, tmp):
    global TMP, BRASS
    TMP = tmp
    src = f'{work}/src'
    S.room(src)
    S.certificates()
    S.skill_lights()
    BRASS = principled('shelfbrass', '#c08236', 0.27, 1.0)
    walnut = S.wood('shelfwood', src, '#7c4726', '#3a1e10', 1.5, 0.0, (0.3, 0.5))
    place(box('board', W, T, D, 0.004, mat=walnut, group=G), (CX, Y - T / 2, S.WALL_Z + D / 2))
    # A thin brass line along its front edge, and three brackets between the titles.
    place(box('line', W - 0.012, 0.0036, 0.002, 0.0006, mat=BRASS, group=G), (CX, Y - T / 2, FRONT + 0.0006))
    for x in (CX - W / 2 + 0.075, 0.12, CX + W / 2 - 0.075):
        place(box('plate', 0.018, 0.046, 0.005, 0.0015, mat=BRASS, group=G), (x, Y - T - 0.023, S.WALL_Z + 0.003))
        tube('bracket', [(x, Y - T - 0.04, S.WALL_Z + 0.008), (x, Y - T - 0.031, S.WALL_Z + 0.06), (x, Y - T - 0.011, S.WALL_Z + 0.115), (x, Y - T - 0.0045, S.WALL_Z + 0.15)], 0.0045, 12, mat=BRASS, group=G)
        place(box('rest', 0.014, 0.004, 0.13, 0.0012, mat=BRASS, group=G), (x, Y - T - 0.002, S.WALL_Z + 0.075))
    pilea(-0.848)
    end = fill_books(tmp)
    # A bookend: a brass ball on a dark stone.
    stone = principled('stone', '#20242b', 0.24, Coat_Weight=0.3)
    noise_color(stone, '#171a20', '#3b4048', 26, detail=8)
    x = end + 0.036
    place(box('stone', 0.062, 0.062, 0.075, 0.003, mat=stone, group=G), (x, Y + 0.031, FRONT - 0.068))
    sphere('ball', (x, Y + 0.062 + 0.0285, FRONT - 0.068), 0.03, 40, 26, mat=BRASS, group=G)
    S.lights()
    # Warm light from above the shelf, on the books and softly on the wall behind them.
    area('strip', (CX, 3.36, -0.12), (CX, 2.78, -0.63), (2.1, 0.08), '#ffbf7c', 9.5, spread=math.radians(130))


def unwrap(ob):
    """Texture space by size, the spines as flat strips; what no view of the site can see gets none."""
    me = ob.data
    hid = me.attributes['hidden'].data
    for p in me.polygons:
        p.hide = hid[p.index].value == 1
    B.select([ob])
    keep = me.attributes['strip'].data
    uv = me.uv_layers['bake'].data
    strips = {li: tuple(uv[li].uv) for p in me.polygons if keep[p.index].value for li in p.loop_indices}
    me.uv_layers.active = me.uv_layers['bake']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = me.uv_layers['bake'].data
    for li, v in strips.items():
        uv[li].uv = v
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = me.uv_layers['bake'].data
    w = me.attributes['weight'].data
    for p in me.polygons:
        for li in p.loop_indices:
            uv[li].uv = (uv[li].uv[0] * w[p.index].value, uv[li].uv[1] * w[p.index].value)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=0.002, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    n = 0
    uv = me.uv_layers['bake'].data
    hid = me.attributes['hidden'].data  # leaving edit mode made new lists
    for p in me.polygons:
        if hid[p.index].value == 1:
            n += 1
            for li in p.loop_indices:
                uv[li].uv = (-2.0, -2.0)
        p.hide = False
    print('shelf', len(me.polygons), 'faces,', n, 'never seen')


WEIGHT = {'spine': 1.0, 'cover': 0.35, 'pages': 0.3, 'board': 0.34, 'line': 0.34, 'plate': 0.7, 'bracket': 0.7, 'rest': 0.4, 'leaf': 0.9, 'stem': 0.5, 'pot': 0.8, 'soil': 0.3, 'globe': 0.9, 'arc': 0.8, 'pin': 0.8, 'foot': 0.7, 'stone': 0.7, 'ball': 0.9}


def prepare(work, out):
    reset()
    build(work, out)
    camera(*CAMERA)
    B.VIEWS[:] = VIEWS
    obs = [o for o in bpy.data.objects if o.type == 'MESH' and o.get('group') == G]
    for o in obs:
        if o.name.split('.')[0] in ('leaf', 'soil'):
            B.face_viewer(o, V(*CAMERA[0]))
    bpy.context.view_layer.update()
    for o in obs:
        key = o.name.split('.')[0]
        hidden = B.unseen(o, False)
        me = o.data
        if not me.uv_layers.get('txt'):
            me.uv_layers.new(name='txt')
        lay = me.uv_layers.new(name='bake')
        if key == 'spine':
            for a, b in zip(lay.data, me.uv_layers['txt'].data):
                a.uv = (b.uv[0] * o['run'], b.uv[1] * o['h'])
        for name, kind, v in (('hidden', 'INT', [int(i in hidden) for i in range(len(me.polygons))]), ('weight', 'FLOAT', [WEIGHT[key]] * len(me.polygons)), ('strip', 'INT', [int(key == 'spine' and i < len(me.polygons) - 2) for i in range(len(me.polygons))])):
            me.attributes.new(name, kind, 'FACE').data.foreach_set('value', v)
    ob = join(obs, G)
    unwrap(ob)
    bpy.ops.wm.save_as_mainfile(filepath=f'{out}/shelf.blend', compress=True)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    hid = bm.faces.layers.int['hidden']
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[hid]], context='FACES')
    me = bpy.data.meshes.new(G)
    bm.to_mesh(me)
    bm.free()
    me.uv_layers.remove(me.uv_layers['txt'])
    for a in ('hidden', 'weight', 'strip'):
        me.attributes.remove(me.attributes[a])
    me.materials.clear()
    o = bpy.data.objects.new('shelf__shelf', me)
    bpy.context.collection.objects.link(o)
    B.select([o])
    bpy.ops.export_scene.gltf(filepath=f'{out}/shelf-raw.glb', export_format='GLB', use_selection=True, export_normals=False, export_materials='NONE', export_animations=False, export_yup=True, export_extras=False, export_attributes=False)


CAMERA = ((CX, 2.35, 3.2), (CX, 2.45, -0.6), 27, 2.0)


def bake_image(ob, w, h, kind, samples, layer='bake', **kw):
    s = bpy.context.scene
    im = bpy.data.images.new(kind, w, h, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    for m in {m for m in ob.data.materials if m}:
        nt = m.node_tree
        n = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage')
        n.name, n.image = 'BAKE', im
        nt.nodes.active = n
    ob.data.uv_layers.active = ob.data.uv_layers[layer]
    B.select([ob])
    s.cycles.samples = samples
    bpy.ops.object.bake(type=kind, margin=6, margin_type='EXTEND', use_clear=True, **kw)
    return img_array(im)[..., :3]


def full(ob, w, h, spp):
    color = bake_image(ob, w, h, 'COMBINED', spp)
    albedo = bake_image(ob, w, h, 'DIFFUSE', 4, pass_filter={'COLOR'})
    normal = bake_image(ob, w, h, 'NORMAL', 4, normal_space='OBJECT') * 2 - 1
    return denoise(color, albedo, normal)


def bake(out, scale, spp):
    t = time.time()
    bpy.ops.wm.open_mainfile(filepath=f'{out}/shelf.blend')
    s = bpy.context.scene
    s.render.threads = int(os.environ.get('THREADS', '6'))
    s.cycles.use_adaptive_sampling = False
    s.render.bake.view_from = 'ACTIVE_CAMERA'
    ob = bpy.data.objects[G]
    res = full(ob, int(SIZE[0] * scale), int(SIZE[1] * scale), spp)
    np.save(f'{out}/shelf.npy', res.astype(np.float16))
    save_rgb(f'{out}/shelf.png', tone(res))
    print('shelf baked', round(time.time() - t), 's', flush=True)
    # The wall behind: with the shelf and without it.
    p = PATCH
    wall = bpy.data.materials['wall']
    z = S.WALL_Z + 0.0004
    q = quad('patch', [(p['x0'], p['y0'], z), (p['x1'], p['y0'], z), (p['x1'], p['y1'], z), (p['x0'], p['y1'], z)], mat=wall, group='wall')
    rec = bpy.data.lights['fill'].id_data and next(o for o in bpy.data.objects if o.name.startswith('fill')).light_linking.receiver_collection
    rec.objects.link(q)
    rec.collection_objects[-1].light_linking.link_state = 'EXCLUDE'
    w, h = 512, int(512 * (p['y1'] - p['y0']) / (p['x1'] - p['x0']))
    with_ = full(q, w, h, spp * 2)
    ob.hide_render = True
    bpy.data.objects['strip'].hide_render = True
    without = full(q, w, h, spp * 2)
    np.savez(f'{out}/patch.npz', a=with_.astype(np.float32), b=without.astype(np.float32))
    print('wall baked', round(time.time() - t), 's')


def pack(out, wall_webp, glb):
    im = Image.open(f'{out}/shelf.png').convert('RGB')
    im.save(f'{out}/shelf.webp', quality=84, method=6)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{out}/shelf-low.webp', quality=84, method=6)
    # The site's wall picture, plus what the shelf changes: fits without a seam. Soft at the edges all the same.
    f = np.load(f'{out}/patch.npz')
    h, w = f['a'].shape[:2]
    p = PATCH
    big = Image.open(wall_webp).convert('RGB')
    box_ = [(p['x0'] + 5) / 10 * big.width, (1 - p['y1'] / 5) * big.height, (p['x1'] + 5) / 10 * big.width, (1 - p['y0'] / 5) * big.height]
    base = np.asarray(big.resize((w, h), Image.BICUBIC, box=box_)).astype(np.float32) / 255
    rgb = np.clip(base + np.asarray(tone(f['a'])) - np.asarray(tone(f['b'])), 0, 1)
    x, y = np.linspace(0, 1, w)[None], np.linspace(0, 1, h)[:, None]
    e = lambda v, k: np.clip(np.minimum(v, 1 - v) / k, 0, 1)
    a = e(x, 0.05) * e(y, 0.14)
    a = a * a * (3 - 2 * a)
    Image.fromarray((np.dstack([rgb, a]) * 255).round().astype(np.uint8), 'RGBA').save(f'{out}/shelfwall.webp', quality=90, method=6)
    tool = os.environ.get('GLTFPACK', 'gltfpack')
    subprocess.run(['node', tool, '-i', f'{out}/shelf-raw.glb', '-o', glb, '-cc', '-kn', '-km', '-kv', '-vp', '16', '-vtf'], check=True)
    for n in ('shelf.webp', 'shelf-low.webp', 'shelfwall.webp'):
        print(n, os.path.getsize(f'{out}/{n}') // 1024, 'KB')
    print('shelf.glb', os.path.getsize(glb) // 1024, 'KB')


def look(work, out, to, width, spp):
    s = reset(int(os.environ.get('THREADS', '6')))
    build(work, out)
    camera(*CAMERA)
    s.render.resolution_x, s.render.resolution_y = width, int(width / CAMERA[3])
    s.cycles.samples = spp
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.filepath = to + '.exr'
    s.render.use_border = True
    s.render.border_min_x, s.render.border_max_x, s.render.border_min_y, s.render.border_max_y = 0, 1, 0.42, 0.98
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(to + '.exr')
    im.colorspace_settings.name = 'Non-Color'
    save_rgb(to, tone(img_array(im)), dither=False)


if __name__ == '__main__':
    work = os.path.abspath(sys.argv[1])
    out = f'{work}/shelf'
    os.makedirs(out, exist_ok=True)
    if sys.argv[2] == 'prepare':
        prepare(work, out)
    elif sys.argv[2] == 'look':
        look(work, out, os.path.abspath(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 1000, int(sys.argv[5]) if len(sys.argv) > 5 else 12)
    elif sys.argv[2] == 'bake':
        bake(out, float(sys.argv[3]) if len(sys.argv) > 3 else 1.0, int(sys.argv[4]) if len(sys.argv) > 4 else 48)
    else:
        pack(out, os.path.abspath(sys.argv[3]), f'{out}/shelf.glb')
