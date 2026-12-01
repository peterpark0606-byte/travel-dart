// 여행 다트 — 화면 동작
// 숫자 계산·일정은 lib/rules.js(테스트 대상), 예보 가져오기는 lib/conditions.js — 서버 없이 정적 사이트(GitHub Pages)로 동작

import { addDays, shortDate, toISO, tripDates } from "./lib/dates.js";
import { loadConditions } from "./lib/conditions.js";
import {
  avg, basicScore, daylightHours, goldenHour, nightsLabel, outfitFor, pickPlanB, pmGrade, rankEntries, round,
  surfDayEval, surfEmoji, surfScore, tripCost, weatherEmoji, wetsuitFor, windDayEval, bestStartDates,
  safetyNotes, surfLevelOk, shortfallEffort, MIN_WAGE,
  buildItinerary, haversineKm, dartSlices, pickSlice, surfReport, SURF_RANGES, TIERS, lodgingKind, waveBody, waveType, flightHours, tzDiffHours, convertKrw, inRegions,
} from "./lib/rules.js";
import { saveCardImage } from "./lib/card-image.js";
import { parseDestinations } from "./lib/places.js";
import { mapLink, bookingLinks } from "./lib/poi.js";
import { createDartboard } from "./lib/dartboard.js";
import { addRecent, clearRecent, getFavorites, getRecent, isFavorite, toggleFavorite } from "./lib/store.js";

// 이 기기 브라우저 저장소 (막혀 있으면 null — 기능만 꺼지고 앱은 그대로)
const LS = (() => { try { return window.localStorage; } catch { return null; } })();

const MAX_DAYS_AHEAD = 365;
const NIGHTS_MIN = 0;
const NIGHTS_MAX = 30;
const BUDGET_MIN = 5;
const BUDGET_MAX = 500;

const $ = (sel) => document.querySelector(sel);
const form = $("#tripForm");
const surfMode = $("#surfMode");
const startDate = $("#startDate");
const nightsInput = $("#nights");
const nightsLabelEl = $("#nightsLabel");
const planned = $("#planned");
const formError = $("#formError");
const rankingBox = $("#ranking");
const topCardBox = $("#topCard");
const submitBtn = form.querySelector("button[type=submit]");

let allPlaces = [];
let COUNTRY = { regions: {}, tzByPlace: {}, countries: {} }; // data/countries.json
const REGION_KEYS = ["kr", "jp", "cn", "sea", "eu", "am", "etc"];
let lastResult = null;
let pendingPick = null; // 공유 링크의 t= (친구가 고른 곳)을 결과가 나온 뒤 펼친다

// ---------- 작은 DOM 도우미 (글은 늘 textContent로 — 외부 글이 코드로 실행되지 않게) ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
// 만 원 단위로 딱 떨어질 때만 「35만원」, 아니면 원 단위까지 (반올림으로 합계가 안 맞아 보이지 않게)
const won = (n) => `${n >= 10000 && n % 10000 === 0 ? n / 10000 + "만" : Math.round(n).toLocaleString("ko-KR")}원`;
// 화면에는 쉬운 말만 — 서버가 준 한국어 안내(fromServer)는 그대로, 나머지 기술 오류는 숨긴다
const serverError = (msg) => Object.assign(new Error(msg), { fromServer: true });
const plainError = (e, fallback = "연결이 잠깐 끊겼어") => (e?.fromServer && e.message ? e.message : fallback);
const tempText = (x) => (Number.isFinite(x) ? Math.round(x) : "?");
// 다트 그림 (고정된 SVG — 외부 글이 들어가지 않음)
function dartSvg(cls) {
  const tpl = document.createElement("template");
  tpl.innerHTML = `<svg class="${cls}" viewBox="0 0 60 60" aria-hidden="true"><path d="M10 10 L47 47" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><path d="M44 52 L56 56 L52 44 Z" fill="currentColor"/><path d="M10 10 L2 4 L4 14 Z M10 10 L4 2 L14 4 Z" fill="var(--accent-2)"/></svg>`;
  return tpl.content.firstElementChild;
}
const tag = (text, kind = "") => h("span", { class: `tag ${kind}` }, text);

// ---------- 입력 ----------
function todayISO() {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return toISO(t);
}

function setupDate() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const toSaturday = (6 - today.getDay() + 7) % 7;
  startDate.min = toISO(today);
  startDate.max = addDays(toISO(today), MAX_DAYS_AHEAD);
  startDate.value = addDays(toISO(today), toSaturday);
}

function updateNightsLabel() {
  const n = nightsInput.value === "" ? NaN : Number(nightsInput.value);
  nightsLabelEl.textContent = Number.isInteger(n) && n >= NIGHTS_MIN && n <= NIGHTS_MAX ? nightsLabel(n) : "—";
}

function fillPlanned() {
  const surf = surfMode.checked;
  const keep = planned.value;
  planned.replaceChildren(h("option", { value: "" }, "없음"));
  // 128곳이라 지역별로 묶고 가나다순으로
  const list = allPlaces.filter((p) => p.type === (surf ? "surf" : "city"));
  for (const key of REGION_KEYS) {
    const ps = list.filter((p) => countryOf(p).region === key).sort((a, b) => a.name.localeCompare(b.name, "ko"));
    if (ps.length) planned.append(h("optgroup", { label: COUNTRY.regions[key] }, ps.map((p) => h("option", { value: p.id }, p.name))));
  }
  const rest = list.filter((p) => !REGION_KEYS.includes(countryOf(p).region)); // 나라 정보를 못 읽었을 때
  planned.append(...rest.map((p) => h("option", { value: p.id }, p.name)));
  planned.value = [...planned.options].some((o) => o.value === keep) ? keep : "";
  // 「언제 갈까?」 장소 목록도 같은 모드로
  const whenPlace = $("#whenPlace");
  const keepWhen = whenPlace.value;
  whenPlace.replaceChildren(...[...planned.children].slice(1).map((n) => n.cloneNode(true)));
  if ([...whenPlace.options].some((o) => o.value === keepWhen)) whenPlace.value = keepWhen;
  $("#whenResult").replaceChildren();
  renderFavs();
}

// ---------- 최근 검색 · 즐겨찾기 ----------
function renderRecent() {
  const box = $("#recentBox");
  const list = getRecent(LS);
  box.hidden = list.length === 0;
  box.replaceChildren(
    h("span", { class: "recent-title" }, "최근"),
    ...list.map((r) => h("button", { type: "button", class: "chip", onclick: () => {
      const q = new URLSearchParams(r.query);
      history.replaceState(null, "", `?${q}`);
      if (applyParams(q)) form.requestSubmit();
    } }, r.label.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?\s*/gu, ""))), // 예전 버전에 저장된 이모지는 빼고 보여 줌
    h("button", { type: "button", class: "clear", "aria-label": "최근 검색 지우기", onclick: () => { clearRecent(LS); renderRecent(); } }, "지우기"),
  );
}

function starButton(place) {
  const on = isFavorite(LS, place.id);
  return h("button", {
    type: "button", class: "star", "aria-pressed": on ? "true" : "false",
    "aria-label": `${place.name} 즐겨찾기${on ? " 해제" : ""}`,
    onclick: (ev) => {
      const now = toggleFavorite(LS, place.id);
      ev.currentTarget.setAttribute("aria-pressed", now ? "true" : "false");
      ev.currentTarget.textContent = now ? "★" : "☆";
      ev.currentTarget.setAttribute("aria-label", `${place.name} 즐겨찾기${now ? " 해제" : ""}`);
      toast(now ? `${place.name} 즐겨찾기 완료! 「언제 갈까?」에서 바로 찾을 수 있어.` : `${place.name}  즐겨찾기에서 뺐어.`);
      renderFavs();
    },
  }, on ? "★" : "☆");
}

