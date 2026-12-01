// 인천 출발 해외 왕복 항공권 최저가 (Travelpayouts Data API — 저장된 가격, 최대 며칠 전 값)
// 토큰은 서버 비밀값에만. 응답 필드는 토큰을 넣고 실제 호출로 한 번 더 확인할 것.

const ENDPOINT = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates";
const ORIGIN = "ICN";
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function flightQuery(destination, depart, ret, token) {
  const q = new URLSearchParams({
    origin: ORIGIN,
    destination,
    departure_at: depart,
    currency: "krw",
    sorting: "price",
    limit: "1",
    token,
  });
  if (ret) q.set("return_at", ret);
  else q.set("one_way", "true");
  return `${ENDPOINT}?${q}`;
}

// 조회 시점 "2026-11-28T10:12:00Z" → "11/28 조회" (없거나 이상하면 저장값 안내)
export function foundAtLabel(foundAt) {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(foundAt ?? "");
  return m ? `${Number(m[1])}/${Number(m[2])} 조회` : "조회 시점 모름 · 최대 7일 전 값";
}

// 응답 → { price, label, exact, foundAt } 또는 null
export function readCheapest(data, label, exact = true) {
  const row = data?.success && Array.isArray(data.data) ? data.data[0] : null;
  const price = Number(row?.price);
  if (!(Number.isFinite(price) && price > 0)) return null;
  const foundAt = typeof row.found_at === "string" ? row.found_at : null;
  return { price: Math.round(price), label: `${label} · ${foundAtLabel(foundAt)}`, exact, foundAt };
}

async function getJson(url, fetchFn) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 정확한 날짜 → 없으면 그 달 최저가 → 없으면 null(화면에서 추정값 사용)
export async function cheapestFlight(destination, depart, ret, token, fetchFn = fetch) {
  const exact = readCheapest(await getJson(flightQuery(destination, depart, ret, token), fetchFn), "실제 · 그 날짜 최저가");
  if (exact) return exact;
  const month = (iso) => iso?.slice(0, 7);
  return readCheapest(
    await getJson(flightQuery(destination, month(depart), month(ret), token), fetchFn),
    `실제 · ${Number(depart.slice(5, 7))}월 최저가(날짜 다름)`,
    false,
  );
}

export function validateFlightRequest(params, places) {
  const allowed = new Set(places.filter((p) => p.airport).map((p) => p.airport));
  const dests = (params.get("dests") ?? "").split(",").filter((d) => allowed.has(d));
  const depart = params.get("depart");
  const ret = params.get("return") || null;
  if (!dests.length) return { error: "공항 코드가 없어요." };
  if (!ISO.test(depart ?? "") || (ret && !ISO.test(ret))) return { error: "날짜 형식이 이상해요." };
  return { dests: [...new Set(dests)], depart, ret };
}
