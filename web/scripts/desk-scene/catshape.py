"""Shape of the cat as a signed distance field. Units here: 1 u = 0.5 mm; y = 0 ground, +z nose, +x its left.

Everything is sculpted by hand from numbers: outlines of the body, widths, and control points of the head, read off with a ruler
from photographs of the cat from several sides. Nothing is projected from a picture.
"""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.interpolate import PchipInterpolator, RBFInterpolator

U = 0.0005


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ell(p, c, r, R=None):
    q = p - np.asarray(c, float)
    if R is not None:
        q = q @ R
    r = np.asarray(r, float)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def cone(p, a, b, ra, rb):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[..., None] * ab), axis=-1) - (ra + (rb - ra) * t)


def catmull(pts, n=12, closed=False):
    pts = [np.array(p, float) for p in pts]
    p = [pts[-1], *pts, pts[0], pts[1]] if closed else [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(pts[-1])
    return np.array(out)


def rot_y(d):
    c, s = np.cos(np.radians(d)), np.sin(np.radians(d))
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def mir(p):
    return np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)


# ---------------------------------------------------------------- body: its outline from the side (z, y), then how wide it is

OUTLINE = [(-426, 300), (-416, 345), (-394, 382), (-367, 404), (-340, 415), (-312, 424), (-285, 430), (-258, 434), (-230, 436), (-203, 435), (-175, 432), (-120, 425),
           (-66, 418), (-11, 413), (16, 411), (43, 414), (71, 424), (98, 439), (125, 464), (150, 490), (185, 502), (230, 492), (260, 455), (279, 410), (294, 365),
           (296, 330), (288, 285), (273, 236), (251, 186), (217, 155), (180, 134), (140, 112), (90, 100), (16, 95), (-38, 96), (-93, 101), (-148, 107), (-203, 113), (-240, 120),
           (-280, 134), (-320, 156), (-364, 178), (-402, 206), (-426, 254)]
W_Z = [-430, -390, -340, -280, -220, -175, -120, -80, -40, 0, 47, 90, 130, 170, 200, 240, 280, 310]
W_X = [38, 60, 93, 111, 121, 121, 132, 140, 144, 141, 127, 121, 124, 128, 131, 134, 130, 120]
G0, GS = np.array([-460.0, 60.0]), 2.0


def poly_dist(P, X, Y):
    """Signed distance to a closed polygon, positive inside."""
    d = np.full(X.shape, 1e9)
    ins = np.zeros(X.shape, bool)
    for (ax, ay), (bx, by) in zip(P, np.roll(P, -1, 0)):
        ex, ey = bx - ax, by - ay
        t = np.clip(((X - ax) * ex + (Y - ay) * ey) / (ex * ex + ey * ey + 1e-12), 0, 1)
        d = np.minimum(d, (X - ax - t * ex) ** 2 + (Y - ay - t * ey) ** 2)
        c = (ay > Y) != (by > Y)
        ins ^= c & (X < ex * (Y - ay) / (ey if abs(ey) > 1e-12 else 1e-12) + ax)
    return np.where(ins, 1, -1) * np.sqrt(d)


def _field():
    z = G0[0] + np.arange(400) * GS
    y = G0[1] + np.arange(260) * GS
    e = poly_dist(catmull(OUTLINE, 5, True), *np.meshgrid(z, y, indexing='ij'))
    deep = gaussian_filter(e, 10)
    t = step(5, 70, e)
    return gaussian_filter(e * (1 - t) + deep * t, 1.5)


_E = _field()
_W = PchipInterpolator(W_Z, W_X, extrapolate=True)


def look2(F, z, y):
    return map_coordinates(F, [(z - G0[0]) / GS, (y - G0[1]) / GS], order=1, mode='nearest')


