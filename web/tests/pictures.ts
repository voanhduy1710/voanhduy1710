import sharp from 'sharp'

const TILE = 16
/**
 * Up to this `detailDifference` a WebP copy still shows the same picture. The old versions of the booking pictures 3 and 4
 * differ from today's in a few words only: copies of them reach 6.6 or more from 640 px width up, copies of today's 5.3 at most.
 */
export const SAME_DETAIL = 5.8

/** The largest difference of any 16 x 16 tile, compared at the size of the first picture (at most 960 px wide). */
export async function detailDifference(picture: Buffer | string, reference: Buffer | string): Promise<number> {
  const meta = await sharp(picture).metadata()
  const w = Math.min(meta.width, 960)
  const h = Math.max(1, Math.round((meta.height * w) / meta.width))
  const grey = (p: Buffer | string) =>
    sharp(p).flatten({ background: '#fff' }).resize(w, h, { fit: 'fill' }).toColourspace('b-w').blur(1).raw().toBuffer({ resolveWithObject: true })
  const [a, b] = await Promise.all([grey(picture), grey(reference)])
  let max = 0
  for (let y = 0; y < h; y += TILE) {
    for (let x = 0; x < w; x += TILE) {
      let sum = 0
      let n = 0
      for (let j = y; j < Math.min(h, y + TILE); j++) {
        for (let i = x; i < Math.min(w, x + TILE); i++) {
          sum += Math.abs(a.data[(j * w + i) * a.info.channels] - b.data[(j * w + i) * b.info.channels])
          n++
        }
      }
      if (n >= (TILE * TILE) / 2) max = Math.max(max, sum / n)
    }
  }
  return max
}
