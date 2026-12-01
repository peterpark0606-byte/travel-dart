// 실제 날씨·파도·미세먼지 가져오기 (Open-Meteo, 키 없음)
// 날짜마다: 예보가 있으면 🔮 forecast, 없으면 📊 climate(최근 5년 같은 날짜 실제 기록 평균)

import { addDays, climateYearOffsets, shiftYears } from "./dates.js";
import { avg, round, RAINY_DAY_MM, SURF_HOURS } from "./rules.js";

export const API = {
  forecast: "https://api.open-meteo.com/v1/forecast",
  archive: "https://archive-api.open-meteo.com/v1/archive",
  marine: "https://marine-api.open-meteo.com/v1/marine",
  air: "https://air-quality-api.open-meteo.com/v1/air-quality",
};
export const WEATHER_FORECAST_DAYS = 16; // 실측 2026-12-01
export const AIR_FORECAST_DAYS = 5;

const DAILY_WEATHER = "temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset";
const MARINE_HOURLY = "wave_height,wave_period,sea_surface_temperature";
// 예보 날만: 너울·풍파 나눠 보기, 너울 방향, 물때(해수면 높이, 조석 포함)
const MARINE_DETAIL = `${MARINE_HOURLY},swell_wave_height,swell_wave_period,swell_wave_direction,wind_wave_height,sea_level_height_msl`;

function buildUrl(base, places, params) {
  const q = new URLSearchParams({
    latitude: places.map((p) => p.lat).join(","),
    longitude: places.map((p) => p.lon).join(","),
    timezone: "auto",
    ...params,
  });
  return `${base}?${q}`;
}

// 여러 장소를 한 번에 물으면 배열, 한 곳이면 객체로 온다 → 늘 배열로
async function getJson(url, fetchFn, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    if (!res.ok) throw Object.assign(new Error(res.status === 429 ? "요청이 많아서 잠깐 막혔어(429)" : `응답 오류 ${res.status}`), { plain: true });
    const data = await res.json();
    return Array.isArray(data) ? data : [data];
  } catch (e) {
    // 브라우저의 영어 기술 문구(Failed to fetch, Unexpected token…)는 화면에 내보내지 않는다
    throw new Error(e.name === "AbortError" ? "응답이 너무 늦어" : e.plain ? e.message : "연결 실패");
  } finally {
    clearTimeout(timer);
  }
}

// {time:[...], key:[...]} → Map(time → index)
const indexBy = (block) => new Map((block?.time ?? []).map((t, i) => [t, i]));

// ---------- 날씨 ----------

async function loadWeather(places, dates, todayISO, fetchFn, errors) {
  const fcLast = addDays(todayISO, WEATHER_FORECAST_DAYS - 1);
  const fcDates = dates.filter((d) => d >= todayISO && d <= fcLast);
  const out = places.map(() => new Map()); // 장소별 date → day

  if (fcDates.length) {
    try {
      const res = await getJson(
        buildUrl(API.forecast, places, {
          daily: `${DAILY_WEATHER},precipitation_probability_max`,
          start_date: fcDates[0],
          end_date: fcDates.at(-1),
        }),
        fetchFn,
      );
      res.forEach((r, pi) => {
        const idx = indexBy(r.daily);
        for (const date of fcDates) {
          const i = idx.get(date);
          if (i == null || r.daily.precipitation_probability_max[i] == null) continue;
          out[pi].set(date, {
            date,
            source: "forecast",
            rainProb: r.daily.precipitation_probability_max[i],
            tMax: r.daily.temperature_2m_max[i],
            tMin: r.daily.temperature_2m_min[i],
            appMax: r.daily.apparent_temperature_max[i],
            appMin: r.daily.apparent_temperature_min[i],
            sunrise: r.daily.sunrise[i],
            sunset: r.daily.sunset[i],
          });
        }
      });
    } catch (e) {
      errors.push(`날씨 예보: ${e.message}`);
    }
  }

  // 예보로 못 채운 날 → 평년
  const need = dates.filter((d) => out.some((m) => !m.has(d)));
  if (need.length) {
    const offsets = climateYearOffsets(need[0], need.at(-1), todayISO);
    const years = await Promise.allSettled(
      offsets.map((k) =>
        getJson(
          buildUrl(API.archive, places, {
            daily: `${DAILY_WEATHER},precipitation_sum`,
            start_date: shiftYears(need[0], k),
            end_date: shiftYears(need.at(-1), k),
          }),
          fetchFn,
        ).then((res) => ({ k, res })),
      ),
    );
    const ok = years.filter((y) => y.status === "fulfilled").map((y) => y.value);
    if (ok.length < years.length) errors.push(`평년 날씨: ${years.length - ok.length}개 해를 못 가져왔어`);
    places.forEach((_, pi) => {
      for (const date of need) {
        if (out[pi].has(date)) continue;
        const samples = ok
          .map(({ k, res }) => {
            const d = res[pi]?.daily;
            const i = indexBy(d).get(shiftYears(date, k));
            return i == null ? null : {
              rain: d.precipitation_sum[i], tMax: d.temperature_2m_max[i], tMin: d.temperature_2m_min[i],
              appMax: d.apparent_temperature_max[i], appMin: d.apparent_temperature_min[i],
              sunrise: d.sunrise[i], sunset: d.sunset[i],
            };
          })
          .filter(Boolean);
        if (!samples.length) continue;
        const rainKnown = samples.filter((s) => Number.isFinite(s.rain));
        out[pi].set(date, {
          date,
          source: "climate",
          years: samples.length,
          rainProb: rainKnown.length ? round((100 * rainKnown.filter((s) => s.rain >= RAINY_DAY_MM).length) / rainKnown.length) : null,
          tMax: round(avg(samples.map((s) => s.tMax)), 1),
          tMin: round(avg(samples.map((s) => s.tMin)), 1),
          appMax: round(avg(samples.map((s) => s.appMax)), 1),
          appMin: round(avg(samples.map((s) => s.appMin)), 1),
          // 일출·일몰은 가장 최근 해의 시각을 그날 날짜로 바꿔 쓴다 (해마다 거의 같음)
          sunrise: samples[0].sunrise ? `${date}${samples[0].sunrise.slice(10)}` : null,
          sunset: samples[0].sunset ? `${date}${samples[0].sunset.slice(10)}` : null,
        });
      }
    });
  }
  return out.map((m) => dates.map((d) => m.get(d) ?? { date: d, source: "none" }));
}

