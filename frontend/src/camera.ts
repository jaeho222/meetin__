import type { Cell } from './api'

// 지도에서 지금 보고 있는 부분. x, y는 왼쪽 위 좌표, scale은 화면 1픽셀이 지도에서 차지하는 길이
export type View = { x: number; y: number; scale: number }
export type Size = { w: number; h: number }
export type Box = { x0: number; y0: number; x1: number; y1: number }
export type Padding = { top: number; bottom: number }

/** box가 화면 가운데에 꽉 차도록 맞춘다. */
export function fit(box: Box, size: Size, pad: Padding): View {
  const w = Math.max(size.w - 16, 1)
  const h = Math.max(size.h - pad.top - pad.bottom, 1)
  const scale = Math.max((box.x1 - box.x0) / w, (box.y1 - box.y0) / h)
  return {
    scale,
    x: (box.x0 + box.x1) / 2 - (scale * size.w) / 2,
    y: (box.y0 + box.y1) / 2 - scale * (pad.top + h / 2),
  }
}

/** 화면의 (cx, cy) 지점을 그대로 둔 채 확대하거나 축소한다. factor가 1보다 작으면 확대. */
export function zoom(v: View, factor: number, cx: number, cy: number, full: Box): View {
  const height = full.y1 - full.y0
  const scale = Math.min(height / 200, Math.max(height / 12000, v.scale * factor))
  return { scale, x: v.x + cx * (v.scale - scale), y: v.y + cy * (v.scale - scale) }
}

export const pan = (v: View, dx: number, dy: number): View => ({ ...v, x: v.x - dx * v.scale, y: v.y - dy * v.scale })

/** 칸들의 이름표 위치와 넓이로 대략의 범위를 구한다. */
export function boxOf(cells: Cell[]): Box {
  const r = (c: Cell) => Math.sqrt(c.area) * 0.6
  return {
    x0: Math.min(...cells.map((c) => c.x - r(c))),
    y0: Math.min(...cells.map((c) => c.y - r(c))),
    x1: Math.max(...cells.map((c) => c.x + r(c))),
    y1: Math.max(...cells.map((c) => c.y + r(c))),
  }
}
