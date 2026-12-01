// 숫자 규칙 단위 테스트 — 손으로 계산한 값과 비교 (criteria.md 2·3번)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  basicDayScore, basicScore, daylightHours, safetyNotes, surfLevelOk, goldenHour, longestRun, outfitFor, pickPlanB, pmGrade,
  rankEntries, surfDayEval, surfScore, tempScore, tripCost, wetsuitFor, nightsLabel, weatherEmoji, surfEmoji,
  angleDiff, windKind, windDayEval, bestStartDates,
  shortfallEffort, MIN_WAGE,
} from "../public/lib/rules.js";

test("기온 점수: 15~25°C는 100점, 벗어나면 1°C마다 6점", () => {
  assert.equal(tempScore(20), 100);
  assert.equal(tempScore(10), 70); // 5°C 모자람 → 100-30
  assert.equal(tempScore(30), 70);
  assert.equal(tempScore(-50), 0);
  assert.equal(tempScore(null), 50);
});

test("하루 점수 = 60% 맑음 + 40% 기온", () => {
  assert.equal(basicDayScore({ rainProb: 20, tMax: 20 }), 0.6 * 80 + 0.4 * 100); // 88
  assert.equal(basicDayScore({ rainProb: null, tMax: 20 }), 0.6 * 50 + 40); // 비 정보 없으면 50%
});

test("장소 점수: 스타일 보너스(하나당 10, 최대 20)와 미세먼지 감점", () => {
  const days = [{ rainProb: 20, tMax: 20 }, { rainProb: 40, tMax: 10 }]; // 88, 0.6*60+0.4*70=64 → 평균 76
  assert.equal(basicScore(days, ["맛집"], ["맛집"]), 86);
  assert.equal(basicScore(days, ["맛집", "관광", "휴양"], ["맛집", "관광", "휴양"]), 96); // 보너스 최대 20
  assert.equal(basicScore(days, [], [], pmGrade(50)), 61); // 나쁨 -15
  assert.equal(basicScore([], [], []), null);
});

test("미세먼지 한국 기준 경계값", () => {
  assert.equal(pmGrade(15).label, "좋음");
  assert.equal(pmGrade(16).label, "보통");
  assert.equal(pmGrade(35).label, "보통");
  assert.equal(pmGrade(36).label, "나쁨");
  assert.equal(pmGrade(76).label, "매우 나쁨");
  assert.equal(pmGrade(null), null);
});

test("연속 구간: 3시간 이상만, 시간이 끊기면 따로 센다", () => {
  const hours = [6, 7, 8, 9, 11, 12, 13, 14].map((hour) => ({ hour }));
  const ok = [true, true, true, false, true, true, true, true];
  assert.deepEqual(longestRun(hours, ok), { from: 11, to: 15, length: 4 });
  assert.equal(longestRun(hours, [true, true, false, false, false, false, false, false]), null);
  // 9시가 없어서 8→11이 끊김
  const gap = [6, 7, 8, 11, 12].map((hour) => ({ hour }));
  assert.deepEqual(longestRun(gap, [true, true, true, true, true]), { from: 6, to: 9, length: 3 });
});

test("서핑 하루 평가: 초보 0.4~1.2m, 06~18시만, 빈 값 무시", () => {
  const hours = [
    { hour: 5, height: 0.8, period: 6 }, // 새벽 5시 → 제외
    { hour: 6, height: 0.6, period: 6 },
    { hour: 7, height: 0.8, period: 7 },
    { hour: 8, height: 1.0, period: 8 },
    { hour: 9, height: 1.5, period: 7 }, // 초보에겐 큼
    { hour: 10, height: null, period: 7 }, // 빈 값
  ];
  const d = surfDayEval(hours, "초보");
  assert.equal(d.suitableHours, 3);
  assert.equal(d.fit, 3 / 4);
  assert.deepEqual(d.window, { from: 6, to: 9, length: 3 });
  assert.equal(d.avgHeight, 0.98); // (0.6+0.8+1.0+1.5)/4 = 0.975
  assert.equal(surfDayEval([], "초보").fit, null);
});

