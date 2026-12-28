import type { RegionMap } from './api'

export const citiesByProvince = (national: RegionMap) => {
  const groups = new Map<string, RegionMap['cells']>()
  for (const c of national.cells) {
    if (!c.city) continue
    const key = c.province || '광역시'
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  return [...groups]
}

export const CityList = ({ national, onPick }: { national: RegionMap; onPick: (code: string) => void }) => (
  <>
    <h2>도시를 선택해주세요</h2>
    {citiesByProvince(national).map(([province, cities]) => (
      <section key={province}>
        <h2>{province}</h2>
        <div className="people">
          {cities.map((c) => (
            <button key={c.code} type="button" onClick={() => onPick(c.code)}>
              {c.name}
            </button>
          ))}
        </div>
      </section>
    ))}
  </>
)
