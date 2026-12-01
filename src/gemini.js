// Gemini로 1위 장소 일정 카드 글 만들기 (서버에서만 실행 — 키는 브라우저로 가지 않음)
// 프롬프트는 서버가 직접 만든다. 브라우저가 보낸 글을 그대로 Gemini에 넘기지 않는다.

// 앞이 혼잡(503)·한도(429)·지연이면 다음 모델. gemini-3.5-flash는 매번 20초 넘게 걸려 제외(2026-12-01 실측)
export const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
export const MAX_ITINERARY_DAYS = 7;
const ENDPOINT = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const STYLES = ["맛집", "관광", "휴양", "액티비티"];
const LEVELS = ["초보", "중급", "상급"];

const num = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null);

// 브라우저 요청 검사 → 깨끗한 값만 남긴다. 문제가 있으면 { error }
export function validateItineraryRequest(body, places) {
  if (!body || typeof body !== "object") return { error: "요청 형식이 이상해요." };
  const place = places.find((p) => p.id === body.placeId);
  if (!place) return { error: "모르는 장소예요." };
  if (!ISO.test(body.startDate ?? "")) return { error: "날짜 형식이 이상해요." };
  const nights = body.nights;
  if (!Number.isInteger(nights) || nights < 0 || nights > 30) return { error: "기간이 이상해요." };
  const surf = body.mode === "surf";
  const styles = Array.isArray(body.styles) ? body.styles.filter((s) => STYLES.includes(s)) : [];
  const level = LEVELS.includes(body.surfLevel) ? body.surfLevel : null;
  const cost = body.cost ?? {};
  const costs = {
    transport: num(cost.transport, 0, 10_000_000),
    lodging: num(cost.lodging, 0, 10_000_000),
    daily: num(cost.daily, 0, 10_000_000),
    rental: num(cost.rental, 0, 10_000_000) ?? 0,
  };
  if (Object.values(costs).some((v) => v == null)) return { error: "경비 값이 이상해요." };
  const days = (Array.isArray(body.days) ? body.days : []).slice(0, MAX_ITINERARY_DAYS).map((d) => ({
    date: ISO.test(d?.date ?? "") ? d.date : null,
    source: d?.source === "forecast" ? "예보" : d?.source === "climate" ? "평년" : "정보 없음",
    rainProb: num(d?.rainProb, 0, 100),
    tMax: num(d?.tMax, -60, 60),
    tMin: num(d?.tMin, -60, 60),
    wave: num(d?.wave, 0, 30),
    period: num(d?.period, 0, 30),
    window: typeof d?.window === "string" && /^\d{2}~\d{2}시$/.test(d.window) ? d.window : null,
  })).filter((d) => d.date);
  return { place, startDate: body.startDate, nights, surf, styles, level, costs, days };
}

export function buildPrompt(req) {
  const total = req.costs.transport + req.costs.lodging + req.costs.daily + req.costs.rental;
  const items = [
    ["교통", req.costs.transport],
    ["숙소", req.costs.lodging],
    ["식비·현지 경비", req.costs.daily],
    ...(req.surf ? [["보드 렌트·강습", req.costs.rental]] : []),
  ];
  const dayLines = req.days
    .map((d) =>
      req.surf
        ? `- ${d.date} (${d.source}): 파도 ${d.wave ?? "?"}m, 주기 ${d.period ?? "?"}초, 추천 입수 ${d.window ?? "없음"}, 비 올 확률 ${d.rainProb ?? "?"}%`
        : `- ${d.date} (${d.source}): 비 올 확률 ${d.rainProb ?? "?"}%, 최고 ${d.tMax ?? "?"}°C / 최저 ${d.tMin ?? "?"}°C`,
    )
    .join("\n");
  return `당신은 한국인 여행자를 위한 여행 일정 작성자입니다.
장소: ${req.place.name} (${req.place.domestic ? "국내" : "해외"})
여행: ${req.startDate} 출발, ${req.nights === 0 ? "당일" : `${req.nights}박 ${req.nights + 1}일`}
${req.surf ? `서핑 여행, 실력: ${req.level ?? "초보"}` : `여행 스타일: ${req.styles.join(", ") || "자유"}`}
날짜별 조건 (예보 = 실제 예보, 평년 = 지난 5년 같은 날짜 평균):
${dayLines}
경비 항목 (1인, 원): ${items.map(([k, v]) => `${k} ${v}`).join(", ")} / 합계 ${total}

규칙:
- 위 날짜별 조건에 맞춰 일정을 짜세요. 비가 오면 실내 일정, 서핑이면 추천 입수 시간에 서핑을 넣으세요.
- 날짜는 위에 있는 날짜만 쓰세요. 하루에 일정 3~4개, 각 25자 이내.
- 가게·숙소의 실제 이름이나 가격을 지어내지 마세요. 「현지 시장」, 「해변 카페」처럼 일반 표현만 쓰세요.
- budget은 위 경비 항목과 금액을 그대로 옮기세요. 금액을 바꾸지 마세요.
- 건강·의료 조언은 하지 마세요.
- 말투: summary·tip·caution은 친구에게 말하듯 친근한 반말로 쓰세요(예: 「야시장 가기 딱 좋아」, 「우산 꼭 챙겨」). 이모지는 쓰지 마세요.

JSON으로만 답하세요:
{"summary": "한 줄 소개(40자 이내)", "days": [{"date": "YYYY-MM-DD", "items": ["..."], "tip": "그날 팁 한 줄"}], "caution": "주의할 점 한 줄", "budget": [{"item": "교통", "krw": 0}]}`;
}

// Gemini 응답 검사 — 모양이 이상하면 null
export function parseItinerary(text, allowedDates) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || !Array.isArray(data.days)) return null;
  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  return {
    summary: str(data.summary, 80),
    days: data.days
      .filter((d) => allowedDates.includes(d?.date))
      .map((d) => ({
        date: d.date,
        items: (Array.isArray(d.items) ? d.items : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 6),
        tip: str(d.tip, 100),
      })),
    caution: str(data.caution, 120),
    budget: (Array.isArray(data.budget) ? data.budget : [])
      .map((b) => ({ item: str(b?.item, 20), krw: Number.isFinite(b?.krw) ? Math.round(b.krw) : null }))
      .filter((b) => b.item && b.krw != null),
  };
}

export async function callGemini(prompt, apiKey, fetchFn = fetch) {
  let lastError = "Gemini 응답 없음";
  for (const [i, model] of MODELS.entries()) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), i === 0 ? 8000 : 15000); // 첫 모델은 혼잡이 잦아 짧게 기다림
    try {
      const res = await fetchFn(ENDPOINT(model), {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
        }),
      });
      if (res.status === 503 || res.status === 429) {
        lastError = `${model} ${res.status === 503 ? "혼잡" : "한도 초과"}`;
        continue; // 다음 모델로
      }
      if (!res.ok) return { error: `Gemini 오류 ${res.status}` };
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      return { text, model };
    } catch (e) {
      lastError = e.name === "AbortError" ? `${model} 응답 지연` : `${model} 연결 실패`;
    } finally {
      clearTimeout(timer);
    }
  }
  return { error: lastError };
}
