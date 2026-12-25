/**
 * True when the request says it comes from a page of this site. Browsers send `Origin` on every POST, so a request
 * without one (a plain script) or with another site's is refused. A script can still forge the header: this stops other
 * sites' pages and careless bots, not a determined sender.
 */
export function isSameOrigin(headers: Headers, url: string): boolean {
  const origin = headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).host === (headers.get('host') ?? new URL(url).host)
  } catch {
    return false
  }
}
