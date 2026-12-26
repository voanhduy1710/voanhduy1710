"""Builds the night desk in Blender (bpy). Every mesh gets a custom property `group` (which texture it is baked into)
and optionally `part` (separate node in the exported file; default = the group name)."""
import json
import math
import os
import random

import bpy
import numpy as np
from mathutils import Vector

import cat
from lib import *  # noqa: F403

DESK_Y = 0.75
DESK_W, DESK_D, DESK_CZ = 3.66, 1.14, 0.045
WALL_Z = -0.75
CAM = (0.0, 2.6, 4.35)
LOOK = (0.0, 1.385, -0.47)
VFOV = 27.2
WIN = dict(x0=-3.3, x1=-1.1, y0=0.93, y1=3.35)
MON_X = (-0.425, 0.685)
MON_Y, MON_Z, MON_TURN, MON_TILT = 1.285, -0.33, 0.1, -0.1
SCREEN = (1.03, 0.644)
# The certificate frames: middle and the proportions (width / height) of the picture inside. All the same size with the same gaps; the
# site lays wider certificates on a mat. The last one waits for a certificate still in progress. The site takes these from meta.json.
LETTER = 792 / 612
CERTS = [(1.735 + dx * 0.315, 2.2 - row * 0.262, LETTER) for row, xs in enumerate(((-1, 0, 1), (-1, 0, 1), (-0.5, 0.5))) for dx in xs]
FRAME_W, FRAME_B, PIC_W = 0.295, 0.024, 0.235
PAPER = dict(at=(-1.07, DESK_Y + 0.0025, 0.265), ry=0.17, w=0.35, h=0.485)
AMBER, TEAL = '#ff9a1f', '#14d6b4'
# The tech skills on the wall: four groups (the README's skill categories), each a row of lit glass balls next to each other.
# `n` is only for the bake: the site draws the balls it has logos for, centred on x.
SKILLS = dict(z=-0.65, r=0.066, pitch=0.185, rows=[(-0.44, 2.41, 'amber', 4), (0.68, 2.41, 'teal', 4), (-0.44, 2.118, 'amber', 5), (0.68, 2.118, 'teal', 5)])
# Two example pipelines below them: glass plates with a few lit tiles (middle x, y and size of a plate; the tiles' x from its middle).
PIPES = dict(z=-0.7, w=0.98, h=0.262, r=0.036, plates=[(-0.44, 1.815), (0.68, 1.815)], tiles=[(-0.395, -0.095, 0.145, 0.385), (-0.36, -0.12, 0.12, 0.36)])
GITHUB = dict(at=(1.665, DESK_Y, -0.02), ry=-0.3)
LAMP_AIM = (0.33, -0.84, 0.43)


def tex_image(path, colorspace='sRGB'):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = colorspace
    return im


def wood(name, src, tint, dark, scale=1.0, rot=0.0, rough=(0.28, 0.5), spec=0.5):
    """Walnut from the Poly Haven scan, projected from world position, tinted darker and redder."""
    m = principled(name, '#5a3018', 0.4)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale, scale, scale)
    mp.inputs['Rotation'].default_value = (0, 0, rot)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])

    def image(file, cs):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = tex_image(os.path.join(src, file), cs)
        t.projection = 'BOX'
        t.projection_blend = 0.1
        nt.links.new(mp.outputs[0], t.inputs['Vector'])
        return t

    d = image('wood_diff.jpg', 'sRGB')
    bw = nt.nodes.new('ShaderNodeRGBToBW')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.12
    ramp.color_ramp.elements[1].position = 0.42
    ramp.color_ramp.elements[0].color = lin(dark)
    ramp.color_ramp.elements[1].color = lin(tint)
    nt.links.new(d.outputs[0], bw.inputs[0])
    nt.links.new(bw.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], b.inputs['Base Color'])
    r = image('wood_rough.jpg', 'Non-Color')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = rough
    nt.links.new(r.outputs[0], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], b.inputs['Roughness'])
    bump = node(m, 'ShaderNodeBump', Strength=0.12, Distance=0.002)
    nt.links.new(bw.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], b.inputs['Normal'])
    b.inputs['Specular IOR Level'].default_value = spec
    return m


