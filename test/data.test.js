// 날짜·CSV·서버 입력 검사·Gemini/항공권 응답 처리 단위 테스트
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addDays, climateYearOffsets, shiftYears, tripDates } from "../public/lib/dates.js";
import { parseDestinations } from "../public/lib/places.js";
import { buildPrompt, callGemini, parseItinerary, validateItineraryRequest } from "../src/gemini.js";
import { cheapestFlight, readCheapest, validateFlightRequest } from "../src/flights.js";
import { tripDatesISO } from "../src/util.js";

const csv = readFileSync(new URL("../public/data/destinations.csv", import.meta.url), "utf8");
const { places, skipped } = parseDestinations(csv);

test("날짜: 월말·연말 넘기기, 윤년 2/29", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(tripDates("2026-12-30", 2), ["2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.equal(shiftYears("2028-02-29", 1), "2027-02-28");
  assert.equal(shiftYears("2028-02-29", 4), "2024-02-29");
  assert.deepEqual(tripDatesISO("2026-12-31", 1), ["2026-12-31", "2027-01-01"]);
});

test("평년 연도: 기록이 다 쌓인 해만 최근 5개", () => {
  // 오늘 12/1, 여행 12/5 → 작년 12/5는 이미 지남 → 1~5년 전
  assert.deepEqual(climateYearOffsets("2026-12-05", "2026-12-06", "2026-12-01"), [1, 2, 3, 4, 5]);
  // 여행이 내년 2월이면 1년 전(2026-02)도 지났음
  assert.deepEqual(climateYearOffsets("2027-02-10", "2027-02-12", "2026-12-01"), [1, 2, 3, 4, 5]);
  // 1년 전 같은 날이 아직 안 왔으면(=오늘 기준 미래) 건너뛴다
  assert.deepEqual(climateYearOffsets("2027-12-20", "2027-12-21", "2026-12-01"), [2, 3, 4, 5, 6]);
});

test("장소 CSV 128행이 모두 검사를 통과", () => {
  assert.equal(skipped.length, 0);
  assert.equal(places.length, 128);
  assert.equal(places.filter((p) => p.type === "surf").length, 29);
  assert.equal(places.filter((p) => !p.domestic).every((p) => p.airport), true);
  const jukdo = places.find((p) => p.id === "yangyang_jukdo");
  assert.deepEqual(jukdo.surf_level, ["초보", "중급"]);
  assert.equal(jukdo.transport_roundtrip_krw_est, 50000);
  assert.equal(jukdo.beach_facing_deg_est, 80);
  assert.ok(places.filter((p) => p.type === "surf").every((p) => Number.isFinite(p.beach_facing_deg_est)));
});

test("CSV: 따옴표 칸, 빈 줄, 문제 있는 줄은 건너뛰고 이유를 남김", () => {
  const head = csv.split(/\r?\n/)[0];
  const bad = `${head}\nok,"부산, 해운대",city,KR,35,129,,맛집,,1,2,3,,\n\nbadrow,이상,ufo,KR,x,129,,,,1,2,3,,\nover,오사카,city,JP,34,135,,맛집,,1,2,3,,\n`;
  const r = parseDestinations(bad);
  assert.equal(r.places.length, 1);
  assert.equal(r.places[0].name, "부산, 해운대");
  assert.equal(r.skipped.length, 2);
  assert.match(r.skipped[0].problems.join(), /type/);
  assert.match(r.skipped[1].problems.join(), /공항/);
});

const goodReq = {
  placeId: "busan", startDate: "2026-12-05", nights: 1, mode: "basic", styles: ["맛집", "<script>"],
  cost: { transport: 120000, lodging: 90000, daily: 140000, rental: 0 },
  days: [{ date: "2026-12-05", source: "forecast", rainProb: 10, tMax: 15, tMin: 7 }, { date: "nope" }],
};

test("서버 입력 검사: 모르는 장소·이상한 값은 거절, 허용된 값만 남김", () => {
  const ok = validateItineraryRequest(goodReq, places);
  assert.equal(ok.place.name, "부산");
  assert.deepEqual(ok.styles, ["맛집"]); // 이상한 스타일 제거
  assert.equal(ok.days.length, 1); // 날짜 형식이 틀린 날 제거
  assert.ok(validateItineraryRequest({ ...goodReq, placeId: "mars" }, places).error);
  assert.ok(validateItineraryRequest({ ...goodReq, nights: 99 }, places).error);
  assert.ok(validateItineraryRequest({ ...goodReq, cost: { transport: -1 } }, places).error);
  assert.ok(validateItineraryRequest(null, places).error);
});

test("프롬프트에 경비 합계와 날짜별 조건이 들어감", () => {
  const p = buildPrompt(validateItineraryRequest(goodReq, places));
  assert.match(p, /합계 350000/);
  assert.match(p, /2026-12-05 \(예보\): 비 올 확률 10%/);
  assert.doesNotMatch(p, /<script>/);
});

test("Gemini 답 검사: 없는 날짜·깨진 JSON 처리", () => {
  const text = JSON.stringify({
    summary: "부산 맛집 투어",
    days: [{ date: "2026-12-05", items: ["시장", "", "해변"], tip: "따뜻하게" }, { date: "2030-01-01", items: ["x"] }],
    caution: "주말 혼잡",
    budget: [{ item: "교통", krw: 120000 }, { item: "숙소", krw: "많이" }],
  });
  const it = parseItinerary(text, ["2026-12-05", "2026-12-06"]);
  assert.equal(it.days.length, 1);
  assert.deepEqual(it.days[0].items, ["시장", "해변"]);
  assert.equal(it.budget.length, 1);
  assert.equal(parseItinerary("{깨짐", ["2026-12-05"]), null);
});

const fakeRes = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

test("Gemini: 503이면 다음 모델로, 둘 다 실패하면 오류", async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    return calls.length === 1 ? fakeRes(503, {}) : fakeRes(200, { candidates: [{ content: { parts: [{ text: "{}" }] } }] });
  };
  const r = await callGemini("p", "k", fetchFn);
  assert.equal(r.model, "gemini-3.5-flash-lite");
  assert.match(calls[0], /gemini-3\.8-flash/);
  const fail = await callGemini("p", "k", async () => fakeRes(429, {}));
  assert.match(fail.error, /한도/);
});