def trunk(p):
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    e = look2(_E, z, y)
    w = np.clip(_W(np.clip(z, -430, 310)), 40, 160)
    # Narrower towards the back line than towards the belly.
    e0 = 146 - 40 * step(120, 240, z)
    q = np.maximum(1 - e / e0, 0)
    r = np.sqrt((x / w) ** 2 + q * q) + 1e-6
    g = np.sqrt((x / (w * w)) ** 2 + (q / e0) ** 2) / r + 1e-6
    return (r - 1) / g


# ---------------------------------------------------------------- limbs. The forelegs stand a little apart, as in the pictures

FORE = {1: (62.0, 62.0), -1: (67.0, 103.0)}  # side: x, z of the column
HIND = {1: (66.0, -344.0), -1: (57.0, -341.0)}


def paw(p, c, turn, L, wx, h, up=1.0):
    """Paw with four toes. c: middle on the ground; L: half length; wx: half width."""
    q = (p - np.array([c[0], 0, c[1]])) @ rot_y(turn)
    d = ell(q, (0, 14, -8), (wx * 0.93, h, L * 0.84))
    d = smin(d, ell(q, (0, 12, 6), (wx * 0.95, h * 0.82, L * 0.68)), 8)
    t = np.full(p.shape[:-1], 1e3)
    for k, (a, f) in enumerate(((-0.70, -8), (-0.24, 0), (0.24, 0), (0.70, -8))):
        z = L - 16 + f
        # A toe is a tall ridge: straight up from the ground, then rounding back into the paw.
        a0 = (a * wx * 1.04, 11, z)
        a1 = (a * wx * 1.0, 11 + 15 * up, z - 2)
        a2 = (a * wx * 0.88, 11 + 28 * up, z - 17)
        a3 = (a * wx * 0.66, 11 + 36 * up, z - 42)
        r = 13.2 if k in (1, 2) else 12.6
        t = np.minimum(t, np.minimum(np.minimum(cone(q, a0, a1, r, r), cone(q, a1, a2, r, r - 0.8)), cone(q, a2, a3, r - 0.8, r - 3)))
    return smin(d, t, 3.5)


def legs(p):
    d = np.full(p.shape[:-1], 1e3)
    near = (p[..., 1] < 190)
    q = p[near]
    e = np.full(len(q), 1e3)
    for s in (1, -1):
        x, z = FORE[s]
        m = q * [s, 1, 1]
        # Column, a little thicker at the elbow, wrist, paw.
        f = cone(m, (x + 4, 150, z - 4), (x, 62, z), 45, 34.5)
        f = smin(f, cone(m, (x, 70, z), (x, 32, z + 11), 34.5, 32), 10)
        f = smin(f, ell(m, (x + 4, 122, z - 24), (34, 36, 26)), 14)
        f = smin(f, paw(m, (x + 3, z + 22), 14, 45, 43, 38), 9)
        x, z = HIND[s]
        h = cone(m, (x, 150, z + 8), (x, 78, z - 1), 56, 40)
        h = smin(h, cone(m, (x, 82, z - 2), (x, 28, z + 1), 38, 33), 10)
        h = smin(h, ell(m, (x, 60, z - 20), (24, 28, 20)), 10)  # hock
        h = smin(h, paw(m, (x + 2, z + 20), 7, 49, 40, 27, 0.6), 9)
        e = np.minimum(e, np.minimum(f, h))
    d[near] = e
    return d


TAIL = catmull([(0, 345, -388), (0, 325, -424), (0, 277, -451), (0, 234, -465), (0, 194, -481), (0, 148, -511), (0, 113, -546), (0, 96, -585), (0, 93, -618)])
TAIL_R = np.interp(np.linspace(0, 1, len(TAIL)), [0, 0.12, 0.25, 0.5, 0.8, 1], [40, 33, 28.5, 27, 25.5, 22])


def tail_at(p):
    d2 = ((p[..., None, :] - TAIL) ** 2).sum(-1)
    i = d2.argmin(-1)
    return np.sqrt(d2.min(-1)), i / (len(TAIL) - 1), i