// ---------- 파도·수온 ----------

const isDaytime = (t) => {
  const h = Number(t.slice(11, 13));
  return h >= SURF_HOURS.from && h <= SURF_HOURS.to;
};

async function loadMarine(places, dates, todayISO, fetchFn, errors) {
  const fcLast = addDays(todayISO, WEATHER_FORECAST_DAYS - 1);
  const fcDates = dates.filter((d) => d >= todayISO && d <= fcLast);
  const out = places.map(() => new Map()); // date → {source, hours, seaTemp}

  const collect = (h, date, shiftedDate) =>
    h.time
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => t.startsWith(shiftedDate ?? date) && isDaytime(t))
      .map(({ t, i }) => ({
        hour: Number(t.slice(11, 13)),
        height: h.wave_height[i],
        period: h.wave_period[i],
        sst: h.sea_surface_temperature[i],
        swellH: h.swell_wave_height?.[i], swellP: h.swell_wave_period?.[i], swellDir: h.swell_wave_direction?.[i],
        windWaveH: h.wind_wave_height?.[i], tide: h.sea_level_height_msl?.[i],
      }));

  if (fcDates.length) {
    try {
      const res = await getJson(
        buildUrl(API.marine, places, { hourly: MARINE_DETAIL, start_date: fcDates[0], end_date: fcDates.at(-1) }),
        fetchFn,
      );
      res.forEach((r, pi) => {
        for (const date of fcDates) {
          const hours = collect(r.hourly, date).filter((x) => Number.isFinite(x.height));
          if (hours.length) out[pi].set(date, { date, source: "forecast", hours, seaTemp: round(avg(hours.map((x) => x.sst)), 1) });
        }
      });
    } catch (e) {
      errors.push(`파도 예보: ${e.message}`);
    }
  }

  const need = dates.filter((d) => out.some((m) => !m.has(d)));
  if (need.length) {
    const offsets = climateYearOffsets(need[0], need.at(-1), todayISO);
    const years = await Promise.allSettled(
      offsets.map((k) =>
        getJson(
          buildUrl(API.marine, places, {
            hourly: MARINE_HOURLY,
            start_date: shiftYears(need[0], k),
            end_date: shiftYears(need.at(-1), k),
          }),
          fetchFn,
        ).then((res) => ({ k, res })),
      ),
    );
    const ok = years.filter((y) => y.status === "fulfilled").map((y) => y.value);
    if (ok.length < years.length) errors.push(`평년 파도: ${years.length - ok.length}개 해를 못 가져왔어`);
    places.forEach((_, pi) => {
      for (const date of need) {
        if (out[pi].has(date)) continue;
        const byHour = new Map();
        let usedYears = 0;
        for (const { k, res } of ok) {
          const h = res[pi]?.hourly;
          if (!h) continue;
          const hours = collect(h, date, shiftYears(date, k)).filter((x) => Number.isFinite(x.height));
          if (hours.length) usedYears++;
          for (const x of hours) {
            const b = byHour.get(x.hour) ?? [];
            b.push(x);
            byHour.set(x.hour, b);
          }
        }
        if (!byHour.size) continue;
        const hours = [...byHour.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([hour, xs]) => ({
            hour,
            height: round(avg(xs.map((x) => x.height)), 2),
            period: round(avg(xs.map((x) => x.period)), 1),
            sst: avg(xs.map((x) => x.sst)),
            // 해마다의 실제 파도 높이 — 평균하면 큰 날·잔잔한 날이 지워지므로 「몇 해나 맞았나」로 판정
            samples: xs.map((x) => x.height),
          }));
        out[pi].set(date, { date, source: "climate", years: usedYears, hours, seaTemp: round(avg(hours.map((x) => x.sst)), 1) });
      }
    });
  }
  return out.map((m) => dates.map((d) => m.get(d) ?? { date: d, source: "none", hours: [], seaTemp: null }));
}

