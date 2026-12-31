/** 로고. 지역이 정해지면 빈칸이 채워진다. meetin__ -> meetin 대전 (이름에 밑줄) */
export const logoText = (place?: string | null) => (place ? `meetin ${place}` : 'meetin__')

export const Logo = ({ place }: { place?: string | null }) => (
  <h1>
    meetin{place ? <> <u>{place}</u></> : '__'}
  </h1>
)
