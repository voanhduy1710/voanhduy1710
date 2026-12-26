"""Coat of the cat: colour for every place (linear), length and direction of the fur. Same units as catshape.py.
The marks are listed by hand in catmarks.json (places along each, half width, darkness)."""
import json
import os
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
import catshape as C
from catshape import step

D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catmarks.json')))
_r = np.random.default_rng(7).random((96, 96, 96)).astype(np.float32)
_soft = gaussian_filter(_r, 1.0, mode='wrap')
_soft = (_soft - _soft.mean()) / _soft.std()
_hard = gaussian_filter(_r, 0.55, mode='wrap')
_hard = (_hard - _hard.mean()) / _hard.std()


def noise(p, size, seed=0):
    """Smooth random field, about -2..2; `size` = width of its lumps."""
    q = (p / size * 1.6 + np.array([13.7, 41.3, 7.9]) * seed)
    return map_coordinates(_soft, q.T, order=1, mode='grid-wrap')


def strands(p, comb, width, length, seed=0, n=8):
    """Noise drawn out along the fur: single hairs."""
    out = 0
    for k in np.linspace(-0.5, 0.5, n):
        q = (p + comb * (k * length)) / width + np.array([5.3, 17.1, 71.7]) * seed
        out = out + map_coordinates(_hard, q.T, order=1, mode='grid-wrap')
    return out / n * np.sqrt(n) * 0.62


def mixc(a, b, t):
    t = np.asarray(t)[:, None]
    return a * (1 - t) + np.asarray(b) * t


def seg_dist(p, L):
    """Distance to a line of places and position along it 0..1."""
    L = np.asarray(L, float)
    if len(L) == 1:
        return np.linalg.norm(p - L[0], axis=1), np.zeros(len(p))
    d, t0 = np.full(len(p), 1e9), np.zeros(len(p))
    ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
    for i in range(len(L) - 1):
        ab = L[i + 1] - L[i]
        t = np.clip(((p - L[i]) @ ab) / (ab @ ab + 1e-9), 0, 1)
        e = np.linalg.norm(p - L[i] - t[:, None] * ab, axis=1)
        k = e < d
        d[k] = e[k]
        t0[k] = (ln[i] + t[k] * (ln[i + 1] - ln[i])) / max(ln[-1], 1e-6)
    return d, t0


def comb(p):
    """The way the fur lies (unit vectors, not yet in the surface)."""
    x, y, z = p.T
    ax = np.abs(x)
    sg = np.sign(x)
    s = C.mir(p)
    hw = C.head_weight(p)
    one = np.ones(len(p))
    # Back: to the tail. Flank: down and back, steeper towards the belly.
    down = step(425, 340, y) * 1.3 + step(330, 170, y) * 1.4
    d = np.stack([0.25 * sg * step(0, 60, ax), -down, -one * (1 - 0.45 * step(330, 180, y))], 1)
    front = step(150, 230, z)[:, None]
    d = d * (1 - front) + np.stack([0.3 * sg * step(0, 60, ax), -one, -0.25 * one], 1) * front
    leg = step(130, 95, y)[:, None]
    d = d * (1 - leg) + np.stack([0.1 * sg, -one, -0.15 * one], 1) * leg
    td, tt, ti = C.tail_at(p)
    onT = (step(56, 40, td) * step(0.04, 0.2, tt))[:, None]
    tan = C.TAIL[np.minimum(ti + 1, len(C.TAIL) - 1)] - C.TAIL[np.maximum(ti - 1, 0)]
    d = d * (1 - onT) + tan / np.linalg.norm(tan, axis=1, keepdims=True) * onT
    # Head: away from the nose, on the cheeks down and back.
    h = s - np.array([0, 452.0, 372.0])
    h = h / np.linalg.norm(h, axis=1, keepdims=True)
    ch = (step(55, 100, ax) * step(470, 420, y))[:, None]
    h = h * (1 - ch) + np.stack([0.35 * one, -0.75 * one, -0.75 * one], 1) * ch
    a, b, c, e, deep = C.ear_parts(s)
    ear = (step(-3, 2, e) * step(-50, -30, b) * (c > -45) * (c < 14))[:, None]
    h = h * (1 - ear) + np.where((c + deep > 0)[:, None], ear_flow(a, b), C.EAR_Y * 1.0 + C.EAR_X * 0.3) * ear
    h = h * np.stack([np.where(x < 0, -1, 1), one, one], 1)
    d = d * (1 - hw[:, None]) + h * hw[:, None]
    return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)


