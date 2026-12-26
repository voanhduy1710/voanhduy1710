"""Turns the rendered window views into the site's files: python pack_views.py <rendersDir> <web/public/desk/views>

Per picture <name>.png: <name>.webp (2048 wide), <name>-low.webp (1024) for phones and light machines, and <name>-thumb.webp
(240 x 150, the part the overview shows) for the picker. `hanoi` (city.py) is less tall than the others; its thumbnail is cut from
the finished picture when there is no new render.
"""
import glob
import os
import sys

from PIL import Image

src, out = map(os.path.abspath, sys.argv[1:3])
os.makedirs(out, exist_ok=True)


def thumb(im, name):
    w, h = im.size
    im = im.crop((0, max(0, h - w * 1544 // 2048), w, h))  # a picture that grew upwards: the part it had before
    h = im.height
    cw = int(w * 0.8)
    ch = int(cw * 150 / 240)
    x, y = (w - cw) // 2, int((h - ch) * 0.55)
    im.crop((x, y, x + cw, y + ch)).resize((240, 150), Image.LANCZOS).save(f'{out}/{name}-thumb.webp', quality=78, method=6)


for f in sorted(glob.glob(f'{src}/*.png')):
    name = os.path.splitext(os.path.basename(f))[0]
    im = Image.open(f).convert('RGB')
    im.save(f'{out}/{name}.webp', quality=84, method=6)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(f'{out}/{name}-low.webp', quality=82, method=6)
    thumb(im, name)
if os.path.exists(f'{out}/hanoi.webp'):
    thumb(Image.open(f'{out}/hanoi.webp').convert('RGB'), 'hanoi')
for f in sorted(os.listdir(out)):
    print(f'{f:24} {os.path.getsize(f"{out}/{f}") / 1024:6.0f} KB')
