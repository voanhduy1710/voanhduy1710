'use client'

import { visibleEditor } from './editorPane'

/**
 * First element of every page, seen only while it has the focus: jumps over the window frame, explorer and tabs into the
 * page itself, where Space and Page Down then scroll.
 */
export function SkipLink({ label }: { label: string }) {
  return (
    <a
      href="#editor"
      onClick={(e) => {
        // Not through the address: `#...` there names a section of the home page.
        e.preventDefault()
        visibleEditor()?.focus()
      }}
      className="fixed top-2 left-2 z-[60] rounded-[5px] bg-vsc-accent px-4 py-2 font-ui text-sm font-medium text-vsc-accent-text not-focus:sr-only print:hidden"
    >
      {label}
    </a>
  )
}
