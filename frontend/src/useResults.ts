import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Results } from './api'

const REFRESH_MS = 30_000

/**
 * 결과를 불러오고, 보고 있는 동안 30초마다 새로 받는다.
 * 다른 화면에 갔다가 돌아오면 바로 한 번 받는다.
 */
export function useResults(slug: string, scope: string | undefined, saving: boolean) {
  const [results, setResults] = useState<Results>()
  const [error, setError] = useState<unknown>()
  const latest = useRef(0) // 늦게 도착한 예전 응답이 새 결과를 덮지 않게 한다

  const refresh = useCallback(async () => {
    if (!scope) return
    const id = ++latest.current
    try {
      const next = await api.results(slug, scope)
      if (id !== latest.current) return
      setResults(next)
      setError(undefined)
    } catch (e) {
      if (id === latest.current) setError(e)
    }
  }, [slug, scope])

  // 내 색칠이 저장되는 중이면 끝난 뒤에 다시 받는다
  useEffect(() => {
    if (!saving) void refresh()
  }, [refresh, saving])

  useEffect(() => {
    const whenVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const timer = setInterval(whenVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', whenVisible)
    return () => {
      latest.current++ // 화면을 떠난 뒤 도착한 응답은 버린다
      clearInterval(timer)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [refresh])

  return { results: results?.scope === scope ? results : undefined, error, refresh }
}
