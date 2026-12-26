/**
 * Makes everything on the page except `keep` (and its ancestors) inert, so keyboard focus and screen readers stay in
 * the desk overlay while it covers the page. Returns a function that undoes exactly what it changed.
 */
export function inertOutside(keep: Element): () => void {
  const changed: HTMLElement[] = []
  let node: Element | null = keep
  while (node && node.parentElement) {
    for (const sib of Array.from(node.parentElement.children)) {
      if (sib === node || !(sib instanceof HTMLElement) || sib.inert || sib.tagName === 'SCRIPT' || sib.tagName === 'STYLE') continue
      sib.inert = true
      changed.push(sib)
    }
    node = node.parentElement
    if (node === document.body) break
  }
  return () => {
    for (const el of changed) el.inert = false
  }
}