def screen_material(name, img):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = tex_image(img)
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs[1].default_value = 1.6
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'bake'
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(uv.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


# ---------------------------------------------------------------- pieces

def room(src):
    wall = principled('wall', '#1c2b49', 0.9)
    noise_color(wall, '#22354f', '#2c4462', scale=2.2, detail=6)
    noise_bump(wall, 140, 0.12, 0.002)
    x0, x1, y0, y1 = -5.0, 5.0, 0.0, 5.0
    w = WIN
    vs, fs = [], []
    for a, b, c, d in ((x0, w['x0'], y0, y1), (w['x1'], x1, y0, y1), (w['x0'], w['x1'], y0, w['y0']), (w['x0'], w['x1'], w['y1'], y1)):
        i = len(vs)
        vs += [(a, c, WALL_Z), (b, c, WALL_Z), (b, d, WALL_Z), (a, d, WALL_Z)]
        fs.append([i, i + 1, i + 2, i + 3])
    ob = mesh_obj('wall', vs, fs, wall, 'wall', smooth=False)
    uv = ob.data.uv_layers.new(name='bake')
    for l in ob.data.loops:
        p = ob.data.vertices[l.vertex_index].co
        uv.data[l.index].uv = ((p.x - x0) / (x1 - x0), (p.z - y0) / (y1 - y0))

    fr = principled('winframe', '#2b1b16', 0.42)
    noise_color(fr, '#22140f', '#38231b', 18, stretch=(1, 1, 0.2))
    cx, cy = (w['x0'] + w['x1']) / 2, (w['y0'] + w['y1']) / 2
    W, H = w['x1'] - w['x0'], w['y1'] - w['y0']

    def bar(x, y, bw, bh, d, z=0.0):
        place(box('bar', bw, bh, d, 0.006, mat=fr, group='room'), (x, y, WALL_Z + z))

    # Casing on the wall, then reveal, mullions and sill.
    bar(w['x1'] + 0.045, cy, 0.13, H + 0.2, 0.05, 0.02)
    bar(cx, w['y1'] + 0.05, W + 0.2, 0.13, 0.05, 0.02)
    bar(w['x1'] - 0.02, cy, 0.04, H, 0.2, -0.09)
    bar(cx, w['y1'] - 0.02, W, 0.04, 0.2, -0.09)
    bar(cx, w['y0'] + 0.02, W, 0.05, 0.2, -0.09)
    bar(-1.73, cy, 0.075, H, 0.07, -0.1)
    bar(cx, 2.44, W, 0.06, 0.06, -0.1)
    bar(cx, w['y0'] - 0.02, W + 0.3, 0.06, 0.26, 0.03)
    bar(cx, w['y0'] - 0.095, W + 0.22, 0.1, 0.05, 0.02)

    floor = principled('floor', '#4a2e1e', 0.45)
    noise_color(floor, '#38210f', '#573723', 6, stretch=(1, 14, 1))
    quad('floor', [(-5, 0, 3), (5, 0, 3), (5, 0, WALL_Z), (-5, 0, WALL_Z)], mat=floor, group='floor')
    sk = principled('skirting', '#16223a', 0.6)
    place(box('skirt', 10, 0.13, 0.03, 0.006, mat=sk, group='room'), (0, 0.065, WALL_Z + 0.016))


def desk(src):
    m = wood('walnut', src, '#8c6040', '#332117', scale=0.8, rough=(0.3, 0.5))
    top = slab('desk_top', DESK_W, DESK_D, 0.07, 0.13, bevel=0.022, bseg=5, seg=12, plane='xz', mat=m, group='desk')
    place(top, (0, DESK_Y - 0.035, DESK_CZ))
    # Unfolded UVs: the top as seen from above, with the edge folded outwards.
    me = top.data
    hw, hd, r = DESK_W / 2, DESK_D / 2, 0.13
    uv = me.uv_layers.new(name='bake')
    pts = []
    for v in me.vertices:
        x, y, z = v.co.x, v.co.z, -v.co.y - DESK_CZ
        drop = max(0.0, DESK_Y - y)
        # Outward direction in plan.
        qx, qz = max(abs(x) - (hw - r), 0) * math.copysign(1, x), max(abs(z) - (hd - r), 0) * math.copysign(1, z)
        n = math.hypot(qx, qz)
        if n > 1e-6:
            x += qx / n * drop
            z += qz / n * drop
        pts.append((x, z))
    ext_x, ext_z = hw + 0.08, hd + 0.08
    kill = []
    for p in me.polygons:
        if p.normal.z < -0.7:
            kill.append(p.index)
        for li in p.loop_indices:
            x, z = pts[me.loops[li].vertex_index]
            uv.data[li].uv = ((x + ext_x) / (2 * ext_x), (ext_z - z) / (2 * ext_z))
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in kill], context='FACES_ONLY')
    bm.to_mesh(me)
    bm.free()
    # Occluder closing the underside (not exported).
    under = quad('under', [(-1.75, DESK_Y - 0.066, 0.55), (1.75, DESK_Y - 0.066, 0.55), (1.75, DESK_Y - 0.066, -0.46), (-1.75, DESK_Y - 0.066, -0.46)], mat=m)
    under['group'] = ''
    leg = wood('legwood', src, '#6f4b32', '#281a12', scale=0.9, rough=(0.4, 0.6))
    place(box('apron', 3.1, 0.09, 0.03, 0.004, mat=leg, group='room'), (0, DESK_Y - 0.115, 0.44))
    for x, z in ((-1.5, 0.45), (1.5, 0.45), (-1.42, -0.36), (1.42, -0.36)):
        s = math.copysign(1, x)
        tube('leg', [(x, DESK_Y - 0.07, z), (x + s * 0.09, 0.0, z + math.copysign(0.03, z))], lambda t: 0.052 - 0.02 * t, seg=20, curve=False, mat=leg, group='room')


def lamp():
    brass = principled('brass', '#c98a35', 0.24, 1.0)
    noise_bump(brass, 60, 0.03, 0.001)
    dark = principled('brassdark', '#8f5f26', 0.32, 1.0)
    enamel = principled('enamel', '#c98a45', 0.5, Emission_Strength=0.95)
    enamel.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = lin('#ffab4a')
    bx, bz = -1.36, -0.16
    lathe('base', [(0, 0.0), (0.158, 0.0), (0.163, 0.006), (0.163, 0.02), (0.155, 0.03), (0.14, 0.034), (0.135, 0.043), (0.06, 0.05), (0.05, 0.056), (0.0, 0.056)], (bx, DESK_Y, bz), mat=brass, group='props')
    lathe('collar', [(0, 0.05), (0.032, 0.05), (0.034, 0.07), (0.026, 0.078), (0.026, 0.1), (0.031, 0.104), (0.031, 0.118), (0.02, 0.126), (0, 0.126)], (bx, DESK_Y, bz), mat=dark, group='props')
    j0 = (bx, DESK_Y + 0.13, bz)
    j1 = (-1.535, 1.34, bz - 0.02)
    j2 = (-1.265, 1.475, bz + 0.01)

    def joint(p, r=0.034):
        lathe('knob', [(0, -0.03), (r * 0.72, -0.03), (r, -0.024), (r, 0.024), (r * 0.72, 0.03), (0, 0.03)], p, (0, 0, 1), 28, mat=brass, group='props')
        lathe('cap', [(0, 0.03), (r * 0.42, 0.03), (r * 0.42, 0.04), (0, 0.042)], p, (0, 0, 1), 20, mat=dark, group='props')

    tube('arm', [j0, j1], 0.0155, 18, curve=False, mat=brass, group='props')
    tube('arm', [j1, j2], 0.0145, 18, curve=False, mat=brass, group='props')
    for a, b, t in ((j0, j1, 0.12), (j0, j1, 0.88), (j1, j2, 0.12), (j1, j2, 0.88)):
        p = tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
        ax = tuple(b[i] - a[i] for i in range(3))
        lathe('ferrule', [(0.0, -0.022), (0.02, -0.022), (0.021, -0.016), (0.021, 0.016), (0.02, 0.022), (0, 0.022)], p, ax, 20, mat=dark, group='props')
    joint(j0, 0.036)
    joint(j1)
    joint(j2, 0.03)
    aim = Vector(LAMP_AIM).normalized()
    apex = Vector((-1.165, 1.535, bz + 0.05))
    neck = apex - aim * 0.05
    tube('goose', [j2, (-1.262, 1.56, bz + 0.015), (-1.222, 1.615, bz + 0.025), tuple(neck)], 0.0115, 14, n=12, mat=dark, group='props')
    ax = tuple(aim)
    lathe('socket', [(0, -0.055), (0.024, -0.055), (0.027, -0.045), (0.027, -0.012), (0.036, -0.006), (0.038, 0.02), (0, 0.02)], tuple(apex), ax, 32, mat=brass, group='props')
    prof, inner = [], []
    for i in range(17):
        a = i / 16 * math.pi / 2
        prof.append((0.036 + 0.134 * math.sin(a) ** 0.92, 0.012 + 0.168 * (1 - math.cos(a)) ** 0.93))
    rim = [(prof[-1][0] + 0.004, prof[-1][1] + 0.003), (prof[-1][0] + 0.004, prof[-1][1] + 0.012), (prof[-1][0] - 0.001, prof[-1][1] + 0.014), (prof[-1][0] - 0.005, prof[-1][1] + 0.008)]
    lathe('shade', prof + rim, tuple(apex), ax, 64, mat=brass, group='props')
    inner = [(max(r - 0.006, 0.0), h + 0.006) for r, h in prof]
    lathe('shade_in', [(0, inner[0][1])] + inner, tuple(apex), ax, 64, mat=enamel, group='shade')
    b = apex + aim * 0.105
    bulb = sphere('bulb', tuple(b), 0.043, mat=emission('bulb', '#ffdba6', 7), group='props')
    bulb.visible_shadow = False
    lathe('bulbneck', [(0.018, 0.02), (0.02, 0.07), (0.03, 0.085)], tuple(apex), ax, 24, mat=dark, group='props')
    p = point('lamp', tuple(b + aim * 0.02), '#ffc88e', 76, 0.045)
    # The dome's inside glows on its own, so the lamp light does not burn it out and the bulb stays visible.
    no = bpy.data.collections.new('nolamp')
    for o in bpy.data.objects:
        if o.name.startswith('shade_in'):
            no.objects.link(o)
    p.light_linking.receiver_collection = no
    for c in no.collection_objects:
        c.light_linking.link_state = 'EXCLUDE'
    return tuple(b), p


