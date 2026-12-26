'use client'

import type { Lang } from '@/lib/content/types'
import type { DeskStrings } from '@/lib/desk/strings'
import { VIEW_IDS, viewText, viewThumb, type ViewId } from '@/lib/desk/views'

export type WindowView = {
  /** The view that hangs outside now. */
  shown: ViewId
  /** The one being fetched, and the last one that could not be fetched. */
  pending: ViewId | null
  failed: ViewId | null
  /** Whether the browser lets the choice be saved. */
  kept: boolean
  choose: (id: ViewId) => void
}

/** Twelve views to hang outside the window: a radio group, so arrow keys, screen readers and touch work as usual. */
export function ViewPicker({ lang, s, view }: { lang: Lang; s: DeskStrings; view: WindowView }) {
  const checked = view.pending ?? view.shown
  return (
    <>
      <p aria-live="polite">{viewText(lang, view.shown).text}</p>
      <p role="status" className="desk-view-note" data-failed={view.failed ? '' : undefined}>
        {view.failed ? s.windowFailed : view.kept ? s.windowNote : s.windowNoteVisit}
      </p>
      <fieldset className="desk-views">
        <legend>{s.windowChoose}</legend>
        {VIEW_IDS.map((id) => (
          <label key={id} className="desk-view" data-pending={view.pending === id ? '' : undefined}>
            <input type="radio" name="desk-view" value={id} checked={checked === id} onChange={() => view.choose(id)} />
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny pre-sized WebP, not worth next/image here */}
            <img src={viewThumb(id)} alt="" width={240} height={150} />
            <span>{viewText(lang, id).name}</span>
          </label>
        ))}
      </fieldset>
    </>
  )
}
