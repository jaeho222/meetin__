import { expect, test } from 'vitest'
import { fit, pan, zoom } from './camera'

const box = { x0: 100, y0: 0, x1: 300, y1: 400 }
const size = { w: 390, h: 500 }

test('맞추면 네 모서리가 모두 화면 안에 들어온다', () => {
  const pad = { top: 60, bottom: 40 }
  const v = fit(box, size, pad)
  const px = (x: number) => (x - v.x) / v.scale
  const py = (y: number) => (y - v.y) / v.scale
  expect(px(100)).toBeGreaterThanOrEqual(0)
  expect(px(300)).toBeLessThanOrEqual(390)
  expect(py(0)).toBeGreaterThanOrEqual(60 - 1e-6)
  expect(py(400)).toBeLessThanOrEqual(460 + 1e-6)
})

test('확대해도 손가락 아래 지점은 움직이지 않는다', () => {
  const v = { x: 10, y: 20, scale: 1 }
  const z = zoom(v, 0.5, 120, 80, box)
  expect(z.scale).toBe(0.5)
  expect(z.x + 120 * z.scale).toBeCloseTo(v.x + 120 * v.scale)
  expect(z.y + 80 * z.scale).toBeCloseTo(v.y + 80 * v.scale)
})

test('끌면 지도가 손가락을 따라온다', () => {
  expect(pan({ x: 0, y: 0, scale: 2 }, 10, -5)).toEqual({ x: -20, y: 10, scale: 2 })
})