def books():
    page = principled('pages', '#e9dcc0', 0.85)
    noise_color(page, '#cdbc98', '#f0e6cf', 3, stretch=(1, 1, 160))
    gold = principled('gold', '#c9913f', 0.35, 0.9)
    y = DESK_Y
    for col, w, d, h, ry in (('#3d5c3a', 0.4, 0.27, 0.062, 0.05), ('#1f5350', 0.375, 0.26, 0.058, -0.03), ('#b5652a', 0.345, 0.25, 0.056, 0.09)):
        cloth = principled('cloth', col, 0.62)
        noise_bump(cloth, 900, 0.12, 0.0006)
        at = (-1.04, y + h / 2, -0.36)
        t = 0.0065
        parts = [
            place(box('cover', w, t, d, 0.0028, mat=cloth, group='props'), (0, h / 2 - t / 2, 0)),
            place(box('cover', w, t, d, 0.0028, mat=cloth, group='props'), (0, -h / 2 + t / 2, 0)),
        ]
        # Rounded spine facing the viewer.
        n = 12
        vs, fs = [], []
        for i in range(n + 1):
            a = math.pi * (i / n - 0.5)
            zz = d / 2 - 0.004 + 0.016 * math.cos(a)
            yy = math.sin(a) * h / 2
            vs += [(-w / 2, yy, zz), (w / 2, yy, zz)]
        for i in range(n):
            fs.append([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2])
        fs.append([2 * i for i in range(n + 1)])
        fs.append([2 * i + 1 for i in range(n, -1, -1)])
        parts.append(sharp(mesh_obj('spine', vs, fs, cloth, 'props'), 50))
        for bx in (-0.36, -0.3, 0.3, 0.36):
            vs, fs = [], []
            for i in range(n + 1):
                a = math.pi * (i / n - 0.5) * 0.93
                zz = d / 2 - 0.0032 + 0.0164 * math.cos(a)
                yy = math.sin(a) * h / 2 * 1.01
                vs += [(bx * w - 0.0022, yy, zz), (bx * w + 0.0022, yy, zz)]
            for i in range(n):
                fs.append([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2])
            parts.append(mesh_obj('band', vs, fs, gold, 'props'))
        parts.append(place(box('pages', w - 0.016, h - 2 * t, d - 0.012, 0.001, mat=page, group='props'), (0, 0, -0.004)))
        for p in parts:
            place(p, at, ry)
        y += h


def leaf_mesh(name, pts, faces_grid, mat):
    return mesh_obj(name, pts, faces_grid, mat, 'plant')


