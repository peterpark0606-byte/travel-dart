// 최근 검색·즐겨찾기 저장 테스트 (가짜 저장소)
import { test } from "node:test";
import assert from "node:assert/strict";
import { addRecent, clearRecent, getFavorites, getRecent, isFavorite, RECENT_KEY, toggleFavorite } from "../public/lib/store.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m };
};

test("최근 검색: 같은 조건은 맨 앞으로, 최대 5개", () => {
  const s = memory();
  for (let i = 1; i <= 6; i++) addRecent(s, `q${i}`, `L${i}`, i);
  assert.deepEqual(getRecent(s).map((r) => r.query), ["q6", "q5", "q4", "q3", "q2"]);
  addRecent(s, "q3", "L3 again", 99);
  assert.deepEqual(getRecent(s).map((r) => r.query), ["q3", "q6", "q5", "q4", "q2"]);
  assert.equal(getRecent(s)[0].label, "L3 again");
  clearRecent(s);
  assert.deepEqual(getRecent(s), []);
});

test("즐겨찾기 켜고 끄기", () => {
  const s = memory();
  assert.equal(toggleFavorite(s, "yangyang_jukdo"), true);
  assert.equal(isFavorite(s, "yangyang_jukdo"), true);
  toggleFavorite(s, "busan");
  assert.deepEqual(getFavorites(s), ["yangyang_jukdo", "busan"]);
  assert.equal(toggleFavorite(s, "yangyang_jukdo"), false);
  assert.deepEqual(getFavorites(s), ["busan"]);
});

test("저장소가 깨졌거나 막혀 있어도 멈추지 않음", () => {
  const broken = memory();
  broken.setItem(RECENT_KEY, "{깨진 JSON");
  assert.deepEqual(getRecent(broken), []);
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.deepEqual(getRecent(blocked), []);
  assert.deepEqual(addRecent(blocked, "q", "L").length, 1); // 저장은 실패해도 결과는 돌려줌
  assert.equal(toggleFavorite(blocked, "x"), true);
  assert.deepEqual(getFavorites(null), []);
  const weird = memory();
  weird.setItem(RECENT_KEY, JSON.stringify([{ query: 1 }, null, { query: "ok", label: "L" }]));
  assert.deepEqual(getRecent(weird).map((r) => r.query), ["ok"]);
});
