"""Turns the bake output into the site's files: python pack.py <workDir> <web/public/desk/scene>

Writes <group>.webp and a half-size <group>-low.webp per texture, city / leaves plates, desk.glb (meshopt, via gltfpack)
and meta.json for the site (web/src/components/desk/scene/meta.json). The cat has its own files: cat.bin (pack-cat.mjs), cat.webp and catlight.webp.
"""
import glob
import os
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image

import cat
from lib import save_rgb, tone  # noqa: E402

work, out = map(os.path.abspath, sys.argv[1:3])
os.makedirs(out, exist_ok=True)
QUALITY = {'wall': 94, 'desk': 90, 'paper': 92}


def write(im, name, q):
    im.save(f'{out}/{name}.webp', quality=q, method=6)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{out}/{name}-low.webp', quality=q, method=6)


def grade_desk(x):
    """Colour grade of the desk top (linear): a stronger warm pool under the lamp, and the cat's paws set down on the wood."""
    h, w = x.shape[:2]
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    r2 = ((u / w - 0.215) / 0.15) ** 2 + ((v / h - 0.56) / 0.42) ** 2
    pool = np.exp(-r2)[..., None] * np.array([0.5, 0.44, 0.32], np.float32)
    # Place on the desk for each pixel, see desk() in scene.py (half size plus 8 cm of folded edge; its middle is at z 0.045).
    shade = cat.contact(((u + 0.5) / w - 0.5) * 2 * 1.91, ((v + 0.5) / h - 0.5) * 2 * 0.65 + 0.045)
    pool = pool - shade[..., None] * (1 + pool)
    x = x.copy()
    x[..., :3] = x[..., :3] * np.array([0.98, 1.04, 0.98], np.float32) * (1 + pool)
    return x


for f in sorted(glob.glob(f'{work}/bake_*.npy')):
    g = os.path.basename(f)[5:-4]
    if g == 'cat':
        continue
    lin = np.load(f).astype(np.float32)
    srgb = tone(grade_desk(lin) if g == 'desk' else lin)
    tmp = f'{work}/pack.png'
    save_rgb(tmp, srgb)
    write(Image.open(tmp).convert('RGB'), g, QUALITY.get(g, 86))
for name, q in (('city', 86), ('leaves', 86)):
    src = f'{work}/{name}.png'
    if os.path.exists(src):
        write(Image.open(src), name, q)
        if name == 'city':  # one of the views outside the window
            for tail in ('', '-low'):
                os.replace(f'{out}/city{tail}.webp', f'{out}/../views/hanoi{tail}.webp')
if os.path.exists(f'{out}/paper-low.webp'):
    os.remove(f'{out}/paper-low.webp')
pack = os.environ.get('GLTFPACK', f'{work}/gp/node_modules/gltfpack/cli.js')
subprocess.run(['node', pack, '-i', f'{work}/desk-raw.glb', '-o', f'{out}/desk.glb', '-cc', '-kn', '-km', '-kv', '-vp', '16', '-vtf'], check=True)
shutil.copy(f'{work}/meta.json', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'components', 'desk', 'scene', 'meta.json'))
cat.streams(work, out)
subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack-cat.mjs'), work, f'{out}/cat.bin'], check=True)
total = 0
for f in sorted(os.listdir(out)):
    n = os.path.getsize(f'{out}/{f}')
    if not f.endswith('-low.webp'):
        total += n
    print(f'{f:22} {n / 1024:8.0f} KB')
print('high tier total', round(total / 1024), 'KB')