def plant():
    rnd = random.Random(12)
    terra = principled('terracotta', '#b8602f', 0.75)
    noise_color(terra, '#a4522a', '#c66d3a', 14)
    noise_bump(terra, 90, 0.15, 0.002)
    soil = principled('soil', '#1e120b', 0.95)
    noise_bump(soil, 60, 0.9, 0.01)
    px, pz = -1.635, 0.07
    lathe('pot', [(0, 0.012), (0.105, 0.012), (0.112, 0.02), (0.148, 0.2), (0.15, 0.205), (0.166, 0.207), (0.169, 0.214), (0.171, 0.262), (0.166, 0.268), (0.154, 0.268), (0.15, 0.26), (0.146, 0.24)], (px, DESK_Y, pz), mat=terra, group='props')
    lathe('saucer', [(0, 0.0), (0.13, 0.0), (0.152, 0.018), (0.156, 0.024), (0.15, 0.026), (0.128, 0.01), (0, 0.01)], (px, DESK_Y, pz), mat=terra, group='props')
    lathe('soil', [(0, 0.245), (0.149, 0.24)], (px, DESK_Y, pz), mat=soil, group='props')

    leafm = principled('leaf', '#4f8a2c', 0.36, Specular_IOR_Level=0.5)
    nt = leafm.node_tree
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    b = nt.nodes['Principled BSDF']
    nt.links.new(vc.outputs[0], b.inputs['Base Color'])
    # A little light through the leaf.
    tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = 0.32
    out = nt.nodes['Material Output']
    nt.links.new(vc.outputs[0], tr.inputs[0])
    nt.links.new(b.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    stem = principled('stem', '#6d8a37', 0.5)

    nu, nv = 9, 8
    V_, F_, C_ = [], [], []

    def leaf(base, direction, up, size, hue):
        """Heart-shaped leaf growing from `base` along `direction`."""
        d = Vector(direction).normalized()
        n = Vector(up)
        n = (n - d * n.dot(d)).normalized()
        s = d.cross(n)
        i0 = len(V_)
        droop = rnd.uniform(0.25, 0.7)
        fold = rnd.uniform(0.12, 0.28)
        for i in range(nv + 1):
            t = i / nv
            # Half width of a heart: lobes at the stem, pointed tip.
            hw = 0.47 * (math.sin(math.pi * min(t * 0.93 + 0.07, 1)) ** 0.62) * (1 - 0.42 * t) if t < 1 else 0.004
            for j in range(nu):
                u = j / (nu - 1) * 2 - 1
                x = u * hw
                y = t - 0.17 * (abs(u) ** 1.6) * (1 - t) ** 2.2
                z = fold * abs(x) - droop * 0.5 * t * t - 0.05 * math.sin(abs(u) * 3.1) * t
                p = Vector(base) + (s * x + d * y + n * z) * size
                V_.append(tuple(p))
                vein = 1 if j == nu // 2 else 0
                rim = abs(u) ** 3
                side = 0.5 + 0.5 * math.sin((t * 5.2 - abs(u) * 1.7) * 6.28)
                g = np.array(lin('#3f7d27')[:3]) * hue + np.array(lin('#a8c94a')[:3]) * (0.22 * vein + 0.05 * side + 0.09 * rim)
                C_.append((*g, 1))
        for i in range(nv):
            for j in range(nu - 1):
                a = i0 + i * nu + j
                F_.append([a, a + 1, a + nu + 1, a + nu])

    top = Vector((px, DESK_Y + 0.25, pz))
    # Crown: leaves on arching stems, filling a dome, more towards the viewer and the lamp.
    for i in range(46):
        a = i * 2.39996 + rnd.uniform(-0.25, 0.25)
        el = 0.12 + 1.25 * ((i + 0.5) / 46) ** 0.8
        rad = 0.12 + 0.15 * math.cos(el) + rnd.uniform(-0.02, 0.03)
        if math.cos(a) > 0.35:
            rad *= 0.72
        tip = top + Vector((math.cos(a) * rad * 1.08, 0.03 + 0.29 * math.sin(el) + rnd.uniform(-0.03, 0.03), math.sin(a) * rad * 0.95))
        if tip.z < WALL_Z + 0.25:
            continue
        root = top + Vector((math.cos(a) * 0.03, 0, math.sin(a) * 0.03))
        mid = (root + tip) / 2 + Vector((0, 0.07, 0))
        tube('stem', [tuple(root), tuple(mid), tuple(tip)], 0.0032, 6, n=6, mat=stem, group='plant')
        out_ = Vector((math.cos(a), 0, math.sin(a)))
        d = out_ * 0.8 + Vector((rnd.uniform(-0.3, 0.3), -0.35 - 0.5 * math.cos(el) + rnd.uniform(-0.15, 0.2), 0.45))
        leaf(tip, d, out_ * 0.35 + Vector((0, 1, 0.55)), rnd.uniform(0.115, 0.165), rnd.uniform(0.75, 1.35))
    # Vines trailing over the desk edge.
    vines = [
        [(px - 0.02, 1.0, pz + 0.05), (px - 0.05, 1.04, pz + 0.17), (px - 0.06, 0.93, pz + 0.27), (px - 0.03, 0.8, pz + 0.36), (px + 0.0, 0.7, pz + 0.455), (px + 0.03, 0.57, pz + 0.47), (px + 0.0, 0.45, pz + 0.46), (px + 0.05, 0.33, pz + 0.455)],
        [(px - 0.08, 1.0, pz + 0.03), (px - 0.19, 1.02, pz + 0.1), (px - 0.25, 0.86, pz + 0.15), (px - 0.27, 0.7, pz + 0.16), (px - 0.25, 0.55, pz + 0.17)],
        [(px + 0.08, 1.01, pz + 0.04), (px + 0.16, 1.03, pz + 0.12), (px + 0.2, 0.9, pz + 0.18), (px + 0.18, 0.79, pz + 0.24)],
    ]
    for vi, pts in enumerate(vines):
        path = catmull(pts, 14)
        tube('vine', pts, 0.0042, 7, n=10, mat=stem, group='plant')
        n = (13, 9, 6)[vi]
        for k in range(1, n + 1):
            p = path[int(k / n * (len(path) - 1))]
            side = 1 if k % 2 else -1
            d = Vector((side * 0.75, -0.75 + rnd.uniform(-0.15, 0.15), 0.32))
            leaf(p, d, (0, 0.35, 1), rnd.uniform(0.085, 0.13) * (1 - 0.25 * k / n), rnd.uniform(0.85, 1.4))
    ob = mesh_obj('leaves', V_, F_, leafm, 'plant')
    at = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.array(C_, np.float32).ravel())


def monitors(src):
    body = principled('monitor', '#7d766d', 0.36, 0.9)
    glass = principled('monitorglass', '#050608', 0.12)
    w, h = SCREEN
    for i, x in enumerate(MON_X):
        s = 1 if i == 0 else -1
        ry = MON_TURN * s
        at = (x, MON_Y, MON_Z)
        place(slab('shell', w + 0.052, h + 0.052, 0.042, 0.036, 0.008, mat=body, group='props2'), (0, 0, -0.012), 0)
        shell = bpy.data.objects[bpy.context.collection.objects[-1].name]
        place(shell, at, ry, MON_TILT)
        g = slab('front', w + 0.03, h + 0.03, 0.006, 0.027, 0.002, mat=glass, group='props2')
        place(place(g, (0, 0, 0.0085)), at, ry, MON_TILT)
        q = quad('screen', [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], mat=screen_material(f'screen{i}', os.path.join(src, f'screen{i}.png')), group='screen')
        q['part'] = ('screen_left', 'screen_right')[i]
        place(place(q, (0, 0, 0.0125)), at, ry, MON_TILT)
        # Neck and foot.
        place(box('neck', 0.17, 0.32, 0.03, 0.006, mat=body, group='props2'), (x, 0.925, MON_Z - 0.075), ry, -0.06)
        f = slab('foot', 0.5, 0.26, 0.018, 0.045, 0.006, plane='xz', mat=body, group='props2')
        place(f, (x, DESK_Y + 0.009, MON_Z - 0.055), ry)
        f = slab('foot2', 0.24, 0.12, 0.014, 0.03, 0.005, plane='xz', mat=body, group='props2')
        place(f, (x, DESK_Y + 0.024, MON_Z - 0.07), ry)


