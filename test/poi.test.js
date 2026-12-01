// 근처 장소 걸러내기·지도 링크 테스트 (실제 위키백과 응답 모양, 네트워크 없이)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapLink, nearbyPlaces, parseGeoSearch, placeKind } from "../public/lib/poi.js";

test("여행지만 남기고 관공서·역·사건은 뺀다", () => {
  assert.equal(placeKind("해운대해수욕장"), "beach");
  assert.equal(placeKind("자갈치시장"), "market");
  assert.equal(placeKind("후쿠오카 현립 미술관"), "museum");
  assert.equal(placeKind("캐널시티 하카타"), "shopping");
  assert.equal(placeKind("낙산도립공원"), "park");
  assert.equal(placeKind("하조대"), "sight");
  assert.equal(placeKind("신사임당초서병풍"), null); // 「신사」는 끝에 올 때만 (야사카 신사)
  assert.equal(placeKind("야사카 신사"), "sight");
  assert.equal(placeKind("인구항 (양양군)"), null); // 괄호째로는 항$에 안 맞음 → 아래 parse에서 처리
  for (const t of ["시청역 (부산)", "부산광역시청", "주부산 미국 영사관", "2002년 발리 폭탄 테러", "대한해협 해전", "현북중학교", "하조대 나들목", "부산광역시선거관리위원회"]) {
    assert.equal(placeKind(t), null, t);
  }
  for (const t of ["센니치 백화점 화재", "비아이시티 호텔 & 오피스", "해운대 엘시티 더샵", "강남축구공원", "강창학체육공원 보조경기장", "강릉 초당동 유적"]) {
    assert.equal(placeKind(t), null, t);
  }
  assert.notEqual(placeKind("목포 해안로 붉은 벽돌창고"), "beach");
  assert.equal(placeKind("기사문항"), "port");
  assert.equal(placeKind("마이크로네시아 몰"), "shopping");
  assert.equal(placeKind("Dungcas Beach Defense Guns", "en"), null);
  assert.equal(placeKind("Cebu Business Park", "en"), null);
  assert.equal(placeKind("Tanah Lot Temple", "en"), "sight");
  assert.equal(placeKind("Ngurah Rai International Airport", "en"), null);
});

test("위키백과 응답 → 종류별, 같은 이름 한 번, 괄호 지역 이름 제거", () => {
  const data = { query: { geosearch: [
    { title: "하조대", lat: 38.02, lon: 128.73, dist: 1534 },
    { title: "부산광역시청", lat: 35.1, lon: 129.0, dist: 57 },
    { title: "해운대해수욕장", lat: 35.15, lon: 129.16, dist: 900 },
    { title: "해운대해수욕장", lat: 35.15, lon: 129.16, dist: 901 },
    { title: "좌표없는 공원", dist: 10 },
  ] } };
  const p = parseGeoSearch(data);
  assert.deepEqual(Object.keys(p).sort(), ["beach", "sight"]);
  assert.equal(p.beach.length, 1);
  assert.deepEqual(p.sight[0], { name: "하조대", lat: 38.02, lon: 128.73, distM: 1534 });
  assert.deepEqual(parseGeoSearch(null), {});
});

test("한국어 결과가 적으면 영어로 보충, 실패해도 빈 결과", async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(new URL(url).host);
    const ko = url.includes("ko.wikipedia");
    return { ok: true, json: async () => ({ query: { geosearch: ko
      ? [{ title: "짱구 해변", lat: -8.6, lon: 115.1, dist: 400 }]
      : [{ title: "Tanah Lot Temple", lat: -8.62, lon: 115.09, dist: 6000 }, { title: "Bali Museum", lat: -8.65, lon: 115.22, dist: 9000 }, { title: "Canggu Beach", lat: -8.6001, lon: 115.1001, dist: 410 }] } }) };
  };
  const p = await nearbyPlaces({ lat: -8.656, lon: 115.13 }, fetchFn);
  assert.deepEqual(calls, ["ko.wikipedia.org", "en.wikipedia.org"]);
  assert.equal(p.beach[0].name, "짱구 해변");
  assert.equal(p.beach.length, 1); // Canggu Beach는 짱구 해변과 200m 안 → 같은 곳
  assert.equal(p.sight[0].name, "Tanah Lot Temple");
  assert.equal(p.museum[0].name, "Bali Museum");
  assert.deepEqual(await nearbyPlaces({ lat: 1, lon: 2 }, async () => { throw new Error("offline"); }), {});
});

