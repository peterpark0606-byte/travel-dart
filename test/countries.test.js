import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDestinations } from "../public/lib/places.js";
import { flightHours, tzDiffHours, convertKrw, inRegions } from "../public/lib/rules.js";

const C = JSON.parse(readFileSync(new URL("../public/data/countries.json", import.meta.url), "utf8"));
const { places } = parseDestinations(readFileSync(new URL("../public/data/destinations.csv", import.meta.url), "utf8"));

test("여행지의 나라가 모두 countries.json에 있고, 지역·시간대가 올바름", () => {
  for (const p of places) {
    const c = C.countries[p.country];
    assert.ok(c, `${p.name}: ${p.country} 없음`);
    assert.ok(C.regions[c.region], `${p.country}: 지역 ${c.region}`);
    assert.ok(/^[A-Z]{3}$/.test(c.cur));
    assert.equal(typeof tzDiffHours(C.tzByPlace[p.id] ?? c.tz, "2026-12-01"), "number");
    if (p.country !== "KR") assert.ok(c.visa && c.plug, `${p.country}: 비자·전압`);
  }
  for (const id of Object.keys(C.tzByPlace)) assert.ok(places.some((p) => p.id === id), `tzByPlace ${id}`);
});

test("비행시간·시차·환율·지역 거르기", () => {
  assert.equal(flightHours({ lat: 35.68, lon: 139.69 }), 2); // 도쿄
  assert.ok(flightHours({ lat: 40.71, lon: -74.0 }) >= 14); // 뉴욕
  assert.equal(tzDiffHours("Asia/Tokyo", "2026-12-01"), 0);
  assert.equal(tzDiffHours("Asia/Bangkok", "2026-12-01"), -2);
  assert.equal(tzDiffHours("Europe/Paris", "2026-07-01"), -7); // 서머타임
  assert.equal(tzDiffHours("Europe/Paris", "2026-12-01"), -8);
  assert.equal(convertKrw(100000, 0.120145), 12000);
  assert.equal(convertKrw(100000, 19.47), 1900000);
  assert.equal(convertKrw(100000, 0), null);
  assert.ok(inRegions({ country: "JP" }, C.countries, ["jp"]));
  assert.ok(!inRegions({ country: "JP" }, C.countries, ["kr"]));
  assert.ok(inRegions({ country: "JP" }, C.countries, []));
});
