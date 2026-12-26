"""Bakes the desk scene into textures and exports the geometry.

    python bake.py <workDir> prepare                 build, unwrap, save scene.blend + desk-raw.glb + meta.json
    python bake.py <workDir> bake <group> [scale] [samples]   path-trace one texture (run one process per group)

Everything is baked as seen from the home camera, so gloss and reflections are in the textures and the site can draw
the whole room with unlit materials.
"""
import json
import os
import sys
import time

import bpy  # first: it provides bmesh and mathutils
import bmesh
import numpy as np

from lib import *  # noqa: F403

SIZES = {'wall': (2048, 1024), 'desk': (4096, 1384), 'floor': (512, 192), 'room': (1024, 1024), 'props': (2048, 2048), 'props2': (2048, 2048), 'plant': (2048, 2048), 'cat': (512, 512), 'paper': (1024, 512), 'shade': (512, 512)}
OWN_UV = {'wall', 'desk', 'floor', 'paper', 'cat'}
WEIGHT = {
    'back': 0.5, 'piping': 0.5, 'armrest': 0.4, 'armpost': 0.2, 'shell': 0.45, 'front': 0.5, 'neck': 0.6, 'foot': 0.7, 'case': 0.7, 'seat': 0.3, 'column': 0.4, 'spoke': 0.4, 'caster': 0.4, 'keys': 1.0, 'mat': 0.5, 'hood': 0.8, 'mouse': 1.2,
    'shade': 1.15, 'mug': 1.3, 'handle': 1.3, 'pen': 1.6, 'cover': 0.8, 'spine': 1.3, 'pages': 0.6, 'saucer': 0.7, 'pot': 0.9, 'sheets': 0.3, 'soil': 0.5, 'under': 0.1,
    'ghmark': 2.2, 'ghdisc': 1.3, 'ghfoot': 0.8, 'leg': 0.6, 'bar': 1.0,
}


def select(obs):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


# Camera positions of the site's stops (lib/desk/stops.ts), used to find faces nobody can see.
VIEWS = [(0, 2.6, 4.35), (0.35, 2.7, 4.7), (-0.35, 2.5, 4.7), (-0.2, 1.6, 1.6), (0.45, 1.6, 1.6), (0.12, 2.15, 2.4), (1.4, 2.0, 1.9), (-0.9, 2.0, 1.2), (0.7, 1.7, 1.5), (-0.3, 1.4, 1.5), (-1.3, 2.4, 2.4), (0, 2.6, 6.5)]


def unseen(ob, two_sided):
    """Faces that no view can see: turned away from, or covered in, every one of them."""
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    cams = [V(*c) for c in VIEWS]
    out = set()
    me = ob.data
    for p in me.polygons:
        c = p.center
        pts = [c] + [c.lerp(me.vertices[v].co, 0.85) for v in list(p.vertices)[::2]]
        seen = False
        for cam in cams:
            if not two_sided and p.normal.dot(cam - c) <= 0:
                continue
            for q in pts:
                d = cam - q
                n = p.normal if p.normal.dot(d) > 0 else -p.normal
                hit = sc.ray_cast(dg, q + n * 0.0012, d.normalized(), distance=d.length)
                if not hit[0]:
                    seen = True
                    break
            if seen:
                break
        if not seen:
            out.add(p.index)
    return out


