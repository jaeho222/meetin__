import { type FormEvent, useEffect, useState } from 'react'
import { api, errorText, type RegionMap } from './api'
import { Logo } from './Logo'
import { DeleteNotice, MapSource } from './Notice'

export function Home() {
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    setError('')
    try {
      const { slug } = await api.createMeeting(title)
      location.assign(`/m/${slug}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <main className="home">
      <div>
        <Logo />
        <p className="lead">각자 갈 수 있는 지역을 색칠하고, 겹치는 곳에서 만나기</p>
        <form onSubmit={submit}>
          <label>
            모임 이름
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={24} placeholder="연말 모임" required />
          </label>
          <button className="go" disabled={busy}>
            모임 만들기
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
        <DeleteNotice />
      </div>
      <figure>
        <ExampleMap />
        <MapSource />
      </figure>
    </main>
  )
}

/** 색칠이 겹치면 어떻게 보이는지 보여주는 예시 그림. 못 받아도 첫 화면은 그대로 쓸 수 있다. */
function ExampleMap() {
  const [map, setMap] = useState<RegionMap>()
  useEffect(() => {
    api.map('KR').then(setMap, () => {})
  }, [])
  const middle = map?.cells.find((c) => c.name === '대전')
  if (!map || !middle) return <svg viewBox="0 0 1 1.3" aria-hidden />
  const x0 = Math.min(...map.cells.filter((c) => c.name !== '울릉군').map((c) => c.x)) - map.width * 0.08
  const level = (x: number, y: number) => {
    const far = Math.hypot(x - middle.x, y - middle.y) / map.width
    return far < 0.13 ? 3 : far < 0.24 ? 2 : far < 0.35 ? 1 : 0
  }
  return (
    <svg className="map" viewBox={`${x0} 0 ${(map.x0 ?? 0) + map.width - x0} ${map.height}`} aria-hidden>
      {map.cells.map((c) => {
        const l = level(c.x, c.y)
        return <path key={c.code} d={c.d} style={{ fill: l ? `var(--l${l})` : 'var(--off)' }} />
      })}
    </svg>
  )
}