// 「언제 갈까?」 위에 지금 모드의 즐겨찾기 장소 — 누르면 바로 좋은 날 찾기
function renderFavs() {
  const box = $("#favBox");
  const type = surfMode.checked ? "surf" : "city";
  const favs = getFavorites(LS).map((id) => allPlaces.find((p) => p.id === id)).filter((p) => p && p.type === type);
  box.hidden = favs.length === 0;
  box.replaceChildren(...favs.map((p) => h("button", { type: "button", class: "chip", onclick: () => {
    $("#whenPlace").value = p.id;
    findBestDates();
  } }, `★ ${p.name}`)));
}

function applyMode() {
  const surf = surfMode.checked;
  document.body.classList.toggle("surf", surf);
  document.querySelector('meta[name="theme-color"]').content = surf ? "#eaf6fb" : "#f4f1e8";
  $("#styleField").hidden = surf;
  $("#surfField").hidden = !surf;
  fillPlanned();
}

function readInput() {
  const data = new FormData(form);
  const surf = surfMode.checked;
  return {
    mode: surf ? "surf" : "basic",
    budgetKrw: Number(data.get("budget")) * 10000,
    startDate: data.get("startDate"),
    nights: data.get("nights") === "" ? NaN : Number(data.get("nights")), // 빈 칸을 0박으로 착각하지 않게
    regions: data.getAll("region"),
    tier: TIERS[data.get("tier")] ? data.get("tier") : "normal",
    styles: surf ? [] : data.getAll("styles"),
    surfLevel: surf ? data.get("surfLevel") : null,
    planned: data.get("planned") || null,
  };
}

function validate(input) {
  const budgetMan = input.budgetKrw / 10000;
  if (!Number.isFinite(budgetMan) || budgetMan < BUDGET_MIN || budgetMan > BUDGET_MAX) return `예산은 ${BUDGET_MIN}~${BUDGET_MAX}만 원 사이로 넣어 줘!`;
  if (!input.startDate || input.startDate < startDate.min || input.startDate > startDate.max) return "출발일은 오늘부터 1년 안으로 골라 줘!";
  if (!Number.isInteger(input.nights) || input.nights < NIGHTS_MIN || input.nights > NIGHTS_MAX) return `기간은 ${NIGHTS_MIN}~${NIGHTS_MAX}박 사이로 넣어 줘!`;
  return null;
}

// ---------- 링크 공유: 조건을 주소에 담기 (개인정보 없음) ----------
function inputToParams(input) {
  const q = new URLSearchParams({ b: input.budgetKrw / 10000, d: input.startDate, n: input.nights, a: input.regions.join(",") });
  if (input.mode === "surf") { q.set("m", "surf"); q.set("l", input.surfLevel); }
  else q.set("s", input.styles.join(","));
  if (input.planned) q.set("p", input.planned);
  if (input.tier !== "normal") q.set("c", input.tier);
  return q;
}

function applyParams(q) {
  if (!q.has("d")) return false;
  surfMode.checked = q.get("m") === "surf";
  if (q.has("b")) $("#budget").value = q.get("b");
  startDate.value = q.get("d");
  if (q.has("n")) nightsInput.value = q.get("n");
  const setRadio = (name, v) => { const r = form.querySelector(`input[name=${name}][value="${CSS.escape(v ?? "")}"]`); if (r) r.checked = true; };
  // 예전 링크(a=domestic|overseas|all)도 그대로 열리게
  const a = q.get("a") ?? "all";
  const regions = a === "all" ? [] : a === "domestic" ? ["kr"] : a === "overseas" ? REGION_KEYS.slice(1) : a.split(",");
  form.querySelectorAll("input[name=region]").forEach((c) => { c.checked = regions.includes(c.value); });
  setRadio("surfLevel", q.get("l"));
  setRadio("tier", q.get("c") ?? "normal");
  if (q.has("s")) {
    const s = q.get("s").split(",");
    form.querySelectorAll("input[name=styles]").forEach((c) => { c.checked = s.includes(c.value); });
  }
  applyMode();
  if (q.has("p")) planned.value = q.get("p");
  pendingPick = q.get("t");
  updateNightsLabel();
  return true;
}

// ---------- 계산 ----------
function buildEntries(places, cond, input, flights) {
  const surf = input.mode === "surf";
  return places.map((place) => {
    const c = cond.byId.get(place.id);
    const pm = pmGrade(c.air?.pm25);
    let score;
    let dayEvals = null;
    if (surf) {
      dayEvals = c.surfDays.map((d, i) => {
        const light = daylightHours(c.days[i]?.sunrise, c.days[i]?.sunset);
        return {
          date: d.date, source: d.source, years: d.years, seaTemp: d.seaTemp,
          ...surfDayEval(d.hours, input.surfLevel, light),
          wind: windDayEval(c.windDays?.[i] ?? [], place.beach_facing_deg_est, light),
          hours: d.hours,
          report: d.source === "forecast" ? surfReport(d.hours, place.beach_facing_deg_est) : null,
        };
      });
      const s = surfScore(dayEvals);
      score = s == null ? null : Math.max(0, s - (pm?.penalty ?? 0));
    } else {
      score = basicScore(c.days.filter((d) => d.source !== "none"), place.styles, input.styles, pm);
    }
    const flight = place.domestic ? null : flights[place.airport] ?? null;
    const levelOk = surf ? surfLevelOk(place, input.surfLevel) : true;
    return { place, score, levelOk, cost: tripCost(place, input.nights, { surf, flight, tier: input.tier }), days: c.days, dayEvals, pm, air: c.air };
  });
}

function sourceCounts(entry) {
  const list = entry.dayEvals ?? entry.days;
  return {
    forecast: list.filter((d) => d.source === "forecast").length,
    climate: list.filter((d) => d.source === "climate").length,
  };
}

function summary(entry) {
  if (entry.dayEvals) {
    const v = entry.dayEvals.filter((d) => d.fit != null);
    const firstWindow = v.find((d) => d.window);
    return {
      wave: round(avg(v.map((d) => d.avgHeight)), 1),
      period: round(avg(v.map((d) => d.avgPeriod)), 1),
      hours: Math.round(v.reduce((a, d) => a + d.suitableHours, 0)),
      window: firstWindow ? `${shortDate(firstWindow.date)} ${pad(firstWindow.window.from)}~${pad(firstWindow.window.to)}시` : null,
      seaTemp: round(avg(entry.dayEvals.map((d) => d.seaTemp)), 1),
      wind: windSummary(v.map((d) => d.wind).filter(Boolean)),
    };
  }
  const d = entry.days.filter((x) => x.source !== "none");
  return { rain: round(avg(d.map((x) => x.rainProb))), tMax: round(avg(d.map((x) => x.tMax)), 1) };
}
const pad = (n) => String(n).padStart(2, "0");

function windSummary(winds) {
  if (!winds.length) return null;
  const good = avg(winds.map((w) => w.good));
  const bad = avg(winds.map((w) => w.bad));
  return good >= 0.6 ? { emoji: "좋음", label: "오프쇼어·약한 바람" } : bad >= 0.4 ? { emoji: "나쁨", label: "온쇼어 강풍" } : { emoji: "보통", label: "바람 보통" };
}


