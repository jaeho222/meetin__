import type { Level } from './api'
import { errorText } from './api'
import type { Paint } from './usePaint'

export const LEVEL_NAMES = ['안 됨', '갈 수는 있음', '괜찮음', '좋음'] as const
const BRUSHES: Level[] = [3, 2, 1, 0]

const SAVE_TEXT = { idle: '', saving: '저장 중', saved: '저장됨', retrying: '연결 끊김. 다시 저장하는 중' }

type Props = { paint: Paint; brush: Level; onBrush: (level: Level) => void }

export function Painter({ paint, brush, onBrush }: Props) {
  const { state, error } = paint.save
  const problem = paint.loadError ?? (state === 'stopped' ? error : undefined)
  return (
    <>
      <div className="brushes" role="group" aria-label="색 고르기">
        {BRUSHES.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={l === brush}
            onClick={() => onBrush(l)}
            style={{ background: `var(--l${l})`, color: `var(--on${l})` }}
          >
            {LEVEL_NAMES[l]}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" disabled={!paint.canUndo} onClick={paint.undo}>
          되돌리기
        </button>
        <button type="button" disabled={!paint.canErase} onClick={paint.eraseAll}>
          전부 지우기
        </button>
        {problem ? (
          <span className="error" role="alert">
            {errorText(problem)}
          </span>
        ) : (
          <small role="status">{state === 'stopped' ? '' : SAVE_TEXT[state]}</small>
        )}
      </div>
    </>
  )
}