def keycap(vs, fs, x, z, w, d, y, h=0.024):
    """Tapered key with a rounded top edge."""
    i0 = len(vs)
    rings = [(0.0, 0.0), (0.0, h * 0.15), (0.0055, h * 0.82), (0.0075, h * 0.96), (0.0105, h)]
    for ins, yy in rings:
        for px, pz in rounded_rect(w - 2 * ins, d - 2 * ins, 0.006, 3):
            vs.append((x + px, y + yy, z + pz))
    n = 16
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            fs.append([i0 + k * n + i, i0 + k * n + j, i0 + (k + 1) * n + j, i0 + (k + 1) * n + i])
    fs.append([i0 + (len(rings) - 1) * n + i for i in range(n)])


def keyboard():
    case = principled('kbcase', '#1b1c20', 0.42, 0.2)
    noise_bump(case, 1200, 0.06, 0.0005)
    dark = principled('keydark', '#2c2f36', 0.52)
    mid = principled('keymid', '#3a3f49', 0.52)
    orange = principled('keyorange', '#f0901e', 0.5)
    U = 0.0545
    rows = [
        [('o', 1)] + [('d', 1)] * 12 + [('m', 2), ('m', 1)],
        [('m', 1.5)] + [('d', 1)] * 12 + [('m', 1.5), ('m', 1)],
        [('m', 1.75)] + [('d', 1)] * 11 + [('m', 2.25), ('m', 1)],
        [('m', 2.25)] + [('d', 1)] * 10 + [('m', 1.75), ('o', 1), ('m', 1)],
        [('m', 1.25)] * 3 + [('d', 6.25)] + [('m', 1), ('m', 1), ('m', 1)] + [('o', 1)] * 3,
    ]
    total = 16
    buf = {'d': ([], []), 'm': ([], []), 'o': ([], [])}
    for r, row in enumerate(rows):
        x = -total * U / 2
        for kind, u in row:
            vs, fs = buf[kind]
            keycap(vs, fs, x + u * U / 2, (r - 2) * U, u * U - 0.0045, U - 0.0045, 0.021 + (4 - r) * 0.0025)
            x += u * U
    at, ry = ((0.05, DESK_Y, 0.2), 0.0)
    for k, mat in (('d', dark), ('m', mid), ('o', orange)):
        ob = sharp(mesh_obj('keys', *buf[k], mat, 'props2'), 50)
        place(ob, at, ry)
    c = slab('case', total * U + 0.03, 5 * U + 0.03, 0.028, 0.018, 0.006, plane='xz', mat=case, group='props2')
    place(c, (at[0], at[1] + 0.016, at[2]), ry, 0.03)


def mouse():
    m = principled('mouse', '#202227', 0.34, 0.1, Coat_Weight=0.2)
    vs, fs = [], []
    nu, nv = 40, 16
    for i in range(nv + 1):
        th = i / nv * math.pi / 2
        for k in range(nu):
            ph = k / nu * math.tau
            c, s = math.cos(ph), math.sin(ph)
            e = 0.8
            x = 0.056 * math.copysign(abs(c) ** e, c) * math.sin(th) ** 0.75
            z = 0.098 * math.copysign(abs(s) ** e, s) * math.sin(th) ** 0.8
            y = 0.052 * math.cos(th) ** 0.7 * (1 - 0.32 * (z / 0.098 - 0.25) ** 2 - 0.2 * max(0, -z / 0.098))
            vs.append((x, y + 0.002, z))
    for i in range(nv):
        for k in range(nu):
            j = (k + 1) % nu
            fs.append([i * nu + k, i * nu + j, (i + 1) * nu + j, (i + 1) * nu + k])
    ob = mesh_obj('mouse', vs, fs, m, 'props2')
    weld(ob)
    at, ry = (0.7, DESK_Y, 0.18), 0.3
    place(ob, at, ry)
    groove = principled('groove', '#08090b', 0.6)
    place(tube('split', [(0, 0.0475, -0.02), (0, 0.045, -0.05), (0, 0.034, -0.078), (0, 0.016, -0.094)], 0.0014, 6, mat=groove, group='props2'), at, ry)
    wheel = principled('wheel', '#5c616b', 0.45)
    w = lathe('wheel', [(0, -0.005), (0.012, -0.005), (0.013, -0.003), (0.013, 0.003), (0.012, 0.005), (0, 0.005)], (0, 0.04, -0.055), (1, 0, 0), 24, mat=wheel, group='props2')
    place(w, at, ry)