// ---------- 그리기: 순위 ----------
const reveal = (nodes) => nodes.filter(Boolean).map((n, i) => (n.style.setProperty("--i", i), n));

function renderRanking(result) {
  const { input, ranked, over, noData, planB, errors, flightNote, candidates, unfit = [] } = result;
  const surf = input.mode === "surf";
  const box = [];

  if (errors.length) box.push(h("p", { class: "notice warn" }, `일부 데이터를 못 가져왔어: ${errors.join(" · ")}`));
  if (planB) box.push(renderPlanB(planB, input));

  if (!ranked.length) {
    box.push(h("p", { class: "notice" }, allNoData(result)
      ? "날씨·파도 데이터를 하나도 못 가져왔어. 인터넷 연결을 확인하고 잠깐 뒤에 다시 던져 줘!"
      : "이 예산으론 갈 곳이 없어 😭 예산이나 기간을 바꿔 봐!"));
    if (!allNoData(result)) box.push(saveTip(input));
  } else {
    box.push(h("div", { class: "dart-bar" },
      h("p", {}, h("b", {}, `추천 ${Math.min(ranked.length, 10)}곳`), " · 카드를 누르면 그곳 티켓·코스·지도가 열려."),
      h("button", { type: "button", class: "ghost hot", id: "dartBtn", onclick: throwDart }, "🎯 고민되면 다트!")));
    box.push(h("div", { id: "dartStage" }));
    box.push(h("ol", { class: "rank-list reveal" }, reveal(ranked.slice(0, 10).map((e, i) => {
      const s = summary(e);
      const src = sourceCounts(e);
      const firstDay = surf ? e.dayEvals[0] : e.days[0];
      const icon = surf ? surfEmoji(firstDay, input.surfLevel) : weatherEmoji(firstDay);
      return h("li", {
        class: `rank-item${i === 0 ? " top" : ""}${i === (result.pick ?? 0) ? " selected" : ""}`,
        tabindex: "0", role: "button", "aria-label": `${i + 1}위 ${e.place.name} 티켓 보기`,
        onclick: (ev) => { if (!ev.target.closest(".star")) selectPlace(i, true); },
        onkeydown: (ev) => { if ((ev.key === "Enter" || ev.key === " ") && !ev.target.closest(".star")) { ev.preventDefault(); selectPlace(i, true); } },
      },
        h("span", { class: "medal" }, String(i + 1).padStart(2, "0")),
        h("div", { class: "rank-body" },
          h("div", { class: "rank-name" }, h("span", { class: "rank-title" }, e.place.name), tag(COUNTRY.regions[countryOf(e.place).region] ?? "해외", "plain")),
          h("p", { class: "rank-meta strong" },
            surf
              ? `파도 ${s.wave ?? "?"}m · ${s.period ?? "?"}초 · 맞는 파도 ${s.hours}시간${s.wind ? ` · 바람 ${s.wind.emoji}` : ""}`
              : `강수 ${s.rain ?? "?"}% · 최고 ${s.tMax ?? "?"}°C`,
            e.pm ? ` · 미세먼지 ${e.pm.label}` : ""),
          e.place.domestic ? null : h("p", { class: "rank-meta" }, `✈ 약 ${flightHours(e.place)}시간 · 시차 ${tzText(e.place, input.startDate)} · ${countryOf(e.place).visa}`),
          h("p", { class: "rank-meta" },
            `1인 ${won(e.cost.total)} `,
            tag(!e.cost.transportReal ? "추정" : e.cost.transportExact ? "항공권 실제" : "항공권 그 달 최저가", e.cost.transportReal ? "real" : "plain"), " ",
            ...safetyNotes(e.place.note).map((n) => [tag(n, "warn"), " "]),
            src.forecast ? tag(`예보 ${src.forecast}일`, "fc") : "", " ",
            src.climate ? tag(`평년 ${src.climate}일`, "cl") : "")),
        h("div", { class: "rank-side" }, h("div", { class: "score-ring", role: "img", "aria-label": `${e.score}점` }, h("span", {}, e.score)), starButton(e.place)));
    }))));
  }

  if (over) box.push(h("div", { class: "notice" }, h("p", {}, `${won(over.short)}만 더 있으면 ${over.place.name}(${over.score}점)도 갈 수 있어!`), effortLine(over.short), ranked.length ? saveTip(input) : null));
  if (unfit.length) box.push(h("p", { class: "muted small" }, `${input.surfLevel} 실력엔 안 맞아서 뺀 곳: ${unfit.map((e) => e.place.name).join(", ")}`));
  if (noData.length && !allNoData(result)) box.push(h("p", { class: "muted small" }, `데이터가 없어 빠진 곳: ${noData.map((e) => e.place.name).join(", ")}`));
  if (flightNote) box.push(h("p", { class: "muted small" }, flightNote));
  box.push(h("p", { class: "muted small" }, "예보 = 진짜 예보 · 평년 = 지난 5년 같은 날짜의 실제 기록 (경향이지 예보는 아냐)"));

  box.push(h("details", { class: "data-table" },
    h("summary", {}, `후보 장소 ${candidates.length}곳 데이터 보기`),
    h("div", { class: "table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, ["장소", surf ? "실력" : "스타일", "교통(왕복)", "숙소/박", "하루 경비", ...(surf ? ["렌트/일"] : [])].map((t) => h("th", {}, t)))),
      h("tbody", {}, candidates.map((p) => h("tr", {},
        h("td", {}, `${p.name}${p.domestic ? "" : " (해외)"}`),
        h("td", {}, (surf ? p.surf_level : p.styles).join("·")),
        h("td", { class: "num" }, won(p.transport_roundtrip_krw_est)),
        h("td", { class: "num" }, won(p.lodging_per_night_krw_est)),
        h("td", { class: "num" }, won(p.daily_cost_krw_est)),
        surf ? h("td", { class: "num" }, won(p.surf_rental_per_day_krw_est)) : null))))),
    h("p", { class: "muted small" }, "금액은 전부 1인 기준 추정값이야. 해외 교통은 실제 항공권을 가져오면 그 값으로 바뀌어.")));

  rankingBox.replaceChildren(...box);
}

// 목록에서 한 곳 고르기 → 그곳 티켓을 펼치고, 공유 링크에도 담는다
function selectPlace(i, scroll = false) {
  const r = lastResult;
  if (!r?.ranked[i]) return;
  renderTopCard(r, i);
  rankingBox.querySelectorAll(".rank-item").forEach((li, j) => li.classList.toggle("selected", j === i));
  const q = new URLSearchParams(location.search);
  q.set("t", r.ranked[i].place.id);
  history.replaceState(null, "", `?${q}`);
  if (scroll) $("#topCardTitle").scrollIntoView({ behavior: "smooth", block: "start" });
}

