// 서버 보호(호출 제한·지문) 단위 테스트
import { test } from "node:test";
import assert from "node:assert/strict";
import { allow, clientKey, fingerprint, memoryLimiter } from "../src/guard.js";

const req = (ip) => new Request("https://x.test/api/itinerary", { headers: ip ? { "cf-connecting-ip": ip } : {} });

test("메모리 제한기: 60초에 3번까지, 시간이 지나면 다시 허용", async () => {
  let t = 0;
  const lim = memoryLimiter(3, 60, () => t);
  for (let i = 0; i < 3; i++) assert.equal((await lim.limit({ key: "a" })).success, true);
  assert.equal((await lim.limit({ key: "a" })).success, false);
  assert.equal((await lim.limit({ key: "b" })).success, true); // 다른 사람은 따로
  t = 61_000;
  assert.equal((await lim.limit({ key: "a" })).success, true);
});

test("Cloudflare 바인딩이 있으면 그걸 쓰고, IP별 열쇠를 넘긴다", async () => {
  const keys = [];
  const env = { ITIN_LIMITER: { limit: async ({ key }) => (keys.push(key), { success: keys.length <= 1 }) } };
  assert.equal(await allow(env, "itinerary", req("1.2.3.4")), true);
  assert.equal(await allow(env, "itinerary", req("1.2.3.4")), false);
  assert.deepEqual(keys, ["itinerary:1.2.3.4", "itinerary:1.2.3.4"]);
});

test("바인딩이 없으면 메모리 제한기(일정 1분 10번)로", async () => {
  const results = [];
  for (let i = 0; i < 11; i++) results.push(await allow({}, "itinerary", req("9.9.9.9")));
  assert.equal(results.filter(Boolean).length, 10);
  assert.equal(results.at(-1), false);
});

test("제한기가 고장 나면 서비스는 계속(허용)", async () => {
  const env = { FLIGHT_LIMITER: { limit: async () => { throw new Error("down"); } } };
  assert.equal(await allow(env, "flights", req("5.5.5.5")), true);
});

test("IP 열쇠와 요청 지문", async () => {
  assert.equal(clientKey(req("1.1.1.1")), "1.1.1.1");
  assert.equal(clientKey(req()), "local");
  const a = await fingerprint('{"a":1}');
  assert.equal(a.length, 32);
  assert.equal(a, await fingerprint('{"a":1}'));
  assert.notEqual(a, await fingerprint('{"a":2}'));
});
