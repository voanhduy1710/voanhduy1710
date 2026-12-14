'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { IDE_IDS, IDE_PROFILES, type MenuEntry } from '@/lib/ide'
import { useIde } from './IdeState'

const itemClass =
  'flex w-full items-center gap-[0.42rem] rounded-[4px] py-[0.26rem] pr-[0.52rem] pl-[0.31rem] text-left whitespace-nowrap hover:bg-vsc-accent hover:text-vsc-accent-text focus-visible:bg-vsc-accent focus-visible:text-vsc-accent-text focus-visible:outline-none'

/**
 * The title bar's menu row, like VS Code's custom title bar: each top-level item opens a dropdown. File lists the five
 * IDE looks (a radio group); the other menus show the IDE's real items, which only close the menu when chosen.
 * `labels` are the localized VS Code names (File first); an IDE with its own menu names keeps the localized File.
 */
export function MenuBar({ labels }: { labels: readonly string[] }) {
  const { ide, profile, setIde } = useIde()
  const [open, setOpen] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const topRefs = useRef<(HTMLButtonElement | null)[]>([])

  const names = profile.menuLabels ? [labels[0], ...profile.menuLabels] : labels
  const count = names.length

  useEffect(() => {
    if (open === null) return
    const focusTop = (i: number) => topRefs.current[i]?.focus()
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(null)
        focusTop(open)
        return
      }
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      const side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (step) {
        e.preventDefault()
        const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])
        if (items.length === 0) return
        const at = items.indexOf(document.activeElement as HTMLElement)
        const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length
        items[next].focus()
      } else if (side) {
        e.preventDefault()
        const next = (open + side + count) % count
        setOpen(next)
        focusTop(next)
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, count])

  const close = () => setOpen(null)

  return (
    <div ref={rootRef} className="relative flex items-center gap-[0.1rem] max-md:hidden">
      {names.map((name, i) => (
        <div key={`${i}:${name}`} className="relative">
          <button
            ref={(el) => {
              topRefs.current[i] = el
            }}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open === i}
            onClick={() => setOpen((o) => (o === i ? null : i))}
            onMouseEnter={() => setOpen((o) => (o === null || o === i ? o : i))}
            className={`rounded-[5px] px-[0.42rem] py-[0.2rem] text-(length:--ui-text) whitespace-nowrap hover:bg-vsc-hover hover:text-white ${
              open === i ? 'bg-vsc-hover text-white' : 'text-vsc-text'
            }`}
          >
            {name}
          </button>
          {open === i && (
            <div
              ref={menuRef}
              role="menu"
              aria-label={name}
              className="absolute top-[calc(100%+2px)] left-0 z-50 min-w-[12.9rem] rounded-[7px] border border-vsc-menu-border bg-vsc-menu p-[0.21rem] text-(length:--ui-text) text-vsc-text shadow-[0_8px_24px_rgb(0_0_0/0.5)]"
            >
              {i === 0 ? (
                IDE_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={id === ide}
                    onClick={() => {
                      close()
                      setIde(id)
                    }}
                    className={itemClass}
                  >
                    <span aria-hidden className="w-[0.73rem] shrink-0 text-center">
                      {id === ide ? '✓' : ''}
                    </span>
                    <Image src={IDE_PROFILES[id].logo} alt="" width={18} height={18} unoptimized className="size-[0.94rem] shrink-0 object-contain" />
                    {IDE_PROFILES[id].name}
                  </button>
                ))
              ) : (
                <MenuItems entries={profile.menus[i - 1] ?? []} onChoose={close} />
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function MenuItems({ entries, onChoose }: { entries: readonly MenuEntry[]; onChoose: () => void }) {
  return entries.map((entry, k) =>
    entry === 'separator' ? (
      <hr key={k} className="mx-[0.42rem] my-[0.21rem] border-0 border-t border-vsc-menu-border" />
    ) : (
      <button key={k} type="button" role="menuitem" onClick={onChoose} className={itemClass}>
        <span aria-hidden className="w-[0.73rem] shrink-0" />
        {entry.label}
        {entry.shortcut && <kbd className="ml-auto pl-[1.46rem] font-[inherit] opacity-60">{entry.shortcut}</kbd>}
      </button>
    ),
  )
}