// 보조 다트: 추천 10곳 중 점수가 높을수록 큰 칸 → 확률로 하나 (바로 전 결과는 제외)
let throwing = false;
async function throwDart() {
  const r = lastResult;
  if (!r || throwing) return;
  const slices = dartSlices(r.ranked, r.lastDartId);
  if (!slices.length) return;
  throwing = true;
  $("#dartBtn")?.setAttribute("disabled", "");
  const picked = pickSlice(slices);
  const board = createDartboard(slices);
  const stage = $("#dartStage");
  stage.replaceChildren(board.el);
  stage.scrollIntoView({ behavior: "smooth", block: "center" });
  board.setCaption("두구두구…");
  try {
    await new Promise((res) => setTimeout(res, 900)); // 판이 도는 걸 잠깐 보여 주고
    await board.land(picked.name);
    board.setCaption(`${picked.name}에 꽂혔다! (꽂힐 확률 ${Math.round(picked.p * 100)}%)`);
    r.lastDartId = picked.id;
    await new Promise((res) => setTimeout(res, 500));
    selectPlace(r.ranked.findIndex((e) => e.place.id === picked.id), true);
  } finally {
    throwing = false;
    $("#dartBtn")?.removeAttribute("disabled");
  }
}

// 후보 전부 데이터가 없으면 「예산 부족」이 아니라 「데이터를 못 가져옴」
const allNoData = (r) => r.ranked.length === 0 && r.noData.length > 0 && r.noData.length === r.entries.filter((e) => e.levelOk !== false).length;

// 부족한 돈을 알바 시간 · 커피 잔 수로 (최저시급 기준)
// 예산이 빠듯하면: 최저가 모드(찜질방·게하·캡슐)로 바꿔서 바로 다시 추천
function saveTip(input) {
  if (input.tier === "save") return null;
  return h("p", { class: "effort" }, "💡 최저가 모드(찜질방·게하·캡슐 + 편의점 밥)로 바꾸면 훨씬 싸져 ",
    h("button", { type: "button", class: "ghost hot", onclick: () => { form.querySelector('input[name=tier][value="save"]').checked = true; form.requestSubmit(); } }, "💸 최저가 모드로 다시 추천"));
}

function effortLine(shortKrw, prefix = "") {
  const e = shortfallEffort(shortKrw);
  if (!e) return null;
  return h("p", { class: "effort" },
    prefix,
    h("b", {}, `알바 ${e.hours}시간`), ` (최저시급 ${MIN_WAGE.krw.toLocaleString("ko-KR")}원) 이면 OK · 아니면 `,
    h("b", {}, `커피 ${e.coffees}잔`), " 참기");
}

function renderPlanB(pb, input) {
  const surf = input.mode === "surf";
  if (pb.status === "best") return h("p", { class: "notice good" }, `${pb.chosen.place.name}, 지금 조건에서 1위야. 그대로 떠나도 돼!`);
  if (pb.status === "keep") return h("p", { class: "notice" }, `${pb.chosen.place.name}보다 확 나은 곳은 없어. 원래 계획대로 가도 OK!`);
  const why = {
    level: `${input.surfLevel}에겐 어려운 스팟이야 (${pb.chosen.place.surf_level.join("·")}용)`,
    budget: `예산을 ${won(pb.chosen.cost.total - input.budgetKrw)} 넘어`,
    nodata: "데이터를 못 가져왔어",
    conditions: surf ? "실력에 맞는 파도가 별로 없어" : `비 올 확률이 평균 ${summary(pb.chosen).rain ?? "?"}%야`,
  }[pb.reason];
  if (pb.status === "stuck") {
    return h("div", { class: "planb" },
      h("p", { class: "planb-title" }, "PLAN B"),
      h("p", {}, `${pb.chosen.place.name}: ${why}`),
      pb.reason === "budget" ? effortLine(pb.chosen.cost.total - input.budgetKrw, "원래대로 가려면 ") : null,
      h("p", {}, h("strong", {}, "대신 갈 만한 곳도 아직 없어."), pb.reason === "nodata" ? " 잠깐 뒤에 다시 던져 봐!" : " 예산이나 기간을 바꿔서 다시 던져 봐!"));
  }
  const diff = pb.costDiff === 0 ? "경비 같음" : `경비 ${pb.costDiff > 0 ? "+" : "−"}${won(Math.abs(pb.costDiff))}`;
  return h("div", { class: "planb" },
    h("p", { class: "planb-title" }, "PLAN B"),
    h("p", {}, `${pb.chosen.place.name}: ${why}${pb.chosen.score != null ? ` (${pb.chosen.score}점)` : ""}`),
    h("p", {}, h("strong", {}, `→ ${pb.alt.place.name} ${pb.alt.score}점`), ` · ${pb.alt.distanceKm}km · ${diff}`),
    pb.reason === "budget" ? effortLine(pb.chosen.cost.total - input.budgetKrw, `${pb.chosen.place.name} 그대로 가려면 `) : null);
}

