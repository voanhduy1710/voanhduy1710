import type { Lang } from '@/lib/content/types'

/**
 * The views outside the window. Every picture is our own render (scripts/desk-scene/city.py, views.py and abroad.py; the list of
 * sources is in scripts/desk-scene/VIEWS.md). `hanoi` is the default.
 */
export const VIEW_IDS = ['hanoi', 'rain', 'hoian', 'halong', 'sapa', 'fuji', 'beach', 'aurora', 'neon', 'cappadocia', 'santorini', 'petra'] as const
export type ViewId = (typeof VIEW_IDS)[number]
export const DEFAULT_VIEW: ViewId = 'hanoi'

/** Where the visitor's choice is kept (this device only). */
export const WINDOW_KEY = 'desk-window'

/** A saved value back to a view; anything unknown (a view that no longer exists, an edited value, nothing saved) is the default. */
export const pickView = (saved: string | null | undefined): ViewId => ((VIEW_IDS as readonly string[]).includes(saved ?? '') ? (saved as ViewId) : DEFAULT_VIEW)

/** The saved choice. Blocked storage counts as nothing saved. */
export function readView(): ViewId {
  try {
    return pickView(localStorage.getItem(WINDOW_KEY))
  } catch {
    return DEFAULT_VIEW
  }
}

/** Keeps the choice; false when the browser blocks storage (the choice then lasts for this visit). */
export function saveView(id: ViewId): boolean {
  try {
    localStorage.setItem(WINDOW_KEY, id)
    return true
  } catch {
    return false
  }
}

export const viewTexture = (id: ViewId, tier: 'high' | 'low') => `/desk/views/${id}${tier === 'low' ? '-low' : ''}.webp`
export const viewThumb = (id: ViewId) => `/desk/views/${id}-thumb.webp`

/**
 * Where the picture hangs behind the window (centre and size in metres). The Hanoi picture is less tall than the others; two go
 * higher, because rock or stars reach their upper edge and go on above the window.
 */
export function viewPlate(id: ViewId) {
  if (id === 'hanoi') return { x: -3.6, y: 0.72, z: -6.5, w: 6.1, h: 3.746 }
  if (id === 'petra' || id === 'cappadocia') return { x: -3.6, y: 0.865, z: -6.5, w: 6.1, h: 5.75 }
  return { x: id === 'fuji' ? -3.73 : -3.6, y: 0.29, z: -6.5, w: 6.1, h: 4.6 }
}

/** How much higher the branch outside hangs, in metres: it must not cover the summit of Mount Fuji or the top of the pagoda. */
export const branchLift = (id: ViewId) => (['fuji', 'cappadocia', 'santorini', 'petra'].includes(id) ? 0.56 : 0)

type ViewText = { name: string; text: string }

const en: Record<ViewId, ViewText> = {
  hanoi: { name: 'Hanoi at night', text: 'Hoan Kiem Lake and Turtle Tower in Hanoi at night, the city I work in.' },
  rain: { name: 'Old street in the rain', text: 'A narrow old-quarter street in Hanoi on a rainy night: shop fronts, lanterns and wet asphalt.' },
  hoian: { name: 'Hoi An lanterns', text: 'Silk lanterns along the riverside in Hoi An, with boats and paper lights on the water.' },
  halong: { name: 'Ha Long Bay', text: 'Two junks at anchor between the limestone islands of Ha Long Bay, under a full moon.' },
  sapa: { name: 'Sa Pa rice terraces', text: 'Flooded rice terraces near Sa Pa at dusk, with the first lights on in the houses.' },
  fuji: { name: 'Mount Fuji, Japan', text: 'Mount Fuji with snow on top at dusk, a red five-storey pagoda, cherry trees in bloom and a small town below.' },
  beach: { name: 'Tropical beach', text: 'A quiet beach at night: palms, a small bar and the moon on the sea.' },
  aurora: { name: 'Northern lights', text: 'Northern lights over snowy mountains, and a warm cabin at the edge of a freezing lake.' },
  neon: { name: 'Neon city', text: 'An imaginary city of neon towers and its reflection in the river.' },
  cappadocia: { name: 'Cappadocia, Turkey', text: 'Hot-air balloons glow in the night over the rock chimneys and cave houses of Cappadocia.' },
  santorini: { name: 'Santorini, Greece', text: 'White houses and blue domes on the cliff of Santorini at blue hour, high above the sea.' },
  petra: { name: 'Petra, Jordan', text: 'The Treasury of Petra at night, carved in the rose-red rock and lit by hundreds of candles.' },
}

const vi: Record<ViewId, ViewText> = {
  hanoi: { name: 'Hà Nội về đêm', text: 'Hồ Hoàn Kiếm và Tháp Rùa, Hà Nội về đêm, thành phố tôi đang làm việc.' },
  rain: { name: 'Phố cổ trong mưa', text: 'Một con phố cổ Hà Nội trong đêm mưa: cửa hiệu, đèn lồng và mặt đường ướt.' },
  hoian: { name: 'Đèn lồng Hội An', text: 'Đèn lồng lụa dọc bờ sông Hội An, thuyền và hoa đăng trên mặt nước.' },
  halong: { name: 'Vịnh Hạ Long', text: 'Hai chiếc thuyền buồm neo giữa các đảo đá vôi của vịnh Hạ Long, dưới trăng tròn.' },
  sapa: { name: 'Ruộng bậc thang Sa Pa', text: 'Ruộng bậc thang mùa nước đổ ở Sa Pa lúc chạng vạng, nhà nhà vừa lên đèn.' },
  fuji: { name: 'Núi Phú Sĩ, Nhật Bản', text: 'Núi Phú Sĩ phủ tuyết lúc chạng vạng, ngôi chùa đỏ năm tầng, hoa anh đào nở rộ và thị trấn nhỏ phía dưới.' },
  beach: { name: 'Bãi biển nhiệt đới', text: 'Bãi biển vắng về đêm: hàng dừa, quầy nước nhỏ và ánh trăng trên biển.' },
  aurora: { name: 'Bắc cực quang', text: 'Cực quang trên dãy núi tuyết, căn nhà gỗ ấm áp bên hồ đang đóng băng.' },
  neon: { name: 'Thành phố neon', text: 'Một thành phố tưởng tượng với những tòa tháp neon soi bóng xuống sông.' },
  cappadocia: { name: 'Cappadocia, Thổ Nhĩ Kỳ', text: 'Khinh khí cầu rực sáng giữa đêm trên những cột đá và nhà hang ở Cappadocia.' },
  santorini: { name: 'Santorini, Hy Lạp', text: 'Nhà trắng và mái vòm xanh trên vách đá Santorini khi trời vừa tối, biển nằm tít bên dưới.' },
  petra: { name: 'Petra, Jordan', text: 'Ngôi đền Kho Báu ở Petra về đêm, tạc vào vách đá hồng, thắp sáng bằng hàng trăm ngọn nến.' },
}

export const viewText = (lang: Lang, id: ViewId): ViewText => (lang === 'vi' ? vi : en)[id]
