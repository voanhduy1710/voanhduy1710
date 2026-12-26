"""The branch outside the window (top left), rendered with transparency: python leaves.py <workDir> <out.png> [width] [samples]"""
import os
import random
import sys

import bpy
import numpy as np

from lib import *  # noqa: F403

work, out = map(os.path.abspath, sys.argv[1:3])
W = int(sys.argv[3]) if len(sys.argv) > 3 else 512
spp = int(sys.argv[4]) if len(sys.argv) > 4 else 32
rnd = random.Random(8)
s = reset(int(os.environ.get('THREADS', '6')))
s.render.film_transparent = True
# Plate of 2.4 x 1.8 m seen straight on.
camera((0, 0, 12), (0, 0, 0), math.degrees(2 * math.atan(0.9 / 12)), 2.4 / 1.8)
m = principled('leaf', '#3f6a2c', 0.4)
noise_color(m, '#2f5522', '#5b8a34', 5)
bark = principled('bark', '#2a1c14', 0.9)


def leaf(p, ang, size, tilt):
    nu, nv = 7, 8
    vs, fs = [], []
    d = Vector((math.cos(ang), math.sin(ang), 0.15 * math.sin(tilt)))
    n = Vector((math.sin(tilt) * 0.6, math.cos(tilt) * 0.3, 1)).normalized()
    side = d.cross(n).normalized()
    for i in range(nv + 1):
        t = i / nv
        hw = 0.3 * math.sin(math.pi * t ** 0.8) ** 0.9 * (1 - 0.25 * t)
        for j in range(nu):
            u = j / (nu - 1) * 2 - 1
            q = Vector(p) + (side * u * hw + d * t + n * (0.22 * abs(u) * hw - 0.25 * t * t)) * size
            vs.append(tuple(q))
    for i in range(nv):
        for j in range(nu - 1):
            a = i * nu + j
            fs.append([a, a + 1, a + nu + 1, a + nu])
    mesh_obj('leaf', vs, fs, m)


branches = [
    [(-1.3, 0.75, 0), (-0.8, 0.72, 0.05), (-0.3, 0.78, 0), (0.25, 0.7, 0.05), (0.7, 0.72, 0)],
    [(-1.3, 0.45, 0), (-0.95, 0.36, 0.05), (-0.65, 0.2, 0), (-0.42, -0.02, 0)],
    [(-0.9, 0.72, 0), (-0.55, 0.5, 0.05), (-0.2, 0.42, 0)],
    [(-1.3, 0.1, 0), (-1.05, -0.08, 0), (-0.9, -0.32, 0)],
    [(0.1, 0.72, 0), (0.32, 0.52, 0), (0.42, 0.36, 0)],
]
for b in branches:
    tube('br', b, lambda t: 0.014 * (1.1 - t), 8, mat=bark)
    path = catmull(b, 16)
    n = int(len(path) * 0.62)
    for k in range(n):
        p = path[int((k + 0.5) / n * (len(path) - 1))]
        a = rnd.choice([-1, 1]) * rnd.uniform(0.3, 1.3) - 1.1
        leaf((p[0] + rnd.uniform(-0.04, 0.04), p[1] + rnd.uniform(-0.05, 0.05), rnd.uniform(-0.12, 0.12)), a, rnd.uniform(0.15, 0.25), rnd.uniform(-1, 1))
w = bpy.data.worlds.new('w')
s.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = lin('#3a5a90')
w.node_tree.nodes['Background'].inputs[1].default_value = 0.4
area('moon', (3, 1.5, -2.5), (0, 0.3, 0), (1.5, 1.5), '#a9c0ff', 190)
area('room', (2.2, -2.4, 3.2), (-0.3, 0.3, 0), (1.5, 1), '#ffb060', 120)
s.render.resolution_x, s.render.resolution_y = W, int(W * 0.75)
s.cycles.samples = spp
s.cycles.use_denoising = True
s.cycles.denoiser = 'OPENIMAGEDENOISE'
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.image_settings.color_mode = 'RGBA'
s.render.filepath = out + '.exr'
bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(out + '.exr')
im.colorspace_settings.name = 'Non-Color'
im.alpha_mode = 'STRAIGHT'
a = img_array(im)
al = a[..., 3:4]
rgb = tone(a[..., :3] / np.maximum(al, 1e-3))
from PIL import Image  # noqa: E402

Image.fromarray((np.clip(np.concatenate([rgb, al], -1), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(out)