// ---------- 바람 (서핑 바람 판정용) ----------
// 날짜마다 [{hour, samples:[{speed, dir}]}] — 예보는 샘플 1개, 평년은 해마다 1개씩

const WIND_HOURLY = "wind_speed_10m,wind_direction_10m";

function windByDate(h, wantDate, shiftedDate) {
  const out = [];
  h?.time?.forEach((t, i) => {
    if (!t.startsWith(shiftedDate ?? wantDate) || !isDaytime(t)) return;
    const speed = h.wind_speed_10m[i];
    const dir = h.wind_direction_10m[i];
    if (Number.isFinite(speed) && Number.isFinite(dir)) out.push({ hour: Number(t.slice(11, 13)), speed, dir });
  });
  return out;
}

async function loadWind(places, dates, todayISO, fetchFn, errors) {
  const fcLast = addDays(todayISO, WEATHER_FORECAST_DAYS - 1);
  const fcDates = dates.filter((d) => d >= todayISO && d <= fcLast);
  const out = places.map(() => new Map());
  if (fcDates.length) {
    try {
      const res = await getJson(buildUrl(API.forecast, places, { hourly: WIND_HOURLY, start_date: fcDates[0], end_date: fcDates.at(-1) }), fetchFn);
      res.forEach((r, pi) => {
        for (const date of fcDates) {
          const hrs = windByDate(r.hourly, date);
          if (hrs.length) out[pi].set(date, hrs.map(({ hour, speed, dir }) => ({ hour, samples: [{ speed, dir }] })));
        }
      });
    } catch (e) {
      errors.push(`바람 예보: ${e.message}`);
    }
  }
  const need = dates.filter((d) => out.some((m) => !m.has(d)));
  if (need.length) {
    const offsets = climateYearOffsets(need[0], need.at(-1), todayISO);
    const years = await Promise.allSettled(
      offsets.map((k) =>
        getJson(buildUrl(API.archive, places, { hourly: WIND_HOURLY, start_date: shiftYears(need[0], k), end_date: shiftYears(need.at(-1), k) }), fetchFn)
          .then((res) => ({ k, res })),
      ),
    );
    const ok = years.filter((y) => y.status === "fulfilled").map((y) => y.value);
    if (ok.length < years.length) errors.push(`평년 바람: ${years.length - ok.length}개 해를 못 가져왔어`);
    places.forEach((_, pi) => {
      for (const date of need) {
        if (out[pi].has(date)) continue;
        const byHour = new Map();
        for (const { k, res } of ok) {
          for (const x of windByDate(res[pi]?.hourly, date, shiftYears(date, k))) {
            byHour.set(x.hour, [...(byHour.get(x.hour) ?? []), { speed: x.speed, dir: x.dir }]);
          }
        }
        if (byHour.size) out[pi].set(date, [...byHour.entries()].sort((a, b) => a[0] - b[0]).map(([hour, samples]) => ({ hour, samples })));
      }
    });
  }
  return out.map((m) => dates.map((d) => m.get(d) ?? []));
}

// ---------- 미세먼지 (약 5일 앞까지만) ----------

async function loadAir(places, dates, todayISO, fetchFn, errors) {
  const last = addDays(todayISO, AIR_FORECAST_DAYS - 1);
  const airDates = dates.filter((d) => d >= todayISO && d <= last);
  if (!airDates.length) return places.map(() => null);
  try {
    const res = await getJson(
      buildUrl(API.air, places, { hourly: "pm2_5", start_date: airDates[0], end_date: airDates.at(-1) }),
      fetchFn,
    );
    return res.map((r) => {
      const v = r.hourly.pm2_5.filter((x, i) => Number.isFinite(x) && airDates.includes(r.hourly.time[i].slice(0, 10)));
      return v.length ? { pm25: round(avg(v), 1), days: airDates.length } : null;
    });
  } catch (e) {
    errors.push(`미세먼지: ${e.message}`);
    return places.map(() => null);
  }
}

// 모든 장소의 조건을 한 번에 — 반환: { byId: Map(id → {days, surfDays, air}), errors }
export async function loadConditions({ places, dates, todayISO, surf, fetchFn = fetch }) {
  const errors = [];
  const [weather, marine, air, wind] = await Promise.all([
    loadWeather(places, dates, todayISO, fetchFn, errors),
    surf ? loadMarine(places, dates, todayISO, fetchFn, errors) : Promise.resolve(null),
    loadAir(places, dates, todayISO, fetchFn, errors),
    surf ? loadWind(places, dates, todayISO, fetchFn, errors) : Promise.resolve(null),
  ]);
  const byId = new Map(
    places.map((p, i) => [p.id, { days: weather[i], surfDays: marine ? marine[i] : null, air: air[i], windDays: wind ? wind[i] : null }]),
  );
  return { byId, errors };
}