def mug():
    cer = principled('ceramic', '#ddd0ba', 0.38, Coat_Weight=0.35, Coat_Roughness=0.2)
    nt = cer.node_tree
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    vo = node(cer, 'ShaderNodeTexNoise', Scale=210, Detail=2)
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position = 0.29
    r.color_ramp.elements[0].color = lin('#6b523b')
    r.color_ramp.elements[1].position = 0.335
    r.color_ramp.elements[1].color = lin('#e2d6c1')
    nt.links.new(geo.outputs['Position'], vo.inputs['Vector'])
    nt.links.new(vo.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    coffee = principled('coffee', '#2a1206', 0.08)
    cork = principled('cork', '#b27a45', 0.85)
    noise_color(cork, '#7a4a25', '#c48b52', 130, detail=3)
    x, z = 1.31, 0.1
    lathe('coaster', [(0, 0.0), (0.132, 0.0), (0.136, 0.004), (0.136, 0.014), (0.132, 0.018), (0, 0.018)], (x, DESK_Y, z), seg=64, mat=cork, group='props')
    y = DESK_Y + 0.018
    lathe('mug', [(0, 0.0), (0.086, 0.0), (0.096, 0.006), (0.102, 0.025), (0.106, 0.215), (0.1045, 0.223), (0.1, 0.225), (0.0965, 0.22), (0.095, 0.03), (0, 0.022)], (x, y, z), seg=64, mat=cer, group='props')
    lathe('coffee', [(0, 0.19), (0.0958, 0.19)], (x, y, z), seg=48, mat=coffee, group='props')
    h = tube('handle', [(0.098, 0.18, 0), (0.135, 0.186, 0), (0.17, 0.16, 0), (0.176, 0.115, 0), (0.158, 0.07, 0), (0.125, 0.048, 0), (0.098, 0.052, 0)], 0.0145, 14, n=10, mat=cer, group='props')
    place(h, (x, y, z), -0.25)
    return (x, y + 0.2, z)


def paper():
    m = principled('paper', '#f3e8d2', 0.85)
    p = PAPER
    q = quad('cv', [(-p['w'] / 2, 0, p['h'] / 2), (p['w'] / 2, 0, p['h'] / 2), (p['w'] / 2, 0, -p['h'] / 2), (-p['w'] / 2, 0, -p['h'] / 2)], uv=cell(0), mat=m, group='paper')
    q['part'] = 'cv'
    place(q, p['at'], p['ry'])
    under = box('sheets', p['w'], 0.0018, p['h'], 0.0004, mat=m, group='props')
    place(under, (p['at'][0], p['at'][1] - 0.0012, p['at'][2]), p['ry'])
    black = principled('pen', '#101114', 0.16, 0.2, Coat_Weight=0.6)
    gold = principled('pengold', '#d79a3e', 0.22, 1.0)
    c = (-0.95, DESK_Y + 0.0165, 0.285)
    d = Vector((0.76, 0, 0.64)).normalized()

    def seg(prof, mat):
        lathe('pen', [(r, h) for h, r in prof], c, tuple(d), 24, mat=mat, group='props')

    seg([(-0.112, 0), (-0.112, 0.008), (-0.108, 0.0105), (-0.02, 0.0128), (-0.006, 0.0128)], black)
    seg([(-0.006, 0.0128), (-0.006, 0.0142), (0.006, 0.0142), (0.006, 0.0128)], gold)
    seg([(0.006, 0.0122), (0.06, 0.0112), (0.062, 0.0118), (0.068, 0.0118), (0.07, 0.0108)], black)
    seg([(0.07, 0.0104), (0.09, 0.0078), (0.092, 0.006)], gold)
    seg([(0.092, 0.0052), (0.108, 0.0028), (0.116, 0.0004), (0.116, 0)], gold)
    tube('clip', [tuple(Vector(c) + d * -0.104 + Vector((0, 0.0115, 0))), tuple(Vector(c) + d * -0.05 + Vector((0, 0.0155, 0)))], 0.0022, 8, curve=False, mat=gold, group='props')


def cell(i):
    """UV cell i of the 'paper' texture: 0 = CV, then the certificates, three in a row from the top."""
    if i == 0:
        x0, y0, x1, y1 = 0.02, 0.02, 0.32, 0.98
    else:
        c, r = (i - 1) % 3, (i - 1) // 3
        x0, y0 = 0.345 + c * 0.217, 0.67 - r * 0.325
        x1, y1 = x0 + 0.205, y0 + 0.31
    return ((x0, y0), (x1, y0), (x1, y1), (x0, y1))


def certificates():
    fr = principled('frame', '#5c3517', 0.34, 0.45)
    noise_color(fr, '#4a2810', '#70421d', 30)
    lip = principled('framelip', '#b8803a', 0.35, 0.9)
    mat_ = principled('mat', '#efe6d4', 0.9)
    pap = principled('certpaper', '#f2e8d6', 0.8)
    b = FRAME_B
    for i, (x, y, aspect) in enumerate(CERTS):
        pw, ph = PIC_W, PIC_W / aspect
        W, H = FRAME_W, ph + (FRAME_W - PIC_W)
        # Moulding: swept profile around the rectangle.
        prof = [(0, 0), (0, 0.018), (0.005, 0.025), (0.011, 0.027), (0.0175, 0.022), (0.021, 0.013), (b, 0.012), (b, 0.004)]
        vs, fs = [], []
        for cx, cy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            for ins, dz in prof:
                vs.append((x + cx * (W / 2 - ins), y + cy * (H / 2 - ins), WALL_Z + 0.004 + dz))
        n = len(prof)
        for c in range(4):
            c2 = (c + 1) % 4
            for k in range(n - 1):
                fs.append([c * n + k, c2 * n + k, c2 * n + k + 1, c * n + k + 1])
        sharp(mesh_obj('frame', vs, fs, fr, 'props2'), 35)
        vs, fs = [], []
        for cx, cy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            for ins, dz in ((b - 0.0005, 0.0135), (b + 0.002, 0.0145), (b + 0.0035, 0.0095)):
                vs.append((x + cx * (W / 2 - ins), y + cy * (H / 2 - ins), WALL_Z + 0.004 + dz))
        for c in range(4):
            c2 = (c + 1) % 4
            for k in range(2):
                fs.append([c * 3 + k, c2 * 3 + k, c2 * 3 + k + 1, c * 3 + k + 1])
        mesh_obj('lip', vs, fs, lip, 'props2', smooth=False)
        a, bb = W / 2 - b, H / 2 - b
        z = WALL_Z + 0.012
        quad('mat', [(x - a, y - bb, z), (x + a, y - bb, z), (x + a, y + bb, z), (x - a, y + bb, z)], mat=mat_, group='props2')
        cw, ch = pw / 2, ph / 2
        q = quad('cert', [(x - cw, y - ch, z + 0.0015), (x + cw, y - ch, z + 0.0015), (x + cw, y + ch, z + 0.0015), (x - cw, y + ch, z + 0.0015)], uv=cell(i + 1), mat=pap, group='paper')
        q['part'] = f'cert_{i}'
    # Picture light.
    brass = principled('brass2', '#c08236', 0.27, 1.0)
    cx = (CERTS[0][0] + CERTS[2][0]) / 2
    y = CERTS[0][1] + 0.121 + 0.12
    lathe('plate', [(0, 0.0), (0.034, 0.0), (0.036, 0.004), (0.036, 0.012), (0.03, 0.016), (0, 0.016)], (cx, y + 0.03, WALL_Z), (0, 0, 1), 32, mat=brass, group='props2')
    tube('arm', [(cx, y + 0.03, WALL_Z + 0.01), (cx, y + 0.05, WALL_Z + 0.08), (cx, y + 0.04, WALL_Z + 0.135), (cx, y + 0.018, WALL_Z + 0.145)], 0.0085, 12, mat=brass, group='props2')
    L = 0.36
    vs, fs = [], []
    n = 14
    for sx in (-1, 1):
        for i in range(n + 1):
            a = math.pi * (i / n)
            vs.append((cx + sx * L, y + 0.03 * math.sin(a) - 0.008, WALL_Z + 0.15 + 0.03 * math.cos(a)))
    for i in range(n):
        fs.append([i, i + 1, n + 1 + i + 1, n + 1 + i])
    fs.append(list(range(n + 1)))
    fs.append(list(range(n + 1, 2 * n + 2)))
    sharp(mesh_obj('hood', vs, fs, brass, 'props2'), 50)
    place(box('tube', 2 * L - 0.02, 0.01, 0.04, 0.002, mat=emission('tubeglow', '#ffcf8f', 9), group='props2'), (cx, y - 0.008, WALL_Z + 0.15))
    area('picture', (cx, y - 0.03, WALL_Z + 0.19), (cx, y - 0.5, WALL_Z - 0.02), (0.68, 0.04), '#ffc588', 8.5, spread=math.radians(150))


def chair():
    le = principled('leather', '#8a5b3c', 0.42, Coat_Weight=0.12, Coat_Roughness=0.35)
    noise_color(le, '#754c31', '#9b6a47', 5, detail=6)
    noise_bump(le, 420, 0.35, 0.0016, detail=3)
    seam = principled('seam', '#5e3820', 0.5)

    def cushion(name, a, b, c, e1, e2, bend, at, rx=0.0, nu=72, nv=40):
        vs, fs = [], []

        def sp(x, e):
            return math.copysign(abs(x) ** e, x)

        for i in range(nv + 1):
            v = -math.pi / 2 + math.pi * i / nv
            for k in range(nu):
                u = -math.pi + math.tau * k / nu
                # Superellipsoid: rounded-rectangle outline (e2), pillow thickness (e1 along z).
                x = a * sp(math.cos(v), e1) * sp(math.cos(u), e2)
                y = b * sp(math.cos(v), e1) * sp(math.sin(u), e2)
                z = c * sp(math.sin(v), 1.0)
                vs.append((x, y, z - bend * x * x))
        for i in range(nv):
            for k in range(nu):
                j = (k + 1) % nu
                fs.append([i * nu + k, i * nu + j, (i + 1) * nu + j, (i + 1) * nu + k])
        o = mesh_obj(name, vs, fs, le, 'props2')
        weld(o, 1e-4)
        return place(o, at, rx=rx)

    at, rx = (0.0, 0.575, 0.99), -0.12
    cushion('back', 0.535, 0.315, 0.075, 0.32, 0.5, 0.2, at, rx)
    pts = []
    for k in range(80):
        u = math.tau * k / 80
        x = 0.49 * math.copysign(abs(math.cos(u)) ** 0.5, math.cos(u))
        y = 0.272 * math.copysign(abs(math.sin(u)) ** 0.5, math.sin(u))
        pts.append((x, y, 0.0635 - 0.2 * x * x))
    place(tube('piping', pts, 0.0062, 8, curve=False, closed=True, mat=seam, group='props2'), at, rx=rx)
    # Seat, column and five-star base (seen on tall screens).
    cushion('seat', 0.5, 0.075, 0.42, 0.45, 0.6, 0, (0, 0.33, 0.6), 0, 56, 28)
    steel = principled('chairsteel', '#4a3d33', 0.3, 0.9)
    lathe('column', [(0, 0.06), (0.05, 0.06), (0.05, 0.16), (0.032, 0.17), (0.032, 0.3), (0, 0.3)], (0, 0, 0.72), seg=28, mat=steel, group='props2')
    for i in range(5):
        a = math.tau * i / 5 + 0.32
        ex, ez = math.cos(a) * 0.42, math.sin(a) * 0.42
        tube('spoke', [(0, 0.115, 0.72), (ex * 0.5, 0.1, 0.72 + ez * 0.5), (ex, 0.07, 0.72 + ez)], lambda t: 0.026 - 0.009 * t, 12, n=8, mat=steel, group='props2')
        sphere('caster', (ex, 0.032, 0.72 + ez), (0.03, 0.032, 0.03), 16, 10, mat=principled('caster', '#15120f', 0.45), group='props2')
    for s in (-1, 1):
        cushion('armrest', 0.075, 0.05, 0.19, 0.6, 0.7, 0, (s * 0.6, 0.6, 0.82), 0, 40, 24)
        tube('armpost', [(s * 0.6, 0.57, 0.7), (s * 0.58, 0.4, 0.72), (s * 0.42, 0.34, 0.75)], 0.022, 12, mat=principled('chairmetal', '#2a2420', 0.35, 0.9), group='props2')


def skill_lights():
    """Glowing stand-ins for the glass balls and the pipelines: they light the wall and desk in the bake; the real ones are live."""
    k = SKILLS

    def orb(at, r, tone, power):
        o = sphere('orb', at, r, 24, 14, mat=emission(tone, AMBER if tone == 'amber' else TEAL, power))
        o['group'] = ''
        o.visible_camera = False

    for x, y, tone, n in k['rows']:
        for i in range(n):
            orb((x + (i - (n - 1) / 2) * k['pitch'], y, k['z']), k['r'] * 0.8, tone, 2.7 if tone == 'amber' else 4)
    p = PIPES
    for (x, y), tiles in zip(p['plates'], p['tiles']):
        for i, dx in enumerate(tiles):
            orb((x + dx, y - 0.02, p['z'] + 0.01), p['r'] * 0.6, 'amber' if i < 2 else 'teal', 1.6 if i < 2 else 2.4)


def github():
    """A small enamel medallion with the GitHub mark, standing on the desk (the site makes it a link)."""
    from svgpathtools import parse_path
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src', 'github-mark.txt')) as f:
        path = parse_path(f.read().strip())
    enamel = principled('ghenamel', '#12151c', 0.22, 0.1, Coat_Weight=0.5)
    brass = principled('ghbrass', '#c08236', 0.27, 1.0)
    white = principled('ghwhite', '#f4efe4', 0.4, Emission_Strength=0.22)
    white.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = lin('#fff1dc')
    wood_ = principled('ghwood', '#4a2a16', 0.4)
    noise_color(wood_, '#3a200f', '#5e381d', 40, stretch=(1, 6, 1))
    R, cy = 0.092, 0.128
    at, ry, rx = GITHUB['at'], GITHUB['ry'], -0.14
    parts = [
        # Profiles run from front to back: turned to face the room, that is the side the site draws.
        lathe('ghdisc', [(0, 0.006), (R, 0.006), (R, -0.009), (0, -0.009)], (0, 0, 0), (0, 0, 1), 72, mat=enamel, group='props'),
        lathe('ghrim', [(R - 0.006, 0.006), (R - 0.004, 0.011), (R + 0.004, 0.011), (R + 0.0065, 0.007), (R + 0.0065, -0.007), (R + 0.004, -0.011), (R - 0.004, -0.011)], (0, 0, 0), (0, 0, 1), 72, mat=brass, group='props'),
    ]
    pts = []
    for seg in path:
        n = 3 if seg.length() < 1 else 8 if seg.length() < 8 else 40
        pts += [seg.point(i / n) for i in range(n)]
    k = 0.0058
    xy = [((p.real - 12) * k, (12 - p.imag) * k) for p in pts]
    n = len(xy)
    vs = [(x, y, 0.0085) for x, y in xy] + [(x, y, 0.005) for x, y in xy]
    fs = [list(range(n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    parts.append(mesh_obj('ghmark', vs, fs, white, 'props', smooth=False))
    for p in parts:
        place(place(p, (0, cy, 0), 0, rx), at, ry)
    place(slab('ghfoot', 0.15, 0.075, 0.03, 0.016, 0.004, plane='xz', mat=wood_, group='props'), (at[0], at[1] + 0.015, at[2]), ry)


def lights(lampgrp=None):
    s = bpy.context.scene
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    # Diffuse rays see a dim night blue; glossy rays see a simple studio (warm and cool soft panels) for the metals.
    out = nt.nodes.new('ShaderNodeOutputWorld')
    mix = nt.nodes.new('ShaderNodeMixShader')
    lp = nt.nodes.new('ShaderNodeLightPath')
    amb = nt.nodes.new('ShaderNodeBackground')
    amb.inputs[0].default_value = lin('#4a648f')
    amb.inputs[1].default_value = 0.34
    refl = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    total = None
    for color, direction, width, power in (
        ('#ffcf9c', (-0.6, 0.55, 0.9), 0.3, 1.8), ('#ffb678', (0.9, 0.25, 0.7), 0.35, 0.8), ('#5f8cff', (-0.9, 0.3, -0.2), 0.4, 0.9),
        ('#ffd9a8', (0.1, 1.0, 0.25), 0.25, 1.3), ('#7a4a28', (0.0, -0.8, 0.5), 0.7, 0.5), ('#24385f', (0, 0.1, 1), 1.4, 0.7),
    ):
        dot = nt.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        dot.inputs[1].default_value = V(*direction).normalized()
        nt.links.new(tc.outputs['Generated'], dot.inputs[0])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.interpolation_type = 'SMOOTHSTEP'
        mr.inputs['From Min'].default_value = 1 - width
        mr.inputs['From Max'].default_value = 1 - width * 0.35
        mr.inputs['To Max'].default_value = power
        nt.links.new(dot.outputs['Value'], mr.inputs['Value'])
        sc = nt.nodes.new('ShaderNodeVectorMath')
        sc.operation = 'SCALE'
        sc.inputs[0].default_value = lin(color)[:3]
        nt.links.new(mr.outputs[0], sc.inputs['Scale'])
        if total is None:
            total = sc
        else:
            add = nt.nodes.new('ShaderNodeVectorMath')
            nt.links.new(total.outputs[0], add.inputs[0])
            nt.links.new(sc.outputs[0], add.inputs[1])
            total = add
    nt.links.new(total.outputs[0], refl.inputs[0])
    nt.links.new(lp.outputs['Is Glossy Ray'], mix.inputs[0])
    nt.links.new(amb.outputs[0], mix.inputs[1])
    nt.links.new(refl.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    # Moonlight through the window, and a cool wash that keeps the wall readable as deep blue.
    area('moon', (-3.6, 3.4, -2.2), (-0.9, 0.9, 0.4), (1.2, 1.4), '#7fa2ff', 60)
    area('wash', (0.4, 4.4, 1.6), (0.3, 1.7, WALL_Z), (4.5, 1.0), '#7f9fd6', 56, spread=math.radians(120))
    # Cool light on the wall below the desk, so the space under it is not a black hole.
    area('low', (0.0, 0.5, 2.4), (0.0, 0.35, WALL_Z), (3.4, 0.5), '#6f8fc8', 9, spread=math.radians(100))
    # Large warm fill from the room behind the viewer, and a soft key over the right side of the desk.
    f = area('fill', (0.9, 2.7, 2.6), (0.5, 0.75, 0.0), (2.6, 1.4), '#ffdab4', 24, spread=math.radians(110))
    k = area('rim', (2.6, 2.3, 0.6), (0.9, 0.8, 0.1), (0.8, 0.8), '#ffd8ae', 14, spread=math.radians(80))
    # Keep the warm fill off the wall so it stays night blue.
    col = bpy.data.collections.new('nowarm')
    for o in bpy.data.objects:
        if o.get('group') == 'wall':
            col.objects.link(o)
    for l in (f, k):
        l.light_linking.receiver_collection = col
    for c in col.collection_objects:
        c.light_linking.link_state = 'EXCLUDE'


def cat_material(group):
    """Coat for the light bake: matt, with the coat's colours for the light it throws back."""
    m = principled(f'coat_{group}', '#ffffff', 0.9)
    a = m.node_tree.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Col'
    m.node_tree.links.new(a.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    return m


def build(work, with_cat=True):
    src = f'{work}/src'
    room(src)
    desk(src)
    bulb, _ = lamp()
    books()
    plant()
    monitors(src)
    keyboard()
    mouse()
    steam = mug()
    paper()
    certificates()
    chair()
    skill_lights()
    github()
    meta = {}
    if with_cat:
        cat.add_to_scene(work, cat_material)
        with open(f'{work}/cat.json') as f:
            meta['cat'] = json.load(f)
    lights()
    meta.update(
        bulb=bulb, steam=steam, skills=SKILLS, pipes=PIPES, window=WIN, camera=CAM, look=LOOK, vfov=VFOV,
        paperCells=[cell(i) for i in range(len(CERTS) + 1)], certs=[dict(x=x, y=y, aspect=a, w=FRAME_W, h=PIC_W / a + FRAME_W - PIC_W) for x, y, a in CERTS], cvAspect=PAPER['w'] / PAPER['h'],
    )
    return meta
