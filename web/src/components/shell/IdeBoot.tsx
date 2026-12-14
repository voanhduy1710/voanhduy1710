'use client'

import { useSyncExternalStore } from 'react'
import { IDE_BOOT } from '@/lib/ide'

const subscribe = () => () => {}

/** The pre-paint IDE script. Rendered on the server and during hydration only, like SidebarWidthBoot. */
export function IdeBoot() {
  const hydratingOrServer = useSyncExternalStore(subscribe, () => false, () => true)
  if (!hydratingOrServer) return null
  return <script id="ide-boot" dangerouslySetInnerHTML={{ __html: IDE_BOOT }} />
}
