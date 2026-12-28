import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Change } from './api'
import { SaveQueue, type SaveState } from './saveQueue'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** 응답을 직접 조절할 수 있는 가짜 서버 */
function setup(canRetry = true) {
  const sent: Change[][] = []
  const replies: { ok: () => void; fail: () => void }[] = []
  const states: SaveState[] = []
  const send = (changes: Change[]) => {
    sent.push(changes)
    return new Promise<void>((ok, fail) => replies.push({ ok, fail: () => fail(new Error('x')) }))
  }
  const queue = new SaveQueue(send, () => canRetry, (s) => states.push(s), 3000)
  const reply = async (kind: 'ok' | 'fail') => {
    replies.shift()![kind]()
    await vi.advanceTimersByTimeAsync(0)
  }
  return { queue, sent, states, reply }
}
const c = (region_code: string, level: Change['level']): Change => ({ region_code, level })

test('앞 요청이 끝나야 다음 요청을 보내고, 같은 칸은 마지막 값만 보낸다', async () => {
  const { queue, sent, states, reply } = setup()
  queue.add([c('11', 3)])
  queue.add([c('11', 2), c('30', 1)])
  queue.add([c('11', 0)])
  expect(sent).toEqual([[c('11', 3)]])
  await reply('ok')
  expect(sent[1]).toEqual([c('11', 0), c('30', 1)])
  await reply('ok')
  expect(states.at(-1)).toBe('saved')
})

test('실패하면 다시 보내되, 그 사이 새로 칠한 값을 덮어쓰지 않는다', async () => {
  const { queue, sent, states, reply } = setup()
  queue.add([c('11', 3), c('30', 3)])
  queue.add([c('11', 0)])
  await reply('fail')
  expect(states.at(-1)).toBe('retrying')
  await vi.advanceTimersByTimeAsync(3000)
  expect(new Map(sent[1]!.map((x) => [x.region_code, x.level]))).toEqual(new Map([['11', 0], ['30', 3]]))
})

test('입장이 풀린 경우처럼 다시 보내도 소용없으면 멈춘다', async () => {
  const { queue, sent, states, reply } = setup(false)
  queue.add([c('11', 3)])
  await reply('fail')
  queue.add([c('30', 3)])
  await vi.advanceTimersByTimeAsync(10000)
  expect(states.at(-1)).toBe('stopped')
  expect(sent).toHaveLength(1)
})

test('200칸이 넘으면 나눠 보낸다', async () => {
  const { queue, sent, reply } = setup()
  queue.add(Array.from({ length: 250 }, (_, i) => c(String(i), 1)))
  await reply('ok')
  expect(sent.map((x) => x.length)).toEqual([200, 50])
})
