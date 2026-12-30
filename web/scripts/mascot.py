"""The owner's mascot as the site's pictures. Needs Pillow, numpy and opencv.

    python scripts/mascot.py <sticker.png> <doll.png>

sticker.png: the 2D figure with its cream outline, cut out. doll.png: the 3D figure, cut out, edges cleaned.
Writes public/mascot.webp and mascot-small.webp (2D page), and public/desk/scene/doll.webp and doll-low.webp (3D desk).
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / 'public'


def trimmed(path):
    im = Image.open(path).convert('RGBA')
    return im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())


def sticker(path):
    im = trimmed(path)
    im.save(PUBLIC / 'mascot.webp', quality=88, method=6)
    im.resize((200, round(200 * im.height / im.width)), Image.LANCZOS).save(PUBLIC / 'mascot-small.webp', quality=88, method=6)


def doll(path):
    a = np.asarray(trimmed(path)).astype(np.float32)
    rgb, alpha = a[..., :3], a[..., 3]
    # The colour runs on past the edge: the graphics chip mixes neighbouring pixels, clear ones too, and they must not leave a rim.
    solid = (alpha > 245).astype(np.float32)
    out = rgb * solid[..., None]
    done = solid.copy()
    for s in (2, 6, 20, 60, 200):
        w = cv2.GaussianBlur(solid, (0, 0), s)
        fill = cv2.GaussianBlur(rgb * solid[..., None], (0, 0), s) / np.maximum(w, 1e-6)[..., None]
        new = (done == 0) & (w > 0.02)
        out[new] = fill[new]
        done[new] = 1
    h, w = alpha.shape
    # The light of the room: the lamp stands at its left, and it gets darker towards the desk.
    out *= np.linspace(1.12, 0.80, w)[None, :, None] * np.linspace(1.02, 0.80, h)[:, None, None] * np.array([1.03, 0.95, 0.84])
    im = Image.fromarray(np.dstack([out.clip(0, 255), alpha]).astype(np.uint8))
    for name, size in (('doll', im.size), ('doll-low', (w // 2, h // 2))):
        # Colour and alpha apart: together, clear pixels would lose their colour.
        rgb, a = im.convert('RGB').resize(size, Image.LANCZOS), im.getchannel('A').resize(size, Image.LANCZOS)
        rgb.putalpha(a)
        rgb.save(PUBLIC / 'desk' / 'scene' / f'{name}.webp', quality=88, method=6, exact=True)


sticker(sys.argv[1])
doll(sys.argv[2])