test("해 있는 시간만: 일출 07:22·일몰 17:26 → 8시 칸~16시 칸", () => {
  assert.deepEqual(daylightHours("2026-12-05T07:22", "2026-12-05T17:26"), { from: 8, to: 16 });
  assert.deepEqual(daylightHours("2026-06-21T05:10", "2026-06-21T19:50"), { from: 6, to: 18 }); // 06~18시 안으로
  assert.deepEqual(daylightHours(null, null), { from: 6, to: 18 });
  const hours = [6, 7, 8, 9, 10, 17].map((hour) => ({ hour, height: 0.8, period: 6 }));
  const d = surfDayEval(hours, "초보", { from: 8, to: 16 });
  assert.equal(d.suitableHours, 3); // 8, 9, 10만
  assert.deepEqual(d.window, { from: 8, to: 11, length: 3 });
});

test("평년 파도: 평균이 아니라 해마다 맞았는지의 비율로", () => {
  // 평균은 0.8m(초보 적정)지만 실제로는 5년 중 2년만 적정
  const hours = [8, 9, 10].map((hour) => ({ hour, height: 0.8, period: 6, samples: [0.2, 0.2, 0.6, 1.0, 2.0] }));
  const d = surfDayEval(hours, "초보", { from: 8, to: 16 });
  assert.ok(Math.abs(d.fit - 0.4) < 1e-9);
  assert.equal(d.suitableHours, 1.2);
  assert.equal(d.window, null); // 절반 넘는 해에 맞지 않으면 입수 추천 안 함
});

test("서핑 점수 = 맞는 비율 × 80 + 주기 보너스(5초 넘는 1초마다 4점, 최대 20)", () => {
  assert.equal(surfScore([{ fit: 0.5, avgPeriod: 7 }]), 48); // 40 + 8
  assert.equal(surfScore([{ fit: 1, avgPeriod: 12 }]), 100); // 80 + 20(최대)
  assert.equal(surfScore([{ fit: null }]), null);
});

test("옷차림·웻슈트 경계값", () => {
  assert.equal(outfitFor(28), "반팔 · 반바지");
  assert.equal(outfitFor(4.9), "패딩 · 목도리");
  assert.equal(wetsuitFor(14), "풀슈트 4/3mm");
  assert.equal(wetsuitFor(13.9), "풀슈트 5/4mm + 부츠");
  assert.equal(wetsuitFor(24), "래시가드 · 보드숏");
});

test("골든아워: 일몰 40분 전~일몰", () => {
  const g = goldenHour("2026-12-05T07:20", "2026-12-05T17:25");
  assert.equal(g.evening, "16:45~17:25");
  assert.equal(g.morning, "07:20~08:00");
  assert.equal(goldenHour(null, null), null);
});

const place = (over = {}) => ({
  id: "p", name: "P", lat: 37, lon: 127, domestic: true,
  transport_roundtrip_krw_est: 50000, lodging_per_night_krw_est: 80000, daily_cost_krw_est: 50000,
  surf_rental_per_day_krw_est: 60000, ...over,
});

test("경비: 교통 + 숙소×박 + 하루 경비×일 (+ 서핑 렌트×일), 실제 항공권이면 교체", () => {
  // 양양 죽도 1박 2일 서핑, 손 계산: 50,000 + 80,000 + 100,000 + 120,000 = 350,000
  assert.equal(tripCost(place(), 1, { surf: true }).total, 350000);
  assert.equal(tripCost(place(), 1).total, 230000);
  assert.equal(tripCost(place(), 0).total, 100000); // 당일: 숙소 0
  // 최저가: 숙소 30%·경비 60% (천 원 단위), 상류층: 250%·200%, 모르는 값은 중산층
  const n = tripCost(place(), 2), sv = tripCost(place(), 2, { tier: "save" }), fx = tripCost(place(), 2, { tier: "flex" });
  assert.ok(sv.total < n.total && n.total < fx.total);
  assert.equal(sv.total, 50000 + 24000 * 2 + 30000 * 3); // 손 계산 188,000
  assert.equal(fx.total, 50000 + 200000 * 2 + 100000 * 3); // 손 계산 750,000
  assert.equal(sv.transport, n.transport);
  assert.equal(tripCost(place(), 2, { tier: "??" }).total, n.total);
  const f = tripCost(place(), 1, { flight: { price: 210000, label: "실제 · 그 날짜 최저가" } });
  assert.equal(f.transport, 210000);
  assert.equal(f.transportReal, true);
  assert.equal(f.total, 210000 + 80000 + 100000);
});

