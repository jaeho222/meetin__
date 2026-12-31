import type { Change, Level } from './api'

export type SaveState = 'idle' | 'saving' | 'saved' | 'retrying' | 'stopped'

const MAX_CHANGES = 200 // 서버가 한 번에 받는 최대 칸 수

/**
 * 색칠을 하나씩 차례로 저장한다.
 * - 앞 요청이 끝난 뒤 다음 요청을 보내서 순서가 바뀌지 않는다.
 * - 기다리는 동안 같은 칸을 또 칠하면 마지막 값만 보낸다.
 * - 연결이 끊기면 모아두었다가 다시 보낸다.
 */
export class SaveQueue {
  private pending = new Map<string, Level>()
  private sending = false
  private stopped = false
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly send: (changes: Change[]) => Promise<unknown>,
    private readonly canRetry: (error: unknown) => boolean,
    private readonly onState: (state: SaveState, error?: unknown) => void,
    private readonly retryMs = 3000,
  ) {}

  /** 보내는 중이거나 기다리는 색칠이 없는지 */
  get idle() {
    return !this.sending && !this.pending.size
  }

  add(changes: Change[]) {
    for (const c of changes) this.pending.set(c.region_code, c.level)
    void this.flush()
  }

  async flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.sending || this.stopped || !this.pending.size) return
    this.sending = true
    this.onState('saving')
    while (this.pending.size) {
      const batch = [...this.pending].slice(0, MAX_CHANGES)
      for (const [code] of batch) this.pending.delete(code)
      try {
        await this.send(batch.map(([region_code, level]) => ({ region_code, level })))
      } catch (error) {
        // 보내는 사이에 다시 칠한 칸은 새 값을 남긴다
        for (const [code, level] of batch) if (!this.pending.has(code)) this.pending.set(code, level)
        this.sending = false
        if (this.canRetry(error)) {
          this.onState('retrying')
          this.timer = setTimeout(() => void this.flush(), this.retryMs)
        } else {
          this.stopped = true
          this.onState('stopped', error)
        }
        return
      }
    }
    this.sending = false
    this.onState('saved')
  }
}
