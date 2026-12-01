// 다트판 애니메이션: 추천 장소가 확률만큼의 칸으로 그려진 판이 돌다가, 뽑힌 칸이 12시에 오게 멈추고 다트가 꽂힌다
// 「동작 줄이기」 설정이면 애니메이션 없이 바로 끝난다

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const short = (s) => (s.length > 6 ? `${s.slice(0, 5)}…` : s);

// 도(°) → 판 위 좌표 (0° = 12시 방향, 시계 방향)
const point = (r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
};

// slices = [{name, p}] — 확률(p)만큼 칸이 크다. 칸이 너무 작으면(18° 미만) 이름을 생략
export function createDartboard(slices) {
  const list = slices.length ? slices : [{ name: "", p: 1 }];
  const total = list.reduce((a, x) => a + x.p, 0) || 1;
  const ranges = [];
  let start = 0;
  for (const x of list) {
    const span = (360 * x.p) / total;
    ranges.push({ name: x.name, start, span });
    start += span;
  }

  const board = svg("svg", { viewBox: "0 0 200 200", class: "board-svg", "aria-hidden": "true" });
  ranges.forEach((r, i) => {
    const [x1, y1] = point(96, r.start);
    const [x2, y2] = point(96, r.start + r.span);
    board.append(r.span >= 359.9
      ? svg("circle", { cx: 100, cy: 100, r: 96, class: "slice a" })
      : svg("path", { d: `M100 100 L${x1} ${y1} A96 96 0 ${r.span > 180 ? 1 : 0} 1 ${x2} ${y2} Z`, class: i % 2 ? "slice b" : "slice a" }));
    if (r.span < 18) return;
    const mid = r.start + r.span / 2;
    const [tx, ty] = point(62, mid);
    const t = svg("text", { x: tx, y: ty, class: "slice-label", transform: `rotate(${mid} ${tx} ${ty})` });
    t.textContent = short(r.name);
    board.append(t);
  });
  board.append(svg("circle", { cx: 100, cy: 100, r: 30, class: "ring-in" }));
  board.append(svg("circle", { cx: 100, cy: 100, r: 10, class: "bull" }));

  const spinner = document.createElement("div");
  spinner.className = "board spinning";
  spinner.append(board);

  const dart = svg("svg", { viewBox: "0 0 60 60", class: "board-dart", "aria-hidden": "true" });
  dart.innerHTML = '<path d="M10 10 L47 47" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><path d="M44 52 L56 56 L52 44 Z" fill="currentColor"/><path d="M10 10 L2 4 L4 14 Z M10 10 L4 2 L14 4 Z" class="fletch"/>';

  const caption = document.createElement("p");
  caption.className = "board-caption";
  caption.setAttribute("aria-live", "polite");

  const el = document.createElement("div");
  el.className = "dartboard";
  const stage = document.createElement("div");
  stage.className = "board-stage";
  stage.append(spinner, dart);
  el.append(stage, caption);

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  return {
    el,
    setCaption(text) { caption.textContent = text; },
    // 1위 이름으로 멈추고 다트를 꽂는다 → 끝나면 resolve
    land(winner) {
      if (!winner) return Promise.resolve();
      const r = ranges.find((x) => x.name === winner) ?? ranges[0];
      caption.textContent = `${winner}에 꽂혔다!`;
      if (reduce) { el.classList.add("landed"); return Promise.resolve(); }
      // 지금 돌던 각도에서 이어서, 2바퀴 더 돌고 1위 칸 가운데가 12시에 오게
      const m = new DOMMatrixReadOnly(getComputedStyle(spinner).transform);
      const now = ((Math.atan2(m.b, m.a) * 180) / Math.PI + 360) % 360;
      const center = r.start + r.span / 2;
      const target = now + 720 + ((((-center - now) % 360) + 360) % 360);
      spinner.classList.remove("spinning");
      spinner.style.transform = `rotate(${now}deg)`;
      void spinner.offsetWidth; // 지금 각도를 먼저 그리게
      spinner.style.transition = "transform 1.2s cubic-bezier(.15,.75,.2,1)";
      spinner.style.transform = `rotate(${target}deg)`;
      return new Promise((resolve) => {
        setTimeout(() => {
          el.classList.add("landed");
          setTimeout(resolve, 750);
        }, 1150);
      });
    },
  };
}
