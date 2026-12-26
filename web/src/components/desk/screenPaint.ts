import type { DeskData } from '@/lib/desk/data'
import { CHANNEL_MARKS, type ChannelId } from '@/lib/desk/icons'
import { MOST_STARS, STAR_POINTS, type SpokenLanguage } from '@/lib/spokenLanguages'
import { demoCardRects, GRID, SCREEN_H, SCREEN_W, wrapWords } from '@/lib/desk/screens'

const UI = '"Segoe UI", system-ui, sans-serif'

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number) {
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

/** Right monitor: a dark dashboard with the live demos as a 2 by 2 grid of cards (real preview pictures). */
export function paintDemos(
  ctx: CanvasRenderingContext2D,
  demos: { title: string; host: string; img?: HTMLImageElement }[],
  opts: { heading: string; open: string; hover: number },
) {
  const W = SCREEN_W
  const H = SCREEN_H
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#141c26')
  bg.addColorStop(1, '#0f151d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#e9edf3'
  ctx.font = `600 34px ${UI}`
  ctx.fillText(opts.heading, GRID.left, 60)
  ctx.fillStyle = '#3ad6a0'
  ctx.beginPath()
  ctx.arc(GRID.left + ctx.measureText(opts.heading).width + 24, 49, 8, 0, Math.PI * 2)
  ctx.fill()
  const rects = demoCardRects(demos.length)
  demos.forEach((d, i) => {
    const r = rects[i]
    const hover = opts.hover === i
    ctx.save()
    roundRect(ctx, r.x, r.y, r.w, r.h, 16)
    ctx.fillStyle = hover ? '#22303f' : '#1a2430'
    ctx.fill()
    ctx.lineWidth = hover ? 4 : 2
    ctx.strokeStyle = hover ? '#ffbe6b' : '#2c3a4b'
    ctx.stroke()
    ctx.clip()
    const imgH = r.h - 74
    if (d.img) {
      // object-fit: cover, anchored at the top.
      const s = Math.max(r.w / d.img.width, imgH / d.img.height)
      const sw = r.w / s
      const sh = imgH / s
      ctx.drawImage(d.img, (d.img.width - sw) / 2, 0, sw, sh, r.x, r.y, r.w, imgH)
    } else {
      ctx.fillStyle = '#233042'
      ctx.fillRect(r.x, r.y, r.w, imgH)
    }
    ctx.fillStyle = 'rgba(10,14,20,0.94)'
    ctx.fillRect(r.x, r.y + imgH, r.w, 74)
    ctx.fillStyle = '#f2f4f8'
    ctx.font = `600 27px ${UI}`
    ctx.fillText(d.title, r.x + 22, r.y + imgH + 34, r.w - 170)
    ctx.fillStyle = '#93a2b5'
    ctx.font = `400 19px ${UI}`
    ctx.fillText(d.host, r.x + 22, r.y + imgH + 60, r.w - 170)
    ctx.font = `600 20px ${UI}`
    const tw = ctx.measureText(opts.open).width + 28
    roundRect(ctx, r.x + r.w - tw - 18, r.y + imgH + 20, tw, 36, 18)
    ctx.fillStyle = hover ? '#ffbe6b' : '#2b3a4d'
    ctx.fill()
    ctx.fillStyle = hover ? '#1b1206' : '#e9edf3'
    ctx.fillText(opts.open, r.x + r.w - tw - 4, r.y + imgH + 45)
    ctx.restore()
  })
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export type PaperCell = { x: number; y: number; w: number; h: number }

/** The printed CV on the desk: real name, title and employers; body text as grey lines. */
export function paintCv(ctx: CanvasRenderingContext2D, cell: PaperCell, d: Pick<DeskData, 'name' | 'title' | 'jobs'>) {
  ctx.save()
  ctx.translate(cell.x, cell.y)
  ctx.scale(cell.w / 620, cell.h / 860)
  ctx.beginPath()
  ctx.rect(0, 0, 620, 860)
  ctx.clip()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 620, 860)
  // Portrait placeholder.
  ctx.fillStyle = '#cdb795'
  ctx.beginPath()
  ctx.arc(108, 112, 60, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = '#8b6d47'
  ctx.beginPath()
  ctx.arc(108, 94, 24, 0, Math.PI * 2)
  ctx.ellipse(108, 168, 44, 42, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = '#2b2018'
  ctx.font = `700 48px ${UI}`
  ctx.fillText(d.name, 196, 108, 390)
  ctx.fillStyle = '#8a5a26'
  ctx.font = `600 24px ${UI}`
  ctx.fillText(d.title, 197, 148, 390)
  const bar = (x: number, y: number, w: number, c = '#b9ab97') => {
    ctx.fillStyle = c
    roundRect(ctx, x, y, w, 9, 4.5)
    ctx.fill()
  }
  let y = 222
  const widths = [500, 470, 512, 330, 486, 440, 250]
  let k = 0
  for (const job of [undefined, ...d.jobs.slice(0, 3)]) {
    if (job) {
      ctx.fillStyle = '#4a3726'
      ctx.font = `650 25px ${UI}`
      ctx.fillText(job.company, 48, y + 10, 520)
      y += 34
    } else {
      bar(48, y, 150, '#a8763a')
      y += 32
    }
    for (let i = 0; i < 4; i++) {
      if (job) {
        ctx.fillStyle = '#a8763a'
        ctx.beginPath()
        ctx.arc(54, y + 5, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      bar(job ? 70 : 48, y, widths[k++ % widths.length] - (job ? 22 : 0))
      y += 24
    }
    y += 34
  }
  ctx.restore()
}

/** A certificate picture. The frame has the certificate's own proportions, so the picture fills the whole cell. */
/** The mat in the frames (desk.css has it too). */
const MAT = '#e9dfcb'

/** All frames are the same size (`aspect`): a certificate with other proportions lies whole on the mat. The cell itself may be stretched. */
export function paintCertificate(ctx: CanvasRenderingContext2D, cell: PaperCell, aspect: number, img: HTMLImageElement) {
  const own = img.naturalWidth / img.naturalHeight
  const [w, h] = own > aspect ? [cell.w, (cell.h * aspect) / own] : [(cell.w * own) / aspect, cell.h]
  ctx.fillStyle = MAT
  ctx.fillRect(cell.x, cell.y, cell.w, cell.h)
  ctx.drawImage(img, cell.x + (cell.w - w) / 2, cell.y + (cell.h - h) / 2, w, h)
}

/** A card for a certificate that is not finished: its name and what the README says about it, and nothing that looks awarded. */
export function paintProgress(ctx: CanvasRenderingContext2D, cell: PaperCell, aspect: number, c: { name: string; status: string }) {
  const [W, H] = [600, 600 / aspect]
  ctx.save()
  ctx.translate(cell.x, cell.y)
  ctx.scale(cell.w / W, cell.h / H)
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.clip()
  ctx.fillStyle = '#efe7d8'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#b79a6c'
  ctx.lineWidth = 5
  ctx.setLineDash([16, 13])
  ctx.strokeRect(26, 26, W - 52, H - 52)
  ctx.setLineDash([])
  ctx.textAlign = 'center'
  ctx.fillStyle = '#3d2f20'
  const lines = wrapWords(c.name, 17)
  ctx.font = `650 52px ${UI}`
  const top = H / 2 - (lines.length - 1) * 31 - 26
  lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * 62, W - 90))
  ctx.font = `650 34px ${UI}`
  const w = ctx.measureText(c.status).width + 56
  const y = top + lines.length * 62 - 6
  roundRect(ctx, (W - w) / 2, y, w, 58, 29)
  ctx.fillStyle = '#c77f22'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(c.status, W / 2, y + 41)
  ctx.restore()
}

/** The card with the names of a pipeline's sources. */
export function paintSources(names: readonly string[], aspect: number) {
  const canvas = document.createElement('canvas')
  canvas.height = 320
  canvas.width = Math.round(320 * aspect)
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const [W, H, gap] = [canvas.width, canvas.height, 10]
  const h = (H - gap * (names.length - 1)) / names.length
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  names.forEach((n, i) => {
    const y = i * (h + gap)
    roundRect(ctx, 2, y + 2, W - 4, h - 4, h / 2 - 2)
    ctx.fillStyle = '#fdf1dc'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#ffb24a'
    ctx.stroke()
    ctx.fillStyle = '#2a1c0e'
    ctx.font = `650 45px ${UI}`
    ctx.fillText(n, W / 2, y + h / 2 + 2, W - 34)
  })
  return canvas
}

/** What is written on the plate of the languages: its title, then a line for each: flag, name, stars and the word for the level. */
export function paintLanguages(title: string, list: readonly SpokenLanguage[], aspect: number, flags: readonly (HTMLImageElement | undefined)[] = []) {
  const [W, H] = [1280, Math.round(1280 / aspect)]
  // Drawn finer than it is laid out: the small shapes in the flags stay sharp in the close-up.
  const fine = 1.6
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * fine)
  canvas.height = Math.round(H * fine)
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.scale(fine, fine)
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(2,6,14,0.9)'
  ctx.shadowBlur = 10 * fine // the scale does not reach it
  ctx.textAlign = 'center'
  ctx.fillStyle = '#efe3cd'
  ctx.font = `600 84px ${UI}`
  ctx.fillText(title, W / 2, 76, W - 120)
  const [top, pad, gap] = [142, 64, 34]
  const row = (H - top - 34) / list.length
  ctx.textAlign = 'left'
  ctx.font = `650 60px ${UI}`
  const [flagW, flagH, star, step] = [72, 48, 23, 52]
  const x = pad + flagW + gap - 6
  const col = x + Math.max(...list.map((l) => ctx.measureText(l.name).width)) + gap
  const word = col + step * MOST_STARS + gap - 6
  list.forEach((l, i) => {
    const y = top + row * (i + 0.5)
    const flag = flags[i]
    if (flag) ctx.drawImage(flag, pad, y - flagH / 2 - 2, flagW, flagH)
    ctx.fillStyle = '#fff3dc'
    ctx.font = `650 60px ${UI}`
    ctx.fillText(l.name, x, y)
    ctx.fillStyle = '#d5dcea'
    ctx.font = `500 50px ${UI}`
    if (l.stars === undefined) {
      ctx.fillText(l.word, col, y + 2, W - pad - col)
      return
    }
    ctx.fillText(l.word, word, y + 2, W - pad - word)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 3
    for (let k = 0; k < MOST_STARS; k++) {
      ctx.beginPath()
      for (const [sx, sy] of STAR_POINTS) ctx.lineTo(col + star + k * step + sx * star, y + sy * star)
      ctx.closePath()
      ctx.fillStyle = ctx.strokeStyle = k < l.stars ? '#ffbf69' : 'rgba(213,220,234,0.6)'
      ctx.stroke()
      if (k >= l.stars) continue
      // The shadow of the outline must not lie on the star itself.
      ctx.save()
      ctx.shadowColor = 'transparent'
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
  })
  return canvas
}

/** Small lettering on the wall: the names of the skill groups and of the tools. */
export function paintLabel(text: string, color = '#efe3cd') {
  const lines = text.split('\n')
  const size = 52
  const font = `600 ${size}px ${UI}`
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.font = font
  canvas.width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 24
  canvas.height = Math.ceil(size * (0.4 + 1.1 * lines.length))
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(2,6,14,0.9)'
  ctx.shadowBlur = 10
  ctx.fillStyle = color
  lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * size * 1.1))
  return { canvas, aspect: canvas.width / canvas.height }
}

/** The contact marks as printed on the mug: a strip of square cells, dark ink on nothing. */
export function paintMarks(ids: readonly ChannelId[], cell = 128) {
  const canvas = document.createElement('canvas')
  canvas.width = cell * ids.length
  canvas.height = cell
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.fillStyle = '#2c1c12'
  ids.forEach((id, i) => {
    ctx.save()
    ctx.translate(i * cell + cell * 0.08, cell * 0.08)
    ctx.scale((cell * 0.84) / 24, (cell * 0.84) / 24)
    ctx.fill(new Path2D(CHANNEL_MARKS[id]), 'evenodd')
    ctx.restore()
  })
  return canvas
}
