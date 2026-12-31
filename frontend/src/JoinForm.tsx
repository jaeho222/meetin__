import { type FormEvent, useState } from 'react'
import { ApiError, api, errorText, type Participant, type RegionMap } from './api'
import { personLabels, regionName } from './region'

type Props = { slug: string; map: RegionMap; participants: Participant[]; onJoined: (isNew: boolean) => Promise<void> }

const onlyDigits = (s: string) => s.replace(/[^0-9]/g, '')

export function JoinForm({ slug, map, participants, onJoined }: Props) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [origin, setOrigin] = useState('')
  const [sameName, setSameName] = useState<number[]>([]) // 같은 이름인 사람들. 있으면 본인인지 묻는다
  const [chosen, setChosen] = useState<number>() // 비밀번호를 물어볼 기존 참여자
  const [chosenPassword, setChosenPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const provinces = [...new Set(map.cells.map((c) => c.province || '광역시'))]
  const labels = personLabels(map, participants)
  const chosenPerson = participants.find((p) => p.id === chosen)

  async function run(work: () => Promise<unknown>, isNew = false) {
    setBusy(true)
    setError('')
    try {
      await work()
      await onJoined(isNew)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'same_name') setSameName(e.candidates)
      else setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const join = (allow_same_name: boolean) =>
    run(() => api.join(slug, { name, password, origin_code: origin || null, allow_same_name }), true)

  function submitNew(e: FormEvent) {
    e.preventDefault()
    setChosen(undefined)
    void join(false)
  }

  function submitExisting(e: FormEvent) {
    e.preventDefault()
    if (chosen !== undefined) void run(() => api.rejoin(slug, chosen, chosenPassword))
  }

  function choose(id: number, typed = '') {
    setChosen(id)
    setChosenPassword(typed)
    setError('')
    // 같은 이름에서 본인을 고르면 방금 입력한 비밀번호로 바로 확인한다
    if (typed) void run(() => api.rejoin(slug, id, typed))
  }

  const shown = sameName.length ? participants.filter((p) => sameName.includes(p.id)) : participants

  return (
    <section aria-label="입장">
      <form className="join" onSubmit={submitNew}>
        <label>
          이름
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setSameName([])
              setChosen(undefined)
              setError('')
            }}
            maxLength={12}
            autoComplete="off"
            required
          />
        </label>
        <label>
          비밀번호 4자리
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(onlyDigits(e.target.value))}
            inputMode="numeric"
            pattern="[0-9]{4}"
            title="숫자 4자리"
            maxLength={4}
            autoComplete="off"
            required
          />
        </label>
        <label>
          출발지 (선택)
          <select value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">없음</option>
            {provinces.map((p) => (
              <optgroup key={p} label={p}>
                {map.cells
                  .filter((c) => (c.province || '광역시') === p)
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {regionName(map, c.code)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button className="go" disabled={busy}>
          입장
        </button>
      </form>

      {shown.length > 0 && (
        <>
          {sameName.length > 0 ? (
            <p className="error" role="alert">
              같은 이름 있음. 본인이면 선택, 아니면 다른 사람임
            </p>
          ) : (
            <h2>
              기존 참여자 <small>본인이면 이름 선택 후 비밀번호 입력</small>
            </h2>
          )}
          <div className="people">
            {shown.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === chosen}
                disabled={busy}
                onClick={() => choose(p.id, sameName.length ? password : '')}
              >
                {labels.get(p.id)}
              </button>
            ))}
            {sameName.length > 0 && (
              <button type="button" disabled={busy} onClick={() => void join(true)}>
                다른 사람임
              </button>
            )}
          </div>
        </>
      )}

      {chosenPerson && (
        <form className="join" onSubmit={submitExisting}>
          <label>
            {chosenPerson.name} 비밀번호
            <input
              key={chosenPerson.id}
              type="password"
              value={chosenPassword}
              onChange={(e) => setChosenPassword(onlyDigits(e.target.value))}
              inputMode="numeric"
              pattern="[0-9]{4}"
              title="숫자 4자리"
              maxLength={4}
              autoComplete="off"
              autoFocus
              required
            />
          </label>
          <button className="go" disabled={busy}>
            확인
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
