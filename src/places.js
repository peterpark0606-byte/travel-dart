// 장소 CSV 글을 검사해 장소 객체로 바꾼다 (파일 읽기와 분리 — 단위 테스트 대상)

const NUMBER_COLUMNS = [
  "lat",
  "lon",
  "transport_roundtrip_krw_est",
  "lodging_per_night_krw_est",
  "daily_cost_krw_est",
  "surf_rental_per_day_krw_est",
  "beach_facing_deg_est", // 해변이 바다 쪽으로 바라보는 방위(0=북, 90=동) — 바람 판정용 추정값
];

// 따옴표로 감싼 칸("a,b")도 읽는 작은 CSV 해석기
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

const toNumber = (v) => (v === "" || v == null ? null : Number(v));
const toList = (v) => (v ? v.split("|").map((s) => s.trim()).filter(Boolean) : []);

// 한 줄을 검사해서 쓸 수 있으면 장소 객체, 아니면 문제 설명을 돌려준다
function toPlace(record) {
  const place = { ...record };
  for (const col of NUMBER_COLUMNS) place[col] = toNumber(record[col]);
  place.styles = toList(record.styles);
  place.surf_level = toList(record.surf_level);
  place.airport = record.airport || null;
  place.domestic = record.country === "KR";

  const problems = [];
  if (!place.id || !place.name) problems.push("id·name 없음");
  if (!["city", "surf"].includes(place.type)) problems.push(`type이 이상함(${place.type})`);
  for (const col of ["lat", "lon", "transport_roundtrip_krw_est", "lodging_per_night_krw_est", "daily_cost_krw_est"]) {
    if (!Number.isFinite(place[col])) problems.push(`${col} 숫자 아님`);
  }
  if (place.type === "surf") {
    if (!Number.isFinite(place.surf_rental_per_day_krw_est)) problems.push("서핑 렌트비 없음");
    if (place.surf_level.length === 0) problems.push("서핑 실력 없음");
    const f = place.beach_facing_deg_est;
    if (!(Number.isFinite(f) && f >= 0 && f < 360)) problems.push("해변 방향(0~359) 없음");
  }
  if (!place.domestic && !place.airport) problems.push("해외인데 공항 코드 없음");
  return problems.length ? { problems } : { place };
}

export function parseDestinations(csvText) {
  const [header, ...lines] = parseCsv(csvText);
  const places = [];
  const skipped = [];
  lines.forEach((cells, i) => {
    const record = Object.fromEntries(header.map((h, j) => [h.trim(), (cells[j] ?? "").trim()]));
    const { place, problems } = toPlace(record);
    if (place) places.push(place);
    else skipped.push({ line: i + 2, id: record.id || "?", problems }); // +2: 머리줄과 1부터 세기
  });
  return { places, skipped };
}
