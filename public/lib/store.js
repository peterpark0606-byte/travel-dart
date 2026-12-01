// 최근 검색 · 즐겨찾기 — 이 기기의 브라우저에만 저장 (서버로 보내지 않음)
// 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서도 앱이 멈추지 않게 모든 읽기·쓰기를 감싼다

export const RECENT_KEY = "travel-dart:recent";
export const FAV_KEY = "travel-dart:favorites";
export const RECENT_MAX = 5;

function read(storage, key, fallback) {
  try {
    const v = JSON.parse(storage?.getItem(key) ?? "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function write(storage, key, value) {
  try {
    storage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// 최근 검색: {query, label, at} — 같은 조건은 맨 앞으로, 최대 5개
export function addRecent(storage, query, label, now = Date.now()) {
  const list = read(storage, RECENT_KEY, []).filter((r) => r && r.query !== query);
  list.unshift({ query, label, at: now });
  write(storage, RECENT_KEY, list.slice(0, RECENT_MAX));
  return list.slice(0, RECENT_MAX);
}

export function getRecent(storage) {
  const list = read(storage, RECENT_KEY, []);
  return Array.isArray(list) ? list.filter((r) => r && typeof r.query === "string" && typeof r.label === "string").slice(0, RECENT_MAX) : [];
}

export function clearRecent(storage) {
  write(storage, RECENT_KEY, []);
}

// 즐겨찾기: 장소 id 목록
export function getFavorites(storage) {
  const list = read(storage, FAV_KEY, []);
  return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
}

export function isFavorite(storage, id) {
  return getFavorites(storage).includes(id);
}

// 켜고 끄기 → 바뀐 뒤 상태(true = 즐겨찾기됨)
export function toggleFavorite(storage, id) {
  const list = getFavorites(storage);
  const on = !list.includes(id);
  write(storage, FAV_KEY, on ? [...list, id] : list.filter((x) => x !== id));
  return on;
}
