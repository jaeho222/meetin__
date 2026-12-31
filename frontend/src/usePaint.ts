import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ApiError, api, type Change, type Level, type Levels } from './api'
import { SaveQueue, type SaveState } from './saveQueue'

const MAX_UNDO = 60
const canRetry = (e: unknown) => e instanceof ApiError && (e.code === 'network' || e.code === 'server')

/** 내 색칠. 범위(전국, 도시)마다 색과 되돌리기 기록을 따로 가진다. */
export function usePaint(slug: string, scope: string | undefined, joined: boolean) {
  // 드래그 중에는 1초에 수십 번 바뀌어서, 값은 ref에 두고 바뀔 때마다 화면만 다시 그린다
  const store = useRef<Record<string, Levels>>({})
  const history = useRef<Record<string, Levels[]>>({})
  const stroke = useRef<Levels | null>(null) // 지금 긋는 선이 바꾼 칸들의 원래 값
  const edits = useRef(0) // 칠한 횟수
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [save, setSave] = useState<{ state: SaveState; error?: unknown }>({ state: 'idle' })
  const [loadError, setLoadError] = useState<unknown>()

  const queue = useMemo(
    () => new SaveQueue((c) => api.saveChoices(slug, c), canRetry, (state, error) => setSave({ state, error })),
    [slug],
  )

  useEffect(() => {
    if (!joined || !scope || store.current[scope]) return
    let cancelled = false
    setLoadError(undefined)
    api.myChoices(slug, scope).then(
      ({ levels }) => {
        if (cancelled) return
        store.current[scope] = levels
        redraw()
      },
      (e: unknown) => {
        if (!cancelled) setLoadError(e)
      },
    )
    return () => {
      cancelled = true
    }
  }, [slug, scope, joined])

  useEffect(() => {
    const flush = () => void queue.flush()
    addEventListener('online', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [queue])

  // 다른 기기나 탭에서 칠하고 돌아오면 새로 받는다. 그 사이 여기서 칠했으면 받은 것을 버린다
  useEffect(() => {
    if (!joined || !scope) return
    const reload = async () => {
      if (document.visibilityState !== 'visible' || !store.current[scope] || !queue.idle || stroke.current) return
      const before = edits.current
      const next = await api.myChoices(slug, scope).catch(() => undefined)
      if (!next || edits.current !== before) return
      store.current[scope] = next.levels
      redraw()
    }
    document.addEventListener('visibilitychange', reload)
    return () => document.removeEventListener('visibilitychange', reload)
  }, [slug, scope, joined, queue])

  const levels = scope && joined ? store.current[scope] : undefined
  const steps = (scope && history.current[scope]) || []

  /** 바꾼 값을 적용하고 저장한다. */
  function apply(next: Levels) {
    if (!levels) return
    edits.current++
    Object.assign(levels, next)
    queue.add(Object.entries(next).map(([region_code, level]): Change => ({ region_code, level })))
    redraw()
  }

  function remember(before: Levels) {
    if (scope) history.current[scope] = [...steps, before].slice(-MAX_UNDO)
  }

  return {
    levels,
    save,
    loadError,
    canUndo: steps.length > 0,
    canErase: !!levels && Object.values(levels).some((l) => l > 0),

    begin() {
      edits.current++
      stroke.current = {}
    },
    paint(code: string, level: Level) {
      if (!levels || !stroke.current || (levels[code] ?? 0) === level) return
      if (!(code in stroke.current)) stroke.current[code] = levels[code] ?? 0
      levels[code] = level
      redraw()
    },
    /** 손을 떼면 그때까지 바꾼 칸을 한 번에 저장한다. */
    end() {
      const before = stroke.current
      stroke.current = null
      if (!before || !levels) return
      const now = Object.fromEntries(Object.keys(before).map((code) => [code, levels[code] ?? 0])) as Levels
      for (const code of Object.keys(before)) if (before[code] === now[code]) delete before[code]
      if (!Object.keys(before).length) return
      remember(before)
      apply(now)
    },
    /** 두 손가락 확대로 바뀌면 긋던 선을 없던 일로 한다. */
    cancel() {
      if (stroke.current && levels) Object.assign(levels, stroke.current)
      stroke.current = null
      redraw()
    },
    undo() {
      const before = steps.at(-1)
      if (!scope || !before) return
      history.current[scope] = steps.slice(0, -1)
      apply(before)
    },
    eraseAll() {
      if (!levels) return
      const painted = Object.entries(levels).filter(([, l]) => l > 0)
      if (!painted.length) return
      remember(Object.fromEntries(painted))
      apply(Object.fromEntries(painted.map(([code]) => [code, 0 as Level])))
    },
  }
}
export type Paint = ReturnType<typeof usePaint>
