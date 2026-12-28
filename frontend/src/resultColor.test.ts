import { expect, test } from 'vitest'
import { resultColor } from './resultColor'

const region = (no_count: number, avg: number) => ({ code: 'x', no_count, min: 0, avg, levels: [] })

test('모두 가능하면 평균이 높을수록 진하다', () => {
  expect(resultColor(region(0, 1.5), 3)).toContain('var(--l2) 50%')
  expect(resultColor(region(0, 3), 3)).toContain('var(--l3) 100%')
})

test('한 명만 불가는 두 명 이상 칠했을 때만 따로 표시한다', () => {
  expect(resultColor(region(1, 2), 3)).toBe('var(--off)')
  expect(resultColor(region(1, 0), 1)).toBe('var(--l0)')
  expect(resultColor(region(2, 1), 3)).toBe('var(--l0)')
})
