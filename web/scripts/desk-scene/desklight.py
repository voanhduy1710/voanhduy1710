"""The light at the cat's place on the desk, as a handful of lamps fitted to the measured light there (Blender, group `cat`):
directions in the room and linear colours. Used for the hand, and to try out a new pose before the real bake.

    python desklight.py <workDir>    light on the mesh of <workDir> -> bake_cat.npy
"""
import sys

import numpy as np

AMBIENT = np.array([0.02, 0.016, 0.04])
LAMPS = [((-.7, .6, .3), (0.585, 0.396, 0.329)), ((.6, .5, .5), (0.356, 0.330, 0.358)), ((0, 1, 0), (0.217, 0.178, 0.206)),
         ((-.8, .2, -.5), (0.474, 0.251, 0.088)), ((.8, .3, -.3), (0.332, 0.230, 0.123))]
GAIN = 1.2


def on(p, n, turn, field):
    """Light at places p (units, on the shape `field`) with normals n; the body is turned by `turn` in the room."""
    c, s = np.cos(turn), np.sin(turn)
    occ = np.ones(len(p))
    for d, w in ((8, .25), (22, .3), (50, .25), (110, .2)):
        q = p + n * (d + 1.5)
        occ += w * (np.clip(np.minimum(field(q), q[:, 1] + d * 0.5) / d, 0, 1) - 1)
    out = AMBIENT * occ[:, None]
    for d, col in LAMPS:
        d = np.array(d, float) / np.linalg.norm(d)
        l = np.array([d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c])
        # Large, soft lamps: the shadow is open where the way to the lamp is only just free.
        t, vis = 6.0, np.ones(len(p))
        for _ in range(14):
            f = field(p + n * 3 + l * t)
            vis = np.minimum(vis, np.clip(0.5 + 2.2 * f / t, 0, 1))
            t += 14
        out = out + np.clip((n @ l + 0.12) / 1.12, 0, 1)[:, None] * np.array(col) * (vis * (0.35 + 0.65 * occ))[:, None]
    return out * GAIN


if __name__ == '__main__':
    import cat
    W = sys.argv[1]
    m = np.load(W + '/cat.npz')
    li = on(m['posed'] / cat.U, m['nposed'], cat.TURN, cat.FIELD)
    img, mask = cat.rasterise(m['uv'], li[m['tri']], 512)
    np.save(W + '/bake_cat.npy', cat.spread(img, mask).astype(np.float32))
    print('light', np.percentile(li @ [.21, .72, .07], [5, 50, 95]).round(2))