// ---------- 그리기: 여행 티켓 (탑승권) ----------
function renderTopCard(result, pick = 0) {
  const { input, ranked } = result;
  const top = ranked[pick];
  if (!top) {
    topCardBox.replaceChildren(h("div", { class: "card glass" }, h("p", { class: "placeholder" }, allNoData(result)
      ? "데이터를 못 가져와서 티켓을 못 만들었어. 잠깐 뒤에 다시 던져 줘!"
      : "예산 안에 드는 곳이 없어서 티켓을 못 만들었어. 예산이나 기간을 바꿔 봐!")));
    return;
  }
  result.pick = pick;
  const surf = input.mode === "surf";
  const s = summary(top);
  const dates = tripDates(input.startDate, input.nights);
  const gold = goldenHour(top.days[0]?.sunrise, top.days[0]?.sunset);
  const apparent = avg(top.days.map((d) => avg([d.appMax, d.appMin])));
  const c = top.cost;
  const overseas = !top.place.domestic;

  const head = h("div", { class: "ticket-head" },
    h("div", { class: "ticket-brand" }, h("span", {}, surf ? "SURF PASS" : "BOARDING PASS"), h("span", {}, `#${pick + 1} · 여행 다트`)),
    h("div", { class: "route" },
      h("div", {}, h("span", { class: overseas ? "code" : "code name" }, overseas ? "ICN" : "서울"), h("span", { class: "city" }, overseas ? "인천" : "출발")),
      h("span", { class: "plane", "aria-hidden": "true" }, "→"),
      h("div", { class: "end" }, h("span", { class: overseas ? "code" : "code name" }, overseas ? top.place.airport : top.place.name), h("span", { class: "city" }, overseas ? top.place.name : "도착"))),
    h("dl", { class: "ticket-info" },
      ...[["DATE", shortDate(input.startDate)], ["TRIP", nightsLabel(input.nights)], ["SCORE", `${top.score}점`], ["1인", won(c.total)]]
        .map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))));

  const costRows = [
    [overseas ? "왕복 항공" : "왕복 교통", c.transport, c.transportReal ? c.transportNote : "추정"],
    [`숙소 × ${input.nights}박 · ${lodgingKind(input.tier, top.place.country)}`, c.lodging, "추정"],
    [`경비 × ${input.nights + 1}일${input.tier === "save" ? " · 편의점·시장" : ""}`, c.daily, "추정"],
    ...(surf ? [[`서핑 × ${input.nights + 1}일`, c.rental, "추정"]] : []),
  ];

  const days = h("ul", { class: "days", "aria-label": "날짜별 날씨" }, dates.map((date, i) => {
    const w = top.days[i];
    const sd = top.dayEvals?.[i];
    const src = (surf ? sd?.source : w?.source) ?? "none";
    const emoji = surf ? surfEmoji(sd, input.surfLevel) : weatherEmoji(w);
    const value = surf
      ? sd?.fit != null ? `${sd.avgHeight}m · ${sd.avgPeriod}초` : "정보 없음"
      : w && w.source !== "none" ? `${w.rainProb ?? "?"}% · ${tempText(w.tMin)}~${tempText(w.tMax)}°` : "정보 없음";
    const srcLabel = src === "forecast" ? "예보" : src === "climate" ? "평년" : "";
    const windowLabel = !surf || sd?.fit == null ? "" : sd.window ? `입수 ${pad(sd.window.from)}~${pad(sd.window.to)}시` : "추천 입수 시간 없음";
    return h("li", { class: "day" }, h("div", { class: "d" }, shortDate(date)), h("div", { class: "e" }, emoji), h("div", { class: "v" }, value),
      h("div", { class: "s" }, srcLabel), windowLabel ? h("div", { class: "s" }, windowLabel) : null);
  }));

  const extras = h("ul", { class: "extras" },
    surf && s.seaTemp != null ? h("li", {}, `수온 ${s.seaTemp}°C · 웻슈트`, h("b", {}, wetsuitFor(s.seaTemp))) : null,
    surf && s.wind ? h("li", {}, "바람 (해변 방향 추정)", h("b", {}, s.wind.label)) : null,
    apparent != null ? h("li", {}, `체감 ${round(apparent, 1)}°C · 옷차림`, h("b", {}, outfitFor(apparent))) : null,
    top.pm ? h("li", {}, "미세먼지 (예보)", h("b", {}, `${top.pm.label} · ${top.air.pm25}㎍/㎥`)) : h("li", {}, "미세먼지", h("b", {}, "예보 없음 (5일 앞까지만)")),
    gold ? h("li", {}, "골든아워", h("b", {}, `저녁 ${gold.evening}`), h("span", { class: "muted small" }, `아침 ${gold.morning}`)) : null);

  const mapBox = h("div", { class: "ticket-map", role: "img", "aria-label": `${top.place.name} 주변 지도` });
  const itinBox = h("div", { class: "itinerary", "aria-live": "polite" },
    h("p", { class: "muted small" }, "날씨 보고 코스 짜는 중…"),
    h("div", { class: "skeleton" }), h("div", { class: "skeleton", style: "width:80%" }), h("div", { class: "skeleton", style: "width:60%" }));

  const links = bookingLinks({ place: top.place, startDate: input.startDate, endDate: addDays(input.startDate, input.nights), tier: input.tier });
  const linkRow = (title, list) => list.length ? h("div", { class: "book-row" }, h("span", { class: "book-title" }, title),
    ...list.map((x) => h("a", { class: "link-btn", href: x.href, target: "_blank", rel: "noopener noreferrer" }, `${x.site} ↗`))) : null;
  const bookBox = h("section", { class: "book", "aria-label": "실제 가격 확인·예약" },
    h("h3", {}, "🔗 실제 가격 확인 · 예약"),
    linkRow(overseas ? "✈ 항공권" : "🚆 교통", links.transport),
    linkRow("🛏 숙소", links.stay),
    h("p", { class: "muted small" }, "위 경비는 추정값이야. 링크를 누르면 날짜·1인이 미리 채워진 실제 가격이 나와. (이 앱은 예약·수수료와 상관없어)"));

  topCardBox.replaceChildren(h("article", { class: "ticket reveal" }, ...reveal([
    head,
    h("div", { class: "perf", "aria-hidden": "true" }, h("span", { class: "hole" })),
    h("div", { class: "ticket-body" },
      h("table", { class: "cost-table" }, h("tbody", {},
        costRows.map(([k, v, note]) => h("tr", {}, h("td", {}, k), h("td", { class: "num" }, won(v)), h("td", {}, tag(note, note.startsWith("실제") ? "real" : "plain")))),
        h("tr", { class: "total" }, h("td", {}, "합계 (1인)"), h("td", { class: "num" }, won(c.total)), h("td", {}, tag("예산 안", "real"))))),
      bookBox,
      ...safetyNotes(top.place.note).map((n) => h("p", { class: "notice warn" }, `안전 · ${n} — 바닥이 딱딱해서 넘어지면 다칠 수 있어. 현지 강사에게 꼭 물어봐!`)),
      days,
      extras,
      surf ? surferReport(top, input) : null,
      overseas ? prepCheck(top.place, input) : null,
      mapBox,
      h("p", { class: "map-note" }, "지도 © OpenStreetMap · 장소: 위키백과 · 핀 번호 = 코스 순서"),
      itinBox,
      h("div", { class: "actions" },
        ranked.length > 1 ? h("button", { type: "button", class: "ghost hot wide", onclick: throwDart }, "🎯 고민되면 다트 던지기 (추천 10곳 중)") : null,
        h("button", { type: "button", class: "ghost", onclick: shareLink }, "링크 공유"),
        h("button", { type: "button", class: "ghost", onclick: () => saveCardImage(cardData(result)) }, "이미지 저장")),
      h("div", { class: "barcode", "aria-hidden": "true" }),
      h("p", { class: "muted small" }, "옷차림·웻슈트는 일반적인 기준이야. 현지 상황이랑 안전 수칙은 꼭 같이 확인해!")),
  ])));

  loadItinerary(top, input, itinBox, mapBox, result);
}

