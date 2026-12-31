import { useState } from 'react'
import { api, errorText, type Participant, type RegionMap, type RegionResult, type Results } from './api'
import { LEVEL_NAMES } from './Painter'
import { personLabels, regionName } from './region'

type Props = {
  slug: string
  title: string
  national: RegionMap
  map: RegionMap
  results: Results
  me: Participant | undefined
  selected: string | undefined
  onSelect: (code: string) => void
  onChanged: () => Promise<void>
  onEnterCity: (code: string) => void
  toast: (text: string, ms?: number) => void
}

const SHORT = { all: 6, one: 4 }
const LONG = 40

export function ResultPanel(props: Props) {
  const { slug, title, national, map, results, me, selected, onSelect, onChanged, onEnterCity, toast } = props
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copyText, setCopyText] = useState('')

  const { decision, participants, regions } = results
  const labels = personLabels(national, participants)
  const byId = new Map(participants.map((p) => [p.id, p]))
  const counted = results.counted.flatMap((id) => byId.get(id) ?? [])
  const nameOf = (code: string) => {
    if (map.code === 'KR') return regionName(national, code)
    return map.cells.find((c) => c.code === code)?.name ?? ''
  }

  const all = regions.filter((r) => r.no_count === 0)
  const oneOut = counted.length > 1 ? regions.filter((r) => r.no_count === 1) : []
  // 모두 가능한 곳도, 한 명만 불가한 곳도 없을 때 보여줄 차선책
  const nearest = all.length || oneOut.length ? [] : regions.filter((r) => r.no_count < counted.length)
  const shown = regions.find((r) => r.code === (selected ?? decision?.region_code))
  const decidedCity = national.cells.find((c) => map.code === 'KR' && c.code === decision?.region_code && c.city)

  async function change(work: () => Promise<unknown>) {
    setBusy(true)
    try {
      await work()
    } catch (e) {
      toast(errorText(e), 4000)
    } finally {
      await onChanged() // 그 사이 다른 사람이 바꿨을 수 있으니 실패해도 다시 받는다
      setBusy(false)
    }
  }

  async function copyResult() {
    const text = `[${title}] meetin ${results.place}`
    try {
      await navigator.clipboard.writeText(text)
      toast('복사됨')
    } catch {
      setCopyText(text)
    }
  }

  const row = (r: RegionResult, rank: string, note = '') => (
    <li key={r.code}>
      <button type="button" aria-pressed={r.code === shown?.code} onClick={() => onSelect(r.code)}>
        <small>{rank}</small>
        <span>
          <b>{nameOf(r.code)}</b> {note && <small>{note}</small>}
        </span>
        <span className="dots" aria-hidden>
          {r.levels.map((l, i) => (
            <i key={results.counted[i]} style={{ background: `var(--l${l})` }} />
          ))}
        </span>
      </button>
    </li>
  )
  const whoCannot = (r: RegionResult) => {
    const p = counted[r.levels.indexOf(0)]
    return p ? `${labels.get(p.id)} 불가` : ''
  }

  return (
    <>
      {decision && (
        <div className="decided">
          <strong>{nameOf(decision.region_code)} 결정</strong>
          <p>결정한 사람: {byId.get(decision.decided_by)?.name}</p>
          <div className="row">
            <button type="button" onClick={copyResult}>
              결과 복사
            </button>
            {me && (
              <button type="button" disabled={busy} onClick={() => change(() => api.undoDecision(slug, map.code))}>
                다시 정하기
              </button>
            )}
            {decidedCity && (
              <button type="button" onClick={() => onEnterCity(decidedCity.code)}>
                {nameOf(decidedCity.code)} 안에서 정하기
              </button>
            )}
          </div>
          {copyText && <input aria-label="결과" readOnly value={copyText} onFocus={(e) => e.target.select()} />}
        </div>
      )}

      {shown && (
        <div className="detail">
          {shown.code !== decision?.region_code && <h2>{nameOf(shown.code)}</h2>}
          <ul>
            {counted.map((p, i) => {
              const level = shown.levels[i] ?? 0
              return (
                <li key={p.id}>
                  <i style={{ background: `var(--l${level})` }} />
                  <span>{labels.get(p.id)}</span>
                  <small>{LEVEL_NAMES[level as 0 | 1 | 2 | 3]}</small>
                </li>
              )
            })}
          </ul>
          {!decision &&
            (me ? (
              <button
                type="button"
                className="go"
                disabled={busy}
                onClick={() => change(() => api.decide(slug, map.code, shown.code))}
              >
                이 지역으로 결정
              </button>
            ) : (
              <small>결정은 입장한 뒤 가능</small>
            ))}
        </div>
      )}

      {results.not_painted.length > 0 && (
        <p>
          <small>
            미입력: {results.not_painted.flatMap((id) => byId.get(id) ?? []).map((p) => labels.get(p.id)).join(', ')}
          </small>
        </p>
      )}

      {counted.length === 0 ? (
        <p>{map.name} 입력한 사람 없음</p>
      ) : (
        <>
          <h2>
            모두 가능 ({all.length})
          </h2>
          {all.length ? (
            <ol className="rank">{all.slice(0, more ? LONG : SHORT.all).map((r, i) => row(r, String(i + 1)))}</ol>
          ) : (
            <p>없음</p>
          )}
          {oneOut.length > 0 && (
            <>
              <h2>
                한 명만 불가
              </h2>
              <ol className="rank">{oneOut.slice(0, more ? LONG : SHORT.one).map((r) => row(r, '', whoCannot(r)))}</ol>
            </>
          )}
          {nearest.length > 0 && (
            <>
              <h2>가능한 사람이 많은 곳</h2>
              <ol className="rank">
                {nearest.slice(0, more ? LONG : SHORT.all).map((r) => row(r, '', `${r.no_count}명 불가`))}
              </ol>
            </>
          )}
          {(all.length > SHORT.all || oneOut.length > SHORT.one || nearest.length > SHORT.all) && (
            <button type="button" onClick={() => setMore(!more)}>
              {more ? '접기' : '더 보기'}
            </button>
          )}
        </>
      )}

      <h2>참여자 {participants.length}명</h2>
      <div className="people">
        {participants.map((p) =>
          me?.is_host ? (
            <button
              key={p.id}
              type="button"
              className={p.excluded ? 'out' : ''}
              aria-label={`${labels.get(p.id)} ${p.excluded ? '결과에 넣기' : '결과에서 빼기'}`}
              disabled={busy}
              onClick={() => change(() => api.exclude(slug, p.id, !p.excluded))}
            >
              {labels.get(p.id)}
            </button>
          ) : (
            <span key={p.id} className={p.excluded ? 'out' : ''}>
              {labels.get(p.id)}
            </span>
          ),
        )}
      </div>
      {me?.is_host && (
        <p className="note">이름 누르기: 결과에서 빼기/넣기 (방장만)</p>
      )}
    </>
  )
}