def face_viewer(ob, cam):
    """Open surfaces (cups, discs, the lamp's inside) must point at the viewer, or they are baked from behind:
    decided by the faces that have a free line of sight to the camera."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    if any(e.is_boundary for e in bm.edges):
        sc = bpy.context.scene
        dg = bpy.context.evaluated_depsgraph_get()
        s = 0
        for f in bm.faces:
            c = f.calc_center_median()
            d = (cam - c).normalized()
            if not sc.ray_cast(dg, c + d * 0.0015, d, distance=20)[0]:
                s += f.normal.dot(d) * f.calc_area()
        if s < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(ob.data)
            print('flipped', ob.name)
    bm.free()


def prepare(work):
    import scene as S
    s = reset()
    meta = S.build(work)
    camera(S.CAM, S.LOOK, S.VFOV, 16 / 9)
    parts = []
    hidden = {}
    for g in SIZES:
        if g in OWN_UV:
            continue
        for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.get('group') == g]:
            if g != 'plant':
                face_viewer(o, V(*S.CAM))
        for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.get('group') == g]:
            hidden[o.name] = unseen(o, g == 'plant')
    for g in SIZES:
        obs = [o for o in bpy.data.objects if o.type == 'MESH' and o.get('group') == g]
        for o in obs:
            me = o.data
            part = o.get('part', g)
            if part not in parts:
                parts.append(part)
            a = me.attributes.new('part', 'INT', 'FACE')
            a.data.foreach_set('value', [parts.index(part)] * len(me.polygons))
            key = o.name.split('.')[0]
            if g not in OWN_UV:
                hid = me.attributes.new('hidden', 'INT', 'FACE')
                hid.data.foreach_set('value', [1 if i in hidden[o.name] else 0 for i in range(len(me.polygons))])
            w = me.attributes.new('weight', 'FLOAT', 'FACE')
            w.data.foreach_set('value', [WEIGHT.get(key, 1.0)] * len(me.polygons))
            if g not in OWN_UV:
                while me.uv_layers:
                    me.uv_layers.remove(me.uv_layers[0])
                me.uv_layers.new(name='bake')
        ob = join(obs, g)
        ob['group'] = g
        if g in OWN_UV:
            continue
        select([ob])
        # Unseen faces still cast shadows in the bake, but get no texture space and are not exported.
        hid = ob.data.attributes['hidden'].data
        for p in ob.data.polygons:
            p.hide = hid[p.index].value == 1
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0)
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale()
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = ob.data.uv_layers['bake'].data
        w = ob.data.attributes['weight'].data
        for p in ob.data.polygons:
            for li in p.loop_indices:
                uv[li].uv = uv[li].uv * w[p.index].value
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0022, shape_method='CONVEX')
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = ob.data.uv_layers['bake'].data
        hid = ob.data.attributes['hidden'].data
        n = 0
        for p in ob.data.polygons:
            if hid[p.index].value == 1:
                n += 1
                for li in p.loop_indices:
                    uv[li].uv = (-2.0, -2.0)
            p.hide = False
        print(g, len(ob.data.polygons), 'faces,', n, 'never seen')
    # Screens stay as they are (live canvases on the site).
    bpy.ops.wm.save_as_mainfile(filepath=f'{work}/scene.blend', compress=True)
    meta['textures'] = {g: SIZES[g] for g in SIZES}

    # Export: one node per part, positions and UVs only.
    out = []
    for g in [*(g for g in SIZES if g != 'cat'), 'screen']:  # the cat has its own file (pack.py)
        for ob in [o for o in bpy.data.objects if o.type == 'MESH' and o.get('group') == g]:
            names = {ob.get('part')} if g == 'screen' else {parts[v.value] for v in ob.data.attributes['part'].data}
            for name in names:
                bm = bmesh.new()
                bm.from_mesh(ob.data)
                if g != 'screen':
                    lay = bm.faces.layers.int['part']
                    idx = parts.index(name)
                    hid = bm.faces.layers.int.get('hidden')
                    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] != idx or (hid and f[hid])], context='FACES')
                me = bpy.data.meshes.new(name)
                bm.to_mesh(me)
                bm.free()
                for a in [a.name for a in me.attributes if a.name in ('part', 'weight', 'hidden', 'Col')]:
                    me.attributes.remove(me.attributes[a])
                me.materials.clear()
                o = bpy.data.objects.new(f'{name}__{g}', me)
                bpy.context.collection.objects.link(o)
                out.append(o)
    select(out)
    bpy.ops.export_scene.gltf(
        filepath=f'{work}/desk-raw.glb', export_format='GLB', use_selection=True, export_normals=False, export_materials='NONE', export_animations=False, export_yup=True, export_extras=False, export_attributes=False,
    )
    with open(f'{work}/meta.json', 'w') as f:
        json.dump(meta, f, indent=1)


def bake(work, g, scale, spp):
    t = time.time()
    bpy.ops.wm.open_mainfile(filepath=f'{work}/scene.blend')
    s = bpy.context.scene
    s.render.threads = int(os.environ.get('THREADS', '6'))
    w, h = (max(16, int(v * scale)) for v in SIZES[g])
    ob = bpy.data.objects[g]
    for i, name in enumerate(('screen0.png', 'screen1.png')):
        im = bpy.data.images.get(name)
        if im:
            im.reload()

    def run(kind, samples, **kw):
        im = bpy.data.images.new(f'{g}_{kind}', w, h, alpha=False, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        for m in {m for m in ob.data.materials if m}:
            nt = m.node_tree
            n = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage')
            n.name = 'BAKE'
            n.image = im
            nt.nodes.active = n
        ob.data.uv_layers.active = ob.data.uv_layers['bake']
        select([ob])
        s.cycles.samples = samples
        bpy.ops.object.bake(type=kind, margin=max(2, int(10 * scale)), margin_type='EXTEND', use_clear=True, **kw)
        return img_array(im)[..., :3]

    s.cycles.use_adaptive_sampling = False
    if g == 'cat':
        # Only the light that falls on the coat: the site adds the coat's colours and the hairs.
        import cat
        light = run('DIFFUSE', spp, pass_filter={'DIRECT', 'INDIRECT'})
        normal = run('NORMAL', 4, normal_space='OBJECT') * 2 - 1
        res = denoise(light, np.full_like(light, 0.8), normal)
        m = np.load(f'{work}/cat.npz')
        _, mask = cat.rasterise(m['uv'], np.zeros((*m['tri'].shape, 1)), w)
        res = cat.spread(res, mask)
        np.save(f'{work}/bake_{g}.npy', res.astype(np.float16))
        print('baked', g, (w, h), 'brightest', round(float(np.percentile(res, 99.5)), 2), round(time.time() - t, 1), 's')
        return
    s.render.bake.view_from = 'ACTIVE_CAMERA'
    color = run('COMBINED', spp)
    albedo = run('DIFFUSE', 4, pass_filter={'COLOR'})
    normal = run('NORMAL', 4, normal_space='OBJECT') * 2 - 1
    res = denoise(color, albedo, normal)
    np.save(f'{work}/bake_{g}.npy', res.astype(np.float16))
    save_rgb(f'{work}/bake_{g}.png', tone(res))
    print('baked', g, (w, h), round(time.time() - t, 1), 's')


if __name__ == '__main__':
    work = os.path.abspath(sys.argv[1])
    if sys.argv[2] == 'prepare':
        prepare(work)
    else:
        bake(work, sys.argv[3], float(sys.argv[4]) if len(sys.argv) > 4 else 1.0, int(sys.argv[5]) if len(sys.argv) > 5 else 64)
