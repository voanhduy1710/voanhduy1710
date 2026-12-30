'use client'

import { Canvas, useFrame, useThree, type RootState, type ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import * as THREE from 'three'
import type { DeskCert, DeskData } from '@/lib/desk/data'
import { wallCerts } from '@/lib/desk/data'
import { MARK_SIZE, mugMarks } from '@/lib/desk/layout3d'
import { FrameWatch, type Quality } from '@/lib/desk/quality'
import { cardAtUv } from '@/lib/desk/screens'
import { SKILL_HALVES, type PanelId } from '@/lib/desk/stops'
import type { DeskStrings } from '@/lib/desk/strings'
import type { ViewId } from '@/lib/desk/views'
import type { CatMoodName } from './DeskPanels'
import type { ScreenBox } from './LiveEditor'
import { LANGUAGES, SKILLS_HITS, WALL_HIT } from './pins'
import { loadDeskAssets, loadView, type DeskAssets } from './scene/assets'
import { CameraRig, newLook, type Look } from './scene/CameraRig'
import { META } from './scene/meta'
import { PinSync, SpotSync } from './scene/Pins'
import { DeskWorld, WHOLE_WALL } from './scene/world'

export type DeskSceneProps = {
  data: DeskData
  strings: DeskStrings
  quality: Quality
  active: PanelId | null
  onSelect: (id: PanelId, part?: string) => void
  /** The open close-up on the wall (lib/desk/places.ts, -1: none), and the way to the next (1) or previous (-1) one: a sideways swipe. */
  place: number
  onStep: (by: 1 | -1) => void
  /** The place to light up (-1: none), and the element with the frames over the four places ([data-spot]). */
  lit: number
  spotHost: RefObject<HTMLElement | null>
  /** Pixels covered by the open panel (right-hand side panel or bottom sheet) and by the menu above. */
  panel: { side: number; bottom: number; top: number; header: number }
  reducedMotion: boolean
  paused: boolean
  /** Goes up by one for every press of the Pet button. */
  pets: number
  onCat: (mood: CatMoodName) => void
  /** Where the left monitor's screen is, every frame while the About stop is open; `near`: the camera has arrived. */
  onScreen: (box: ScreenBox, near: boolean) => void
  /** The view wanted outside the window; `onView` tells which one hangs there, `onViewFailed` that it did not load. */
  view: ViewId
  onView: (id: ViewId) => void
  onViewFailed: (id: ViewId) => void
  onOpenCert: (c: DeskCert) => void
  onReady: () => void
  onProgress: (p: number) => void
  onError: (why: 'load' | 'device') => void
  /** Element holding the HTML labels ([data-pin]); positioned from here every frame. */
  pinHost: RefObject<HTMLElement | null>
}

/** Invisible boxes that catch clicks, so hit tests never touch the detailed meshes. Centre and size in metres. */
const HITS: { id: PanelId; at: [number, number, number]; size: [number, number, number]; cert?: number }[] = [
  { id: 'window', at: [-2.2, 2.15, -0.8], size: [2.2, 2.4, 0.04] },
  { id: 'certificates', at: [1.735, 1.95, -0.72], size: [0.95, 0.86, 0.04] },
  { id: 'languages', at: [LANGUAGES.x, LANGUAGES.y, LANGUAGES.z + 0.03], size: [LANGUAGES.w, LANGUAGES.h, 0.02] },
  { id: 'cv', at: [-1.06, 0.76, 0.265], size: [0.42, 0.03, 0.52] },
  { id: 'contact', at: [1.35, 0.88, 0.1], size: [0.36, 0.28, 0.3] },
]
/** The medallion with the GitHub mark (scene.py: GITHUB), which is a link. */
const GITHUB_HIT = { at: [1.665, 0.87, -0.02], size: [0.21, 0.24, 0.09] } as const
/** The cat from nose to tail, in its own space (metres before META.cat.scale). */
const CAT_HIT = { at: [-0.022, 0.07, 0.024], size: [0.22, 0.145, 0.345] } as const

function World({ assets, props, look, onHand }: { assets: DeskAssets; props: DeskSceneProps; look: RefObject<Look>; onHand: () => void }) {
  const { data, strings, quality, active, onSelect, reducedMotion, place, lit, pets, onCat, onScreen, onOpenCert, onReady, view, onView, onViewFailed } = props
  const certs = useMemo(() => wallCerts(data.certs), [data.certs])
  const [world, setWorld] = useState<DeskWorld | null>(null)
  const { gl, scene, camera, invalidate } = useThree()
  /** The world from its first frame on; `world` is set when its shaders are ready. */
  const built = useRef<DeskWorld | null>(null)

  useEffect(() => {
    const w = new DeskWorld(assets, { data, strings, certs, quality, reducedMotion })
    // Upload textures and compile shaders before the first visible frame.
    w.upload(gl)
    w.cat.prepare = (o) => gl.compileAsync(o, camera, scene)
    let alive = true
    built.current = w
    scene.add(w.root)
    const compiled = gl.compileAsync(scene, camera).then(() => {
      if (alive) setWorld(w)
      invalidate()
    })
    return () => {
      alive = false
      built.current = null
      scene.remove(w.root)
      // Not before the compile has ended: it keeps asking for the state of programs that would be gone.
      void compiled.catch(() => {}).then(() => w.dispose())
      setWorld(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the world is built once per set of assets
  }, [assets])

  // Coming to the cat fetches the hand, leaving lets the cat settle; the Pet button brings the hand.
  const petted = useRef(pets)
  useEffect(() => {
    if (!world) return
    if (active === 'cat') world.cat.fetchHand()
    if (active !== 'cat') world.cat.mood.settle()
    else if (pets !== petted.current) world.cat.mood.pet()
    petted.current = pets
    invalidate()
  }, [world, active, pets, invalidate])

  // The wall: from anywhere else a click shows all of it, there a click goes to one of its four places.
  const [over, setOver] = useState(-1)
  const atWall = active === 'skills' || place >= 0
  useEffect(() => {
    world?.markWall(place, over < 0 ? lit : atWall ? over : WHOLE_WALL)
    invalidate()
  }, [world, place, over, lit, atWall, invalidate])
  const wallSpot = (i: number, id: PanelId, part: string) => ({
    visible: false,
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      enter(e)
      setOver(i)
    },
    onPointerOut: () => {
      cursor(false)
      setOver(-1)
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      if (look.current.moved > 6 || place === i) return
      if (atWall) onSelect(id, part)
      else onSelect('skills')
    },
  })

  useEffect(() => {
    world?.setStill(reducedMotion)
    invalidate()
  }, [world, reducedMotion, invalidate])

  useEffect(() => {
    world?.setCloseUp(place)
    invalidate()
  }, [world, place, invalidate])

  // Another view outside: fetch it, then hang it. The one on show stays until then, and stays if this fails.
  const shown = useRef(assets.view.id)
  const still = useRef(reducedMotion)
  useEffect(() => {
    still.current = reducedMotion
  }, [reducedMotion])
  useEffect(() => {
    if (!world) return
    onView(shown.current)
    if (shown.current === view) return
    const ctl = new AbortController()
    loadView(view, quality.tier, ctl.signal).then(
      (map) => {
        if (ctl.signal.aborted) return map.dispose()
        gl.initTexture(map)
        world.showView(map, view, !still.current)
        shown.current = view
        onView(view)
        invalidate()
      },
      () => {
        if (!ctl.signal.aborted) onViewFailed(view)
      },
    )
    return () => ctl.abort()
  }, [world, view, quality.tier, gl, invalidate, onView, onViewFailed])

  const frames = useRef(0)
  const catMood = useRef<CatMoodName>('idle')
  useFrame((state, dt) => {
    if (world?.update(Math.min(dt, 0.1), state.camera, look.current.shelf, !active || active === 'contact')) state.invalidate()
    built.current?.upload(state.gl)
    if (!world) return
    const { mood } = world.cat
    const now = mood.happy ? 'happy' : 'idle'
    if (now !== catMood.current) onCat((catMood.current = now))
    if (active === 'about') onScreen(world.screenBox(state.camera, state.size.width, state.size.height), look.current.near)
    if (frames.current < 3) {
      frames.current++
      if (frames.current === 3) onReady()
      else state.invalidate()
    }
  }, -1)

  const lightLanguages = (on: number) => {
    world?.markLanguages(on)
    invalidate()
  }
  const cursor = (on: boolean) => gl.domElement.classList.toggle('desk-over', on)
  const enter = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    cursor(true)
  }
  const click = (id: PanelId, again?: (e: ThreeEvent<MouseEvent>) => void) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (look.current.moved > 6) return
    if (active === id) again?.(e)
    else onSelect(id)
  }
  // Baked meshes keep the glTF direction for v (from the top).
  const cardUnder = (uv: THREE.Vector2 | undefined) => (uv ? cardAtUv(uv.x, 1 - uv.y, data.demos.length) : -1)

  // Stroking counts how far the hand moves over the cat: with the mouse at once, with a finger while it is down.
  const hand = useRef<{ x: number; y: number; at: number } | null>(null)
  const stroke = (e: ThreeEvent<PointerEvent>) => {
    if (!world || active !== 'cat') return
    e.stopPropagation()
    const n = e.nativeEvent
    const last = hand.current
    hand.current = { x: n.clientX, y: n.clientY, at: n.timeStamp }
    if (!last || n.timeStamp - last.at > 200) return
    const px = Math.hypot(n.clientX - last.x, n.clientY - last.y)
    if (px < 1) return
    world.cat.mood.stroke(Math.min(px, 60))
    invalidate()
  }

  if (!world) return null
  return (
    <>
      <primitive object={world.screens.left} onClick={click('about')} onPointerOver={enter} onPointerOut={() => cursor(false)} />
      <primitive
        object={world.screens.right}
        onClick={click('projects', (e) => {
          const d = data.demos[cardUnder(e.uv)]
          if (d) window.open(d.liveUrl, '_blank', 'noopener,noreferrer')
        })}
        onPointerOver={enter}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          if (world.setHover(active === 'projects' ? cardUnder(e.uv) : -1)) invalidate()
        }}
        onPointerOut={() => {
          cursor(false)
          if (world.setHover(-1)) invalidate()
        }}
      />
      {/* The mug's own box would sit in front of its logos: it steps aside once they can be clicked. */}
      {HITS.filter((h) => h.id !== 'contact' || active !== 'contact').map((h) => (
        <mesh
          key={h.id}
          position={h.at}
          visible={false}
          onPointerOver={(e) => {
            enter(e)
            if (h.id === 'languages' && active !== 'languages') lightLanguages(0.6)
          }}
          onPointerOut={() => {
            cursor(false)
            if (h.id === 'languages') lightLanguages(0)
          }}
          onClick={click(h.id)}
        >
          <boxGeometry args={h.size} />
        </mesh>
      ))}
      {!atWall && (
        <mesh position={WALL_HIT.at} {...wallSpot(0, 'skills', '')}>
          <boxGeometry args={WALL_HIT.size} />
        </mesh>
      )}
      {SKILLS_HITS.map((h, i) => (
        <mesh key={i} position={h.at} {...wallSpot(i, 'skills', SKILL_HALVES[i])}>
          <boxGeometry args={h.size} />
        </mesh>
      ))}
      <mesh
        position={GITHUB_HIT.at}
        visible={false}
        onPointerOver={enter}
        onPointerOut={() => cursor(false)}
        onClick={(e) => {
          e.stopPropagation()
          if (look.current.moved <= 6 && data.github) window.open(data.github, '_blank', 'noopener,noreferrer')
        }}
      >
        <boxGeometry args={GITHUB_HIT.size} />
      </mesh>
      {active === 'contact' &&
        mugMarks(data.channels.length).map((m, i) => {
          const c = data.channels[i]
          return (
            <mesh
              key={c.id}
              position={m.at}
              rotation={[0, m.angle, 0]}
              visible={false}
              onPointerOver={enter}
              onPointerOut={() => cursor(false)}
              onClick={(e) => {
                e.stopPropagation()
                if (look.current.moved > 6) return
                if (/^https?:/.test(c.href)) window.open(c.href, '_blank', 'noopener,noreferrer')
                else window.location.href = c.href
              }}
            >
              <boxGeometry args={[MARK_SIZE + 0.014, MARK_SIZE + 0.018, 0.02]} />
            </mesh>
          )
        })}
      <group position={META.cat.at} rotation={[0, META.cat.turn, 0]} scale={META.cat.scale}>
        <mesh
          position={CAT_HIT.at}
          visible={false}
          onPointerOver={(e) => {
            enter(e)
            gl.domElement.classList.toggle('desk-hand', active === 'cat')
          }}
          onPointerOut={() => {
            cursor(false)
            gl.domElement.classList.remove('desk-hand')
          }}
          onPointerDown={() => {
            // From here on the finger strokes the cat and does not turn the view.
            if (active === 'cat') onHand()
          }}
          onPointerMove={stroke}
          onClick={(e) => {
            e.stopPropagation()
            if (look.current.moved > 6) return
            if (active !== 'cat') return onSelect('cat')
            world.cat.mood.call()
            invalidate()
          }}
        >
          <boxGeometry args={CAT_HIT.size} />
        </mesh>
      </group>
      {data.pipelines.slice(0, META.pipes.plates.length).map((p, i) => (
        <mesh key={p.id} position={[META.pipes.plates[i][0], META.pipes.plates[i][1], META.pipes.z + 0.03]} {...wallSpot(2 + i, 'pipelines', p.id)}>
          <boxGeometry args={[META.pipes.w, META.pipes.h, 0.02]} />
        </mesh>
      ))}
      {active === 'certificates' &&
        certs.map((c, i) => (
          <mesh
            key={c.no}
            position={[META.certs[i].x, META.certs[i].y, -0.68]}
            visible={false}
            onPointerOver={enter}
            onPointerOut={() => cursor(false)}
            onClick={(e) => {
              e.stopPropagation()
              if (look.current.moved <= 6) onOpenCert(c)
            }}
          >
            <boxGeometry args={[META.certs[i].w, META.certs[i].h, 0.02]} />
          </mesh>
        ))}
    </>
  )
}

