import { useCallback, useEffect, useState } from 'react'
import { ApiError, api, errorText, type Meeting, type RegionMap } from './api'
import { CopyLink } from './CopyLink'
import { JoinForm } from './JoinForm'
import { KoreaMap } from './KoreaMap'
import { DeleteNotice, MapSource } from './Notice'
import { personLabel } from './region'

export function MeetingPage({ slug }: { slug: string }) {
  const [meeting, setMeeting] = useState<Meeting>()
  const [map, setMap] = useState<RegionMap>()
  const [error, setError] = useState<unknown>()

  const load = useCallback(async () => setMeeting(await api.meeting(slug)), [slug])

  useEffect(() => {
    load().catch(setError)
    api.map('KR').then(setMap, setError)
  }, [load])

  useEffect(() => {
    if (meeting) document.title = `${meeting.title} - meetin__`
  }, [meeting])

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
  if (!meeting || !map) return <main>불러오는 중</main>

  const me = meeting.participants.find((p) => p.id === meeting.me)

  return (
    <main>
      <h1>meetin__</h1>
      <p className="title">{meeting.title}</p>
      {me ? (
        <section aria-label="참여자">
          <p>
            입장함: <b>{personLabel(map, me)}</b>
            {me.is_host && ' (방장)'}
          </p>
          <h2>참여자 {meeting.participants.length}명</h2>
          <ul>
            {meeting.participants.map((p) => (
              <li key={p.id}>{personLabel(map, p)}</li>
            ))}
          </ul>
          <p>
            <small>색칠 기능은 만드는 중</small>
          </p>
        </section>
      ) : (
        <JoinForm slug={slug} map={map} participants={meeting.participants} onJoined={load} />
      )}
      <CopyLink />
      <KoreaMap map={map} />
      <MapSource />
      <DeleteNotice after={meeting.delete_after} />
    </main>
  )
}
