import type { RegionResult } from './api'

/** 지도에 칠할 색. 모두 가능하면 평균에 따라 초록, 한 명만 불가면 옅은 색, 그 외는 회색. */
export function resultColor(r: RegionResult | undefined, people: number): string {
  if (!r) return 'var(--bg)'
  if (r.no_count === 1 && people > 1) return 'var(--off)'
  if (r.no_count > 0) return 'var(--l0)'
  const [low, high] = r.avg < 2 ? [1, 2] : [2, 3]
  return `color-mix(in oklab, var(--l${high}) ${Math.round((r.avg - low) * 100)}%, var(--l${low}))`
}
