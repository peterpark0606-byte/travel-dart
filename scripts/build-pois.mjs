// 장소별 근처 여행지(위키백과)를 한 번 모아 public/data/pois.json으로 저장한다.
// 앱은 이 파일만 읽으므로 실행 중에 위키백과를 부르지 않는다(속도·장애·호출 제한 걱정 없음).
// 다시 모으기: npm run pois  (위키백과 규칙대로 이름표를 달고, 1초에 한 번만 요청)
import { readFileSync, writeFileSync } from "node:fs";
import { parseDestinations } from "../public/lib/places.js";
import { nearbyPlaces } from "../public/lib/poi.js";

const root = new URL("../", import.meta.url);
const { places } = parseDestinations(readFileSync(new URL("public/data/destinations.csv", root), "utf8"));
const UA = "travel-dart/1.0 (student project; https://github.com/peterpark0606-byte/travel-dart)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 요청 사이 1.1초 쉬고, 429(너무 많음)면 10초 기다렸다 한 번 더
const politeFetch = async (url, opts = {}) => {
  await sleep(1100);
  let res = await fetch(url, { ...opts, headers: { "User-Agent": UA } });
  if (res.status === 429) {
    await sleep(10000);
    res = await fetch(url, { ...opts, headers: { "User-Agent": UA } });
  }
  return res;
};

const out = {};
for (const p of places) {
  const pois = await nearbyPlaces(p, politeFetch);
  // 여행지 자체(「발리섬」, 「홍콩섬」)는 코스 장소가 아니므로 뺀다
  const self = new Set([p.name, `${p.name.split(" ")[0]}섬`]);
  for (const k of Object.keys(pois)) pois[k] = pois[k].filter((x) => !self.has(x.name));
  // 종류마다 가까운 6곳만 (파일 크기·일정에 충분)
  out[p.id] = Object.fromEntries(Object.entries(pois).map(([k, v]) => [k, v.slice(0, 6)]));
  const n = Object.values(out[p.id]).flat().length;
  console.log(`${p.name}: ${n}곳`, Object.entries(out[p.id]).map(([k, v]) => `${k}=${v.map((x) => x.name).slice(0, 3).join("/")}`).join(" "));
}
writeFileSync(new URL("public/data/pois.json", root), JSON.stringify({ source: "Wikipedia geosearch (ko, en)", builtAt: new Date().toISOString().slice(0, 10), places: out }, null, 1) + "\n");
console.log("saved public/data/pois.json");