test("순위: 예산 밖 제외, 점수순, 예산 밖에서 가장 아까운 곳", () => {
  const e = (id, score, total) => ({ place: place({ id }), score, cost: { total } });
  const entries = [e("a", 70, 400000), e("b", 90, 600000), e("c", 80, 300000), e("d", null, 100), e("x", 60, 520000)];
  const { ranked, over, noData } = rankEntries(entries, 500000);
  assert.deepEqual(ranked.map((r) => r.place.id), ["c", "a"]);
  assert.equal(over.place.id, "x"); // 2만 원 부족 < b의 10만 원
  assert.equal(over.short, 20000);
  assert.deepEqual(noData.map((r) => r.place.id), ["d"]);
});

test("플랜 B: 원래 장소가 10점 넘게 뒤지면 더 나은 곳 중 가장 가까운 곳", () => {
  const mk = (id, score, total, lat, lon) => ({ place: place({ id, lat, lon }), score, cost: { total } });
  const jeju = mk("jeju", 40, 300000, 33.5, 126.5);
  const busan = mk("busan", 80, 280000, 35.18, 129.08);
  const seoulish = mk("gangneung", 90, 250000, 37.75, 128.88);
  const entries = [jeju, busan, seoulish];
  const { ranked } = rankEntries(entries, 500000);
  const pb = pickPlanB("jeju", entries, ranked, 500000);
  assert.equal(pb.status, "switch");
  assert.equal(pb.alt.place.id, "busan"); // 제주에서 더 가까움
  assert.equal(pb.scoreGain, 40);
  assert.equal(pb.costDiff, -20000);
  assert.equal(pickPlanB("gangneung", entries, ranked, 500000).status, "best");
  assert.equal(pickPlanB(null, entries, ranked, 500000), null);
  // 국내 장소면 더 가까운 해외보다 국내 대안을 먼저
  const tokyo = { place: place({ id: "tokyo", lat: 35.7, lon: 139.7, domestic: false }), score: 95, cost: { total: 1 } };
  const ys = { place: place({ id: "yeosu", lat: 34.76, lon: 127.66 }), score: 60, cost: { total: 1 } };
  const jj = { place: place({ id: "jeju2", lat: 33.5, lon: 126.5 }), score: 40, cost: { total: 1 } };
  const mix = [tokyo, ys, jj];
  assert.equal(pickPlanB("jeju2", mix, rankEntries(mix, 10).ranked, 10).alt.place.id, "yeosu");
  // 점수 차가 10점 미만이면 그대로 가도 됨
  const close = [mk("a", 75, 1, 37, 127), mk("b", 80, 1, 36, 127)];
  assert.equal(pickPlanB("a", close, rankEntries(close, 10).ranked, 10).status, "keep");
});

test("날씨·파도 아이콘 경계값", () => {
  assert.equal(weatherEmoji({ rainProb: 19, tMax: 20 }), "☀️");
  assert.equal(weatherEmoji({ rainProb: 20, tMax: 20 }), "⛅");
  assert.equal(weatherEmoji({ rainProb: 50, tMax: 10 }), "🌧️");
  assert.equal(weatherEmoji({ rainProb: 80, tMax: 1 }), "🌨️");
  assert.equal(weatherEmoji({ rainProb: 0, tMax: 31 }), "☀️");
  assert.equal(weatherEmoji({ rainProb: null }), "❔");
  assert.equal(surfEmoji({ fit: 0.5, maxHeight: 1 }, "초보"), "🏄");
  assert.equal(surfEmoji({ fit: 0.1, maxHeight: 1.9 }, "초보"), "🌊");
  assert.equal(surfEmoji({ fit: 0.1, maxHeight: 0.3 }, "초보"), "😴");
  assert.equal(surfEmoji({ fit: null }, "초보"), "❔");
});

