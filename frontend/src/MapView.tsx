import { memo, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Cell, RegionMap } from './api'
import { type Box, boxOf, fit, pan, type Size, type View, zoom } from './camera'

type Props = {
  map: RegionMap
  fillOf: (cell: Cell) => string
  /** 있으면 한 손가락 드래그로 색칠, 없으면 한 손가락으로 지도를 움직인다. */
  brush?: { begin: () => void; paint: (cell: Cell) => void; end: () => void; cancel: () => void }
  onTap?: (cell: Cell) => void
  /** 도시 고르기 화면. 도시 이름만 작게 보여준다 */
  picking?: boolean
  /** 테두리로 강조할 칸 */
  highlight?: string
  /** 지도 아래쪽 한 줄 */
  note?: ReactNode
  children?: ReactNode
}
type Point = { x: number; y: number }

const GROUPS: Record<string, string[]> = {
  수도권: ['경기', '서울', '인천'],
  강원: ['강원'],
  충청: ['충북', '충남', '대전', '세종'],
  전라: ['전북', '전남', '광주'],
  경상: ['경북', '경남', '부산', '대구', '울산'],
  제주: ['제주'],
}
const LABEL_PX = 12.5
const CITY_PX = 10 // 도시 고르기 화면. 이름이 칸 밖으로 나오지 않게 작게
const TAP_PX = 8

const fullBox = (m: RegionMap): Box => {
  const x0 = m.x0 ?? 0
  return { x0, y0: 0, x1: x0 + m.width, y1: m.height }
}

const Region = memo(({ code, d, fill }: { code: string; d: string; fill: string }) => (
  <path data-code={code} d={d} style={{ fill }} />
))

const shapes = new Map<string, Path2D>()
const canvas = document.createElement('canvas').getContext('2d')
// 가운데부터 시작해 조금씩 옮겨본다 (화면 픽셀)
const SHIFTS = [0, -3, 3, -6, 6, -9, 9, -12, 12]
  .flatMap((dx) => [0, -3, 3, -6, 6, -9, 9].map((dy) => ({ dx, dy })))
  .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))

/** 이름이 칸 밖으로 나오지 않는 자리. 없으면 undefined. */
function placeInside(c: Cell, scale: number): Point | undefined {
  let shape = shapes.get(c.code)
  if (!shape) shapes.set(c.code, (shape = new Path2D(c.d)))
  const w = c.label.length * CITY_PX * 0.46 * scale
  const h = CITY_PX * 0.36 * scale
  const inside = (x: number, y: number) =>
    [-w, w].every((dx) => [-h, h].every((dy) => canvas?.isPointInPath(shape, x + dx, y + dy)))
  const spot = SHIFTS.find(({ dx, dy }) => inside(c.x + dx * scale, c.y + dy * scale))
  return spot && { x: c.x + spot.dx * scale, y: c.y + spot.dy * scale }
}

