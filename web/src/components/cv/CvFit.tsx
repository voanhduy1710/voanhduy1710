'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** The A4 sheet's width in CSS pixels (210 mm). */
const SHEET_PX = (210 / 25.4) * 96

/**
 * Shrinks the CV sheet to the available width on narrow screens (phones), so the whole page is visible without
 * scrolling sideways. Uses CSS `zoom`, which also shrinks the layout box. Printing resets it (cv-print.css).
 */
export function CvFit({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      const parent = el.parentElement
      if (!parent) return
      const style = getComputedStyle(parent)
      const room = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const scale = Math.min(1, room / SHEET_PX)
      el.style.zoom = scale < 1 ? String(Math.floor(scale * 1000) / 1000) : ''
    }
    fit()
    const observer = new ResizeObserver(fit)
    if (el.parentElement) observer.observe(el.parentElement)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className="cv-fit">
      {children}
    </div>
  )
}
