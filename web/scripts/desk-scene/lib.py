"""Shared helpers for the desk scene: web <-> Blender coordinates, materials, mesh builders, denoise and tone curve.

All positions in these scripts are WEB coordinates (metres, x right, y up, z towards the viewer), the same as the
three.js scene. `V` converts to Blender's z-up axes; the glTF exporter converts back.
"""
import math
import random

import bpy  # first: it provides bmesh and mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector


def V(x, y, z):
    return Vector((x, -z, y))


def lin(hex_):
    h = hex_.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def reset(threads=6):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.render.threads_mode = 'FIXED'
    s.render.threads = threads
    s.view_settings.view_transform = 'Raw'
    s.cycles.max_bounces = 5
    s.cycles.diffuse_bounces = 2
    s.cycles.glossy_bounces = 2
    s.cycles.transmission_bounces = 4
    s.cycles.sample_clamp_indirect = 4
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    return s


# ---------------------------------------------------------------- materials

def principled(name, color='#808080', rough=0.5, metal=0.0, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color) if isinstance(color, str) else (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    for k, v in kw.items():
        b.inputs[k.replace('_', ' ')].default_value = v
    return m


def emission(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs[0].default_value = lin(color) if isinstance(color, str) else (*color, 1)
    e.inputs[1].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def node(m, kind, **inputs):
    n = m.node_tree.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k.replace('_', ' ')].default_value = v
    return n


def noise_bump(m, scale=200.0, strength=0.2, distance=0.001, stretch=(1, 1, 1), detail=4.0):
    """Fine surface bump from world position."""
    nt = m.node_tree
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = stretch
    n = node(m, 'ShaderNodeTexNoise', Scale=scale, Detail=detail)
    bump = node(m, 'ShaderNodeBump', Strength=strength, Distance=distance)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    nt.links.new(mp.outputs[0], n.inputs['Vector'])
    nt.links.new(n.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], nt.nodes['Principled BSDF'].inputs['Normal'])
    return n


def noise_color(m, a, b, scale=30.0, detail=4.0, lo=0.35, hi=0.65, stretch=(1, 1, 1)):
    """Base colour mixed between two colours by noise."""
    nt = m.node_tree
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = stretch
    n = node(m, 'ShaderNodeTexNoise', Scale=scale, Detail=detail)
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position = lo
    r.color_ramp.elements[1].position = hi
    r.color_ramp.elements[0].color = lin(a)
    r.color_ramp.elements[1].color = lin(b)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    nt.links.new(mp.outputs[0], n.inputs['Vector'])
    nt.links.new(n.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])


# ---------------------------------------------------------------- meshes

def mesh_obj(name, verts, faces, mat=None, group=None, smooth=True, fix=True):
    """Object from web-space vertices."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([V(*v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    if group:
        ob['group'] = group
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if fix:
        fix_normals(ob)
    return ob


def fix_normals(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def sharp(ob, angle=40):
    """Smooth shading that keeps hard edges."""
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    return ob


def lathe(name, prof, at=(0, 0, 0), axis=(0, 1, 0), seg=48, **kw):
    """Surface of revolution; `prof` is [(radius, height)], `axis` the web direction of the profile's height."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(axis).normalized())
    vs, fs = [], []
    n = len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        for r, h in prof:
            p = q @ Vector((r * math.cos(a), h, r * math.sin(a)))
            vs.append((p.x + at[0], p.y + at[1], p.z + at[2]))
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            quad = [i * n + k, j * n + k, j * n + k + 1, i * n + k + 1]
            if prof[k][0] < 1e-6:
                quad = [i * n + k, j * n + k + 1, i * n + k + 1]
            elif prof[k + 1][0] < 1e-6:
                quad = [i * n + k, j * n + k, i * n + k + 1]
            fs.append(quad)
    ob = mesh_obj(name, vs, fs, **kw)
    weld(ob)
    return sharp(ob, 50)


def weld(ob, dist=1e-5):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def catmull(pts, n=16):
    pts = [np.array(p, float) for p in pts]
    p = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(pts[-1])
    return np.array(out)