L = lambda *a: np.array(a, float)
GOLD, TAN, GREY, SHOULDER = L(.44, .29, .155), L(.34, .245, .155), L(.27, .205, .145), L(.38, .29, .19)
ORANGE, CHEEK, CROWN = L(.44, .25, .06), L(.33, .22, .115), L(.25, .185, .12)
DARK, BLACK, WHITE = L(.045, .029, .017), L(.020, .017, .018), L(.82, .81, .79)
EARIN, EARBACK, NOSE = L(.31, .225, .195), L(.60, .42, .26), L(.27, .125, .08)
TIP, PALE, LINE = L(.075, .057, .044), L(.52, .42, .30), L(.02, .014, .011)

FACE = np.array([(0, 507), (7, 501), (12, 493), (15.5, 484), (20, 476), (27, 469), (31, 456), (37, 448), (43, 439), (50, 432), (56, 425), (63, 415), (66, 409), (71, 403), (80, 398), (92, 388), (104, 360), (104, 300), (-20, 300), (-20, 507)], float)
BODY = np.array([(292, 398), (281, 358), (254, 326), (214, 295), (192, 287), (169, 289), (166, 279), (173, 249), (177, 216), (176, 188), (165, 166), (142, 147), (120, 131), (93, 119), (60, 116), (28, 121), (4, 120), (-30, 118),
                 (-74, 121), (-119, 125), (-175, 138), (-219, 146), (-235, 129), (-263, 108), (-286, 99), (-313, 104), (-340, 109), (-369, 116), (-420, 120), (-420, -30), (340, -30), (340, 398)], float)


def ear_flow(a, b):
    """The long hairs in the ear: from the edge at the head outwards, rising low down and level further up."""
    k = step(-40, 30, b)[:, None]
    f = C.EAR_X * (0.55 + 0.5 * k) + C.EAR_Y * (0.85 - 0.75 * k)
    return f / np.linalg.norm(f, axis=1, keepdims=True)


def white_dist(p):
    """How far inside the white (positive) a place is."""
    x, y, z = p.T
    ax = np.abs(x)
    f = np.minimum(C.poly_dist(FACE, ax, y), (z - 268) * 0.8)
    b = C.poly_dist(BODY, z, y)
    td, tt, _ = C.tail_at(p)
    b = np.where((td < 45) & (tt > .1), -30, b)
    return np.maximum(f, b)




SLEEPING = os.environ.get('CAT') != 'stand'  # the site's cat: closed eyes, and a coat that stays golden in the dark room


def spots(p, n):
    """Spots over the back, no two alike: how dark each place is (0..1). Longer along the body than across, some small, some missing."""
    f = lambda r, c, a, b, q: np.modf(np.abs(np.sin(r * a + c * b + q) * 4375.5))[0]
    x, z = p[:, 0] + 3.5 * n + 9 * noise(p, 75, 41), p[:, 2] + 11 * noise(p, 85, 42)
    out = np.zeros(len(p))
    row = np.round(z / 30)
    for i in (-1, 0, 1):
        r = row + i
        h = np.mod(r, 2) * 0.5
        col = np.round(x / 25 - h)
        for j in (-1, 0, 1):
            c = col + j
            px, pz = (c + h + 0.62 * (f(r, c, 12.9, 78.2, 1) - .5)) * 25, (r + 0.66 * (f(r, c, 39.3, 11.1, 2) - .5)) * 30
            size, t = 0.55 + 0.75 * f(r, c, 7.7, 21.3, 3) ** 1.4, 1.1 * (f(r, c, 3.1, 5.7, 4) - .5)
            long = 0.95 + 0.75 * f(r, c, 17.3, 9.1, 5)
            a, b = (x - px) * np.cos(t) - (z - pz) * np.sin(t), (x - px) * np.sin(t) + (z - pz) * np.cos(t)
            d = np.hypot(a / 6.6, b / (8.4 * long)) / size
            out = np.maximum(out, step(1.45, 0.55, d) * (0.62 + 0.38 * f(r, c, 5.9, 31.7, 6)) * (f(r, c, 23.1, 3.7, 7) > 0.12))
    return out


