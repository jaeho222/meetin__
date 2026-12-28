import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api, type Cell, errorText, type Level, type Meeting, type RegionMap } from './api'
import { CityList, citiesByProvince } from './CityList'
import { CopyLink } from './CopyLink'
import { JoinForm } from './JoinForm'
import { MapView } from './MapView'
import { DeleteNotice } from './Notice'
import { LEVEL_NAMES, Painter } from './Painter'
import { personLabel, regionName } from './region'
import { usePaint } from './usePaint'

export function MeetingPage({ slug }: { slug: string }) {
  const [meeting, setMeeting] = useState<Meeting>()
  const [maps, setMaps] = useState<Record<string, RegionMap>>({})
  const [scope, setScope] = useState<string | undefined>('KR') // undefined면 도시를 고르는 중
  const [brush, setBrush] = useState<Level>(3)
  const [error, setError] = useState<unknown>()
  const [toast, showToast] = useToast()

  const load = useCallback(async () => {
    const next = await api.meeting(slug)
    setMeeting(next)
    return next
  }, [slug])

  useEffect(() => {
    load().catch(setError)
  }, [load])

  const mapCode = scope ?? 'KR'
  const needMap = !maps[mapCode]
  useEffect(() => {
    if (needMap) api.map(mapCode).then((m) => setMaps((all) => ({ ...all, [m.code]: m })), setError)
  }, [mapCode, needMap])

  useEffect(() => {
    if (meeting) document.title = `${meeting.title} - meetin__`
  }, [meeting])

  const me = meeting?.participants.find((p) => p.id === meeting.me)
  const paint = usePaint(slug, scope, !!me)

  if (error)
    return (
      <main>
        <h1>meetin__</h1>
        <p role="alert">{errorText(error)}</p>
        {error instanceof ApiError && error.code === 'meeting_not_found' ? (
          <a href="/">새 모임 만들기</a>
        ) : (
          <button type="button" onClick={() => location.reload()}>
            다시 시도
          </button>
        )}
      </main>
    )
  const national = maps.KR
  if (!meeting || !national) return <main>불러오는 중</main>
  const map = maps[mapCode] ?? national
  const picking = scope === undefined

  async function joined(isNew: boolean) {
    const next = await load()
    if (!isNew) return
    const origin = next.participants.find((p) => p.id === next.me)?.origin_code
    showToast(origin ? '출발지 기준 자동 색칠. 바꿀 곳만 수정' : '갈 수 있는 지역 색칠', 5000)
  }

  const fillOf = (c: Cell) =>
    picking ? (c.city ? 'var(--l2)' : 'var(--off)') : paint.levels ? `var(--l${paint.levels[c.code] ?? 0})` : 'var(--bg)'

  function tap(c: Cell) {
    if (!picking) {
      if (!me) showToast('이름 먼저 입력')
    } else if (c.city) setScope(c.code)
    else showToast('군 지역은 전국 지도에서만')
  }

  return (
    <div className="app">
      <header>
        <h1>meetin__</h1>
        <span>{meeting.title}</span>
      </header>
      <MapView
        map={map}
        fillOf={fillOf}
        labelOnly={picking ? (c) => !!c.city : undefined}
        onTap={tap}
        brush={
          paint.levels && !picking && map.code === scope
            ? {
                begin: paint.begin,
                end: paint.end,
                cancel: paint.cancel,
                paint: (c) => {
                  paint.paint(c.code, brush)
                  showToast(`${map.code === 'KR' ? regionName(map, c.code) : c.name}: ${LEVEL_NAMES[brush]}`)
                },
              }
            : undefined
        }
      >
        <div className="scope">
          <select
            aria-label="지도 범위"
            value={scope === 'KR' ? '전국' : '도시'}
            onChange={(e) => setScope(e.target.value === '전국' ? 'KR' : undefined)}
          >
            <option>전국</option>
            <option>도시</option>
          </select>
          {scope !== 'KR' && (
            <select aria-label="도시" value={scope ?? ''} onChange={(e) => setScope(e.target.value || undefined)}>
              <option value="">도시를 선택해주세요</option>
              {citiesByProvince(national).map(([province, cities]) => (
                <optgroup key={province} label={province}>
                  {cities.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}
        </div>
        <div className="toast" role="status" hidden={!toast}>
          {toast}
        </div>
      </MapView>
      <section className="panel" aria-label="입력">
        {picking ? (
          <CityList national={national} onPick={setScope} />
        ) : me ? (
          <>
            <Painter paint={paint} brush={brush} onBrush={setBrush} />
            <p className="me">
              {personLabel(national, me)}
              {me.is_host && ' (방장)'} <small>· 참여자 {meeting.participants.length}명</small>
            </p>
          </>
        ) : (
          <JoinForm slug={slug} map={national} participants={meeting.participants} onJoined={joined} />
        )}
        <CopyLink />
        <DeleteNotice after={meeting.delete_after} />
      </section>
    </div>
  )
}

/** 잠깐 보였다 사라지는 안내 */
function useToast() {
  const [text, setText] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = (next: string, ms = 1600) => {
    setText(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setText(''), ms)
  }
  return [text, show] as const
}
