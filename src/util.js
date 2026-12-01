// 서버용 날짜 도우미 (UTC 기준으로 계산해 시간대 영향 없음)
export function tripDatesISO(startISO, nights) {
  const [y, m, d] = startISO.split("-").map(Number);
  return Array.from({ length: nights + 1 }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}
