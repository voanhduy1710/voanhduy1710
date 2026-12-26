"""Quick path-traced look at the scene: python preview.py <workDir> <out.png> [width] [samples] [camera]"""
import sys
import time

import bpy
import numpy as np

import scene as S
from lib import *  # noqa: F403

import os
work, out = map(os.path.abspath, sys.argv[1:3])
W = int(sys.argv[3]) if len(sys.argv) > 3 else 840
spp = int(sys.argv[4]) if len(sys.argv) > 4 else 24
view = sys.argv[5] if len(sys.argv) > 5 else 'home'
t = time.time()
s = reset(int(os.environ.get("THREADS", "6")))
S.build(work)
views = {
    'home': (S.CAM, S.LOOK, S.VFOV, 16 / 9),
    'cat': ((-0.4, 1.3, 1.2), (-0.65, 0.89, 0.05), 28, 1.5),
    'lamp': ((-0.6, 1.7, 1.6), (-1.2, 1.2, -0.2), 34, 1.5),
    'right': ((1.0, 1.9, 1.9), (1.35, 1.3, -0.5), 40, 1.5),
    'wall': ((0.12, 2.12, 2.9), (0.12, 2.1, -0.65), 27, 1.9),
    'certs': ((1.6, 2.0, 1.4), (1.735, 1.98, -0.72), 30, 1.1),
    'medal': ((1.3, 1.25, 0.9), (1.55, 0.86, -0.05), 26, 1.5),
}
at, look, fov, asp = views[view]
camera(at, look, fov, asp)
s.render.resolution_x, s.render.resolution_y = W, int(W / asp)
s.cycles.samples = spp
s.cycles.use_denoising = True
s.cycles.denoiser = 'OPENIMAGEDENOISE'
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.filepath = out + '.exr'
print('built', round(time.time() - t, 1))
bpy.ops.render.render(write_still=True)
im = bpy.data.images.load(out + '.exr')
im.colorspace_settings.name = 'Non-Color'
save_rgb(out, tone(img_array(im)), dither=False)
print('done', round(time.time() - t, 1))