export function MapView({ map, fillOf, brush, onTap, picking, highlight, note, children }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  const [view, setView] = useState<View>()
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<{ kind: 'paint' | 'pan' | 'pinch' | 'none'; start: Point; moved: boolean }>(null)

  const national = map.code === 'KR'
  const outlined = highlight && map.cells.find((c) => c.code === highlight)
  const full = fullBox(map)
  const pad = { top: 74, bottom: 34 }
  const cells = useRef(new Map<string, Cell>())
  cells.current = new Map(map.cells.map((c) => [c.code, c]))

  useLayoutEffect(() => {
    const el = svg.current!
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // 지도나 화면 크기가 바뀌면 전체가 보이도록 다시 맞춘다
  useLayoutEffect(() => {
    if (size.w && size.h) setView(fit(fullBox(map), size, { top: 74, bottom: 34 }))
  }, [map, size])

  useEffect(() => {
    const el = svg.current!
    const box = fullBox(map)
    const onWheel = (e: WheelEvent) => {
      e.preventDefault() // 페이지 대신 지도만 확대한다
      const r = el.getBoundingClientRect()
      setView((v) => v && zoom(v, e.deltaY > 0 ? 1.15 : 0.87, e.clientX - r.left, e.clientY - r.top, box))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [map])

  const cellAt = (p: Point) => {
    const el = document.elementFromPoint(p.x, p.y)
    const code = el instanceof SVGPathElement && svg.current?.contains(el) ? el.dataset.code : undefined
    return code ? cells.current.get(code) : undefined
  }

  /** 두 손가락의 거리와 가운데 */
  const pinch = () => {
    const [a, b] = [...pointers.current.values()] as [Point, Point]
    const r = svg.current!.getBoundingClientRect()
    return {
      gap: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      x: (a.x + b.x) / 2 - r.left,
      y: (a.y + b.y) / 2 - r.top,
    }
  }

  function down(e: PointerEvent) {
    svg.current!.setPointerCapture(e.pointerId)
    const p = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, p)
    if (pointers.current.size === 2) {
      if (gesture.current?.kind === 'paint') brush?.cancel()
      gesture.current = { kind: 'pinch', start: p, moved: true }
      return
    }
    if (pointers.current.size > 2) return
    const cell = cellAt(p)
    const painting = brush && cell && e.button === 0
    gesture.current = { kind: painting ? 'paint' : 'pan', start: p, moved: false }
    if (painting) {
      brush.begin()
      brush.paint(cell)
    }
  }

  function move(e: PointerEvent) {
    const last = pointers.current.get(e.pointerId)
    const g = gesture.current
    if (!last || !g) return
    const p = { x: e.clientX, y: e.clientY }
    if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > TAP_PX) g.moved = true

    if (g.kind === 'pinch') {
      const before = pinch()
      pointers.current.set(e.pointerId, p)
      const after = pinch()
      setView((v) => v && zoom(pan(v, after.x - before.x, after.y - before.y), before.gap / after.gap, after.x, after.y, full))
      return
    }
    pointers.current.set(e.pointerId, p)
    if (g.kind === 'pan') setView((v) => v && pan(v, p.x - last.x, p.y - last.y))
    if (g.kind === 'paint') {
      // 빠르게 그으면 중간이 비므로 6픽셀 간격으로 채운다
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 6))
      for (let i = 1; i <= n; i++) {
        const cell = cellAt({ x: last.x + ((p.x - last.x) * i) / n, y: last.y + ((p.y - last.y) * i) / n })
        if (cell) brush?.paint(cell)
      }
    }
  }

  function up(e: PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return
    const g = gesture.current
    if (pointers.current.size) {
      if (g) g.kind = 'none' // 확대하던 손가락 하나가 남아도 색칠하지 않는다
      return
    }
    gesture.current = null
    if (!g) return
    if (g.kind === 'paint') brush?.end()
    else if (g.kind === 'pan' && !g.moved && e.type === 'pointerup') {
      const cell = cellAt(g.start)
      if (cell) onTap?.(cell)
    }
  }

  // 도시 고르기: 확대할 때만 다시 계산한다
  const spots = useMemo(() => {
    if (!picking || !view?.scale) return
    return new Map(map.cells.filter((c) => c.city).map((c) => [c.code, placeInside(c, view.scale)]))
  }, [picking, map, view?.scale])

  const center = (factor: number) => setView((v) => v && zoom(v, factor, size.w / 2, size.h / 2, full))
  const goTo = (names?: string[]) => {
    const picked = names
      ? map.cells.filter((c) => names.includes(c.province || c.name) && !['울릉군', '인천'].includes(c.name))
      : []
    setView(fit(picked.length ? boxOf(picked) : full, size, pad))
  }

  return (
    <div className="stage">
      <svg
        ref={svg}
        className={brush ? 'map painting' : 'map'}
        viewBox={view && `${view.x} ${view.y} ${view.scale * size.w} ${view.scale * size.h}`}
        role="img"
        aria-label={`${map.name} 지도`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {map.cells.map((c) => (
          <Region key={c.code} code={c.code} d={c.d} fill={fillOf(c)} />
        ))}
        {outlined && <path className="highlight halo" d={outlined.d} />}
        {outlined && <path className="highlight" d={outlined.d} />}
        {view && (
          <g className="labels" style={{ fontSize: (picking ? CITY_PX : LABEL_PX) * view.scale }}>
            {map.cells.map((c) => {
              const room = Math.sqrt(c.area) / view.scale
              const spot = spots ? spots.get(c.code) : room > c.label.length * (national ? LABEL_PX : 9) + 2 ? c : undefined
              return spot ? (
                <text key={c.code} x={spot.x} y={spot.y}>
                  {c.label}
                </text>
              ) : null
            })}
          </g>
        )}
      </svg>
      <div className="overlay">
        {children}
        {national && !picking && (
          <div className="zones">
            {Object.entries(GROUPS).map(([name, provinces]) => (
              <button key={name} type="button" onClick={() => goTo(provinces)}>
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="zoom">
        <button type="button" aria-label="확대" onClick={() => center(0.6)}>
          +
        </button>
        <button type="button" aria-label="축소" onClick={() => center(1.6)}>
          −
        </button>
        <button type="button" className="whole" onClick={() => goTo()}>
          전체
        </button>
      </div>
      {note && <div className="mapnote">{note}</div>}
    </div>
  )
}
