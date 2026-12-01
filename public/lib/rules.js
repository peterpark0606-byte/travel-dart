// 여행 다트 — 숫자 규칙 모음 (순수 함수: 같은 입력이면 늘 같은 결과, 단위 테스트 대상)
// 기준 출처: PRD.md 6장·6-1장

export const SURF_RANGES = { 초보: [0.4, 1.2], 중급: [0.8, 1.8], 상급: [1.3, 3.0] };
export const SURF_HOURS = { from: 6, to: 18 }; // 06~18시(포함)
export const RAINY_DAY_MM = 1; // 평년 「비 온 날」 기준

const avg = (xs) => {
  const v = xs.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, d = 0) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
export { avg, round };

export function nightsLabel(n) {
  return n === 0 ? "당일" : `${n}박 ${n + 1}일`;
}

// ---------- 기본 모드: 날씨 ----------

// 최고 기온 15~25°C면 100점, 1°C 벗어날 때마다 6점씩 뺀다
export function tempScore(tMax) {
  if (!Number.isFinite(tMax)) return 50;
  if (tMax >= 15 && tMax <= 25) return 100;
  const gap = tMax < 15 ? 15 - tMax : tMax - 25;
  return clamp(100 - 6 * gap, 0, 100);
}

// 하루 점수 = 맑을수록(60%) + 기온이 쾌적할수록(40%)
export function basicDayScore(day) {
  const rain = Number.isFinite(day.rainProb) ? day.rainProb : 50;
  return 0.6 * (100 - rain) + 0.4 * tempScore(day.tMax);
}

// 날씨 한눈에: 비 확률·기온으로 아이콘 (예보·평년 모두 같은 기준)
export function weatherEmoji(day) {
  if (!day || !Number.isFinite(day.rainProb)) return "❔";
  if (day.rainProb >= 50) return Number.isFinite(day.tMax) && day.tMax <= 2 ? "🌨️" : "🌧️";
  if (day.rainProb >= 20) return "⛅";
  return "☀️";
}

// 파도 한눈에: 실력에 맞음 / 너무 큼 / 너무 잔잔
export function surfEmoji(dayEval, level) {
  if (!dayEval || dayEval.fit == null) return "❔";
  if (dayEval.fit >= 0.5) return "🏄";
  if (Number.isFinite(dayEval.maxHeight) && dayEval.maxHeight > SURF_RANGES[level][1]) return "🌊";
  return "😴";
}

// ---------- 미세먼지 (한국 기준, PM2.5 ㎍/㎥) ----------

export function pmGrade(pm25) {
  if (!Number.isFinite(pm25)) return null;
  if (pm25 <= 15) return { label: "좋음", emoji: "😊", penalty: 0 };
  if (pm25 <= 35) return { label: "보통", emoji: "🙂", penalty: 0 };
  if (pm25 <= 75) return { label: "나쁨", emoji: "😷", penalty: 15 };
  return { label: "매우 나쁨", emoji: "🚫", penalty: 30 };
}

// 기본 모드 장소 점수 (0~100)
export function basicScore(days, placeStyles = [], chosenStyles = [], pm = null) {
  const base = avg(days.map(basicDayScore));
  if (base == null) return null;
  const matches = chosenStyles.filter((s) => placeStyles.includes(s)).length;
  const bonus = Math.min(20, matches * 10);
  return round(clamp(base + bonus - (pm?.penalty ?? 0), 0, 100));
}

// ---------- 서핑 모드: 파도 ----------

// 연속으로 조건이 맞는 가장 긴 구간 (3시간 이상만 「추천 입수 시간」)
export function longestRun(hours, okFlags, minLength = 3) {
  let best = null;
  let start = null;
  for (let i = 0; i <= hours.length; i++) {
    const continues = i < hours.length && okFlags[i] && (start === null || hours[i].hour === hours[i - 1].hour + 1);
    if (continues) {
      if (start === null) start = i;
    } else {
      if (start !== null) {
        const len = i - start;
        if (!best || len > best.length) best = { from: hours[start].hour, to: hours[i - 1].hour + 1, length: len };
      }
      start = i < hours.length && okFlags[i] ? i : null;
    }
  }
  return best && best.length >= minLength ? best : null;
}

