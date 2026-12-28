import { useEffect, useState } from 'react'
import { getJson, type Health, type RegionMap } from './api'

// 뼈대 확인용 화면. 지도 파일과 서버가 모두 연결됐는지 보여준다.
export function App() {
  const [map, setMap] = useState<RegionMap>()
  const [health, setHealth] = useState<Health | 'error'>()
  const [picked, setPicked] = useState<string>()

  useEffect(() => {
    const stop = new AbortController()
    getJson<RegionMap>('/map/KR.json', stop.signal).then(setMap, () => {})
    getJson<Health>('/api/health', stop.signal).then(setHealth, () => {
      if (!stop.signal.aborted) setHealth('error')
    })
    return () => stop.abort()
  }, [])

  return (
    <main>
      <h1>meetin__</h1>
      <p role="status">
        {health === undefined
          ? '서버 확인 중'
          : health === 'error'
            ? '서버 연결 안 됨'
            : `서버 연결됨 · 전국 ${health.national_regions}칸 · 도시 ${health.cities}곳`}
      </p>
      <p>{picked ?? '지역을 눌러보세요'}</p>
      {map && (
        <svg viewBox={`${map.x0 ?? 0} 0 ${map.width} ${map.height}`} role="img" aria-label="전국 시군 지도">
          {map.cells.map((c) => (
            <path key={c.code} d={c.d} onClick={() => setPicked(`${c.name} (${c.code})`)} />
          ))}
        </svg>
      )}
      <small>경계: 통계청 SGIS(공공누리 1유형), 가공 vuski/admdongkor, CC BY 4.0</small>
    </main>
  )
}