/**
 * Falls back when the browser takes the WebGL context away. Lives inside the canvas so it stops listening when the scene
 * closes: react-three-fiber then drops the context on purpose (Simple view), which is not a failure.
 */
function ContextWatch({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl)
  useLayoutEffect(() => {
    const el = gl.domElement
    el.addEventListener('webglcontextlost', onLost)
    return () => el.removeEventListener('webglcontextlost', onLost)
  }, [gl, onLost])
  return null
}

/** Lowers the pixel ratio one step at a time while the frame rate stays low. */
function AdaptiveRatio({ onDrop }: { onDrop: () => void }) {
  const [watch] = useState(() => new FrameWatch())
  useFrame((_, dt) => {
    if (watch.push(dt)) onDrop()
  })
  return null
}

export default function DeskScene(props: DeskSceneProps) {
  const { quality, active, panel, reducedMotion, paused, pinHost, onProgress, onError } = props
  const look = useRef<Look>(newLook())
  const [assets, setAssets] = useState<DeskAssets | null>(null)
  const [drop, setDrop] = useState(0)
  const firstView = useRef(props.view)

  // Next keeps this page, hidden, while the visitor is on another one: only its effects stop and start again. What has been
  // loaded is still there then.
  const loaded = useRef<Quality['tier'] | null>(null)
  useEffect(() => {
    if (loaded.current === quality.tier) return
    const ctl = new AbortController()
    loadDeskAssets(quality.tier, firstView.current, ctl.signal, onProgress).then((a) => {
      loaded.current = quality.tier
      setAssets(a)
    }, (e: unknown) => {
      if (ctl.signal.aborted) return
      console.warn('desk scene failed to load', e)
      onError('load')
    })
    return () => ctl.abort()
  }, [quality.tier, onProgress, onError])

  // The canvas has its own life: hidden, it would go on drawing for as long as the tab is open.
  const frameloop = paused || !assets ? 'never' : reducedMotion ? 'demand' : 'always'
  const canvas = useRef<RootState | null>(null)
  useLayoutEffect(() => {
    if (canvas.current && canvas.current.get().frameloop !== frameloop) canvas.current.setFrameloop(frameloop)
    return () => canvas.current?.setFrameloop('never')
  }, [frameloop])

  const onLost = useCallback(() => onError('device'), [onError])

  const onHand = () => {
    look.current.stroke = true
  }
  const onPointerDown = (e: ReactPointerEvent) => {
    const d = look.current
    d.moved = 0
    d.x0 = e.clientX
    d.y0 = e.clientY
    if (d.stroke) return
    d.down = true
    d.x = e.clientX
    d.y = e.clientY
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = look.current
    if (e.pointerType === 'mouse') {
      d.px = (e.clientX / window.innerWidth) * 2 - 1
      d.py = 1 - (e.clientY / window.innerHeight) * 2
    }
    if (!d.down) return
    d.stay = e.pointerType !== 'mouse'
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    d.x = e.clientX
    d.y = e.clientY
    d.moved += Math.abs(dx) + Math.abs(dy)
    // Tall screens see less of the desk at once: there the drag slides along the desk (CameraRig sets the ends).
    const wide = window.innerWidth > window.innerHeight
    d.yaw = THREE.MathUtils.clamp(d.yaw + dx * (wide ? 0.0011 : 0.0017), wide ? -0.2 : -1, wide ? 0.2 : 1)
    d.pitch = THREE.MathUtils.clamp(d.pitch + dy * 0.0011, -0.1, 0.1)
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const d = look.current
    // A sideways swipe with the finger goes to the next close-up on the wall.
    const [dx, dy] = [e.clientX - d.x0, e.clientY - d.y0]
    if (d.down && props.place >= 0 && e.type === 'pointerup' && e.pointerType !== 'mouse' && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      d.stay = false
      props.onStep(dx < 0 ? 1 : -1)
    }
    d.down = d.stroke = false
  }

  const dpr = Math.max(quality.dpr[0], Math.min(quality.dpr[1], typeof window === 'undefined' ? 1 : window.devicePixelRatio)) * [1, 0.85, 0.7][drop]

  return (
    <div className="desk-canvas" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={onPointerUp}>
      <Canvas
        flat
        dpr={dpr}
        frameloop={frameloop}
        camera={{ fov: 27.2, near: 0.1, far: 20, position: [0, 2.6, 4.35] }}
        gl={{ antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false }}
        onCreated={(state) => {
          canvas.current = state
          state.gl.setClearColor('#060a13')
        }}
        aria-hidden
      >
        {assets && <World assets={assets} props={props} look={look} onHand={onHand} />}
        <CameraRig active={active} place={props.place} panel={panel} still={reducedMotion} look={look} />
        <PinSync host={pinHost} top={panel.header} />
        <SpotSync host={props.spotHost} />
        <ContextWatch onLost={onLost} />
        {!reducedMotion && drop < 2 && <AdaptiveRatio key={drop} onDrop={() => setDrop((d) => Math.min(d + 1, 2))} />}
      </Canvas>
    </div>
  )
}