test("지도 링크: 국내 카카오맵, 해외 구글맵, 좌표 또는 검색어", () => {
  assert.equal(mapLink({ name: "하조대", lat: 38.02, lon: 128.73 }, true), "https://map.kakao.com/link/map/%ED%95%98%EC%A1%B0%EB%8C%80,38.02,128.73");
  assert.equal(mapLink({ query: "양양 죽도 맛집" }, true), "https://map.kakao.com/link/search/%EC%96%91%EC%96%91%20%EC%A3%BD%EB%8F%84%20%EB%A7%9B%EC%A7%91");
  assert.equal(mapLink({ name: "x", lat: -8.6, lon: 115.1 }, false), "https://www.google.com/maps/search/?api=1&query=-8.6,115.1");
  assert.equal(mapLink({ query: "Canggu cafe" }, false), "https://www.google.com/maps/search/?api=1&query=Canggu%20cafe");
});

test("미리 모은 pois.json: 모든 장소가 있고, 이름·좌표가 비어 있지 않고, 금지 단어가 없음", async () => {
  const { readFileSync } = await import("node:fs");
  const { parseDestinations } = await import("../public/lib/places.js");
  const data = JSON.parse(readFileSync(new URL("../public/data/pois.json", import.meta.url), "utf8"));
  const { places } = parseDestinations(readFileSync(new URL("../public/data/destinations.csv", import.meta.url), "utf8"));
  for (const p of places) {
    const kinds = data.places[p.id];
    assert.ok(kinds, `${p.id} 없음`);
    for (const [kind, list] of Object.entries(kinds)) {
      for (const x of list) {
        assert.ok(x.name && Number.isFinite(x.lat) && Number.isFinite(x.lon), `${p.id}/${kind} 빈 값`);
        assert.equal(placeKind(x.name, /[가-힣]/.test(x.name) ? "ko" : "en") !== null, true, `${p.id}: ${x.name}`);
      }
    }
  }
});

test("예약 링크: 해외는 항공 3곳(날짜 채움), 국내는 메모에 맞는 교통, 최저가 모드면 찜질방·호스텔", async () => {
  const { bookingLinks } = await import("../public/lib/poi.js");
  const oka = { name: "오키나와 나하", domestic: false, airport: "OKA", country: "JP" };
  const a = bookingLinks({ place: oka, startDate: "2026-12-10", endDate: "2026-12-13" });
  assert.equal(a.transport.length, 3);
  assert.match(a.transport[0].href, /ICN-OKA-20261210\/OKA-ICN-20261213/);
  assert.match(a.transport[1].href, /icn\/oka\/261210\/261213/);
  assert.ok(a.stay.some((s) => s.site === "에어비앤비" && s.href.includes("checkin=2026-12-10")));
  const s = bookingLinks({ place: oka, startDate: "2026-12-10", endDate: "2026-12-13", tier: "save" });
  assert.ok(s.stay[0].href.includes("nflt=ht_id%3D203"));
  assert.ok(s.stay.some((x) => x.site.includes("캡슐호텔")));
  const gn = bookingLinks({ place: { name: "강릉", domestic: true, note: "서울 출발 KTX 왕복" }, startDate: "2026-12-10", endDate: "2026-12-10", tier: "save" });
  assert.deepEqual(gn.transport.map((x) => x.site), ["코레일 (기차 예매)"]);
  assert.equal(gn.stay.length, 0); // 당일치기: 숙소 없음
  const ul = bookingLinks({ place: { name: "울릉도", domestic: true, note: "서울 출발 버스+배 왕복" }, startDate: "2026-12-10", endDate: "2026-12-12", tier: "save" });
  assert.equal(ul.transport.length, 2);
  assert.ok(ul.stay.some((x) => x.site.includes("찜질방") && x.href.includes("map.kakao.com")));
});