def tail(p):
    d = np.full(p.shape[:-1], 1e3)
    near = p[..., 2] < -340
    q = p[near]
    e = np.full(len(q), 1e3)
    for i in range(len(TAIL) - 1):
        e = np.minimum(e, cone(q, TAIL[i], TAIL[i + 1], TAIL_R[i], TAIL_R[i + 1]))
    d[near] = e
    return d


def body(p):
    s = mir(p)
    d = trunk(p)
    # The long hair of the throat reaches forward under the chin.
    d = smin(d, ell(s, (0, 336, 256), (74, 62, 66)), 44)
    # Shoulder with the upper arm; thigh with the knee. Small blends leave the soft folds behind them.
    # The right foreleg stands further forward and takes its shoulder along.
    q = s - np.stack([np.zeros_like(p[..., 0]), np.zeros_like(p[..., 0]), 16.0 * (p[..., 0] < 0)], -1)
    a = ell(q, (88, 232, 108), (62, 122, 70))
    a = smin(a, ell(q, (86, 165, 94), (51, 80, 56)), 20)
    d = smin(d, a, 24)
    b = ell(s, (69, 247, -292), (65, 126, 110))
    b = smin(b, ell(s, (80, 185, -302), (52, 92, 92)), 24)
    d = smin(d, b, 18)
    d = smin(d, tail(p), 22)
    return smin(d, legs(p), 20)


# ---------------------------------------------------------------- head: distance from its middle, through control points

HC = np.array([0.0, 440.0, 235.0])
POINTS = np.array([
    # middle line: crown, forehead, stop, nose, lips, chin, throat, back
    (0, 526, 200), (0, 530, 236), (0, 528, 263), (0, 523, 290), (0, 511, 308), (0, 499, 318), (0, 485, 321), (0, 471, 323), (0, 460, 333), (0, 450, 344), (0, 442, 351),
    (0, 432, 352), (0, 420, 351), (0, 409, 350), (0, 398, 347), (0, 389, 342), (0, 379, 334), (0, 370, 320), (0, 362, 300), (0, 354, 268), (0, 512, 165), (0, 488, 138), (0, 440, 122), (0, 380, 135),
    # beside the nose and the muzzle
    (13, 484, 317), (14, 470, 321), (13, 458, 330), (14, 447, 341), (18, 434, 346), (22, 417, 349), (18, 403, 348), (34, 414, 342), (35, 401, 338), (45, 410, 332), (50, 400, 319), (56, 412, 312),
    (28, 434, 338), (42, 430, 326), (33, 446, 322), (60, 398, 301), (29, 457, 315), (54, 432, 309),
    (18, 386, 337), (32, 382, 325), (32, 373, 312), (46, 384, 307), (56, 390, 294), (30, 365, 298),
    # round the eyes
    (68, 463, 293), (31, 466, 309), (50, 480, 300), (52, 450, 303), (33, 492, 303), (50, 493, 296), (66, 485, 288), (42, 441, 311), (62, 446, 298),
    # cheeks and jowls
    (75, 424, 297), (81, 401, 289), (100, 398, 273), (112, 402, 250), (115, 414, 228), (114, 410, 205), (102, 376, 255), (78, 368, 280), (113, 382, 232),
    # sides and crown
    (86, 462, 279), (87, 440, 285), (102, 440, 267), (112, 446, 250), (92, 485, 259), (73, 502, 270), (54, 508, 277), (27, 514, 299), (29, 526, 264), (108, 450, 228), (99, 476, 212), (87, 498, 212),
    (68, 518, 220), (40, 524, 245), (60, 513, 246), (78, 503, 246), (40, 522, 205), (62, 514, 190),
    (96, 478, 178), (105, 440, 185), (107, 400, 190), (84, 498, 152), (78, 440, 130), (55, 506, 152), (60, 352, 265), (100, 360, 215),
], float)


