import { type FormEvent, useState } from 'react'
import { api, errorText } from './api'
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
    <div className="home">
      <header>
        <Logo />
      </header>
      <main>
        <p>각자 갈 수 있는 지역 색칠 → 겹치는 곳 확인</p>
        <form onSubmit={submit}>
          <label>
            모임 이름
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={24} required />
          </label>
          <button className="go" disabled={busy}>
            만들기
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
        <DeleteNotice />
        <MapSource />
      </main>
    </div>
  )
}
