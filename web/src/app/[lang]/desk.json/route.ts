import { LANGS } from '@/lib/content/types'
import { loadDeskData } from '@/lib/desk/load'
import { isLang } from '@/lib/i18n/paths'

export const generateStaticParams = () => LANGS.map((lang) => ({ lang }))

/**
 * What the 3D desk shows (`/en/desk.json`, `/vi/desk.json`), prerendered from the READMEs like the pages. A file of its own and
 * not part of the home page, so the 2D view does not carry it (components/desk/loadDesk.ts asks for it).
 */
export async function GET(_: Request, { params }: RouteContext<'/[lang]/desk.json'>) {
  const { lang } = await params
  if (!isLang(lang)) return new Response(null, { status: 404 })
  return Response.json(loadDeskData(lang), { headers: { 'X-Robots-Tag': 'noindex' } })
}
