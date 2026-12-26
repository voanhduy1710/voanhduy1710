"""The books on the shelf over the skills: our own plain spines, title and author set as text (no cover art, no logos).

    python spines.py out.png      a sheet with all of them, to check the spelling
"""
import sys

from PIL import Image, ImageDraw, ImageFont

PX = 3600  # pixels per metre of spine
FONTS = 'C:/Windows/Fonts/'
SERIF, SERIF_B, ROMAN, SANS, SANS_B, NARROW, GEO, GEO_B, SLAB, HUMAN = (
    FONTS + f for f in ('georgia.ttf', 'georgiab.ttf', 'pala.ttf', 'corbel.ttf', 'corbelb.ttf', 'framdcn.ttf', 'GOTHIC.TTF', 'GOTHICB.TTF', 'ROCKB.TTF', 'candarab.ttf'))
GOLD, CREAM, INK = '#e2b762', '#f6ead2', '#1d1a18'


def potter(rest, colour, thick):
    return dict(title=['HARRY POTTER', rest], author='', cover=colour, ink=GOLD, font=FONTS + 'palab.ttf', first=FONTS + 'palab.ttf', thick=thick, high=0.226, look='bands')


BOOKS = {
    'hp1': potter('Philosopher’s Stone', '#7c1f1c', 0.053),
    'hp2': potter('Chamber of Secrets', '#1f5a3c', 0.053),
    'hp3': potter('Prisoner of Azkaban', '#43306e', 0.056),
    'hp4': potter('Goblet of Fire', '#9a4a17', 0.066),
    'hp5': potter('Order of the Phoenix', '#1c3f73', 0.072),
    'hp6': potter('Half-Blood Prince', '#26524f', 0.062),
    'hp7': potter('Deathly Hallows', '#6a1d3a', 0.064),
    'rules': dict(title=['12 Rules', 'for Life'], author='Jordan B. Peterson', cover='#e0d6c0', ink='#23314f', font=SERIF_B, thick=0.064, high=0.218, look='rule', mark='#b8862f'),
    'thinking': dict(title=['Thinking,', 'Fast and Slow'], author='Daniel Kahneman', cover='#e6dfd0', ink=INK, font=SANS_B, thick=0.068, high=0.214, look='block', mark='#c9402c'),
    'sapiens': dict(title=['Sapiens'], author='Yuval Noah Harari', cover='#c9b48c', ink='#3a2417', font=SERIF_B, thick=0.062, high=0.222, look='rule', mark='#7a2e1d'),
    'atomic': dict(title=['Atomic', 'Habits'], author='James Clear', cover='#ece5d6', ink='#8a4f0c', font=GEO_B, thick=0.058, high=0.206, look='dots', mark='#a8741a'),
    'ddia': dict(title=['Designing', 'Data-Intensive', 'Applications'], author='Martin Kleppmann', cover='#1f3340', ink=CREAM, font=SANS_B, thick=0.082, high=0.236, look='block', mark='#c8483a'),
    'fde': dict(title=['Fundamentals', 'of Data', 'Engineering'], author='Joe Reis & Matt Housley', cover='#d8cdb4', ink='#0d2229', font=SANS_B, thick=0.078, high=0.232, look='block', mark='#2f8f86'),
    'dwt': dict(title=['The Data', 'Warehouse', 'Toolkit'], author='Ralph Kimball & Margy Ross', cover='#a3381f', ink=CREAM, font=SLAB, thick=0.078, high=0.238, look='rule', mark='#f0c069'),
    'swd': dict(title=['Storytelling', 'with Data'], author='Cole Nussbaumer Knaflic', cover='#e2dac8', ink='#1b2735', font=GEO_B, thick=0.06, high=0.224, look='chart', mark='#e07b28'),
    'pyda': dict(title=['Python for', 'Data Analysis'], author='Wes McKinney', cover='#23506e', ink='#ffe3a0', font=SANS_B, thick=0.068, high=0.23, look='rule', mark='#f3c34f'),
    'homl': dict(title=['Hands-On', 'Machine Learning'], author='Aurélien Géron', cover='#2f6b52', ink=CREAM, font=SANS_B, thick=0.064, high=0.27, look='block', mark='#e6a03c'),
    'dl': dict(title=['Deep Learning'], author='Goodfellow, Bengio, Courville', cover='#22314f', ink='#a9dff0', font=GEO_B, thick=0.056, high=0.262, look='dots', mark='#5fc3da'),
    'clean': dict(title=['Clean Code'], author='Robert C. Martin', cover='#d9d2c1', ink='#26323a', font=SERIF_B, thick=0.05, high=0.246, look='rule', mark='#3f7f9a'),
    'aima': dict(title=['Artificial', 'Intelligence', 'A Modern Approach'], author='Stuart Russell & Peter Norvig', cover='#39306b', ink=CREAM, font=SANS_B, thick=0.088, high=0.24, look='bands', mark='#e2b762'),
}
SCALE = 1.08  # a little larger than life: the titles are read from the other side of the room
for _b in BOOKS.values():
    _b['thick'] *= SCALE
    _b['high'] *= SCALE


