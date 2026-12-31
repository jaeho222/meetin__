import type { Participant, RegionMap } from './api'

// 이름이 겹치거나 헷갈리는 곳은 도 이름을 붙인다 (고성군은 강원과 경남, 광주시는 광주와 구분)
const AMBIGUOUS = new Set(['고성군', '광주시'])

export function regionName(map: RegionMap, code: string): string {
  const cell = map.cells.find((c) => c.code === code)
  if (!cell) return ''
  return AMBIGUOUS.has(cell.name) ? `${cell.name}(${cell.province})` : cell.name
}

/** 이름과 출발지. 둘 다 같은 사람이 있으면 나중에 들어온 사람에게 번호를 붙여 구분한다. */
export function personLabels(map: RegionMap, people: Participant[]): Map<number, string> {
  const seen = new Map<string, number>()
  const labels = new Map<number, string>()
  for (const p of [...people].sort((a, b) => a.id - b.id)) {
    const label = p.origin_code ? `${p.name} · ${regionName(map, p.origin_code)}` : p.name
    const n = (seen.get(label) ?? 0) + 1
    seen.set(label, n)
    labels.set(p.id, n > 1 ? `${label} (${n})` : label)
  }
  return labels
}

/** 도시 지도가 있는 곳을 도별로 묶는다. 드롭다운에 쓴다. */
export const citiesByProvince = (national: RegionMap) => {
  const groups = new Map<string, RegionMap['cells']>()
  for (const c of national.cells) {
    if (!c.city) continue
    const key = c.province || '광역시'
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  return [...groups]
}
