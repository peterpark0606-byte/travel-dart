// 여행 다트 서버 (Cloudflare Worker)
// 키가 필요한 일(Gemini, 항공권)과 장소 데이터 전달을 맡는다. 키 값은 절대 응답에 담지 않는다.

import { loadDestinations } from "./destinations.js";
import { buildPrompt, callGemini, parseItinerary, validateItineraryRequest } from "./gemini.js";
import { cheapestFlight, validateFlightRequest } from "./flights.js";
import { tripDatesISO } from "./util.js";
import { allow, fingerprint } from "./guard.js";

const ITINERARY_CACHE_SEC = 6 * 60 * 60; // 같은 조건의 일정은 6시간 동안 저장해 둔 답을 씀

const destinations = loadDestinations(); // 서버가 켜질 때 한 번만 읽는다
const MAX_BODY_BYTES = 8 * 1024;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// 우리 화면에서 온 요청만 (다른 사이트가 내 키로 Gemini를 쓰지 못하게)
function fromOurPage(request, url) {
  const origin = request.headers.get("origin");
  if (origin) return new URL(origin).host === url.host;
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin";
}

const tooMany = () =>
  new Response(JSON.stringify({ ok: false, error: "요청이 너무 많아! 1분 뒤에 다시 해 줘." }), {
    status: 429,
    headers: { "content-type": "application/json; charset=utf-8", "retry-after": "60", "cache-control": "no-store" },
  });

async function handleItinerary(request, env, ctx) {
  if (request.method !== "POST") return json({ ok: false, error: "POST로 보내 주세요." }, 405);
  if (!env.GEMINI_API_KEY) return json({ ok: false, error: "서버에 AI 키가 없어." }, 503);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ ok: false, error: "요청이 너무 커요." }, 413);

  // 같은 조건이면 저장해 둔 답 (공유 링크를 여러 명이 열어도 Gemini는 한 번만)
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(`${new URL(request.url).origin}/__itinerary/${await fingerprint(raw)}`);
  const hit = cache ? await cache.match(cacheKey) : null;
  if (hit) return json({ ...(await hit.json()), cached: true });
  if (!(await allow(env, "itinerary", request))) return tooMany();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "요청 형식이 이상해요." }, 400);
  }
  const req = validateItineraryRequest(body, destinations.places);
  if (req.error) return json({ ok: false, error: req.error }, 400);

  const result = await callGemini(buildPrompt(req), env.GEMINI_API_KEY);
  if (result.error) return json({ ok: false, error: result.error }, 502);
  const allowed = tripDatesISO(req.startDate, req.nights);
  const itinerary = parseItinerary(result.text, allowed);
  if (!itinerary) return json({ ok: false, error: "AI 답이 이상하게 왔어." }, 502);
  const answer = { ok: true, model: result.model, itinerary };
  if (cache) {
    const toStore = new Response(JSON.stringify(answer), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${ITINERARY_CACHE_SEC}` },
    });
    ctx?.waitUntil ? ctx.waitUntil(cache.put(cacheKey, toStore)) : await cache.put(cacheKey, toStore);
  }
  return json(answer);
}

async function handleFlights(request, url, env) {
  if (!env.TRAVELPAYOUTS_TOKEN) return json({ ok: false, reason: "no_token", prices: {} });
  if (!(await allow(env, "flights", request))) return tooMany();
  const req = validateFlightRequest(url.searchParams, destinations.places);
  if (req.error) return json({ ok: false, error: req.error }, 400);
  const entries = await Promise.all(
    req.dests.map(async (d) => [d, await cheapestFlight(d, req.depart, req.ret, env.TRAVELPAYOUTS_TOKEN)]),
  );
  return json({ ok: true, prices: Object.fromEntries(entries.filter(([, v]) => v)) });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path.startsWith("/api/") && !fromOurPage(request, url)) {
      return json({ ok: false, error: "허용되지 않은 요청이에요." }, 403);
    }

    try {
      // 서버가 살아 있는지, 키가 「있는지」만 알려 준다 (값은 알려 주지 않음)
      if (path === "/api/health") {
        return json({ ok: true, gemini: Boolean(env.GEMINI_API_KEY), flights: Boolean(env.TRAVELPAYOUTS_TOKEN) });
      }
      if (path === "/api/destinations") {
        return json({ ok: true, count: destinations.places.length, places: destinations.places, skipped: destinations.skipped });
      }
      if (path === "/api/itinerary") return await handleItinerary(request, env, ctx);
      if (path === "/api/flights") return await handleFlights(request, url, env);
      if (path.startsWith("/api/")) return json({ ok: false, error: "없는 주소예요." }, 404);
    } catch {
      return json({ ok: false, error: "서버에서 문제가 생겼어." }, 500);
    }

    const res = await env.ASSETS.fetch(request); // 나머지는 화면 파일(public/)
    return withAbsoluteOgUrls(res, url);
  },
};

// 단톡방 미리보기는 전체 주소(https://…)만 읽으므로, 지금 도메인으로 바꿔 넣는다
function withAbsoluteOgUrls(res, url) {
  if (!(res.headers.get("content-type") ?? "").includes("text/html") || typeof HTMLRewriter === "undefined") return res;
  return new HTMLRewriter()
    .on('meta[property="og:image"]', { element: (e) => e.setAttribute("content", `${url.origin}/og.png`) })
    .on('meta[property="og:url"]', { element: (e) => e.setAttribute("content", `${url.origin}${url.pathname}${url.search}`) })
    .transform(res);
}