// ---------- 서퍼 리포트: 시간별 파도 막대 + 너울·풍파·방향·물때 (예보 날만) ----------
function surferReport(top, input) {
  const level = input.surfLevel;
  const [lo, hi] = SURF_RANGES[level];
  const days = (top.dayEvals ?? []).filter((d) => d.report);
  if (!days.length) return h("p", { class: "muted small" }, "🌊 서퍼 리포트(파도 종류·물때)는 예보가 있는 날(약 9일 앞)만 나와. 지금은 지난 5년 기록으로 봤어.");
  const max = Math.max(hi, ...days.flatMap((d) => d.hours.map((x) => x.height)));
  const FACING = { 정면: "해변 정면으로 와서 파도가 잘 들어와", 비스듬: "조금 비스듬히 와. 파도가 살짝 작아질 수 있어", 막힘: "해변 뒤쪽에서 와서 파도가 거의 안 들어올 수 있어" };
  // 그날 한 줄 판정 (숫자는 위 규칙 그대로, 말만 쉽게)
  const verdict = (d) => d.window
    ? `👍 ${level}한테 딱 좋은 날 · ${pad(d.window.from)}~${pad(d.window.to)}시 추천`
    : d.maxHeight > hi ? `⚠️ ${level}한테는 파도가 커. 구경하거나 강습으로만`
    : `😴 파도가 작아서 타기 어려워. 롱보드 연습이나 쉬는 날`;
  return h("section", { class: "surf-report", "aria-label": "서퍼 리포트" },
    h("h3", {}, "🌊 서퍼 리포트"),
    h("p", { class: "muted small" }, `${level} 기준으로 딱 맞는 파도는 ${lo}~${hi}m (${waveBody(lo)}~${waveBody(hi)} 높이)야.`),
    ...days.map((d) => {
      const r = d.report;
      const type = waveType(r.swellP);
      const body = waveBody(d.avgHeight);
      const calm = r.windWaveH != null && r.windWaveH < 0.1;
      return h("div", { class: "sr-day" },
        h("p", { class: "sr-date" }, shortDate(d.date)),
        h("p", { class: "sr-verdict" }, verdict(d)),
        h("p", { class: "sr-line" }, `${body} 높이 (${d.avgHeight}m) · ${type.name}${r.clean ? ` · 면 ${r.clean}` : ""}${d.wind?.label ? ` · ${d.wind.label}` : ""}`),
        h("div", { class: "sr-bars", role: "img", "aria-label": `시간별 파도 ${d.hours.map((x) => `${x.hour}시 ${x.height}m`).join(", ")}` },
          d.hours.map((x) => h("span", { class: `bar${x.height >= lo && x.height <= hi ? " ok" : x.height > hi ? " big" : ""}`, style: `height:${Math.max(6, (x.height / max) * 100)}%`, title: `${x.hour}시 ${x.height}m` },
            x.hour % 3 === 0 ? h("i", {}, x.height.toFixed(1)) : null))),
        h("div", { class: "sr-hours", "aria-hidden": "true" }, d.hours.map((x) => h("span", {}, x.hour % 3 === 0 ? `${x.hour}시` : ""))),
        h("ul", { class: "sr-facts" },
          h("li", {}, "파도 종류", h("b", {}, `${type.name} · ${r.swellP}초 간격`), h("span", {}, type.desc)),
          h("li", {}, "어디서 오나", h("b", {}, `${r.from}쪽에서 (${r.swellH}m)`), h("span", {}, r.facing ? FACING[r.facing] : "")),
          h("li", {}, "파도 면", h("b", {}, calm ? "잔물결 거의 없음" : `잔물결 ${r.windWaveH ?? "?"}m`),
            h("span", {}, r.clean === "깔끔" ? "물 표면이 매끈해서 타기 편해" : r.clean === "지저분" ? "바람 때문에 물결이 엉켜서 타기 어려워" : "조금 울퉁불퉁하지만 탈 만해")),
          h("li", {}, "물때 (낮)", h("b", {}, r.tides.length ? r.tides.map((t) => `${t.kind} ${pad(t.hour)}시`).join(" · ") : "큰 변화 없음"),
            h("span", {}, `바닷물 높이 차이 ${r.tideRange ?? "?"}m. 만조·간조 앞뒤로 파도 모양이 바뀌어`))));
    }),
    h("p", { class: "muted small" }, "막대 = 06~18시 시간별 파도 높이 (초록 = 내 실력에 딱, 주황 = 큼, 회색 = 작음). 물때는 모델 값이라 현지 물때표와 몇십 분 다를 수 있어."),
    h("details", { class: "sr-help" }, h("summary", {}, "서핑 처음이야? 용어 풀이"),
      h("dl", {},
        ...[["너울", "멀리 바다에서 바람이 만들어 건너온 파도. 서핑은 주로 이걸 타"],
          ["주기 (초)", "파도와 파도 사이 시간. 길수록 힘 있고 가지런해 (8초 미만 약함 · 11초 이상 힘 좋음)"],
          ["잔물결 (풍파)", "해변 근처 바람이 만든 자잘한 물결. 많으면 파도 면이 지저분해져"],
          ["면이 깔끔하다", "파도 표면이 매끈한 상태. 바다에서 육지로 부는 바람이 약할 때"],
          ["오프쇼어", "육지에서 바다로 부는 바람. 파도를 세워 줘서 서퍼가 제일 좋아해"],
          ["만조 · 간조", "바닷물이 가장 찼을 때 · 가장 빠졌을 때. 해변마다 잘 되는 물때가 달라서 현지 샵에 물어보면 좋아"],
          ["추천 시간", "내 실력에 맞는 파도가 3시간 넘게 이어지는 해 떠 있는 시간"]]
          .flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))));
}

// ---------- 여행 준비 체크 (해외): 비행·시차·비자·전압·환율 ----------
const countryOf = (place) => COUNTRY.countries[place.country] ?? {};
function tzText(place, dateISO) {
  const tz = COUNTRY.tzByPlace[place.id] ?? countryOf(place).tz;
  if (!tz) return "?";
  const d = tzDiffHours(tz, dateISO);
  return d === 0 ? "없음" : `${d > 0 ? "+" : "−"}${Math.abs(d)}시간`;
}

let ratesPromise = null; // 환율은 한 번만 (open.er-api.com, 키 없음, 하루 한 번 갱신)
function loadRates() {
  ratesPromise ??= fetch("https://open.er-api.com/v6/latest/KRW")
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j?.result === "success" ? j : null))
    .catch(() => null);
  return ratesPromise;
}

function prepCheck(place, input) {
  const c = countryOf(place);
  const fx = h("b", {}, "불러오는 중…");
  const daily = place.daily_cost_krw_est;
  loadRates().then((j) => {
    const rate = j?.rates?.[c.cur];
    const v = convertKrw(100000, rate);
    fx.textContent = v == null ? "환율을 못 가져왔어" : `10만 원 ≈ ${v.toLocaleString("ko-KR")} ${c.cur}`;
    if (v != null) fx.after(h("span", { class: "muted small" }, `하루 경비(추정) ${won(daily)} ≈ ${convertKrw(daily, rate).toLocaleString("ko-KR")} ${c.cur} · ${new Date(j.time_last_update_unix * 1000).toLocaleDateString("ko-KR")} 기준, 수수료 빼고`));
  });
  return h("section", { class: "prep", "aria-label": "여행 준비 체크" },
    h("h3", {}, `✅ 여행 준비 체크 · ${c.name ?? place.country}`),
    h("ul", { class: "extras" },
      h("li", {}, "비행 (직항 기준 추정)", h("b", {}, `약 ${flightHours(place)}시간`)),
      h("li", {}, `시차 (${shortDate(input.startDate)})`, h("b", {}, tzText(place, input.startDate))),
      h("li", {}, "비자 (한국 여권)", h("b", {}, c.visa ?? "확인 필요")),
      h("li", {}, "전압·콘센트", h("b", {}, c.plug ?? "확인 필요")),
      h("li", { class: "wide" }, "환율 (실시간)", fx)),
    h("p", { class: "muted small" }, `비자·입국 규정은 자주 바뀌어 (${COUNTRY.asOf ?? ""} 기준 요약). 출발 전에 `,
      h("a", { href: "https://www.0404.go.kr/", target: "_blank", rel: "noopener noreferrer" }, "외교부 해외안전여행"), "에서 꼭 확인해!"));
}

function cardData(result) {
  const top = result.ranked[result.pick ?? 0];
  const s = summary(top);
  const surf = result.input.mode === "surf";
  const others = result.ranked.filter((e) => e !== top).slice(0, 2);
  return {
    title: top.place.name,
    sub: `${shortDate(result.input.startDate)} 출발 · ${nightsLabel(result.input.nights)}`,
    score: top.score,
    lines: [
      surf ? `파도 ${s.wave ?? "?"}m · 주기 ${s.period ?? "?"}초` : `강수 ${s.rain ?? "?"}% · 최고 ${s.tMax ?? "?"}°C`,
      surf && s.window ? `입수 ${s.window}` : null,
      surf && s.seaTemp != null ? `웻슈트 ${wetsuitFor(s.seaTemp)}` : null,
      `1인 ${won(top.cost.total)}`,
      ...others.map((e, i) => `${String(i + 2).padStart(2, "0")}  ${e.place.name} ${e.score}점`),
    ].filter(Boolean),
    surf,
  };
}

// 근처 실제 장소 (scripts/build-pois.mjs가 위키백과에서 미리 모아 둔 파일) — 한 번만 읽는다
let poiData = null;
async function loadPois() {
  if (!poiData) {
    try {
      const res = await fetch("data/pois.json");
      poiData = res.ok ? (await res.json()).places ?? {} : {};
    } catch {
      poiData = {};
    }
  }
  return poiData;
}