test("항공권: 그 날짜 없으면 그 달 최저가, 둘 다 없으면 null", async () => {
  assert.deepEqual(readCheapest({ success: true, data: [{ price: 211000.4, found_at: "2026-11-28T10:12:00Z" }] }, "L"),
    { price: 211000, label: "L · 11/28 조회", exact: true, foundAt: "2026-11-28T10:12:00Z" });
  assert.match(readCheapest({ success: true, data: [{ price: 1 }] }, "L").label, /조회 시점 모름/);
  assert.equal(readCheapest({ success: false }, "L"), null);
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return urls.length === 1 ? fakeRes(200, { success: true, data: [] }) : fakeRes(200, { success: true, data: [{ price: 300000 }] });
  };
  const f = await cheapestFlight("FUK", "2026-12-05", "2026-12-06", "t", fetchFn);
  assert.equal(f.price, 300000);
  assert.match(f.label, /12월 최저가\(날짜 다름\)/);
  assert.equal(f.exact, false);
  assert.match(urls[1], /departure_at=2026-12&/);
  assert.equal(await cheapestFlight("FUK", "2026-12-05", null, "t", async () => fakeRes(500, {})), null);
});

test("항공권 요청 검사: 목록에 있는 공항만", () => {
  const ok = validateFlightRequest(new URLSearchParams("dests=FUK,XXX,FUK&depart=2026-12-05&return=2026-12-06"), places);
  assert.deepEqual(ok.dests, ["FUK"]);
  assert.ok(validateFlightRequest(new URLSearchParams("dests=XXX&depart=2026-12-05"), places).error);
  assert.ok(validateFlightRequest(new URLSearchParams("dests=FUK&depart=12/05"), places).error);
});
