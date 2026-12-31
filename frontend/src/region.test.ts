import { expect, test } from 'vitest'
import type { Participant, RegionMap } from './api'
import { personLabels } from './region'

const map = { cells: [{ code: '28', name: '인천' }] } as RegionMap
const person = (id: number, name: string, origin_code: string | null) => ({ id, name, origin_code }) as Participant

test('이름과 출발지가 모두 같을 때만 들어온 순서로 번호를 붙인다', () => {
  const labels = personLabels(map, [person(9, '민수', '28'), person(1, '민수', '28'), person(5, '민수', null), person(6, '서연', '28')])
  expect(Object.fromEntries(labels)).toEqual({ 1: '민수 · 인천', 9: '민수 · 인천 (2)', 5: '민수', 6: '서연 · 인천' })
})
