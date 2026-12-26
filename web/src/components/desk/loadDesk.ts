import type { Lang } from '@/lib/content/types'
import type { DeskData } from '@/lib/desk/data'

/** Nothing has arrived for this long: the desk counts as stuck. */
export const STALL_MS = 20_000

const data = new Map<Lang, Promise<DeskData>>()

/** What the desk shows (app/[lang]/desk.json), asked for once per language; a failed try is forgotten. */
export function loadDeskJson(lang: Lang): Promise<DeskData> {
  let p = data.get(lang)
  if (!p) {
    p = fetch(`/${lang}/desk.json`, { signal: AbortSignal.timeout(STALL_MS) }).then((r) => {
      if (!r.ok) throw new Error(`desk.json ${r.status}`)
      return r.json() as Promise<DeskData>
    })
    p.catch(() => data.delete(lang))
    data.set(lang, p)
  }
  return p
}

/** The desk around the scene, its styles and its data. */
export async function loadDesk(lang: Lang) {
  const [{ DeskHome }, d] = await Promise.all([import('./DeskHome'), loadDeskJson(lang)])
  return { DeskHome, data: d }
}

/** Everything but the pictures and models, ahead of the click: the pointer or the focus is on the "3D" button. */
export function preloadDesk(lang: Lang) {
  const quiet = () => {}
  loadDesk(lang).catch(quiet)
  import('./DeskScene').catch(quiet)
}