test("바람 판정: 동해안(바다가 동쪽 80°) — 서풍은 오프쇼어, 동풍 강풍은 온쇼어", () => {
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(windKind(25, 260, 80), "good"); // 서쪽에서 불어옴 = 육지→바다
  assert.equal(windKind(25, 80, 80), "bad"); // 바다→육지 강풍
  assert.equal(windKind(15, 80, 80), "ok"); // 온쇼어지만 약함
  assert.equal(windKind(5, 80, 80), "good"); // 아주 약하면 방향 상관없음
  assert.equal(windKind(25, 170, 80), "ok"); // 옆바람
  assert.equal(windKind(null, 80, 80), null);
  const day = windDayEval([
    { hour: 8, samples: [{ speed: 25, dir: 260 }] },
    { hour: 9, samples: [{ speed: 25, dir: 80 }, { speed: 5, dir: 80 }] }, // 평년: 해마다 다름 → 절반씩
    { hour: 20, samples: [{ speed: 30, dir: 80 }] }, // 밤 → 제외
  ], 80, { from: 8, to: 16 });
  assert.equal(day.good, 0.75); // (1 + 0.5) / 2
  assert.equal(day.bad, 0.25);
  assert.equal(day.emoji, "🟢");
});

test("서핑 점수에 바람 보정 (±10점)", () => {
  assert.equal(surfScore([{ fit: 0.5, avgPeriod: 7, wind: { good: 1, bad: 0 } }]), 58); // 48 + 10
  assert.equal(surfScore([{ fit: 0.5, avgPeriod: 7, wind: { good: 0, bad: 1 } }]), 38); // 48 − 10
  assert.equal(surfScore([{ fit: 0.5, avgPeriod: 7, wind: null }]), 48);
});

test("언제 갈까: 기간 전체에 점수가 있는 출발일만, 평균 높은 순", () => {
  const s = [70, 90, 80, null, 60, 95].map((score, i) => ({ date: `2026-12-0${i + 1}`, score }));
  const { all, best } = bestStartDates(s, 1);
  assert.deepEqual(all.map((x) => x.date), ["2026-12-01", "2026-12-02", "2026-12-05"]); // 12-03·04는 null 포함
  assert.deepEqual(best.map((x) => [x.date, x.score]), [["2026-12-02", 85], ["2026-12-05", 78], ["2026-12-01", 80]].sort((a, b) => b[1] - a[1]));
  assert.equal(bestStartDates(s, 9).best.length, 0); // 기간이 데이터보다 길면 없음
});

test("부족한 돈 → 알바 시간(30분 단위 올림)·커피 잔 수(올림)", () => {
  // 6만 원 ÷ 10,320원 = 5.81시간 → 6시간 / ÷ 4,500원 = 13.3잔 → 14잔
  assert.deepEqual(shortfallEffort(60000), { hours: 6, coffees: 14 });
  assert.deepEqual(shortfallEffort(5160), { hours: 0.5, coffees: 2 }); // 딱 30분
  assert.deepEqual(shortfallEffort(5161), { hours: 1, coffees: 2 });
  assert.equal(shortfallEffort(0), null);
  assert.equal(shortfallEffort(-1000), null);
  assert.equal(shortfallEffort(NaN), null);
  assert.equal(MIN_WAGE.krw, 10320);
});

test("기간 표시", () => {
  assert.equal(nightsLabel(0), "당일");
  assert.equal(nightsLabel(6), "6박 7일");
});

test("플랜 B: 갈 수 없는데 대안도 없으면 「그대로 OK」가 아니라 stuck", () => {
  const mk = (id, score, total, extra = {}) => ({ place: place({ id, lat: 37, lon: 127 }), score, cost: { total }, ...extra });
  const only = [mk("a", 80, 900000)];
  const pb = pickPlanB("a", only, rankEntries(only, 500000).ranked, 500000);
  assert.equal(pb.status, "stuck");
  assert.equal(pb.reason, "budget");
  const nod = [mk("a", null, 1)];
  assert.equal(pickPlanB("a", nod, rankEntries(nod, 10).ranked, 10).status, "stuck");
  // 실력에 안 맞는 스팟이면 점수가 높아도 대안을 찾는다
  const hard = mk("hard", 95, 1, { levelOk: false });
  const easy = mk("easy", 60, 1);
  const pb2 = pickPlanB("hard", [hard, easy], rankEntries([easy], 10).ranked, 10);
  assert.equal(pb2.status, "switch");
  assert.equal(pb2.reason, "level");
  assert.equal(pb2.alt.place.id, "easy");
});

