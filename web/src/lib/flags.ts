/**
 * Flags of the languages, drawn here so that they look the same everywhere (Windows has no flag emoji). All are 3 to 2, the shape three of
 * them have by law; the Union Jack is drawn for that shape, not squeezed into it. The corners are rounded in the picture itself.
 */
export type FlagId = 'vn' | 'gb' | 'ru' | 'kr'

const svg = (w: number, h: number, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240" viewBox="0 0 ${w} ${h}"><clipPath id="r"><rect width="${w}" height="${h}" rx="${w / 15}"/></clipPath><g clip-path="url(#r)">${inner}</g></svg>`

/** The star of Vietnam: its points a fifth of the length from the middle. */
const STAR = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 9 * 0.381966 : 9
  const a = (Math.PI * i) / 5
  return `${(22.5 + r * Math.sin(a)).toFixed(3)},${(15 - r * Math.cos(a)).toFixed(3)}`
}).join(' ')

/** Three bars of a trigram at both ends of a diagonal, in units of 1/24 of the circle's width; the white lines break them. */
const BARS = '<path d="M-6-25H6M-6-22H6M-6-19H6M-6 25H6M-6 22H6M-6 19H6" stroke="#000" stroke-width="2"/>'

const SVG: Record<FlagId, string> = {
  vn: svg(45, 30, `<path fill="#da251d" d="M0 0h45v30H0z"/><polygon fill="#ff0" points="${STAR}"/>`),
  // Red diagonals off the middle of the white ones: on the side of the pole the white above is the broad one.
  gb: svg(
    45,
    30,
    '<clipPath id="d"><path d="M22.5 15H45V30zM22.5 15V30H0zM22.5 15H0V0zM22.5 15V0H45z"/></clipPath><path fill="#012169" d="M0 0h45v30H0z"/><path d="M0 0 45 30M45 0 0 30" stroke="#fff" stroke-width="6"/><path d="M0 0 45 30M45 0 0 30" clip-path="url(#d)" stroke="#c8102e" stroke-width="4"/><path d="M22.5 0v30M0 15h45" stroke="#fff" stroke-width="10"/><path d="M22.5 0v30M0 15h45" stroke="#c8102e" stroke-width="6"/>',
  ),
  ru: svg(45, 30, '<path fill="#fff" d="M0 0h45v10H0z"/><path fill="#0039a6" d="M0 10h45v10H0z"/><path fill="#d52b1e" d="M0 20h45v10H0z"/>'),
  // Geon top left, ri bottom left, gam top right, gon bottom right.
  kr: svg(
    72,
    48,
    `<path fill="#fff" d="M0 0h72v48H0z"/><g transform="translate(36 24)"><g transform="rotate(-56.31)">${BARS}<path d="M0 17v10" stroke="#fff"/><circle r="12" fill="#cd2e3a"/><path fill="#0047a0" d="M0-12A6 6 0 0 0 0 0 6 6 0 0 1 0 12 12 12 0 0 1 0-12z"/></g><g transform="rotate(-123.69)">${BARS}<path d="M0-23.5v3M0 17v3.5M0 23.5v3" stroke="#fff"/></g></g>`,
  ),
}

/** The flag as the address of a picture, for an `<img>` and for drawing on a canvas: nothing is downloaded for it. */
export const flagSrc = (id: FlagId) => `data:image/svg+xml,${encodeURIComponent(SVG[id])}`