def _head_table():
    P = POINTS
    M = P[P[:, 0] > 0] * [-1, 1, 1]
    A = np.concatenate([P, M]) - HC
    r = np.linalg.norm(A, axis=1)
    f = RBFInterpolator(A / r[:, None], r, kernel='thin_plate_spline', smoothing=2e-4, degree=1)
    a = np.radians(np.arange(0, 181, 1.0))
    b = np.radians(np.arange(-90, 91, 2.0))  # right half only: angle in the xy plane from -y to +y
    A2, B2 = np.meshgrid(a, b, indexing='ij')
    n = np.stack([np.sin(A2) * np.cos(B2), np.sin(A2) * np.sin(B2), np.cos(A2)], -1)
    return f(n.reshape(-1, 3)).reshape(A2.shape)


_H = _head_table()


def skull(p):
    q = mir(p) - HC
    r = np.linalg.norm(q, axis=-1) + 1e-6
    a = np.degrees(np.arccos(np.clip(q[..., 2] / r, -1, 1)))
    b = np.degrees(np.arctan2(q[..., 1], q[..., 0] + 1e-9))
    u, v = a, (b + 90) / 2
    R = map_coordinates(_H, [u, v], order=1, mode='nearest')
    ga = (map_coordinates(_H, [u + 1, v], order=1, mode='nearest') - map_coordinates(_H, [np.maximum(u - 1, 0), v], order=1, mode='nearest')) / np.radians(2)
    return (r - R) / np.sqrt(1 + np.minimum((ga / R) ** 2, 4))


# Mouth: seen from the front, down from the nose and along under the pads to the corners (x, y).
MOUTH = np.array([(0, 422), (0, 408.5), (4, 408), (11, 406.5), (21, 402.5), (29, 398.5), (37, 395.5), (46, 394.5), (56, 395.5), (68, 399)], float)


def mouth(x, y):
    d = np.full(np.shape(x), 1e3)
    for a, b in zip(MOUTH[:-1], MOUTH[1:]):
        t = np.clip(((x - a[0]) * (b - a)[0] + (y - a[1]) * (b - a)[1]) / ((b - a) @ (b - a)), 0, 1)
        d = np.minimum(d, np.hypot(x - a[0] - t * (b - a)[0], y - a[1] - t * (b - a)[1]))
    return d


def lip_y(x):
    """Height of the line between the lips at this distance from the middle."""
    return np.interp(np.abs(x), MOUTH[1:, 0], MOUTH[1:, 1])


def nostril(s):
    """A comma: a small hole beside the middle, and a slit from it outwards and up."""
    d = ell(s, (5.9, 434.0, 353.0), (3.0, 3.5, 8.0), rot_y(30))
    return smin(d, cone(s, np.array([7.2, 434.8, 352.0]), np.array([12.6, 441.0, 346.0]), 1.4, 0.6), 1.5)


def nose(s, holes=True):
    """The bare nose: a small rounded triangle, wide above, with nostrils open to the side."""
    d = ell(s, (0, 442.0, 344.5), (8.5, 5.2, 10))
    d = smin(d, ell(s, (5.6, 440.4, 343.5), (5.4, 5.2, 10)), 3.5)
    d = smin(d, ell(s, (2.6, 434.5, 345.0), (4.6, 6.0, 9)), 4)
    d = smin(d, ell(s, (0, 429.5, 346), (4.2, 7.5, 8)), 5)
    return -smin(-d, nostril(s), 1.2) if holes else d


# Eyes: middle of the opening on the skin, direction, size
EYE_OUT = 21.0
EYE_R, EYE_W, EYE_H = 20.5, 18.0, 13.9
_a = np.radians(EYE_OUT)
AX = np.array([np.sin(_a), 0.03, np.cos(_a)])
AX = AX / np.linalg.norm(AX)
RIGHT = np.cross([0, 1, 0], AX)
RIGHT = RIGHT / np.linalg.norm(RIGHT)
UP = np.cross(AX, RIGHT)
EYE_AT = np.array([50.0, 465.0, 302.0])
EYE_C = EYE_AT - AX * (EYE_R - 1.0)


def eye_plane(s):
    v = s - EYE_C
    return v @ RIGHT, v @ UP, v @ AX


