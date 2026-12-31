/** 로고. 지역이 정해지면 빈칸이 채워진다. meetin__ -> meetin 대전 */
export const logoText = (place?: string | null) => (place ? `meetin ${place}` : 'meetin__')

export const Logo = ({ place }: { place?: string | null }) => (
  <h1 className="logo">
    meetin
    {place && ' '}
    <span key={place} className={place ? 'filled' : 'blank'}>
      {place ?? '__'}
    </span>
  </h1>
)
