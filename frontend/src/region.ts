import type { Participant, RegionMap } from './api'

// 이름이 겹치거나 헷갈리는 곳은 도 이름을 붙인다 (고성군은 강원과 경남, 광주시는 광주와 구분)
const AMBIGUOUS = new Set(['고성군', '광주시'])

export function regionName(map: RegionMap, code: string): string {
  const cell = map.cells.find((c) => c.code === code)
  if (!cell) return ''
  return AMBIGUOUS.has(cell.name) ? `${cell.name}(${cell.province})` : cell.name
}

/** 동명이인을 구분하도록 아이콘, 이름, 출발지를 함께 보여준다. */
export function personLabel(map: RegionMap, p: Participant): string {
  return `${p.icon} ${p.name}${p.origin_code ? ` · ${regionName(map, p.origin_code)}` : ''}`
}
