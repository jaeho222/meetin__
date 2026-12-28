export const MapSource = () => (
  <small>경계: 통계청 SGIS(공공누리 1유형), 가공 vuski/admdongkor, CC BY 4.0</small>
)

export const DeleteNotice = ({ after }: { after?: string }) => (
  <p>
    <small>
      마지막 활동 90일 뒤 모임 자동 삭제{after && ` (지금 기준 ${after})`}. 이름·출발지·지역은 지우고 통계용 숫자만 남김
    </small>
  </p>
)
