// 여행 티켓을 휴대폰 스토리 크기(1080×1920) 이미지로 저장 — 외부 라이브러리 없이 canvas로 그림
// 디자인: 크림 배경 · 검정 외곽선 · 라임(서핑은 아쿠아) 형광펜 · 오렌지 점수 (화면과 같은 MZ 스티커 톤)

const SANS = '"Pretendard Variable", Pretendard, system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

export function drawCard(ctx, data, W = 1080, H = 1920) {
  const paper = data.surf ? "#eaf6fb" : "#f4f1e8";
  const ink = "#111111";
  const muted = "#5e5e58";
  const line = "#111111";
  const accent = data.surf ? "#2f4bff" : "#ff5c39";
  const hi = data.surf ? "#5ce1ff" : "#c8ff3d";
  const X = 96;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(17,17,17,0.08)";
  for (let y = 20; y < H; y += 36) for (let x = 20; x < W; x += 36) ctx.fillRect(x, y, 3, 3);
  ctx.textBaseline = "top";

  // 위: 브랜드 줄
  ctx.fillStyle = ink;
  ctx.font = `700 44px ${SANS}`;
  ctx.fillText("여행 다트", X, 120);
  ctx.fillStyle = muted;
  ctx.font = `500 30px ${MONO}`;
  const pass = data.surf ? "SURF PASS" : "BOARDING PASS";
  ctx.fillText(pass, W - X - ctx.measureText(pass).width, 130);
  rule(ctx, X, 200, W - X, line, 2);

  // 강조 짧은 선 + 장소
  rule(ctx, X, 300, X + 64, ink, 6);
  ctx.font = `900 132px ${SANS}`;
  ctx.fillStyle = hi;
  ctx.fillRect(X - 10, 410, Math.min(W - X * 2 + 20, ctx.measureText(data.title).width + 20), 70);
  ctx.fillStyle = ink;
  const lastY = wrap(ctx, data.title, X, 340, W - X * 2, 156);
  ctx.fillStyle = muted;
  ctx.font = `500 44px ${SANS}`;
  ctx.fillText(data.sub, X, lastY + 180);

  // 점수
  const sy = lastY + 300;
  rule(ctx, X, sy, W - X, ink, 3);
  ctx.fillStyle = muted;
  ctx.font = `500 30px ${MONO}`;
  ctx.fillText("SCORE", X, sy + 34);
  ctx.fillStyle = accent;
  ctx.font = `700 140px ${MONO}`;
  ctx.fillText(String(data.score), X, sy + 80);

  // 정보 줄
  ctx.font = `500 46px ${SANS}`;
  data.lines.forEach((t, i) => {
    const y = sy + 300 + i * 96;
    rule(ctx, X, y - 26, W - X, line, 2);
    ctx.fillStyle = ink;
    ctx.fillText(t, X, y);
  });

  // 바코드 장식 + 출처
  ctx.fillStyle = ink;
  let bx = X;
  for (let i = 0; bx < W - X; i++) {
    const w = [3, 6, 2, 9, 4][i % 5];
    if (i % 2 === 0) ctx.fillRect(bx, H - 250, w, 70);
    bx += w + 4;
  }
  ctx.fillStyle = muted;
  ctx.font = `400 30px ${SANS}`;
  ctx.fillText("실제 예보 · 지난 5년 기록 기반 · Weather data by Open-Meteo.com", X, H - 150);
}

function rule(ctx, x1, y, x2, color, width) {
  ctx.fillStyle = color;
  ctx.fillRect(x1, y, x2 - x1, width);
}

// 글자 단위로 줄바꿈하고 마지막 줄의 y를 돌려준다
function wrap(ctx, text, x, y, maxW, lineH) {
  let line = "";
  let yy = y;
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = ch;
      yy += lineH;
    } else line += ch;
  }
  ctx.fillText(line, x, yy);
  return yy;
}

export async function saveCardImage(data) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  if (document.fonts?.ready) await document.fonts.ready;
  drawCard(canvas.getContext("2d"), data);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const file = new File([blob], `여행다트-${data.title}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "여행 다트" });
      return;
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