// 서핑할 수 있는 시간대: 해 뜬 뒤 첫 정시 ~ 해 지기 전 마지막 1시간, 그리고 06~18시 안
// 예: 일출 07:22, 일몰 17:26 → 8시 칸 ~ 16시 칸(16~17시)
export function daylightHours(sunriseISO, sunsetISO) {
  const toH = (iso) => (iso ? Number(iso.slice(11, 13)) + Number(iso.slice(14, 16)) / 60 : null);
  const sr = toH(sunriseISO);
  const ss = toH(sunsetISO);
  if (sr == null || ss == null || ss <= sr) return { ...SURF_HOURS };
  return { from: Math.max(SURF_HOURS.from, Math.ceil(sr)), to: Math.min(SURF_HOURS.to, Math.floor(ss) - 1) };
}

// 하루 평가: hours = [{hour, height, period}], daylight = {from, to} (그 시각에 시작하는 1시간 칸)
export function surfDayEval(hours, level, daylight = SURF_HOURS) {
  const [lo, hi] = SURF_RANGES[level];
  const day = hours
    .filter((h) => h.hour >= daylight.from && h.hour <= daylight.to && Number.isFinite(h.height))
    .sort((a, b) => a.hour - b.hour);
  if (day.length === 0) return { fit: null, suitableHours: 0, avgHeight: null, maxHeight: null, avgPeriod: null, window: null };
  const inRange = (x) => x >= lo && x <= hi;
  // 예보: 그 시각이 맞으면 1, 아니면 0 / 평년: 지난 해들 중 맞았던 해의 비율(0~1)
  const weight = day.map((h) => (Array.isArray(h.samples) && h.samples.length ? h.samples.filter(inRange).length / h.samples.length : inRange(h.height) ? 1 : 0));
  const ok = weight.map((w) => w >= 0.5); // 평년은 절반 넘는 해에 맞았던 시각만 「입수 추천」
  const sum = weight.reduce((a, b) => a + b, 0);
  return {
    fit: sum / day.length,
    suitableHours: round(sum, 1),
    avgHeight: round(avg(day.map((h) => h.height)), 2),
    maxHeight: round(Math.max(...day.map((h) => h.height)), 2),
    avgPeriod: round(avg(day.map((h) => h.period)), 1),
    window: longestRun(day, ok),
  };
}

// ---------- 서퍼 리포트 (예보 날만): 너울·풍파·방향·물때 ----------
const COMPASS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
export const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

// hours = [{hour, swellH, swellP, swellDir, windWaveH, tide}] (낮 시간), facingDeg = 해변이 바라보는 방향(추정)
export function surfReport(hours, facingDeg) {
  const sw = hours.filter((h) => Number.isFinite(h.swellH) && Number.isFinite(h.swellP) && Number.isFinite(h.swellDir));
  if (!sw.length) return null;
  const swellH = round(avg(sw.map((h) => h.swellH)), 1);
  const swellP = round(avg(sw.map((h) => h.swellP)), 0);
  // 방향은 평균 내면 359°와 1°가 180°가 되므로 벡터로 평균
  const rad = (d) => (d * Math.PI) / 180;
  const dir = Math.round(((Math.atan2(sw.reduce((a, h) => a + Math.sin(rad(h.swellDir)), 0), sw.reduce((a, h) => a + Math.cos(rad(h.swellDir)), 0)) * 180) / Math.PI + 360) % 360);
  const off = Number.isFinite(facingDeg) ? angleDiff(dir, facingDeg) : null;
  const ww = avg(hours.map((h) => h.windWaveH).filter(Number.isFinite));
  const share = ww == null ? null : swellH / (swellH + ww || 1);
  const tideRows = hours.filter((h) => Number.isFinite(h.tide)).sort((a, b) => a.hour - b.hour);
  const tides = [];
  for (let i = 1; i < tideRows.length - 1; i++) {
    const [a, b, c] = [tideRows[i - 1].tide, tideRows[i].tide, tideRows[i + 1].tide];
    if (b > a && b >= c) tides.push({ hour: tideRows[i].hour, kind: "만조" });
    else if (b < a && b <= c) tides.push({ hour: tideRows[i].hour, kind: "간조" });
  }
  const ts = tideRows.map((h) => h.tide);
  return {
    swellH, swellP, dir, from: compass(dir),
    // 너울이 해변 정면(±45°)으로 오면 잘 들어오고, 등 뒤(90° 넘게)면 섬·곶에 막혀 작아지기 쉽다
    facing: off == null ? null : off <= 45 ? "정면" : off <= 90 ? "비스듬" : "막힘",
    power: swellP >= 11 ? "힘 좋음" : swellP >= 8 ? "보통" : "약함",
    windWaveH: ww == null ? null : round(ww, 2),
    clean: share == null ? null : share >= 0.7 ? "깔끔" : share >= 0.4 ? "보통" : "지저분",
    tides,
    tideRange: ts.length ? round(Math.max(...ts) - Math.min(...ts), 1) : null,
  };
}