def tube(name, pts, r, seg=12, curve=True, n=16, cap=True, closed=False, **kw):
    """Tube along points; `r` is a radius or a function of t in [0, 1]."""
    path = catmull(pts, n) if curve else np.array(pts, float)
    rf = r if callable(r) else (lambda t: r)
    m = len(path)
    vs, fs = [], []
    up = np.array([0.0, 1.0, 0.0])
    prev = None
    for i, p in enumerate(path):
        if closed:
            tan = path[(i + 1) % m] - path[i - 1]
        else:
            tan = path[min(i + 1, m - 1)] - path[max(i - 1, 0)]
        tan = tan / (np.linalg.norm(tan) + 1e-12)
        if prev is None:
            ref = up if abs(tan @ up) < 0.95 else np.array([1.0, 0, 0])
            a = np.cross(tan, ref)
        else:
            a = prev - tan * (prev @ tan)
        a /= np.linalg.norm(a) + 1e-12
        prev = a
        b = np.cross(tan, a)
        rad = rf(i / max(m - 1, 1))
        for k in range(seg):
            t = k / seg * math.tau
            vs.append(tuple(p + (a * math.cos(t) + b * math.sin(t)) * rad))
    rings = m if closed else m - 1
    for i in range(rings):
        i2 = (i + 1) % m
        for k in range(seg):
            k2 = (k + 1) % seg
            fs.append([i * seg + k, i * seg + k2, i2 * seg + k2, i2 * seg + k])
    if cap and not closed:
        fs.append(list(range(seg)))
        fs.append([(m - 1) * seg + k for k in range(seg)])
    return mesh_obj(name, vs, fs, **kw)


def sphere(name, at, r, seg=32, rings=20, **kw):
    rx, ry, rz = r if isinstance(r, (tuple, list)) else (r, r, r)
    vs, fs = [], []
    for i in range(rings + 1):
        th = i / rings * math.pi
        for k in range(seg):
            ph = k / seg * math.tau
            vs.append((at[0] + rx * math.sin(th) * math.cos(ph), at[1] + ry * math.cos(th), at[2] + rz * math.sin(th) * math.sin(ph)))
    for i in range(rings):
        for k in range(seg):
            k2 = (k + 1) % seg
            fs.append([i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k])
    ob = mesh_obj(name, vs, fs, **kw)
    weld(ob, min(rx, ry, rz) * 1e-3)
    return ob


def rot_y(p, a):
    c, s = math.cos(a), math.sin(a)
    return (p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c)


def place(ob, at=(0, 0, 0), ry=0.0, rx=0.0, rz=0.0):
    """Rotate (web axes, x then z then y) about the origin, then move; bakes the transform into the mesh."""
    m = Matrix.Translation(V(*at)) @ Matrix.Rotation(ry, 4, V(0, 1, 0)) @ Matrix.Rotation(rz, 4, V(0, 0, 1)) @ Matrix.Rotation(rx, 4, V(1, 0, 0))
    ob.data.transform(m)
    ob.data.update()
    return ob


def rounded_rect(w, h, r, seg=8):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def slab(name, w, h, d, r, bevel=0.004, bseg=3, seg=8, plane='xy', **kw):
    """Rounded-rectangle plate centred on the origin. plane 'xy' = upright (thickness along z), 'xz' = lying flat."""
    out = rounded_rect(w, h, r, seg)
    n = len(out)
    vs = []
    layers = []
    prof = []
    for i in range(bseg + 1):
        a = i / bseg * math.pi / 2
        prof.append((bevel * (1 - math.sin(a)), -d / 2 + bevel * (1 - math.cos(a))))
    prof = prof + [(ins, -z) for ins, z in reversed(prof)]
    for ins, z in prof:
        row = []
        ow, oh = w - 2 * ins, h - 2 * ins
        ring = rounded_rect(ow, oh, max(r - ins, 1e-4), seg)
        for x, y in ring:
            row.append(len(vs))
            vs.append((x, y, z) if plane == 'xy' else (x, z, y))
        layers.append(row)
    fs = []
    for a, b in zip(layers, layers[1:]):
        for i in range(n):
            j = (i + 1) % n
            fs.append([a[i], a[j], b[j], b[i]])
    fs.append(layers[0])
    fs.append(layers[-1])
    return sharp(mesh_obj(name, vs, fs, **kw), 45)


def box(name, w, h, d, bevel=0.003, **kw):
    return slab(name, w, h, d, bevel * 1.01, bevel=bevel, bseg=2, seg=2, **kw)


