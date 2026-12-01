// 서버 보호: 호출 횟수 제한 + 같은 일정 요청은 저장해 둔 답 재사용
// (누가 반복 호출해 Gemini 한도·항공권 토큰 한도를 바닥내지 못하게)

export const LIMITS = {
  itinerary: { binding: "ITIN_LIMITER", limit: 10, periodSec: 60 }, // 1분에 10번 (사람이 누르기엔 충분)
  flights: { binding: "FLIGHT_LIMITER", limit: 20, periodSec: 60 },
};

// Cloudflare 바인딩이 없을 때(테스트·다른 환경) 쓰는 메모리 제한기 — 서버 인스턴스 하나 안에서만 유효
export function memoryLimiter(limit, periodSec, now = () => Date.now()) {
  const hits = new Map();
  return {
    async limit({ key }) {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((x) => t - x < periodSec * 1000);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { success: false };
      }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 5000) hits.delete(hits.keys().next().value); // 메모리 무한 증가 방지
      return { success: true };
    },
  };
}

const fallbacks = new Map();

export function clientKey(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

// true = 통과, false = 너무 많음
export async function allow(env, kind, request) {
  const cfg = LIMITS[kind];
  let limiter = env?.[cfg.binding];
  if (!limiter?.limit) {
    if (!fallbacks.has(kind)) fallbacks.set(kind, memoryLimiter(cfg.limit, cfg.periodSec));
    limiter = fallbacks.get(kind);
  }
  try {
    const { success } = await limiter.limit({ key: `${kind}:${clientKey(request)}` });
    return success;
  } catch {
    return true; // 제한기 자체가 고장 나면 서비스는 계속
  }
}

// 요청 본문 → 짧은 지문(SHA-256 앞 32자) — 캐시 열쇠
export async function fingerprint(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