test("서핑 실력·안전 메모", () => {
  assert.equal(surfLevelOk({ surf_level: ["중급", "상급"] }, "초보"), false);
  assert.equal(surfLevelOk({ surf_level: ["초보", "중급"] }, "초보"), true);
  assert.deepEqual(safetyNotes("김포 출발 항공 왕복 · 리프·바위 주의"), ["리프·바위 주의"]);
  assert.deepEqual(safetyNotes("서울 출발 고속버스 왕복"), []);
  assert.deepEqual(safetyNotes(undefined), []);
});

test("경비: 그 달 최저가 항공권은 실제지만 그 날짜 값은 아님", () => {
  const p = place({ transport_roundtrip_krw_est: 1, lodging_per_night_krw_est: 0, daily_cost_krw_est: 0 });
  const month = tripCost(p, 1, { flight: { price: 300000, label: "L", exact: false } });
  assert.equal(month.transportReal, true);
  assert.equal(month.transportExact, false);
  assert.equal(tripCost(p, 1, { flight: { price: 300000, label: "L", exact: true } }).transportExact, true);
});

test("규칙 기반 일정: 비 오는 날 실내, 첫날 체크인, 마지막 날 출발, 서핑 입수 시간", async () => {
  const { buildItinerary } = await import("../public/lib/rules.js");
  const texts = (d) => d.items.map((x) => x.text);
  const it = buildItinerary({
    name: "부산", dates: ["2026-12-05", "2026-12-06"], styles: ["맛집"],
    days: [{ rainProb: 10, appMax: 15, appMin: 8, sunset: "2026-12-05T17:20" }, { rainProb: 80 }],
  });
  assert.equal(it.summary, "부산 1박 2일 추천 코스");
  assert.equal(texts(it.days[0])[0], "도착 & 체크인");
  assert.ok(texts(it.days[0]).includes("현지 시장 먹방")); // 근처 장소 정보가 없으면 일반 문구
  assert.equal(it.days[0].items.find((x) => x.text === "현지 시장 먹방").search, "부산 시장");
  assert.equal(it.days[0].tip, "노을은 17:20 전후가 예뻐");
  assert.ok(texts(it.days[1]).some((x) => ["실내 전시·박물관", "카페 투어", "쇼핑몰·시장 구경", "찜질·스파"].includes(x)));
  assert.equal(texts(it.days[1]).at(-1), "기념품 사고 출발");
  assert.match(it.days[1].tip, /우산/);
  assert.match(it.caution, /1일/);
  assert.deepEqual(it.budget, []);
  const surf = buildItinerary({
    name: "양양 죽도", dates: ["2026-12-05"], days: [{ rainProb: 0 }], surfLevel: "초보",
    surfDays: [{ window: { from: 8, to: 11 } }],
  });
  assert.equal(surf.summary, "양양 죽도 당일치기 추천 코스");
  assert.equal(texts(surf.days[0])[0], "08~11시 서핑");
  assert.equal(surf.days[0].items[0].search, "양양 죽도 서핑");
  assert.equal(surf.days[0].items.length, 3);
  const flat = buildItinerary({ name: "x", dates: ["2026-12-05"], days: [{}], surfDays: [{ window: null }] });
  assert.equal(texts(flat.days[0])[0], "파도 쉬는 날 · 해변 산책");
  assert.equal(buildItinerary({ name: "x", dates: Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`), days: [] }).days.length, 7);
});

test("규칙 기반 일정: 근처 실제 장소를 넣고, 같은 곳은 두 번 안 씀", async () => {
  const { buildItinerary } = await import("../public/lib/rules.js");
  const pois = {
    market: [{ name: "자갈치시장", lat: 35.09, lon: 129.03 }],
    museum: [{ name: "부산박물관", lat: 35.13, lon: 129.09 }, { name: "부산시립미술관", lat: 35.16, lon: 129.13 }],
    beach: [{ name: "해운대해수욕장", lat: 35.15, lon: 129.16 }],
  };
  const it = buildItinerary({ name: "부산", dates: ["2026-12-05", "2026-12-06", "2026-12-07"], styles: ["맛집", "관광"], days: [{ rainProb: 0 }, { rainProb: 90 }, { rainProb: 90 }], pois });
  const all = it.days.flatMap((d) => d.items);
  const market = all.find((x) => x.text === "자갈치시장 먹방");
  assert.ok(market);
  assert.deepEqual(market.poi, pois.market[0]);
  // 비 오는 이틀에 박물관 두 곳이 하나씩 (같은 곳 반복 없음)
  const museums = all.filter((x) => x.poi && pois.museum.includes(x.poi)).map((x) => x.poi.name);
  assert.deepEqual([...new Set(museums)], museums);
  assert.ok(museums.length >= 1);
  const surf = buildItinerary({ name: "부산 송정", dates: ["2026-12-05"], days: [{}], surfDays: [{ window: { from: 9, to: 12 } }], pois });
  assert.equal(surf.days[0].items[0].text, "해운대해수욕장에서 09~12시 서핑");
  assert.deepEqual(surf.days[0].items[0].poi, pois.beach[0]);
});

test("다트: 추천 10곳 안에서 점수² 비율 확률, 전에 꽂힌 곳 제외, 고정 rand로 결과 확인", async () => {
  const { dartSlices, pickSlice } = await import("../public/lib/rules.js");
  const e = (id, score) => ({ place: { id, name: id.toUpperCase() }, score });
  const ranked = [e("a", 90), e("b", 60), e("c", 30)];
  const s = dartSlices(ranked);
  // 8100 : 3600 : 900 → 합 12600
  assert.ok(Math.abs(s[0].p - 8100 / 12600) < 1e-9);
  assert.ok(Math.abs(s.reduce((a, x) => a + x.p, 0) - 1) < 1e-9);
  assert.equal(pickSlice(s, 0).id, "a");
  assert.equal(pickSlice(s, 0.7).id, "b"); // 0.643 넘음
  assert.equal(pickSlice(s, 0.99).id, "c");
  assert.deepEqual(dartSlices(ranked, "a").map((x) => x.id), ["b", "c"]);
  const many = Array.from({ length: 14 }, (_, i) => e(`p${i}`, 50));
  assert.equal(dartSlices(many).length, 10);
  assert.equal(pickSlice([], 0.5), null);
  // 실제 확률이 고르게 나오는지 (1위만 나오지 않음)
  const hits = new Set(Array.from({ length: 300 }, () => pickSlice(s).id));
  assert.ok(hits.size >= 2);
});

test("서퍼 리포트: 너울 방향(벡터 평균)·정면 판정·깔끔도·물때", async () => {
  const { surfReport, compass } = await import("../public/lib/rules.js");
  const tide = [0.1, 0.4, 0.6, 0.4, 0.1, -0.2, -0.4, -0.2, 0.0];
  const hours = tide.map((t, i) => ({ hour: 6 + i, swellH: 1.2, swellP: 12, swellDir: i % 2 ? 350 : 10, windWaveH: 0.2, tide: t }));
  const r = surfReport(hours, 0);
  assert.ok(r.dir <= 2, `${r.dir}`); // 10°×5, 350°×4 → 0° 근처 (산술 평균이면 180°)
  assert.equal(r.from, "북");
  assert.equal(r.facing, "정면");
  assert.equal(r.power, "힘 좋음");
  assert.equal(r.clean, "깔끔");
  assert.deepEqual(r.tides, [{ hour: 8, kind: "만조" }, { hour: 12, kind: "간조" }]);
  assert.equal(r.tideRange, 1);
  assert.equal(surfReport(hours, 180).facing, "막힘");
  assert.equal(surfReport(hours.map((h) => ({ ...h, windWaveH: 2 })), 0).clean, "지저분");
  assert.equal(surfReport([{ hour: 6, swellH: null }], 0), null);
  assert.equal(compass(225), "남서");
});

test("파도 높이를 몸 기준으로, 주기로 파도 종류", async () => {
  const { waveBody, waveType } = await import("../public/lib/rules.js");
  assert.equal(waveBody(0.2), "발목");
  assert.equal(waveBody(0.5), "허리");
  assert.equal(waveBody(0.9), "가슴");
  assert.equal(waveBody(2.2), "머리 위");
  assert.equal(waveBody(null), null);
  assert.equal(waveType(5).name, "바람 파도");
  assert.equal(waveType(8).name, "보통 너울");
  assert.equal(waveType(11).name, "정돈된 너울");
  assert.equal(waveType(14).name, "그라운드 스웰");
});
