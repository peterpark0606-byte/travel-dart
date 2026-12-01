// 예보/평년 합치기 테스트 — 가짜 API 응답으로 (네트워크 없이)
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConditions } from "../public/lib/conditions.js";

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const P = [{ id: "a", lat: 1, lon: 2 }];

test("예보 범위 안은 🔮, 밖은 📊 평년(비 온 해 비율·기온 평균), 미세먼지는 5일까지만", async () => {
  const seen = [];
  const fetchFn = async (url) => {
    const u = new URL(url);
    seen.push(`${u.host}:${u.searchParams.get("start_date")}`);
    if (u.host.startsWith("api.")) {
      return ok({ daily: { time: ["2026-12-15", "2026-12-16"], precipitation_probability_max: [30, null], temperature_2m_max: [10, 11], temperature_2m_min: [1, 2], apparent_temperature_max: [8, 9], apparent_temperature_min: [-1, 0], sunrise: ["2026-12-15T07:30", "x"], sunset: ["2026-12-15T17:20", "x"] } });
    }
    if (u.host.startsWith("archive")) {
      const y = u.searchParams.get("start_date").slice(0, 4);
      const rain = Number(y) % 2 === 0 ? 5 : 0; // 짝수 해만 비
      const days = ["12-16", "12-17"].map((md) => `${y}-${md}`);
      return ok({ daily: { time: days, precipitation_sum: [rain, rain], temperature_2m_max: [Number(y) - 2015, 9], temperature_2m_min: [0, 0], apparent_temperature_max: [0, 0], apparent_temperature_min: [0, 0], sunrise: days.map((d) => `${d}T07:31`), sunset: days.map((d) => `${d}T17:21`) } });
    }
    if (u.host.startsWith("air")) return ok({ hourly: { time: ["2026-12-15T00:00", "2026-12-15T01:00"], pm2_5: [20, 40] } });
    throw new Error(url);
  };
  const { byId, errors } = await loadConditions({ places: P, dates: ["2026-12-15", "2026-12-16", "2026-12-17"], todayISO: "2026-12-13", surf: false, fetchFn });
  const days = byId.get("a").days;
  assert.deepEqual(errors, []);
  assert.equal(days[0].source, "forecast");
  assert.equal(days[0].rainProb, 30);
  // 12-16은 예보 값이 비어서(null) 평년으로 채움
  assert.equal(days[1].source, "climate");
  assert.equal(days[1].years, 5);
  // 2025,2024,2023,2022,2021 중 짝수 해 2개 → 40%
  assert.equal(days[1].rainProb, 40);
  // 기온: 연도-2015 → 10,9,8,7,6 평균 8
  assert.equal(days[1].tMax, 8);
  assert.equal(days[1].sunset, "2026-12-16T17:21");
  assert.equal(days[2].source, "climate");
  // 미세먼지: 12-15만(오늘+4일 안) 평균 30
  assert.equal(byId.get("a").air.pm25, 30);
  assert.ok(seen.some((s) => s.startsWith("archive-api.open-meteo.com:2025-12-16")));
});

test("API가 실패해도 멈추지 않고 오류 문구를 모은다", async () => {
  const fetchFn = async () => ({ ok: false, status: 429, json: async () => ({}) });
  const { byId, errors } = await loadConditions({ places: P, dates: ["2026-12-15"], todayISO: "2026-12-13", surf: true, fetchFn });
  assert.equal(byId.get("a").days[0].source, "none");
  assert.equal(byId.get("a").surfDays[0].source, "none");
  assert.ok(errors.some((e) => e.includes("429")));
});

test("바람: 예보는 샘플 1개, 예보가 없으면 평년(해마다 샘플)", async () => {
  const fetchFn = async (url) => {
    const u = new URL(url);
    const s = u.searchParams.get("start_date");
    if (u.searchParams.get("hourly") === "wind_speed_10m,wind_direction_10m") {
      const fc = u.host.startsWith("api.");
      const days = fc ? ["2026-12-15"] : [s];
      const time = days.flatMap((d) => ["05", "08", "09"].map((h) => `${d}T${h}:00`));
      return ok({ hourly: { time, wind_speed_10m: time.map(() => (fc ? 12 : 30)), wind_direction_10m: time.map(() => 260) } });
    }
    return ok({ daily: { time: [] }, hourly: { time: [], pm2_5: [], wave_height: [], wave_period: [], sea_surface_temperature: [] } });
  };
  const { byId } = await loadConditions({ places: P, dates: ["2026-12-15", "2026-12-30"], todayISO: "2026-12-13", surf: true, fetchFn });
  const [fc, cl] = byId.get("a").windDays;
  assert.deepEqual(fc.map((h) => h.hour), [8, 9]); // 5시 제외
  assert.deepEqual(fc[0].samples, [{ speed: 12, dir: 260 }]);
  assert.equal(cl[0].samples.length, 5); // 5년치
});

test("서핑: 06~18시만, 평년 파도는 해마다 같은 시각끼리 평균", async () => {
  const fetchFn = async (url) => {
    const u = new URL(url);
    if (u.host.startsWith("marine")) {
      const s = u.searchParams.get("start_date");
      const y = Number(s.slice(0, 4));
      const time = ["05", "06", "07", "08"].map((h) => `${s}T${h}:00`);
      const isForecast = y === 2026;
      return ok({ hourly: { time, wave_height: isForecast ? [null, null, null, null] : [9, 1, 1, 1 + (y % 2) * 0.2], wave_period: [5, 6, 6, 6], sea_surface_temperature: [15, 15, 15, 15] } });
    }
    return ok({ daily: { time: [] }, hourly: { time: [], pm2_5: [] } });
  };
  const { byId } = await loadConditions({ places: P, dates: ["2026-12-15"], todayISO: "2026-12-13", surf: true, fetchFn });
  const d = byId.get("a").surfDays[0];
  assert.equal(d.source, "climate"); // 예보가 전부 빈 값 → 평년
  assert.deepEqual(d.hours.map((x) => x.hour), [6, 7, 8]); // 5시 제외
  // 8시: 2025(홀)1.2, 2024 1.0, 2023 1.2, 2022 1.0, 2021 1.2 → 1.12
  assert.equal(d.hours[2].height, 1.12);
  assert.deepEqual(d.hours[2].samples, [1.2, 1, 1.2, 1, 1.2]); // 해마다 값도 남김
  assert.equal(d.seaTemp, 15);
});
