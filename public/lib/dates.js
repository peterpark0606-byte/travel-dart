// 날짜 도우미 — 모두 "YYYY-MM-DD" 글자로 다룬다 (시간대 때문에 하루 밀리는 일 방지)

export function toISO(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parseISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function tripDates(startISO, nights) {
  return Array.from({ length: nights + 1 }, (_, i) => addDays(startISO, i));
}

// k년 전 같은 날짜. 2월 29일은 평년이면 2월 28일로
export function shiftYears(iso, k) {
  const [y, m, d] = iso.split("-").map(Number);
  const year = y - k;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = m === 2 && d === 29 && !leap ? 28 : d;
  return `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// 평년 계산에 쓸 과거 연도: 기록이 다 쌓인(오늘보다 7일 넘게 지난) 해만, 최근부터 n개
export function climateYearOffsets(startISO, endISO, todayISO, n = 5) {
  const safeEnd = addDays(todayISO, -7);
  const offsets = [];
  for (let k = 1; offsets.length < n && k <= n + 3; k++) {
    if (shiftYears(endISO, k) <= safeEnd) offsets.push(k);
  }
  return offsets;
}

export function weekdayKo(iso) {
  return "일월화수목금토"[parseISO(iso).getDay()];
}

export function shortDate(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}/${d}(${weekdayKo(iso)})`;
}