def coat(p, cb=None, detail=True, lid=False):
    cb = comb(p) if cb is None else cb
    hw = C.head_weight(p)
    right = p[:, 0] < 0
    w = step(40, 90, p[:, 2]) * step(262, 215, p[:, 2]) * step(340, 280, p[:, 1]) * right
    raw = p
    p = p - np.stack([0 * w, 0 * w, 20 * w], 1)
    s = C.mir(p)
    ax, y, z = s.T
    n1, n2, n3 = noise(p, 60, 1), noise(p, 22, 2), noise(p, 8, 3)
    if detail:
        # short grain on the body, longer locks in the white and on the head
        brow = step(66, 48, np.abs(raw[:, 0])) * step(462, 480, raw[:, 1]) * step(225, 250, raw[:, 2]) * hw
        far = step(0.3, 0.7, np.maximum(brow, white_dist(raw) / 20))
        st = strands(raw, cb, 1.5, 9, 1) * (1 - far) + strands(raw, cb, 1.5, 20, 1) * far
        lk = strands(raw, cb, 3.6, 13, 2) * (1 - far) + strands(raw, cb, 3.2, 38, 2) * far
    else:
        st = lk = np.zeros(len(p))
    # ground colour of the body
    c = np.repeat(TAN[None], len(p), 0)
    c = mixc(c, GOLD, step(-150, -20, z + n1 * 18) * step(75, 20, z) * 0.95)
    c = mixc(c, GREY, step(-215, -300, z + n1 * 14) * (0.35 if SLEEPING else 0.9))
    c = mixc(c, SHOULDER, step(25, 95, z + n1 * 8) * step(330, 260, z) * step(250, 280, y + n1 * 8) * 0.9)
    c = mixc(c, DARK, step(285, 215, y + n1 * 10) * step(35, 55, z) * 0.36)      # lower shoulder
    c = mixc(c, DARK, step(270, 170, y + n1 * 12) * step(-215, -250, z) * 0.34)   # lower thigh
    c = mixc(c, DARK, step(-215, -245, z) * step(-300, -265, z) * step(250, 300, y) * step(400, 330, y) * 0.22)
    c = mixc(c, ORANGE, step(185, 170, z + n1 * 5) * step(75, 110, z + n1 * 6) * step(355, 405, y + n1 * 6) * step(490, 450, y) * step(70, 95, ax) * 0.25)
    # the marks
    jig = np.stack([n2, noise(p, 22, 5), noise(p, 22, 6)], 1) * (1.2 - 0.9 * hw)[:, None] + np.stack([n3, noise(p, 8, 7), noise(p, 8, 8)], 1) * 0.6
    q = s + jig + cb * np.where(right, -1, 1)[:, None] ** [1, 0, 0] * ((lk * 2.6 + st * 2.0) * (1 - 0.72 * hw))[:, None]
    ink = np.zeros(len(p))
    blk, gld, wet, smk = np.zeros((4, len(p)))
    for m in D['marks']:
        P, wd = np.array(m['p']), m['w']
        R = wd * 1.9 + 6
        i = np.nonzero(((q > P.min(0) - R) & (q < P.max(0) + R)).all(1))[0]
        if not len(i):
            continue
        d, t = seg_dist(q[i], P)
        # a mark thins out at both ends
        r = wd * (0.40 + 0.60 * np.sqrt(np.clip(4 * t * (1 - t), 0, 1))) if len(P) > 2 else wd
        onhead = P[:, 1].min() > 395 and P[:, 2].mean() > 150
        if not onhead and P[:, 1].mean() > 372 and P[:, 2].mean() < 150:
            continue  # the top of the back has its own even spots
        if SLEEPING and not onhead and 0 < P[:, 2].mean() < 78 and len(P) > 3:
            continue  # the long line behind the shoulder: on the curled neck it would look like a collar
        a = m['s'] * (step(1.7, 0.6, d / r) if onhead else step(2.1, 0.25, d / r))
        tgt = {'black': blk, 'gold': gld, 'wet': wet, 'smoke': smk}.get(m['k'], ink)
        tgt[i] = np.maximum(tgt[i], a)
    # fine bands round the body, between the marks: about one every 22 units, leaning back towards the thigh
    ph = (z + 0.30 * step(20, -200, z) * (y - 300)) / 22 + 0.22 * noise(p, 90, 11) + 0.05 * n2
    fine = step(0.0, 0.8, np.cos(2 * np.pi * ph) + 0.24 * noise(p * [1, 0.35, 1], 16, 12) + 0.12 * lk)
    fine = fine * (0.45 * step(165, 135, z) * step(60, 80, z) + step(75, 50, z)) * step(-225, -190, z) * step(165, 200, y) * step(476, 452, y) * np.clip(0.75 + 0.35 * noise(p, 50, 13), 0.2, 1)
    # On top of the back the bands break up into rows of spots.
    top_back = step(385, 425, y)
    gap = step(-0.10, 0.45, np.cos(2 * np.pi * (ax / 27 + 0.5 * np.floor(ph + 0.5) + 0.35 * noise(p, 40, 17))) + 0.35 * n2)
    ink = np.maximum(ink * (1 - 0.25 * top_back), (0.92 if SLEEPING else 0.80) * (1 - 0.75 * top_back) * fine * (1 - hw) * (1 - top_back * (1 - gap)))
    # rings on the lower thigh, one every 25 units round a place above the knee
    kr = np.hypot(y - 268, z + 296)
    ring_ = step(-0.35, 0.85, np.cos(2 * np.pi * ((kr - 115) / 25 + 0.14 * noise(p, 60, 14) + 0.05 * n2)) + 0.35 * noise(p, 26, 15) + 0.10 * lk)
    ring_ = ring_ * np.maximum(step(258, 215, y + 0.25 * np.abs(z + 296)), 0.5 * step(385, 340, y) * step(-385, -350, z)) * step(30, 60, kr) * step(-190, -222, z) * np.clip(0.82 + 0.3 * noise(p, 45, 16), 0.3, 1)
    ink = np.maximum(ink, 0.80 * ring_ * (1 - hw))
    # small spots on the back, drawn out across it
    sp = np.clip(spots(raw, n2 + 0.5 * n3) * (1 - 0.18 * lk), 0, 1) * step(368 - 45 * step(-170, -210, z), 398 - 45 * step(-170, -210, z), y) * step(-430, -395, z) * step(165, 130, z) * (1 - hw)
    ink = np.maximum(np.clip(ink * 1.12, 0, 1), 0.96 * sp)
    # head
    hc = np.repeat(CHEEK[None], len(p), 0)
    top_ = step(478, 505, y + n1 * 3)
    hc = mixc(hc, CROWN, np.maximum(top_, step(60, 25, ax) * step(470, 490, y)))
    hc = mixc(hc, ORANGE, step(208, 184, z + n1 * 4) * step(355, 385, y + n1 * 5) * step(500, 470, y + n1 * 4) * step(80, 100, ax) * 0.5)
    hc = mixc(hc, SHOULDER, step(385, 350, y) * step(240, 200, z) * 0.4)
    hc = mixc(hc, DARK, np.clip(0.17 + 0.17 * noise(p, 20, 9) + 0.10 * noise(p, 8, 19), 0, 0.6) * step(400, 430, y))
    # crown: fine dark streaks between the lines
    band = step(54, 34, ax + n2 * 2) * step(478, 500, y) * step(292, 262, z)
    ln = strands(s, cb * np.where(right, -1, 1)[:, None] ** [1, 0, 0], 3.0, 70, 4)
    hc = mixc(hc, BLACK * 1.3, band * np.clip(0.34 + 0.36 * ln, 0, 0.75))
    hc = mixc(hc, L(.42, .325, .25), step(262, 288, z + n2 * 2) * step(468, 484, y) * step(62, 46, ax) * 0.9)
    # the pale, thinly haired skin behind the ears
    be = ((ax - 82) / 36) ** 2 + ((y - 486) / 44) ** 2 + ((z - 160) / 36) ** 2
    hc = mixc(hc, L(.60, .40, .20), step(1.35, 0.6, be + 0.12 * n2) * (0.12 if SLEEPING else 0.9))
    lines = step(66, 44, ax) * step(464, 482, y) * step(255, 275, z) * step(4, 14, C.eye_opening(s)[0])
    hc = mixc(hc, BLACK * 1.3, lines * np.clip(0.02 + 0.30 * ln, 0, 0.5))
    # light places: over and under the eye, between the cheek bands
    o, ez = C.eye_opening(s)
    dl, _ = seg_dist(s, D_LIGHT)
    hc = mixc(hc, PALE, step(11, 4, dl + n2 * 1.2) * 0.5)
    ring = step(17, 6, o + n2) * (ez > -10)
    hc = mixc(hc, L(.58, .48, .41), ring * (0.22 if SLEEPING else 0.85))
    under = np.exp(-(((ax - 56) / 17) ** 2 + ((y - 441) / 11) ** 2)) * (z > 260)
    hc = mixc(hc, L(.10, .066, .05), np.clip(under * 1.25, 0, 0.88))
    c = mixc(c, hc, hw)
    c = mixc(c, DARK, np.clip(ink * (1 + 0.10 * lk), 0, 0.96))
    c = mixc(c, BLACK, np.clip(blk * (0.92 + 0.22 * lk), 0, 0.95))
    # tail
    td, tt, _ = C.tail_at(p)
    onT = step(52, 40, td) * step(0.05, 0.16, tt)
    dt = step(0.50, 0.70, tt + 0.02 * n2 + 0.012 * lk)
    tc = mixc(np.repeat((GREY * 1.12)[None], len(p), 0), DARK, np.clip(0.18 + 0.2 * step(0.1, .8, np.sin(tt * 46 + n1)) + 0.12 * n2, 0, 0.7))
    tc = mixc(tc, TIP, dt)
    tc = mixc(tc, TIP * 0.9, 0.55 * step(0.22, 0.85, tt)) if SLEEPING else tc
    c = mixc(c, tc, onT)
    # single hairs: light and dark ones side by side, much stronger in the brown than in the dark marks
    lum = c @ L(.3, .6, .1)
    amp = (0.24 + 0.14 * hw) * step(0.02, 0.12, lum)
    h = 1 + amp * np.clip(st, -1.9, 2.4) + (0.07 + 0.02 * hw) * lk * step(0.02, 0.1, lum) + 0.05 * n2
    gold = np.clip(st, 0, 2)[:, None] * L(.02, .012, .0) * step(0.05, 0.15, lum)[:, None]
    c = c * np.clip(h, 0.32, 2.2)[:, None] + gold
    # ears: short pale hair behind, bare grey-pink inside with a light rim
    a, b, cc, e, deep = C.ear_parts(s)
    on = step(-6, -1, e) * (np.abs(cc + 15) < 34) * hw * step(-52, -40, b)
    inside = on * step(-1.5, 1.5, cc + deep)
    back = on * step(1.5, -1.5, cc + deep)
    c = mixc(c, (EARBACK * 0.45 + CROWN * 0.5 if SLEEPING else EARBACK) * (1 + 0.10 * st + .05 * n2)[:, None], back * step(-48, -10, b + n2 * 3) * 0.95)
    flow = ear_flow(a, b) * np.where(right, -1, 1)[:, None] ** [1, 0, 0]
    h1, h2 = strands(raw, flow, 1.15, 34, 6, 12), strands(raw, flow, 2.4, 40, 8, 12)
    ei = np.repeat((EARIN * (L(2.5, 1.85, 1.75) if SLEEPING else 1.3))[None], len(p), 0) * np.clip(1 + 0.30 * h2, .35, 1.8)[:, None]
    ei = mixc(ei, L(.62, .59, .58), np.clip(0.16 + 0.34 * h1 + 0.16 * h2, 0, 0.85) * step(46, 22, b))
    ei = mixc(ei, L(.42, .27, .24), step(20, -40, b) * 0.6)
    ei = mixc(ei, L(.16, .115, .105), step(8, 24, e) * (0.15 if SLEEPING else 0.35))
    ei = mixc(ei, L(.50, .36, .29), step(5.5, 1.5, e) * 0.8)
    c = mixc(c, ei, inside * step(-1, 3, e + 2))
    # white
    wd = white_dist(p) + n2 * 1.6 + n3 * 1.0 + lk * 1.3 + st * 0.9
    wm = step(-3.2, 3.2, wd)
    wc = WHITE * (0.98 + 0.05 * st + 0.075 * lk * (fur(raw) > 4))[:, None]
    c = mixc(c, wc, wm)
    # nose, lips, rims of the eyes
    nd = C.nose(s, False)
    front = z > 325
    # Soft dark skin round the nose, strongest outside the nostrils.
    c = mixc(c, L(.21, .15, .125), np.exp(-np.maximum(nd, 0) / (2.2 + 1.2 * step(438, 446, y))) * (0.55 + 0.25 * step(438, 446, y)) * front * step(424, 432, y))
    c = mixc(c, NOSE * (1 + 0.05 * n3)[:, None], step(1.2, 0.1, nd) * (z > 330))
    # Wet: a small soft light on its upper half.
    c = mixc(c, L(.80, .56, .48), np.exp(-(((ax - 1.5) / 3.6) ** 2 + ((y - 443) / 1.8) ** 2)) * step(0.5, -1.5, nd) * front * 0.55)
    # The groove below it, pink-brown, and the dark gap with its pink edge where the pads part.
    under = np.exp(-(ax / (2.0 + 0.10 * np.clip(424 - y, 0, 14))) ** 2) * step(429, 422, y) * step(401, 406, y) * front
    c = mixc(c, L(.33, .165, .135), under * 0.8)
    gap = np.exp(-((ax / 6.0) ** 2 + ((y - 407.5) / 4.6) ** 2)) * front
    c = mixc(c, L(.30, .14, .115), np.clip(gap * 1.1, 0, 0.8))
    # The pads are smoky towards the groove, and the chin turns away into its own soft shadow.
    c = mixc(c, L(.27, .205, .185), np.exp(-((ax / 11.0) ** 2 + ((y - 411) / 10.0) ** 2)) * front * 0.7)
    c = mixc(c, L(.36, .33, .31), np.exp(-(((y - 371 - 0.10 * ax) / 9.0) ** 2)) * step(62, 30, ax) * step(268, 292, z) * 0.45)
    # Lips: dark in the middle, fading to nothing but a shadow at the cheek.
    my = C.lip_y(ax)
    lipz = step(290, 302, z)
    k = step(62, 8, ax)
    c = mixc(c, L(.46, .215, .17), step(*((my - 26, my - 9) if SLEEPING else (my - 12, my - 2)), y) * step(my + 1.5, my, y) * step(38, 12, ax) * lipz * (0.92 if SLEEPING else 0.8))
    c = mixc(c, L(.10, .055, .046), np.exp(-((y - my) / (0.7 + 1.3 * k)) ** 2) * lipz * (0.10 + 0.82 * k ** 1.5))
    c = mixc(c, L(.035, .018, .016), np.exp(-((ax / 4.6) ** 2 + ((y - 407.2) / 3.0) ** 2)) * front * 0.95)
    c = mixc(c, L(.12, .085, .075), np.clip(smk, 0, .8))
    lo = step(461, 470, y)
    if not lid:
        c = mixc(c, LINE, np.maximum(step(1.4 + 3.2 * lo, 0.4 + 1.4 * lo, o) * step(-12, -3, ez) * 0.95, step(0.6, -0.4, o) * (hw > 0.5) * (z > 270)))
    inner = step(6, 0.5, o) * step(41, 35, ax) * step(472, 464, y) * step(-12, -3, ez)
    c = mixc(c, L(.06, .04, .033), inner * (0 if lid else 0.85))
    if TINT is not None:
        c = c * (np.clip(tint(raw, wm) ** 0.6, 0.75, 1.35) if SLEEPING else tint(raw, wm))
    if SLEEPING:
        # The lamps in the room are weaker and cooler than those of the pictures: a warmer, fuller brown there.
        g = (c @ L(.3, .6, .1))[:, None]
        k = ((1 - wm) * (1 - inside))[:, None]
        c = c * (1 - k) + k * np.maximum(g + (c - g) * 1.18, 0.004) * L(1.10, 1.03, 0.92)
    c = mixc(c, L(.012, .007, .006), step(0.9, -0.5, C.nostril(s)) * (z > 325))
    c = mixc(c, L(.60, .37, .10) * (1 + 0.12 * lk)[:, None], gld * 0.28 * (1 - wm) * (1 - step(-16, -7, e) * (np.abs(cc + 15) < 40)))
    return np.clip(c, 0.004, 0.95)


