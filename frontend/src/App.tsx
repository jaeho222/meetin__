import { Home } from './Home'
import { MeetingPage } from './MeetingPage'

// 주소가 /m/모임주소 이면 모임 화면, 아니면 첫 화면
export function App() {
  const slug = /^\/m\/([\w-]+)\/?$/.exec(location.pathname)?.[1]
  return slug ? <MeetingPage slug={slug} /> : <Home />
}
