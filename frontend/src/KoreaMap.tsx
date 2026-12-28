import type { RegionMap } from './api'

export const KoreaMap = ({ map }: { map: RegionMap }) => (
  <svg viewBox={`${map.x0 ?? 0} 0 ${map.width} ${map.height}`} role="img" aria-label={`${map.name} 지도`}>
    {map.cells.map((c) => (
      <path key={c.code} d={c.d}>
        <title>{c.name}</title>
      </path>
    ))}
  </svg>
)