def eye_opening(s):
    """Almond: outer corner a little higher, both corners drawn out (2D distance in the eye's plane)."""
    x, y, z = eye_plane(s)
    y = y - x * 0.05
    # Two arcs; the corners are rounded off.
    w = EYE_W + 1.5
    rr = (w ** 2 + EYE_H ** 2) / (2 * EYE_H)
    k = np.hypot(x, np.abs(y) + rr - EYE_H) - rr
    return -smin(-k, -(np.hypot(x, y) - EYE_W), 2.0), z


# Ears: a flat outline (across, up) in the ear's own plane, cupped backwards
EAR_O = np.array([97.0, 505.0, 205.0])
_n = np.array([0.47, -0.02, 0.88])
EAR_N = _n / np.linalg.norm(_n)
EAR_X = np.cross([0, 1, 0], EAR_N)
EAR_X = EAR_X / np.linalg.norm(EAR_X)
EAR_Y = np.cross(EAR_N, EAR_X)
EAR = [(12, -47), (20, -29), (28, -3), (30, 20), (24, 41), (13, 50), (2, 54.5), (-9, 52), (-18, 41), (-27, 29), (-33, 19), (-31, 6), (-25, -7), (-12, -30), (2, -44)]
_EG = 1.0


def _ear_field():
    from PIL import Image, ImageDraw
    c = catmull(EAR, 10, True)
    im = Image.new('L', (800, 800))
    ImageDraw.Draw(im).polygon([tuple((x + 100) * 4) for x in c], fill=255)
    m = np.asarray(im) > 127
    e = (distance_transform_edt(m) - distance_transform_edt(~m)) / 4
    return gaussian_filter(e, 5)[::4, ::4].T


_EAR = _ear_field()


def _deep(e):
    return 29 * (1 - np.exp(-e / 13))


def _cup_table():
    """Distance to the cup seen in section: from the rim inwards (e) and backwards (c)."""
    from scipy.spatial import cKDTree
    t = np.linspace(0, 60, 1500)
    k = cKDTree(np.stack([t, -_deep(t)], 1))
    g = np.stack(np.meshgrid(np.arange(-40, 60, 0.5), np.arange(-70, 40, 0.5), indexing='ij'), -1)
    return k.query(g.reshape(-1, 2))[0].reshape(g.shape[:2])


_CUP = _cup_table()


def ear_parts(s):
    q = s - EAR_O
    a, b, c = q @ EAR_X, q @ EAR_Y, q @ EAR_N
    e = map_coordinates(_EAR, [a + 100, b + 100], order=1, mode='constant', cval=-60)
    e = np.where((np.abs(a) > 98) | (np.abs(b) > 98), -60, e)
    # How deep the cup is here: deepest low in the middle, flat towards the tip.
    e = np.where(e > 0, e * (1 - 0.62 * step(-5, 48, b)), e)
    deep = _deep(np.maximum(e, 0))
    return a, b, c, e, deep


def ear(s):
    a, b, c, e, deep = ear_parts(s)
    th = 3.0 + 0.20 * np.clip(e, 0, 30)
    d = map_coordinates(_CUP, [(e + 40) * 2, (c + 70) * 2], order=1, mode='nearest')
    far = np.maximum(np.maximum(np.abs(c + 15) - 55, -e - 40), 0)
    return d + far - th


def in_ear(s):
    a, b, c, e, deep = ear_parts(s)
    return step(1.5, 4.0, e) * step(-2.5, 0.5, c + deep) * (c < 14)