// 파도 높이를 몸 기준으로 (서퍼들이 실제로 쓰는 말: 무릎·허리·가슴…)
export function waveBody(m) {
  if (!Number.isFinite(m)) return null;
  if (m < 0.3) return "발목";
  if (m < 0.5) return "무릎";
  if (m < 0.8) return "허리";
  if (m < 1.1) return "가슴";
  if (m < 1.4) return "어깨";
  if (m < 1.8) return "머리";
  return "머리 위";
}

// 너울 주기(초) → 어떤 파도인지
export function waveType(period) {
  if (!Number.isFinite(period)) return null;
  if (period < 7) return { name: "바람 파도", desc: "근처 바람이 만든 짧은 파도라 힘이 약하고 모양이 들쭉날쭉해" };
  if (period < 10) return { name: "보통 너울", desc: "적당히 멀리서 온 파도라 무난하게 탈 만해" };
  if (period < 13) return { name: "정돈된 너울", desc: "멀리서 온 긴 너울이라 줄(라인)이 가지런하고 밀어 주는 힘이 좋아" };
  return { name: "그라운드 스웰", desc: "아주 멀리서 온 강한 너울이라 같은 높이여도 훨씬 세. 초보는 조심" };
}

// ---------- 서핑 바람 판정 ----------
// 바람 방향은 「불어오는」 방위. 해변이 바다 쪽 facing을 보고 있으면
// 육지에서 바다로 부는 오프쇼어 = facing+180에서 불어옴 → 파도 면이 깨끗함
export const WIND_LIGHT_KMH = 10; // 이보다 약하면 방향 상관없이 좋음
export const WIND_STRONG_KMH = 20; // 온쇼어가 이보다 세면 나쁨

