import { useState } from 'react'

export function CopyLink() {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const link = location.origin + location.pathname

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setState('copied')
    } catch {
      setState('failed') // 복사가 막힌 브라우저에서는 주소를 보여줘서 직접 복사하게 한다
    }
  }

  return (
    <div>
      <button type="button" onClick={copy}>
        모임 링크 복사
      </button>{' '}
      <span role="status">{state === 'copied' && '복사됨'}</span>
      {state === 'failed' && (
        <input aria-label="모임 링크" readOnly value={link} onFocus={(e) => e.target.select()} />
      )}
    </div>
  )
}
