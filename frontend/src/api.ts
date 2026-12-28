// 서버와 주고받는 데이터의 모양. 서버 응답이 바뀌면 여기도 바꾼다.
export type Cell = {
  code: string
  name: string
  label: string
  x: number
  y: number
  area: number
  d: string
  province?: string // 전국 지도에만 있음. 광역시는 빈 값
  city?: boolean // 도시 지도가 있는지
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
export type Meeting = {
  title: string
  place: string | null // 결정된 곳. 예: 대전, 수원 영통구
  delete_after: string
  me: number | null
  participants: Participant[]
}
export type RegionResult = { code: string; no_count: number; min: number; avg: number; levels: number[] }
export type Results = {
  scope: string
  place: string | null
  participants: Participant[]
  counted: number[] // 계산에 들어간 사람. RegionResult.levels와 같은 순서
  not_painted: number[]
  regions: RegionResult[]
  decision: { region_code: string; decided_by: number; decided_at: string } | null
}
export type Level = 0 | 1 | 2 | 3
export type Levels = Record<string, Level>
export type Change = { region_code: string; level: Level }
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

const sendJson = <T>(method: string, url: string, data: unknown, init?: RequestInit) =>
  request<T>(url, { ...init, method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
const post = <T>(url: string, data: unknown) => sendJson<T>('POST', url, data)

const meetingUrl = (slug: string) => `/api/meetings/${encodeURIComponent(slug)}`

export const api = {
  map: (code: string) => request<RegionMap>(`/map/${code}.json`, { cache: 'default' }),
  createMeeting: (title: string) => post<{ slug: string }>('/api/meetings', { title }),
  meeting: (slug: string) => request<Meeting>(meetingUrl(slug)),
  join: (slug: string, input: JoinInput) => post<{ id: number }>(`${meetingUrl(slug)}/participants`, input),
  rejoin: (slug: string, participant_id: number, password: string) =>
    post<{ id: number }>(`${meetingUrl(slug)}/session`, { participant_id, password }),
  myChoices: (slug: string, scope: string) =>
    request<{ levels: Levels }>(`${meetingUrl(slug)}/my-choices?scope=${encodeURIComponent(scope)}`),
  saveChoices: (slug: string, changes: Change[]) =>
    // keepalive: 저장 중에 화면을 닫아도 요청은 끝까지 간다
    sendJson<null>('PATCH', `${meetingUrl(slug)}/my-choices`, { changes }, { keepalive: true }),
  results: (slug: string, scope: string) =>
    request<Results>(`${meetingUrl(slug)}/results?scope=${encodeURIComponent(scope)}`),
  decide: (slug: string, scope: string, region_code: string) =>
    post(`${meetingUrl(slug)}/decisions`, { scope, region_code }),
  undoDecision: (slug: string, scope: string) =>
    request<null>(`${meetingUrl(slug)}/decisions/${encodeURIComponent(scope)}`, { method: 'DELETE' }),
  exclude: (slug: string, id: number, excluded: boolean) =>
    sendJson<null>('PATCH', `${meetingUrl(slug)}/participants/${id}`, { excluded }),
}

const MESSAGES: Record<string, string> = {
  network: '서버에 연결할 수 없음. 잠시 뒤 다시 시도',
  invalid_input: '입력 형식이 틀림',
  wrong_password: '비밀번호 틀림',
  meeting_not_found: '없거나 삭제된 모임',
  participant_not_found: '없는 참여자',
  already_decided: '방금 다른 사람이 결정함. 바꾸려면 다시 정하기',
  no_choices: '아직 색칠한 사람 없음',
  last_participant: '최소 1명 필요',
  not_host: '방장만 가능',
  not_joined: '입장이 풀림. 새로고침 후 다시 입장',
}
export const errorText = (e: unknown) =>
  (e instanceof ApiError && MESSAGES[e.code]) || '문제가 생김. 잠시 뒤 다시 시도'