def quad(name, corners, uv=((0, 0), (1, 0), (1, 1), (0, 1)), uvname='bake', **kw):
    ob = mesh_obj(name, corners, [[0, 1, 2, 3]], smooth=False, fix=False, **kw)  # keeps the given winding
    me = ob.data
    layer = me.uv_layers.new(name=uvname)
    for li in range(4):
        layer.data[li].uv = uv[me.loops[li].vertex_index]
    return ob


def join(obs, name):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    obs[0].name = name
    obs[0].data.name = name
    return obs[0]


# ---------------------------------------------------------------- lights

def area(name, at, target, size, color, power, spread=math.pi, visible=False):
    l = bpy.data.lights.new(name, 'AREA')
    l.shape = 'RECTANGLE'
    l.size, l.size_y = size
    l.color = lin(color)[:3]
    l.energy = power
    l.spread = spread
    o = bpy.data.objects.new(name, l)
    bpy.context.collection.objects.link(o)
    o.location = V(*at)
    d = V(*target) - V(*at)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = visible
    return o


def point(name, at, color, power, radius=0.03):
    l = bpy.data.lights.new(name, 'POINT')
    l.color = lin(color)[:3]
    l.energy = power
    l.shadow_soft_size = radius
    o = bpy.data.objects.new(name, l)
    bpy.context.collection.objects.link(o)
    o.location = V(*at)
    return o


def camera(at, look, vfov, aspect):
    c = bpy.data.cameras.new('cam')
    o = bpy.data.objects.new('cam', c)
    bpy.context.collection.objects.link(o)
    o.location = V(*at)
    o.rotation_euler = (V(*look) - V(*at)).to_track_quat('-Z', 'Y').to_euler()
    c.sensor_fit = 'VERTICAL'
    c.angle = math.radians(vfov)
    c.clip_end = 5000
    bpy.context.scene.camera = o
    return o


# ---------------------------------------------------------------- images

def img_array(img):
    a = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(a)
    w, h = img.size
    return a.reshape(h, w, 4)[::-1].copy()


def denoise(color, albedo=None, normal=None, hdr=True, threads=6):
    import pyoidn
    color = np.ascontiguousarray(color[..., :3], np.float32)
    out = np.empty_like(color)
    with pyoidn.Device(pyoidn.OIDN_DEVICE_TYPE_CPU) as dev:
        dev.set_int('numThreads', threads)
        dev.commit()
        f = pyoidn.Filter(dev, pyoidn.OIDN_FILTER_TYPE_RT)
        try:
            f.set_image(pyoidn.OIDN_IMAGE_COLOR, color, pyoidn.OIDN_FORMAT_FLOAT3)
            if albedo is not None:
                albedo = np.ascontiguousarray(np.clip(albedo[..., :3], 0, 1), np.float32)
                f.set_image(pyoidn.OIDN_IMAGE_ALBEDO, albedo, pyoidn.OIDN_FORMAT_FLOAT3)
            if normal is not None:
                normal = np.ascontiguousarray(normal[..., :3], np.float32)
                f.set_image(pyoidn.OIDN_IMAGE_NORMAL, normal, pyoidn.OIDN_FORMAT_FLOAT3)
            f.set_image(pyoidn.OIDN_IMAGE_OUTPUT, out, pyoidn.OIDN_FORMAT_FLOAT3)
            f.set_bool('hdr', hdr)
            f.commit()
            f.execute()
            err = dev.get_error()
            if err is not None:
                raise RuntimeError(err)
        finally:
            f.release()
    return out


EXPOSURE = 1.16


def tone(x):
    """Scene-linear -> display sRGB (0..1): soft filmic shoulder per channel with a little highlight desaturation."""
    x = np.maximum(x[..., :3], 0) * EXPOSURE
    peak = x.max(-1, keepdims=True)
    # Highlights drift towards white so bright amber does not clip to flat yellow.
    k = np.clip((peak - 0.8) / 6.0, 0, 1) ** 0.8 * 0.55
    x = x * (1 - k) + peak * k
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    y = x * 0.62
    y = np.clip(y * (a * y + b) / (y * (c * y + d) + e), 0, 1)
    return np.where(y <= 0.0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - 0.055)


def save_rgb(path, srgb, quality=88, dither=True):
    from PIL import Image
    a = srgb * 255
    if dither:
        rng = np.random.default_rng(1)
        a = a + (rng.random(a.shape) - 0.5)
    im = Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8))
    if str(path).endswith('.webp'):
        im.save(path, quality=quality, method=6)
    else:
        im.save(path)
    return im
