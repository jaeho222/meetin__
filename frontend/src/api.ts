// 서버와 주고받는 데이터의 모양. 서버 응답이 바뀌면 여기도 바꾼다.
export type Cell = {
  code: string
  name: string
  label: string
  x: number
  y: number
  area: number
  d: string
  province?: string
}
export type RegionMap = { code: string; name: string; width: number; height: number; x0?: number; cells: Cell[] }

export type Participant = {
  id: number
  name: string
  icon: string
  origin_code: string | null
  is_host: boolean
  excluded: boolean
}
export type Meeting = { title: string; delete_after: string; me: number | null; participants: Participant[] }
export type JoinInput = { name: string; password: string; origin_code: string | null; allow_same_name: boolean }

/** 서버가 준 오류. code로 구분한다. 서버에 닿지 못하면 code는 'network'. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly candidates: number[] = [],
  ) {
    super(code)
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store', ...init })
  } catch {
    throw new ApiError('network')
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const e = (body ?? {}) as { code?: string; candidates?: number[] }
    throw new ApiError(e.code ?? 'server', e.candidates)
  }
  return body as T
}

const post = <T>(url: string, data: unknown) =>
  request<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })

const meetingUrl = (slug: string) => `/api/meetings/${encodeURIComponent(slug)}`

export const api = {
  map: (code: string) => request<RegionMap>(`/map/${code}.json`, { cache: 'default' }),
  createMeeting: (title: string) => post<{ slug: string }>('/api/meetings', { title }),
  meeting: (slug: string) => request<Meeting>(meetingUrl(slug)),
  join: (slug: string, input: JoinInput) => post<{ id: number }>(`${meetingUrl(slug)}/participants`, input),
  rejoin: (slug: string, participant_id: number, password: string) =>
    post<{ id: number }>(`${meetingUrl(slug)}/session`, { participant_id, password }),
}

const MESSAGES: Record<string, string> = {
  network: '서버에 연결할 수 없음. 잠시 뒤 다시 시도',
  invalid_input: '입력 형식이 틀림',
  wrong_password: '비밀번호 틀림',
  meeting_not_found: '없거나 삭제된 모임',
  participant_not_found: '없는 참여자',
}
export const errorText = (e: unknown) =>
  (e instanceof ApiError && MESSAGES[e.code]) || '문제가 생김. 잠시 뒤 다시 시도'