def fit(lines, fonts, w, h, gap):
    """Largest size at which the lines fit; `fonts` one per line, second value a factor for its size."""
    size = 8
    best = None
    while True:
        fs = [ImageFont.truetype(f, max(4, int(size * k))) for f, k in fonts]
        boxes = [f.getbbox(t) for f, t in zip(fs, lines)]
        heights = [f.getbbox('Hg')[3] - f.getbbox('Hg')[1] for f in fs]
        if max(b[2] - b[0] for b in boxes) > w or sum(heights) * gap > h:
            return best
        best = (fs, boxes, heights)
        size += 1


def spine(key):
    """The spine as an upright picture (thickness x height)."""
    b = BOOKS[key]
    L, T = int(b['high'] * PX), int(b['thick'] * PX)
    im = Image.new('RGB', (L, T), b['cover'])
    d = ImageDraw.Draw(im)
    ink, mark = b['ink'], b.get('mark', b['ink'])
    x0, x1 = int(L * 0.05), int(L * 0.95)
    if b['look'] == 'bands':
        for x in (0.022, 0.034, 0.957, 0.969):
            d.rectangle([L * x, 0, L * x + 0.0011 * PX, T], fill=mark)
        x0, x1 = int(L * 0.062), int(L * 0.935)
    elif b['look'] == 'rule':
        for x in (0.03, 0.962):
            d.rectangle([L * x, 0, L * x + 0.0024 * PX, T], fill=mark)
        x0, x1 = int(L * 0.065), int(L * 0.935)
    elif b['look'] == 'block':
        d.rectangle([0, 0, L * 0.05, T], fill=mark)
        x0, x1 = int(L * 0.085), int(L * 0.96)
    elif b['look'] == 'dots':
        for i in range(3):
            c, r = T * (0.25 + 0.25 * i), 0.0032 * PX
            d.ellipse([L * 0.04 - r, c - r, L * 0.04 + r, c + r], fill=mark)
        x0, x1 = int(L * 0.075), int(L * 0.955)
    elif b['look'] == 'chart':
        for i, k in enumerate((0.3, 0.55, 0.42, 0.8)):
            y = T * (0.14 + 0.19 * i)
            d.rectangle([L * 0.02, y, L * (0.02 + 0.055 * k), y + T * 0.12], fill=mark if i == 3 else '#a9b1ba')
        x0, x1 = int(L * 0.095), int(L * 0.955)
    # The author at the foot, in two lines when the name is long; the title takes the rest.
    names = [b['author']]
    if len(b['author']) > 14:
        words = b['author'].split(' ')
        cut = min(range(1, len(words)), key=lambda i: max(len(' '.join(words[:i])), len(' '.join(words[i:]))))
        names = [' '.join(words[:cut]), ' '.join(words[cut:])]
    aw = int((x1 - x0) * 0.19)
    small = b['font'] if b['font'] not in (SERIF_B, SLAB) else SERIF_B
    fs, bx, hs = fit(names, [(small, 1)] * len(names), aw, T * 0.5, 1.25)

    def put(fs, bx, hs, lines, x, w, gap, align):
        total = sum(hs) * gap - hs[-1] * (gap - 1)
        y = (T - total) / 2
        for f, q, h, t in zip(fs, bx, hs, lines):
            tw = q[2] - q[0]
            px = x if align == 'l' else x + w - tw if align == 'r' else x + (w - tw) / 2
            top = f.getbbox('Hg')[1]
            d.text((px - q[0], y - top), t, font=f, fill=ink)
            y += h * gap

    if b['author']:
        put(fs, bx, hs, names, x1 - aw, aw, 1.25, 'r')
        tw = x1 - x0 - aw - int(L * 0.03)
    else:
        tw = x1 - x0
    lines = b['title']
    fonts = [(b['font'], 1)] * len(lines)
    if key.startswith('hp'):
        # Each line as wide as the spine, or as large as half of it allows.
        parts = [fit([t], [(f, 1)], tw, T * k, 1.0) for t, f, k in zip(lines, (b['first'], b['font']), (0.42, 0.36))]
        put(*[sum((list(p[i]) for p in parts), []) for i in range(3)], lines, x0, tw, 1.12, 'c')
        return im.rotate(-90, expand=True)
    elif key == 'aima':
        fonts = [(b['font'], 1), (b['font'], 1), (b['font'], 0.68)]
    fs, bx, hs = fit(lines, fonts, tw, T * 0.88, 1.1)
    put(fs, bx, hs, lines, x0, tw, 1.1, 'l')
    return im.rotate(-90, expand=True)


if __name__ == '__main__':
    ims = [spine(k) for k in BOOKS]
    W = sum(i.width + 12 for i in ims)
    sheet = Image.new('RGB', (W, max(i.height for i in ims)), '#33363c')
    x = 0
    for i in ims:
        sheet.paste(i, (x, sheet.height - i.height))
        x += i.width + 12
    sheet.save(sys.argv[1])