_t = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cattint.json')
TINT = np.array([r[:8] + [0.55 if r[8].startswith('top') else 1.0] for r in json.load(open(_t))], float) if os.path.exists(_t) else None


def tint(p, wm):
    """Fine correction of the colours: measured averages of whole regions (place, white or not, factors), blended softly."""
    s = C.mir(p)
    num, den = np.zeros((len(p), 3)), np.full(len(p), 0.12)
    for r in TINT:
        k = np.exp(-((s - r[:3]) ** 2).sum(1) / (2 * r[7] ** 2)) * np.where(r[3] > 0.5, wm, 1 - wm) * r[8]
        num += k[:, None] * np.log(r[4:7])
        den += k
    return np.exp(num / den[:, None])


D_LIGHT = np.array([(76, 430, 292), (92, 420, 278), (108, 412, 262), (120, 402, 240)], float)


def fur(p):
    """Length of the hairs, 0 where the skin is bare: muzzle, round the eyes, nose, ears, paws."""
    s = C.mir(p)
    ax, y, z = s.T
    hw = C.head_weight(p)
    n = np.full(len(p), 14.0)
    n = n + 4.0 * step(190, 240, z) * step(400, 330, y)                 # chest
    n = n + 3.0 * step(125, 105, y) * step(60, 90, y)                   # hanging from the belly
    n = n * (0.0 + 1.0 * step(38, 118, y)) + 3.5 * step(40, 60, y) * step(118, 90, y)
    n = np.where(y < 40, 0, n)
    td, tt, _ = C.tail_at(p)
    onT = step(52, 40, td) * step(0.05, 0.16, tt)
    n = n * (1 - onT) + (12.0 - 2.0 * tt) * onT
    # Head: bare in front, short on the forehead, full on the cheeks and behind the ears.
    o, ez = C.eye_opening(s)
    h = 2.2 + 7.0 * (step(290, 185, z) if SLEEPING else step(245, 200, z)) + 4.5 * step(72, 105, ax) * step(455, 415, y) + 1.0 * step(480, 510, y) * step(290, 250, z) - 3.0 * step(500, 520, y) * step(245, 205, z)
    face = C.poly_dist(FACE, ax, y)
    bare = step(-9, 1, face) * step(262, 285, z) * step(368, 388, y)
    # Velvet on the white of the face, down to nothing at the nose and the lips.
    lips = np.abs(y - C.lip_y(ax)) + 30 * step(300, 280, z) + 30 * step(56, 66, ax)
    h = h * (1 - bare) + 2.4 * step(3, 10, C.nose(s, False)) * step(1.5, 6, lips) * bare
    h = np.where(ez > -8, h * (step(-1, 9, o) if SLEEPING else step(5, 26, o)), h)
    h = h * (1 - (0.35 if SLEEPING else 0.7) * step(1.35, 0.6, ((ax - 82) / 36) ** 2 + ((y - 486) / 44) ** 2 + ((z - 160) / 36) ** 2))
    a, b, c, e, deep = C.ear_parts(s)
    ear = step(-7, -2, e) * (np.abs(c + 15) < 34) * step(-52, -42, b)
    h = h * (1 - ear) + 15.0 * step(0, 2, c + deep) * step(1, 6, e) * step(38, 12, b) * ear
    h = h + 4.0 * step(-1, -3, c + deep) * step(-3, 2, e) * ear  # short hair on the back of the ear
    chin = step(400, 385, y) * step(282, 296, z)
    h = h * (1 - chin * step(372, 390, y)) + 2.8 * chin * step(372, 390, y) * step(1.0, 5, lips) * (C.nose(s, False) > 3)
    n = n * (1 - hw) + h * hw
    return np.maximum(n, 0)
