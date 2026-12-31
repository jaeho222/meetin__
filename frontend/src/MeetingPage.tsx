import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api, type Cell, errorText, type Level, type Meeting, type RegionMap } from './api'
import { citiesByProvince } from './region'
import { CopyLink } from './CopyLink'
import { JoinForm } from './JoinForm'
import { Logo, logoText } from './Logo'
import { MapView } from './MapView'
import { MapSource } from './Notice'
import { LEVEL_NAMES, Painter } from './Painter'
import { personLabels, regionName } from './region'
import { ResultPanel } from './ResultPanel'
import { resultColor } from './resultColor'
import { usePaint } from './usePaint'
import { useResults } from './useResults'

type Tab = 'mine' | 'results'

export function MeetingPage({ slug }: { slug: string }) {
  const [meeting, setMeeting] = useState<Meeting>()
  const [maps, setMaps] = useState<Record<string, RegionMap>>({})
  const [scope, setScope] = useState<string | undefined>('KR') // undefined면 도시를 고르는 중
  const [tab, setTab] = useState<Tab>('mine')
  const [selected, setSelected] = useState<string>()
  const [brush, setBrush] = useState<Level>(3)
  const [error, setError] = useState<unknown>()
  const [toast, showToast] = useToast()
  const panel = useRef<HTMLElement>(null)

  const load = useCallback(async () => {
    const next = await api.meeting(slug)
    setMeeting(next)
    return next
  }, [slug])

  useEffect(() => {
    load().catch(setError)
    // 다른 화면에 갔다 오면 참여자와 결정된 곳을 새로 받는다. 실패하면 보던 내용을 그대로 둔다
    const onVisible = () => {
      if (document.visibilityState === 'visible') load().catch(() => {})
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  const mapCode = scope ?? 'KR'
  const needMap = !maps[mapCode]
  useEffect(() => {
    if (!needMap) return
    api.map(mapCode).then(
      (m) => setMaps((all) => ({ ...all, [m.code]: m })),
      (e: unknown) => {
        if (mapCode === 'KR') return setError(e)
        // 도시 지도만 못 받았으면 전국으로 돌아간다. 화면을 닫지 않아야 아직 저장 못 한 색칠이 남는다
        setScope((now) => (now === mapCode ? 'KR' : now))
        showToast(errorText(e), 4000)
      },
    )
  }, [mapCode, needMap])

  useEffect(() => {
    if (meeting) document.title = `${meeting.title} - ${logoText(meeting.place)}`
  }, [meeting])

  const me = meeting?.participants.find((p) => p.id === meeting.me)
  const paint = usePaint(slug, scope, !!me)
  const saving = paint.save.state === 'saving' || paint.save.state === 'retrying'
  const { results, error: resultError, refresh } = useResults(slug, tab === 'results' ? scope : undefined, saving)

  // 결과를 새로 받으면 참여자 목록과 결정된 곳도 최신으로 맞춘다
  useEffect(() => {
    if (results) setMeeting((m) => m && { ...m, participants: results.participants, place: results.place })
  }, [results])

  if (error)
    return (
      <main>
        <Logo />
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

  function go(nextScope: string | undefined, nextTab = tab) {
    setScope(nextScope)
    setTab(nextTab)
    setSelected(undefined)
  }

  function select(code: string) {
    setSelected(code)
    panel.current?.scrollTo({ top: 0 }) // 누가 무엇을 골랐는지가 맨 위에 나온다
  }

  const resultOf = new Map(results?.regions.map((r) => [r.code, r]))
  function fillOf(c: Cell) {
    if (picking) return 'var(--bg)'
    if (tab === 'results') return resultColor(resultOf.get(c.code), results?.counted.length ?? 0)
    return paint.levels ? `var(--l${paint.levels[c.code] ?? 0})` : 'var(--bg)'
  }

  function tap(c: Cell) {
    if (picking) {
      if (c.city) go(c.code)
      else showToast('군 지역은 전국 지도에서만')
    } else if (tab === 'results') {
      if (resultOf.has(c.code)) select(c.code)
    } else if (!me) showToast('이름 먼저 입력')
  }

  return (
    <div className={picking ? 'app picking' : !me && tab === 'mine' ? 'app joining' : 'app'}>
      <header>
        <div>
          <Logo place={meeting.place} />
          <span>{meeting.title}</span>
        </div>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => go(scope, 'mine')}>
            내 지역
          </button>
          <button type="button" role="tab" aria-selected={tab === 'results'} onClick={() => go(scope, 'results')}>
            전체 결과
          </button>
        </div>
      </header>
      <MapView
        map={map}
        fillOf={fillOf}
        picking={picking}
        onTap={tap}
        note={picking && <MapSource />}
        highlight={tab === 'results' && !picking ? (selected ?? results?.decision?.region_code) : undefined}
        brush={
          tab === 'mine' && paint.levels && !picking && map.code === scope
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
        <div className="scope" role="group" aria-label="지도 범위">
          <button type="button" aria-pressed={scope === 'KR'} onClick={() => scope !== 'KR' && go('KR')}>
            전국
          </button>
          <button type="button" aria-pressed={scope !== 'KR'} onClick={() => scope === 'KR' && go(undefined)}>
            도시
          </button>
          {scope !== 'KR' && (
            <select aria-label="도시" value={scope ?? ''} onChange={(e) => go(e.target.value || undefined)}>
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
        {tab === 'mine' && !picking && (
          <p className="guide">모임 장소 정하는 중 - {me ? '지역 선택' : '이름 입력 후 지역 선택'}</p>
        )}
        <div className="toast" role="status" hidden={!toast}>
          {toast}
        </div>
      </MapView>
      <section ref={panel} className={tab === 'results' ? 'panel tall' : 'panel'} aria-label={tab === 'results' ? '결과' : '입력'} hidden={picking}>
        {tab === 'results' ? (
          results && map.code === scope ? (
            <ResultPanel
              key={scope}
              slug={slug}
              title={meeting.title}
              national={national}
              map={map}
              results={results}
              me={me}
              selected={selected}
              onSelect={select}
              onChanged={refresh}
              onEnterCity={(code) => go(code, me ? 'mine' : 'results')}
              toast={showToast}
            />
          ) : (
            <p role={resultError ? 'alert' : undefined}>{resultError ? errorText(resultError) : '불러오는 중'}</p>
          )
        ) : me ? (
          <>
            <Painter paint={paint} brush={brush} onBrush={setBrush} />
            <div className="me">
              <span>
                {personLabels(national, meeting.participants).get(me.id)}
                {me.is_host && ' (방장)'}
                <small>참여자 {meeting.participants.length}명</small>
              </span>
              <CopyLink />
            </div>
          </>
        ) : (
          <JoinForm slug={slug} map={national} participants={meeting.participants} onJoined={joined} />
        )}
        {(tab === 'results' || !me || picking) && <CopyLink />}
        <MapSource />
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
