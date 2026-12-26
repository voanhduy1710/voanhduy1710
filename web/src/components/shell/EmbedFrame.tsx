'use client'

import dynamic from 'next/dynamic'
import { useSyncExternalStore } from 'react'
import { EMBED_BOOT, isEmbedded } from '@/lib/desk/embed'

const EmbedRuntime = dynamic(() => import('./EmbedRuntime'), { ssr: false })
const never = () => () => {}

/** Where the lower editor group goes when the window is on the desk's monitor (components/desk/EmbedAbout.tsx). */
export const LOWER_GROUP_ID = 'editor-lower'

/** The editor window on the 3D desk's monitor (lib/desk/embed.ts). Everywhere else this is only a pre-paint script that does nothing. */
export function EmbedFrame() {
  const first = useSyncExternalStore(never, () => false, () => true)
  const embedded = useSyncExternalStore(never, isEmbedded, () => false)
  return (
    <>
      {first && <script id="embed-boot" dangerouslySetInnerHTML={{ __html: EMBED_BOOT }} />}
      {embedded && <EmbedRuntime />}
    </>
  )
}