def head(p, sockets=True, crease=True):
    s = mir(p)
    d = skull(p)
    x, y, z = s[..., 0], s[..., 1], s[..., 2]
    # Two round pads with a groove between them, from the nose down to the lips.
    near = (z > 268) & (y < 456) & (y > 325)
    if near.any():
        q, u = s[near], d[near]
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        u = smin(u, ell(q, (21.0, 411.5, 330.0), (19.0, 16.5, 23.5)), 10)
        u = u + 4.2 * np.exp(-(x / 3.4) ** 2) * step(400, 407, y) * step(431, 423, y) * step(330, 340, z)
        # They end round at the lip line; the lower jaw is a part of its own behind it, small, going over into the throat.
        cut = lip_y(x) - y - 70 * step(318, 262, z) - 14 * step(40, 72, x)
        u = -smin(-u, -cut, 6.0)
        jaw = smin(ell(q, (0, 384.0, 299.0), (34, 22.0, 36.0)), ell(q, (0, 387.0, 280), (56, 19.0, 40.0)), 14)
        u = smin(u, jaw, 1.5 + 13 * step(20, 50, x) + 6 * step(312, 288, z))
        d = d.copy()
        d[near] = u
    # Nostrils' wings and the nose.
    d = -smin(-smin(d, nose(s, False), 2.5), nostril(s), 1.2)
    # The cup of the ear goes into the head.
    a, b, c, e, deep = ear_parts(s)
    cup = np.maximum(np.maximum(3.0 - e, -(c + deep)), c - np.minimum(6 + 1.4 * np.maximum(e, 0), 34))
    d = -smin(-d, cup, 12.0)
    d = smin(d, ear(s), 4.0)
    if sockets:
        o, z = eye_opening(s)
        # The rim of the lids stands out a little.
        d = d - 0.9 * np.exp(-((o - 2.4) / 2.6) ** 2) * (z > 0)
        d = np.maximum(d, -np.maximum(o, -10 - z))
        d = np.maximum(d, -(np.linalg.norm(s - EYE_C, axis=-1) - EYE_R - 1.0))
    return d


def cat(p):
    d = body(p)
    near = p[..., 2] > 60
    e = np.full(p.shape[:-1], 1e3)
    e[near] = head(p[near])
    z = p[..., 2]
    # Under the chin the hair of the throat joins the jaw softly.
    k = 6 + 26 * step(300, 235, z) + 46 * step(400, 376, p[..., 1]) * step(240, 290, z)
    d = smin(d, e, k)
    return np.maximum(d, -p[..., 1])


LO, HI = np.array([-172.0, -6.0, -650.0]), np.array([172.0, 590.0, 372.0])


def polygonise(h=2.4, f=cat, lo=LO, hi=HI, pool=4):
    """Marching cubes over the cells near the surface only."""
    from skimage.measure import marching_cubes
    B = 8
    n = (np.ceil((hi - lo) / h / B) * B).astype(int)
    vol = np.full(n + 1, 50.0, np.float32)
    ax = [lo[k] + np.arange(n[k] + 1) * h for k in range(3)]
    cx = [a[:-1:B] + B * h / 2 for a in ax]
    C = np.stack(np.meshgrid(*cx, indexing='ij'), -1)
    d = f(C.reshape(-1, 3)).reshape(C.shape[:3])
    act = np.abs(d) < B * h * 1.45
    vol[:-1, :-1, :-1] = np.repeat(np.repeat(np.repeat(np.sign(d) * 50, B, 0), B, 1), B, 2)
    idx = np.argwhere(act)
    g = np.stack(np.meshgrid(*[np.arange(B + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    from concurrent.futures import ThreadPoolExecutor

    def run(ii):
        ijk = (ii[:, None] * B + g[None]).reshape(-1, 3)
        return ijk, f(lo + ijk * h).astype(np.float32)
    with ThreadPoolExecutor(pool) as ex:
        for ijk, v in ex.map(run, np.array_split(idx, max(1, len(idx) // 120))):
            vol[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = v
    v, t, _, _ = marching_cubes(vol, 0.0, spacing=(h,) * 3)
    return v + lo, t


NECK = np.array([0.0, 350.0, 150.0])  # the head turns about this point


def head_weight(p):
    """1 on the head, falling to 0 down the neck."""
    ax = np.array([0.0, 0.72, 0.69])
    return step(-75, 25, (p - np.array([0, 415.0, 190.0])) @ ax)
