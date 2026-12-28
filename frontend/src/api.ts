// 서버와 주고받는 데이터의 모양. 서버 응답이 바뀌면 여기도 바꾼다.
export type Health = { status: string; national_regions: number; cities: number }

export type Cell = {
  code: string
  name: string
  label: string
  x: number
  y: number
  area: number
  d: string
}
export type RegionMap = { code: string; name: string; width: number; height: number; x0?: number; cells: Cell[] }

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`${url} ${res.status}`)
  return (await res.json()) as T
}