export function angleDiff(a, b) {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

// 한 시각의 바람 → "good" | "ok" | "bad"
export function windKind(speed, fromDeg, facingDeg) {
  if (!Number.isFinite(speed) || !Number.isFinite(fromDeg) || !Number.isFinite(facingDeg)) return null;
  if (speed < WIND_LIGHT_KMH) return "good";
  const offshore = angleDiff(fromDeg, (facingDeg + 180) % 360);
  if (offshore <= 45) return "good"; // 오프쇼어
  if (offshore >= 135) return speed >= WIND_STRONG_KMH ? "bad" : "ok"; // 온쇼어
  return speed >= WIND_STRONG_KMH * 1.5 ? "bad" : "ok"; // 옆바람
}

// 하루 바람: windHours = [{hour, samples:[{speed, dir}]}] (예보는 샘플 1개, 평년은 해마다)
export function windDayEval(windHours, facingDeg, daylight = SURF_HOURS) {
  const rows = windHours
    .filter((h) => h.hour >= daylight.from && h.hour <= daylight.to)
    .map((h) => h.samples.map((s) => windKind(s.speed, s.dir, facingDeg)).filter(Boolean))
    .filter((k) => k.length);
  if (!rows.length) return null;
  const share = (kind) => avg(rows.map((k) => k.filter((x) => x === kind).length / k.length));
  const good = share("good");
  const bad = share("bad");
  const label = good >= 0.6 ? "오프쇼어·약한 바람" : bad >= 0.4 ? "온쇼어 강풍" : "바람 보통";
  const emoji = good >= 0.6 ? "🟢" : bad >= 0.4 ? "🔴" : "🟡";
  return { good: round(good, 2), bad: round(bad, 2), label, emoji };
}

// 서핑 장소 점수 = 맞는 시간 비율(80점) + 주기 보너스(5초 넘는 1초마다 4점, 최대 20점)
//                + 바람 보정(좋은 바람 비율 − 나쁜 바람 비율) × 10
export function surfScore(dayEvals) {
  const valid = dayEvals.filter((d) => d.fit != null);
  if (valid.length === 0) return null;
  const fit = avg(valid.map((d) => d.fit));
  const period = avg(valid.map((d) => d.avgPeriod));
  const bonus = Number.isFinite(period) ? clamp((period - 5) * 4, 0, 20) : 0;
  const winds = valid.map((d) => d.wind).filter(Boolean);
  const windAdj = winds.length ? (avg(winds.map((w) => w.good)) - avg(winds.map((w) => w.bad))) * 10 : 0;
  return round(clamp(fit * 80 + bonus + windAdj, 0, 100));
}

// ---------- 언제 갈까? 가장 좋은 출발일 ----------
// dayScores = [{date, score|null}] (날짜순), nights → 기간 전체 날짜에 점수가 있는 출발일만, 평균 점수순
export function bestStartDates(dayScores, nights, top = 3) {
  const len = nights + 1;
  const out = [];
  for (let i = 0; i + len <= dayScores.length; i++) {
    const span = dayScores.slice(i, i + len);
    if (span.some((d) => d.score == null)) continue;
    out.push({ date: span[0].date, score: round(avg(span.map((d) => d.score))), days: span });
  }
  const ranked = [...out].sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
  return { all: out, best: ranked.slice(0, top) };
}

// ---------- 옷차림·웻슈트 (일반 안내 기준) ----------

export function outfitFor(apparent) {
  if (!Number.isFinite(apparent)) return null;
  if (apparent >= 28) return "반팔 · 반바지";
  if (apparent >= 23) return "반팔 · 얇은 바지";
  if (apparent >= 20) return "얇은 긴팔";
  if (apparent >= 17) return "맨투맨 · 가디건";
  if (apparent >= 12) return "재킷 · 니트";
  if (apparent >= 9) return "트렌치코트 · 야상";
  if (apparent >= 5) return "코트 · 히트텍";
  return "패딩 · 목도리";
}

export function wetsuitFor(seaTemp) {
  if (!Number.isFinite(seaTemp)) return null;
  if (seaTemp >= 24) return "래시가드 · 보드숏";
  if (seaTemp >= 21) return "스프링 2mm";
  if (seaTemp >= 18) return "풀슈트 3/2mm";
  if (seaTemp >= 14) return "풀슈트 4/3mm";
  if (seaTemp >= 10) return "풀슈트 5/4mm + 부츠";
  return "6/5mm + 후드 · 장갑 · 부츠";
}

// 일몰 40분 전 ~ 일몰, 일출 ~ 일출 40분 뒤 ("2026-12-05T17:25" 형식)
export function goldenHour(sunriseISO, sunsetISO) {
  const hm = (iso, addMin) => {
    if (!iso) return null;
    const [h, m] = iso.slice(11, 16).split(":").map(Number);
    const t = (h * 60 + m + addMin + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };
  if (!sunriseISO || !sunsetISO) return null;
  return {
    sunrise: hm(sunriseISO, 0),
    sunset: hm(sunsetISO, 0),
    morning: `${hm(sunriseISO, 0)}~${hm(sunriseISO, 40)}`,
    evening: `${hm(sunsetISO, -40)}~${hm(sunsetISO, 0)}`,
  };
}

// ---------- 경비 ----------

// flight: {price, label} 이면 실제 항공권, 없으면 추정 교통비
// 여행 예산 스타일: CSV 숙소·경비는 「보통」(모텔·비즈니스 호텔, 식당 위주) 기준 추정값
// 최저가 = 찜질방·게스트하우스·캡슐호텔·호스텔 도미토리(약 30%) + 편의점·시장 위주(60%)
// 상류층 = 5성급·리조트(약 2.5배) + 레스토랑(2배)
export const TIERS = {
  save: { label: "최저가", lodging: 0.3, daily: 0.6 },
  normal: { label: "중산층", lodging: 1, daily: 1 },
  flex: { label: "상류층", lodging: 2.5, daily: 2 },
};
export function lodgingKind(tier, country) {
  if (tier === "save") return country === "KR" ? "찜질방·게하" : country === "JP" ? "캡슐호텔·게하" : "호스텔·게하";
  if (tier === "flex") return "5성급·리조트";
  return country === "KR" ? "모텔·비즈니스 호텔" : "비즈니스 호텔";
}
const won1000 = (x) => Math.round(x / 1000) * 1000;

export function tripCost(place, nights, { surf = false, flight = null, tier = "normal" } = {}) {
  const days = nights + 1;
  const t = TIERS[tier] ?? TIERS.normal;
  const transport = flight?.price ?? place.transport_roundtrip_krw_est;
  const lodging = won1000(place.lodging_per_night_krw_est * t.lodging) * nights;
  const daily = won1000(place.daily_cost_krw_est * t.daily) * days;
  const rental = surf ? (place.surf_rental_per_day_krw_est ?? 0) * days : 0;
  return {
    transport,
    transportReal: Boolean(flight?.price),
    transportExact: Boolean(flight?.price) && flight.exact !== false, // 그 날짜 값인지 (그 달 최저가면 false)
    transportNote: flight?.label ?? "추정",
    lodging,
    daily,
    rental,
    total: transport + lodging + daily + rental,
  };
}

// ---------- 순위·플랜 B ----------

// entries = [{place, score, cost:{total}, ...}]
// 예산 안 + 점수 있는 곳만 점수순, 예산 밖에서 가장 아까운 곳 하나
export function rankEntries(entries, budget) {
  const scored = entries.filter((e) => e.score != null);
  const ranked = scored
    .filter((e) => e.cost.total <= budget)
    .sort((a, b) => b.score - a.score || a.cost.total - b.cost.total);
  const over = scored
    .filter((e) => e.cost.total > budget)
    .sort((a, b) => b.score - a.score || a.cost.total - b.cost.total)
    .map((e) => ({ ...e, short: e.cost.total - budget }))
    .sort((a, b) => a.short - b.short)[0] ?? null;
  const noData = entries.filter((e) => e.score == null);
  return { ranked, over, noData };
}

// 서핑 스팟이 고른 실력에 맞는지 (CSV surf_level 목록에 들어 있어야 함)
export function surfLevelOk(place, level) {
  return Array.isArray(place.surf_level) && place.surf_level.includes(level);
}

// 장소 메모에서 안전 주의 문구만 ("김포 출발 항공 왕복 · 리프·바위 주의" → ["리프·바위 주의"])
export function safetyNotes(note) {
  return String(note ?? "").split(" · ").map((s) => s.trim()).filter((s) => s.includes("주의"));
}

export function haversineKm(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------- 부족한 돈 → 알바 시간 · 커피 잔 수 ----------
// 최저임금: 2026년 시간급 10,320원 (최저임금위원회 의결, 고용노동부 고시 · 2026-12-01 확인)
// 해가 바뀌면 새 고시 금액으로 고칠 것
export const MIN_WAGE = { year: 2026, krw: 10320 };
export const COFFEE_KRW = 4500; // 아메리카노 한 잔 어림값

// 알바는 30분 단위로 올림, 커피는 잔 단위로 올림
export function shortfallEffort(shortKrw, wage = MIN_WAGE.krw, coffee = COFFEE_KRW) {
  if (!Number.isFinite(shortKrw) || shortKrw <= 0) return null;
  return {
    hours: Math.ceil((shortKrw / wage) * 2) / 2,
    coffees: Math.ceil(shortKrw / coffee),
  };
}

export const PLAN_B_GAP = 10; // 원래 장소보다 이만큼 점수가 높아야 대안으로 본다

// 원래 가려던 곳이 1위가 아니고 점수가 많이 낮거나 예산 밖(또는 서핑 실력에 안 맞음)이면, 더 나은 곳 중 가장 가까운 곳
// status: best(그대로 1위) · keep(그대로 가도 됨) · switch(대안 있음) · stuck(갈 수 없는데 대안도 없음)
export function pickPlanB(chosenId, entries, ranked, budget) {
  if (!chosenId) return null;
  const chosen = entries.find((e) => e.place.id === chosenId);
  if (!chosen) return null;
  const overBudget = chosen.cost.total > budget;
  const noData = chosen.score == null;
  const levelMismatch = chosen.levelOk === false;
  const blocked = levelMismatch || overBudget || noData;
  const reason = levelMismatch ? "level" : overBudget ? "budget" : noData ? "nodata" : "conditions";
  if (!blocked && ranked[0]?.place.id === chosenId) return { status: "best", chosen };
  const better = ranked.filter(
    (e) => e.place.id !== chosenId && (blocked || e.score >= chosen.score + PLAN_B_GAP),
  );
  if (better.length === 0) return blocked ? { status: "stuck", chosen, reason } : { status: "keep", chosen };
  // 국내는 국내끼리, 해외는 해외끼리 먼저 (없으면 전체에서)
  const sameKind = better.filter((e) => e.place.domestic === chosen.place.domestic);
  const alt = (sameKind.length ? sameKind : better)
    .map((e) => ({ ...e, distanceKm: Math.round(haversineKm(chosen.place, e.place)) }))
    .sort((a, b) => a.distanceKm - b.distanceKm)[0];
  return {
    status: "switch",
    chosen,
    alt,
    reason,
    scoreGain: noData ? null : alt.score - chosen.score,
    costDiff: alt.cost.total - chosen.cost.total,
  };
}

// ---------- 규칙 기반 일정 (AI 대신, 키 없이 브라우저에서) ----------
// 활동 틀마다: k = 근처 실제 장소 종류(pois.json), t = 장소 이름으로 만든 문구, g = 장소가 없을 때 일반 문구, s = 지도 검색어
// shortcut: 정해진 틀 조합이라 동선·영업시간은 모름, 서버(Gemini) 배포가 생기면 AI 일정으로 교체
const PLAN_BY_STYLE = {
  맛집: [
    { k: "market", t: (n) => `${n} 먹방`, g: "현지 시장 먹방", s: "시장" },
    { g: "근처 맛집 점심", s: "맛집" },
    { g: "카페 디저트 타임", s: "카페" },
    { g: "야식 투어", s: "야식" },
  ],
  관광: [
    { k: "sight", t: (n) => `${n} 둘러보기`, g: "대표 명소 둘러보기", s: "관광명소" },
    { k: "museum", t: (n) => `${n} 구경`, g: "박물관·전시 구경", s: "박물관" },
    { k: "park", t: (n) => `${n} 산책`, g: "골목 산책" },
    { k: "shopping", t: (n) => `${n} 구경`, g: "전망 좋은 곳에서 사진", s: "전망대" },
  ],
  휴양: [
    { g: "늦잠 자고 브런치", s: "브런치" },
    { k: "beach", t: (n) => `${n} 산책`, g: "해변·공원 산책", s: "해변" },
    { g: "스파·찜질로 힐링", s: "스파" },
    { g: "숙소에서 뒹굴기" },
  ],
  액티비티: [
    { g: "체험 프로그램 하나", s: "체험" },
    { k: "park", t: (n) => `${n}에서 자전거·산책`, g: "자전거 타기", s: "자전거 대여" },
    { k: "sight", t: (n) => `${n} 가벼운 트레킹`, g: "가벼운 트레킹", s: "트레킹" },
    { g: "수상 레저", s: "수상레저" },
  ],
};
const RAINY_PLAN = [
  { k: "museum", t: (n) => `${n} (실내)`, g: "실내 전시·박물관", s: "박물관" },
  { g: "카페 투어", s: "카페" },
  { k: "shopping", t: (n) => `${n} 구경`, g: "쇼핑몰·시장 구경", s: "쇼핑몰" },
  { g: "찜질·스파", s: "찜질방" },
];
const RAINY_PROB = 50;

// input: {name, dates[], days[] (날씨), surfDays[] (서핑 평가, 없으면 null), styles[], surfLevel, pois {종류: [{name,lat,lon}]}}
// 일정 항목은 {text, poi?, search?} — poi가 있으면 지도 핀, search가 있으면 지도 검색 링크
export function buildItinerary({ name, dates, days, surfDays = null, styles = [], surfLevel = null, pois = {} }) {
  const used = new Set();
  const takePoi = (kind) => (pois?.[kind] ?? []).find((p) => !used.has(p.name));
  const fromTemplate = (tpl) => {
    const poi = tpl.k ? takePoi(tpl.k) : null;
    if (poi) {
      used.add(poi.name);
      return { text: tpl.t(poi.name), poi };
    }
    return { text: tpl.g, search: tpl.s ? `${name} ${tpl.s}` : null };
  };
  const base = styles.flatMap((st) => PLAN_BY_STYLE[st] ?? []);
  const pool = base.length ? base : Object.values(PLAN_BY_STYLE).flat(); // 스타일을 안 고르면 골고루
  const last = dates.length - 1;
  const out = dates.slice(0, 7).map((date, i) => {
    const w = days[i] ?? {};
    const rainy = Number.isFinite(w.rainProb) && w.rainProb >= RAINY_PROB;
    const picks = rainy ? RAINY_PLAN : pool;
    const items = [];
    if (i === 0 && last > 0) items.push({ text: "도착 & 체크인", search: `${name} 숙소` });
    if (surfDays) {
      const win = surfDays[i]?.window;
      const beach = (pois?.beach ?? [])[0];
      const where = beach ? `${beach.name}에서 ` : "";
      items.push(win
        ? { text: `${where}${String(win.from).padStart(2, "0")}~${String(win.to).padStart(2, "0")}시 서핑`, ...(beach ? { poi: beach } : { search: `${name} 서핑` }) }
        : { text: `파도 쉬는 날 · ${beach ? beach.name : "해변"} 산책`, ...(beach ? { poi: beach } : {}) });
      if (win && i === 0) items.push({ text: `보드 렌트·강습 예약 (${surfLevel ?? "초보"})`, search: `${name} 서핑샵` });
    }
    // 날짜마다 다른 활동이 나오게 돌려 가며 고름
    for (let k = 0; items.length < 3; k++) items.push(fromTemplate(picks[(i * 2 + k) % picks.length]));
    if (i === last && last > 0) items.push({ text: "기념품 사고 출발" });
    const tip = rainy
      ? `비 올 확률 ${w.rainProb}%라 우산 꼭 챙겨`
      : Number.isFinite(w.appMax) && w.appMax >= 28
        ? "더우니까 물 자주 마셔"
        : Number.isFinite(w.appMin) && w.appMin <= 3
          ? "많이 추우니까 따뜻하게 입어"
          : w.sunset ? `노을은 ${w.sunset.slice(11, 16)} 전후가 예뻐` : "";
    return { date, items, tip };
  });
  const rainyDays = out.filter((_, i) => Number.isFinite(days[i]?.rainProb) && days[i].rainProb >= RAINY_PROB).length;
  return {
    summary: `${name} ${dates.length === 1 ? "당일치기" : `${dates.length - 1}박 ${dates.length}일`} 추천 코스`,
    days: out,
    caution: rainyDays ? `비 오는 날이 ${rainyDays}일 있어서 그날은 실내 위주로 짰어.` : "",
    budget: [],
  };
}

// ---------- 다트 (보조): 추천 목록 중 확률로 하나 ----------
// 점수가 높을수록 칸이 크다(확률 ∝ 점수²). 바로 전에 꽂힌 곳은 빼서 다시 던지면 늘 새 곳
export const DART_POOL = 10;
export function dartSlices(ranked, excludeId = null) {
  const pool = ranked.slice(0, DART_POOL).filter((e) => e.place.id !== excludeId);
  const w = pool.map((e) => Math.max(1, e.score) ** 2);
  const total = w.reduce((a, b) => a + b, 0);
  return pool.map((e, i) => ({ id: e.place.id, name: e.place.name, p: total ? w[i] / total : 0 }));
}

// rand: 0 이상 1 미만 (테스트에서는 고정값)
export function pickSlice(slices, rand = Math.random()) {
  let acc = 0;
  for (const s of slices) {
    acc += s.p;
    if (rand < acc) return s;
  }
  return slices.at(-1) ?? null;
}

// ---------- 여행 준비 체크 (나라 정보) ----------
const ICN = { lat: 37.46, lon: 126.44 };
// 인천에서 직항으로 대략 몇 시간 — 거리 ÷ 750km/h + 이착륙 30분 (추정)
export function flightHours(place) {
  return Math.round((haversineKm(ICN, place) / 750 + 0.5) * 2) / 2;
}

// 그 날짜에 한국보다 몇 시간 빠른지(+) 느린지(−). 서머타임 반영 (Intl)
export function tzDiffHours(tz, dateISO) {
  const off = (zone) => {
    const s = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" })
      .formatToParts(new Date(`${dateISO}T12:00:00Z`)).find((p) => p.type === "timeZoneName").value; // "GMT+09:00" / "GMT"
    const m = s.match(/([+-])(\d{2}):(\d{2})/);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60) : 0;
  };
  return off(tz) - off("Asia/Seoul");
}

// 1원당 환율(rate)로 원화 → 현지 돈. 큰 수는 읽기 쉽게 반올림
export function convertKrw(krw, rate) {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const v = krw * rate;
  const digits = Math.max(0, Math.floor(Math.log10(v)) - 1); // 앞 두 자리만 남김
  return Math.round(v / 10 ** digits) * 10 ** digits;
}

// 고른 지역(kr, jp …)에 맞는 곳인지. 지역을 하나도 안 고르면 전부
export function inRegions(place, countries, regions) {
  return !regions.length || regions.includes(countries[place.country]?.region);
}
