// 근처 실제 장소 (위키백과 위치 검색, 키 없음) + 지도 앱 링크
// 위키백과에는 관공서·역·사건도 섞여 나오므로 여행지로 보이는 이름만 남긴다
// nearbyPlaces는 scripts/build-pois.mjs가 미리 모을 때만 쓴다 — 앱은 public/data/pois.json을 읽음

const KO_KINDS = [
  ["beach", /(해수욕장|해변|비치|해안$)/],
  ["market", /(시장)$|시장 /],
  ["museum", /(박물관|미술관|기념관|과학관|전시관|아쿠아리움|수족관)/],
  ["shopping", /(백화점|아울렛|몰$|몰 |캐널시티|선샤인시티|비보시티|쇼핑)/],
  ["park", /(공원|정원|수목원|숲)/],
  ["sight", /(타워|전망대|등대|폭포|동굴|계곡|대교|진자$|신사$|사찰|궁$|성$|섬$|마을|거리|^.{1,2}대$)/],
  ["port", /항$/], // 작은 항구 — 코스 틀에서는 안 씀(지도 참고용)
];
const EN_KINDS = [
  ["beach", /\bbeach\b/i],
  ["market", /\bmarket\b/i],
  ["museum", /\b(museum|gallery|aquarium)\b/i],
  ["shopping", /\b(mall|plaza)\b/i],
  ["park", /\b(park|garden)\b/i],
  ["sight", /\b(temple|shrine|tower|palace|castle|waterfall|island|bridge|lighthouse|street|village)\b/i],
];
const NOT_TRAVEL = /(역|역\)|나들목|학교|대학|병원|청$|청\)|경찰|영사관|위원회|본부|사고|테러|사건|해전|전투|전쟁|화재|진지|일제|공항|아파트|호텔|오피스|맨션|더샵|체육|경기장|축구|유적|\bstation\b|\bairport\b|\bschool\b|\bbombing\b|\bstadium\b|\bhotel\b|defen[cs]e|fortification|invasion|\bguns?\b|business park|it park)/i;

export function placeKind(title, lang = "ko") {
  if (NOT_TRAVEL.test(title)) return null;
  for (const [kind, re] of lang === "ko" ? KO_KINDS : EN_KINDS) if (re.test(title)) return kind;
  return null;
}

// 「인구항 (양양군)」 → 「인구항」
const cleanTitle = (t) => t.replace(/\s*\([^)]*\)\s*$/, "").trim();

// 위키백과 geosearch 응답 → {beach:[...], market:[...], ...} (가까운 순, 같은 이름은 한 번만)
export function parseGeoSearch(data, lang = "ko") {
  const out = {};
  const seen = new Set();
  for (const g of data?.query?.geosearch ?? []) {
    const name = cleanTitle(g.title);
    const kind = placeKind(name, lang);
    if (!name || !kind || seen.has(name) || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) continue;
    seen.add(name);
    (out[kind] ??= []).push({ name, lat: g.lat, lon: g.lon, distM: Math.round(g.dist ?? 0) });
  }
  return out;
}

const count = (pois) => Object.values(pois).reduce((a, list) => a + list.length, 0);