async function loadItinerary(top, input, box, mapBox, result) {
  const pois = (await loadPois())[top.place.id] ?? {};
  const it = buildItinerary({
    name: top.place.name, dates: tripDates(input.startDate, input.nights), days: top.days,
    surfDays: top.dayEvals ?? null, styles: input.styles, surfLevel: input.surfLevel, pois,
  });
  renderItinerary(it, top, input, box);
  drawMap(mapBox, top, it, result);
}

// 티켓 지도: 1위 장소(큰 핀) + 코스 장소(번호 핀) + 2·3위(흰 핀). 지도 라이브러리를 못 불러오면 칸을 숨긴다
function drawMap(box, top, it, result) {
  const L = window.L;
  if (!L || !box.isConnected) { box.hidden = true; box.nextElementSibling?.setAttribute("hidden", ""); return; }
  const map = L.map(box, { scrollWheelZoom: false, attributionControl: true, zoomControl: true });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const pin = (cls, text) => L.divIcon({ className: "", html: `<div class="map-pin ${cls}">${text}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
  const pts = [[top.place.lat, top.place.lon]];
  L.marker(pts[0], { icon: pin("main", "★"), title: top.place.name }).addTo(map).bindTooltip(`1위 ${top.place.name}`);
  let no = 0;
  const seen = new Set();
  for (const d of it.days) for (const x of d.items) {
    if (!x.poi || seen.has(x.poi.name)) continue;
    seen.add(x.poi.name);
    no += 1;
    pts.push([x.poi.lat, x.poi.lon]);
    L.marker([x.poi.lat, x.poi.lon], { icon: pin("", no), title: x.poi.name }).addTo(map).bindTooltip(`${no}. ${x.poi.name}`);
  }
  // 2·3위는 가까울 때만 (해외 장소까지 넣으면 지도가 너무 넓어짐)
  for (const [i, e] of result.ranked.slice(1, 3).entries()) {
    if (e.place.domestic !== top.place.domestic || haversineKm(top.place, e.place) > 300) continue;
    pts.push([e.place.lat, e.place.lon]);
    L.marker([e.place.lat, e.place.lon], { icon: pin("other", `${i + 2}위`), title: e.place.name }).addTo(map).bindTooltip(`${i + 2}위 ${e.place.name}`);
  }
  if (pts.length > 1) map.fitBounds(pts, { padding: [28, 28], maxZoom: 14 });
  else map.setView(pts[0], 12);
}

// AI(Gemini) 일정은 서버가 필요해 정적 사이트에선 뺐어. 예전 코드는 Git 커밋 cd570b3에 있음

// 코스 한 줄 옆 「지도」 — 장소 핀(좌표) 또는 「부산 맛집」 같은 검색 (국내 카카오맵, 해외 구글맵)
function itemLink(x, top) {
  if (!x?.poi && !x?.search) return null;
  return h("a", {
    class: "map-link", target: "_blank", rel: "noopener noreferrer",
    href: mapLink(x.poi ?? { query: x.search }, top.place.domestic),
    "aria-label": `${x.text} 지도에서 보기`,
  }, x.poi ? "지도" : "찾기");
}

function renderItinerary(it, top, input, box, model = null) {
  const parts = [];
  if (it.summary) parts.push(h("p", { class: "itin-summary" }, it.summary));
  parts.push(h("ol", { class: "itin-days" }, it.days.map((d) =>
    h("li", {}, h("strong", {}, shortDate(d.date)), h("ul", {}, d.items.map((x) => h("li", {}, x.text ?? x, itemLink(x, top)))), d.tip ? h("p", { class: "muted small" }, d.tip) : null))));
  if (input.nights + 1 > 7) parts.push(h("p", { class: "muted small" }, "8일째부터는 자유 일정으로 비워 뒀어."));
  if (it.caution) parts.push(h("p", { class: "notice" }, `주의 · ${it.caution}`));
  // 2회차 정산기 check_total: AI가 옮긴 경비 합계가 코드 계산과 같은지 (규칙 일정은 경비가 없음)
  const sum = it.budget.reduce((a, b) => a + b.krw, 0);
  if (it.budget.length && sum !== top.cost.total) {
    parts.push(h("p", { class: "notice warn" }, `일정 글의 경비 합계(${won(sum)})가 실제 계산(${won(top.cost.total)})이랑 달라. 위 경비표를 기준으로 봐!`));
  }
  parts.push(h("p", { class: "muted small" }, model ? `일정 글: ${model} · 가게·숙소 이름은 직접 한 번 더 확인해!` : "날씨·스타일에 맞춘 추천 코스야. 가게·숙소는 직접 골라 봐!"));
  box.replaceChildren(...parts);
}


// ---------- 언제 갈까? (장소를 정하면 가장 좋은 출발일) ----------
const FINDER_DAYS = 16; // 날씨 예보 기간. 서핑은 파도 예보가 있는 날만 점수가 생김(약 9~10일)

async function findBestDates() {
  const box = $("#whenResult");
  const input = readInput();
  const error = validate(input);
  if (error) { box.replaceChildren(h("p", { class: "error" }, error)); return; }
  const place = allPlaces.find((p) => p.id === $("#whenPlace").value);
  if (!place) return;
  const surf = input.mode === "surf";
  const today = todayISO();
  const dates = tripDates(today, FINDER_DAYS - 1);
  box.replaceChildren(h("div", { class: "skeleton" }), h("div", { class: "skeleton", style: "width:70%" }));
  try {
    const cond = await loadConditions({ places: [place], dates, todayISO: today, surf });
    const c = cond.byId.get(place.id);
    // 날짜마다 점수 — 실제 예보가 있는 날만 (평년으로 고르면 「좋은 날」이 아니라 「보통 날」이 되므로)
    const dayScores = dates.map((date, i) => {
      if (surf) {
        const d = c.surfDays[i];
        if (d.source !== "forecast") return { date, score: null };
        const light = daylightHours(c.days[i]?.sunrise, c.days[i]?.sunset);
        const ev = { ...surfDayEval(d.hours, input.surfLevel, light), wind: windDayEval(c.windDays?.[i] ?? [], place.beach_facing_deg_est, light) };
        return { date, score: surfScore([ev]), emoji: surfEmoji(ev, input.surfLevel) };
      }
      const w = c.days[i];
      if (w.source !== "forecast") return { date, score: null };
      return { date, score: basicScore([w], place.styles, input.styles), emoji: weatherEmoji(w) };
    });
    const { all, best } = bestStartDates(dayScores, input.nights);
    if (!best.length) {
      box.replaceChildren(h("p", { class: "notice" }, `${nightsLabel(input.nights)} 전체에 실제 예보가 있는 날이 없어. 기간을 줄여 봐!${surf ? " (파도 예보는 9일쯤 앞까지만 있어)" : ""}`));
      return;
    }
    const maxScore = Math.max(...all.map((x) => x.score), 1);
    box.replaceChildren(
      h("ol", { class: "best-dates reveal" }, reveal(best.map((b, i) => h("li", { class: "best-date" },
        h("span", { class: "medal" }, String(i + 1).padStart(2, "0")),
        h("div", {},
          h("div", { class: "when-date" }, `${shortDate(b.date)} 출발`),
          h("div", { class: "when-days", "aria-label": "날짜별 상태" }, b.days.map((d) => d.emoji).join(""), h("span", { class: "tag" }, `${b.score}점`))),
        h("button", { type: "button", class: "ghost", onclick: () => throwOnDate(place, b.date) }, "이 날로")) ))),
      h("div", { class: "date-bars", role: "img", "aria-label": "출발일별 점수" }, all.map((x) =>
        h("div", { class: `bar${x.date === best[0].date ? " best" : ""}`, title: `${shortDate(x.date)} ${x.score}점` },
          h("div", { class: "fill", style: `height:${Math.max(4, (x.score / maxScore) * 100)}%` }),
          h("div", { class: "lbl" }, x.date.slice(8))))),
      h("p", { class: "muted small" }, `실제 예보 ${surf ? "(파도·바람)" : "(날씨)"}로만 계산했어. 막대 = 그날 출발하면 받는 점수.`),
    );
  } catch (e) {
    box.replaceChildren(h("p", { class: "notice warn" }, `날짜를 못 찾았어 (${plainError(e)}). 잠깐 뒤에 다시 눌러 줘!`));
  }
}

// 찾은 날짜로 다시 추천받기 (원래 가려던 곳도 그 장소로)
function throwOnDate(place, date) {
  startDate.value = date;
  planned.value = place.id;
  form.requestSubmit();
}

// ---------- 공유 ----------
async function shareLink() {
  const url = location.href;
  try {
    if (navigator.share) await navigator.share({ title: "여행 다트", text: "이 조건으로 어디 갈지 골라 봤어!", url });
    else {
      await navigator.clipboard.writeText(url);
      toast("링크 복사 완료! 단톡방에 붙여 넣어 봐 👀");
    }
  } catch (e) {
    if (e?.name !== "AbortError") toast("링크 복사가 안 됐어. 주소창 주소를 복사해 줘!");
  }
}

function toast(msg) {
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

// ---------- 실행 ----------
async function loadPlaces() {
  const res = await fetch("data/destinations.csv");
  if (!res.ok) throw serverError("장소 데이터를 못 읽었어");
  allPlaces = parseDestinations(await res.text()).places;
  const c = await fetch("data/countries.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (c) COUNTRY = c; // 못 읽으면 나라 정보만 빠지고 추천은 그대로
}

async function run(input) {
  const surf = input.mode === "surf";
  const candidates = allPlaces.filter(
    (p) => p.type === (surf ? "surf" : "city") && inRegions(p, COUNTRY.countries, input.regions),
  );
  submitBtn.disabled = true;
  submitBtn.classList.add("throwing");
  rankingBox.replaceChildren(h("div", { class: "loader" }, h("p", {}, `${candidates.length}곳의 실제 예보랑 지난 5년 기록 모으는 중…`), h("div", { class: "progress", role: "progressbar", "aria-label": "불러오는 중" })));
  rankingBox.scrollIntoView({ behavior: "smooth", block: "start" });
  topCardBox.replaceChildren(h("div", { class: "card glass" }, h("div", { class: "skeleton" }), h("div", { class: "skeleton", style: "width:70%" })));
  try {
    const dates = tripDates(input.startDate, input.nights);
    const cond = await loadConditions({ places: candidates, dates, todayISO: todayISO(), surf });
    // shortcut: 항공권 실제 가격은 토큰이 필요해 정적 사이트에선 추정값만, 서버 배포 때 /api/flights 다시 연결
    const flights = { prices: {}, note: candidates.some((p) => !p.domestic) ? "항공권은 추정값이야 (실제 가격 연결 전)" : null };
    const entries = buildEntries(candidates, cond, input, flights.prices);
    // 서핑: 고른 실력에 안 맞는 스팟은 순위에서 뺀다 (안전)
    const unfit = entries.filter((e) => e.levelOk === false);
    const { ranked, over, noData } = rankEntries(entries.filter((e) => e.levelOk !== false), input.budgetKrw);
    const planB = input.planned ? pickPlanB(input.planned, entries, ranked, input.budgetKrw) : null;
    lastResult = { input, candidates, entries, unfit, ranked, over, noData, planB, errors: cond.errors, flightNote: flights.note };
    lastResult.pick = Math.max(0, ranked.findIndex((e) => e.place.id === pendingPick));
    pendingPick = null;
    renderRanking(lastResult);
    selectPlace(lastResult.pick); // 티켓을 펼치고 공유 링크에도 담는다
    const label = `${surf ? "서핑" : "여행"} ${shortDate(input.startDate)} · ${nightsLabel(input.nights)}${ranked[0] ? ` → ${ranked[0].place.name}` : ""}`;
    addRecent(LS, inputToParams(input).toString(), label);
    renderRecent();
    $("#rankingTitle").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    rankingBox.replaceChildren(h("p", { class: "notice warn" }, `앗, 문제가 생겼어 (${plainError(e)}). 잠깐 뒤에 다시 던져 줘!`));
    topCardBox.replaceChildren(h("div", { class: "card glass" }, h("p", { class: "placeholder" }, "1위 장소의 경비·날씨·일정이 탑승권으로 나와!")));
  } finally {
    submitBtn.disabled = false;
    submitBtn.classList.remove("throwing");
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const input = readInput();
  const error = validate(input);
  formError.hidden = !error;
  formError.textContent = error ?? "";
  if (error) return;
  history.replaceState(null, "", `?${inputToParams(input)}`);
  run(input);
});

surfMode.addEventListener("change", applyMode);
$("#whenBtn").addEventListener("click", findBestDates);

// 빠른 날짜: 이번 주말·다음 주말(토 출발 1박), 한 달 뒤(3박)
document.querySelectorAll(".chip[data-quick]").forEach((chip) => {
  chip.addEventListener("click", () => {
    const today = todayISO();
    const toSat = (6 - new Date().getDay() + 7) % 7;
    const plan = {
      weekend: [addDays(today, toSat), 1],
      nextweekend: [addDays(today, toSat + 7), 1],
      month: [addDays(today, 30), 3],
    }[chip.dataset.quick];
    startDate.value = plan[0];
    nightsInput.value = plan[1];
    updateNightsLabel();
  });
});
nightsInput.addEventListener("input", updateNightsLabel);
document.querySelectorAll(".stepper .step").forEach((btn) => {
  btn.addEventListener("click", () => {
    const n = Number(nightsInput.value) || 0;
    nightsInput.value = Math.min(NIGHTS_MAX, Math.max(NIGHTS_MIN, n + Number(btn.dataset.step)));
    updateNightsLabel();
  });
});

// ---------- 앱 설치 (PWA) ----------
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {}); // 설치 기능이 없어도 웹은 그대로 동작
}
let installEvent = null;
const installBtn = $("#installBtn");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvent = e;
  installBtn.hidden = false;
});
installBtn.addEventListener("click", async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => null);
  installEvent = null;
  installBtn.hidden = true;
});
window.addEventListener("appinstalled", () => { installBtn.hidden = true; toast("설치 완료! 홈 화면에서 열어 봐."); });
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $("#iosHint").hidden = false;

setupDate();
updateNightsLabel();
renderRecent();
try {
  await loadPlaces();
  applyMode();
  const q = new URLSearchParams(location.search);
  if (applyParams(q)) form.requestSubmit(); // 공유 링크로 들어오면 바로 결과
} catch (e) {
  formError.hidden = false;
  formError.textContent = `장소 데이터를 못 불러왔어 (${plainError(e)}). 새로고침해 줘!`;
}