async function geoSearch(lang, place, fetchFn) {
  const q = new URLSearchParams({
    action: "query", list: "geosearch", gscoord: `${place.lat}|${place.lon}`,
    gsradius: "10000", gslimit: "300", format: "json", origin: "*",
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetchFn(`https://${lang}.wikipedia.org/w/api.php?${q}`, { signal: ctrl.signal });
    return res.ok ? parseGeoSearch(await res.json(), lang) : {};
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

// 한국어 위키백과 먼저, 여행지가 3곳 미만이면 영어 위키백과로 보충. 실패하면 빈 결과(일정은 일반 문구로)
export async function nearbyPlaces(place, fetchFn = fetch) {
  const ko = await geoSearch("ko", place, fetchFn);
  if (count(ko) >= 3) return ko;
  const en = await geoSearch("en", place, fetchFn);
  // 영어 결과는 한국어 결과와 200m 안에 겹치면 같은 곳으로 보고 뺀다 (발리 박물관 = Bali Museum)
  const all = Object.values(ko).flat();
  const near = (a, b) => Math.abs(a.lat - b.lat) < 0.002 && Math.abs(a.lon - b.lon) < 0.002;
  const merged = { ...ko };
  for (const [kind, list] of Object.entries(en)) {
    merged[kind] = [...(merged[kind] ?? []), ...list.filter((x) => !all.some((k) => near(k, x)))];
  }
  return merged;
}

// 지도 앱 링크: 국내는 카카오맵(좌표 핀 / 검색), 해외는 구글맵
export function mapLink({ name, lat, lon, query }, domestic) {
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    return domestic
      ? `https://map.kakao.com/link/map/${encodeURIComponent(name)},${lat},${lon}`
      : `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
  }
  return domestic
    ? `https://map.kakao.com/link/search/${encodeURIComponent(query)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// 예약·실제 가격 확인 링크 (날짜·인원 미리 채움). 이 앱은 예약·수수료와 상관없음
// shortcut: 사이트들이 주소 형식을 바꾸면 깨질 수 있음 — 깨지면 각 사이트 첫 화면으로 바꾸기
const ymd = (iso) => iso.replaceAll("-", "");
export function bookingLinks({ place, startDate, endDate, tier = "normal" }) {
  const q = encodeURIComponent;
  const name = place.name;
  const transport = [];
  if (!place.domestic) {
    const ap = place.airport;
    transport.push(
      { site: "네이버 항공권", href: `https://flight.naver.com/flights/international/ICN-${ap}-${ymd(startDate)}/${ap}-ICN-${ymd(endDate)}?adult=1&fareType=Y` },
      { site: "스카이스캐너", href: `https://www.skyscanner.co.kr/transport/flights/icn/${ap.toLowerCase()}/${ymd(startDate).slice(2)}/${ymd(endDate).slice(2)}/?adultsv2=1&cabinclass=economy` },
      { site: "구글 항공편", href: `https://www.google.com/travel/flights?hl=ko&q=${q(`Flights from ICN to ${ap} on ${startDate} through ${endDate}`)}` },
    );
  } else {
    const note = place.note ?? "";
    if (/항공/.test(note)) transport.push({ site: "네이버 국내 항공권", href: `https://flight.naver.com/flights/domestic/GMP-CJU-${ymd(startDate)}/CJU-GMP-${ymd(endDate)}?adult=1` });
    if (/KTX|ITX|기차/.test(note)) transport.push({ site: "코레일 (기차 예매)", href: "https://www.letskorail.com/" });
    if (/버스/.test(note) && !/지하철/.test(note)) transport.push({ site: "고속버스 통합예매", href: "https://www.kobus.co.kr/main.do" });
    if (/배/.test(note)) transport.push({ site: "가보고 싶은 섬 (여객선)", href: "https://island.theksa.co.kr/" });
  }
  const stay = [];
  if (endDate > startDate) {
    const booking = new URLSearchParams({ ss: name, checkin: startDate, checkout: endDate, group_adults: "1", no_rooms: "1" });
    if (tier === "save" && !place.domestic) booking.set("nflt", "ht_id=203"); // 부킹닷컴 숙소 유형: 호스텔
    stay.push({ site: tier === "save" && !place.domestic ? "부킹닷컴 (호스텔)" : "부킹닷컴", href: `https://www.booking.com/searchresults.ko.html?${booking}` });
    if (tier === "save") {
      const kinds = place.domestic ? ["찜질방", "게스트하우스"] : place.country === "JP" ? ["캡슐호텔", "게스트하우스"] : ["hostel"];
      for (const k of kinds) stay.push({ site: `지도에서 ${k} 찾기`, href: mapLink({ query: `${name} ${k}` }, place.domestic) });
    } else {
      stay.push({ site: "에어비앤비", href: `https://www.airbnb.co.kr/s/${q(name)}/homes?${new URLSearchParams({ checkin: startDate, checkout: endDate, adults: "1" })}` });
    }
  }
  return { transport, stay };
}
