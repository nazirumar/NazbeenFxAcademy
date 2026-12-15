/**
 * Manual visual asset generator for Nazbeen Academy.
 *
 * Everything is deterministic SVG geometry rendered with sharp. No external
 * image service, no generated text other than the SVG <text> nodes we control,
 * no fake screenshots, no people, no money, no profit claims.
 *
 * Sources: assets/visual-sources/svg and assets/visual-sources/png
 * Optimized web assets: public/images subfolders (plus SVG where appropriate)
 */

import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const C = {
  bg: "#0B0D10",
  surface: "#141920",
  surface2: "#202833",
  emerald: "#65D6AC",
  text: "#F3F5F7",
  muted: "#98A4B3",
  border: "#28313B",
};

const SOURCE_SVG = path.join("assets", "visual-sources", "svg");
const SOURCE_PNG = path.join("assets", "visual-sources", "png");
const PUBLIC_IMAGES = path.join("public", "images");

for (const dir of [SOURCE_SVG, SOURCE_PNG, PUBLIC_IMAGES]) {
  fs.mkdirSync(dir, { recursive: true });
}

function rng(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function round(n) {
  return Math.round(n * 100) / 100;
}

function text(x, y, value, options = {}) {
  const {
    size = 24,
    weight = 500,
    fill = C.text,
    spacing = 0,
    anchor = "start",
    family = "Arial, Helvetica, sans-serif",
    opacity = 1,
  } = options;
  return `<text x="${round(x)}" y="${round(y)}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" letter-spacing="${spacing}" text-anchor="${anchor}" opacity="${opacity}">${value}</text>`;
}

function panel(x, y, w, h, options = {}) {
  const { rx = 16, fill = C.surface, stroke = C.border, opacity = 1, strokeOpacity = 1 } = options;
  return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${rx}" fill="${fill}" opacity="${opacity}" stroke="${stroke}" stroke-opacity="${strokeOpacity}"/>`;
}

function line(x1, y1, x2, y2, options = {}) {
  const { stroke = C.emerald, width = 2, opacity = 1, dash = "", cap = "round" } = options;
  return `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" stroke="${stroke}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="${cap}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

function circle(cx, cy, r, options = {}) {
  const { fill = "none", stroke = C.emerald, width = 2, opacity = 1, dash = "" } = options;
  return `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-opacity="${opacity}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

function svgCurve(d, options = {}) {
  const {
    fill = "none",
    stroke = C.emerald,
    width = 2,
    opacity = 1,
    dash = "",
    cap = "round",
    join = "round",
  } = options;
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="${cap}" stroke-linejoin="${join}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

/** Abstract N built from disciplined candlestick geometry. */
function emblem(cx, cy, size, options = {}) {
  const { opacity = 1, stroke = C.emerald, fill = C.emerald } = options;
  const s = size / 100;
  return `<g transform="translate(${round(cx)} ${round(cy)}) scale(${round(s)})" opacity="${opacity}">
    ${line(-30, -38, -30, -18, { stroke, width: 6 })}
    ${line(-30, 18, -30, 38, { stroke, width: 6 })}
    ${line(30, -38, 30, -14, { stroke, width: 6 })}
    ${line(30, 20, 30, 38, { stroke, width: 6 })}
    <rect x="-39" y="-18" width="18" height="36" rx="3" fill="${fill}"/>
    <rect x="21" y="-14" width="18" height="34" rx="3" fill="${fill}" opacity="0.92"/>
    ${line(-21, 30, 21, -30, { stroke, width: 7 })}
  </g>`;
}

function frame(w, h, options = {}) {
  const {
    grid = true,
    glow = true,
    glowX = w * 0.7,
    glowY = h * 0.42,
    glowR = Math.max(w, h) * 0.55,
    vignette = true,
  } = options;
  return {
    open: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.bg}"/>
      <stop offset="1" stop-color="${C.surface}"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop offset="0" stop-color="${C.emerald}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${C.emerald}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette">
      <stop offset="0.55" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.42"/>
    </radialGradient>
    <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse">
      <path d="M64 0H0V64" fill="none" stroke="${C.border}" stroke-width="1" stroke-opacity="0.38"/>
      <circle cx="0" cy="0" r="1.25" fill="${C.emerald}" fill-opacity="0.18"/>
    </pattern>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  ${glow ? `<circle cx="${round(glowX)}" cy="${round(glowY)}" r="${round(glowR)}" fill="url(#glow)"/>` : ""}
  ${grid ? `<rect width="${w}" height="${h}" fill="url(#grid)" opacity="0.62"/>` : ""}
  ${vignette ? `<rect width="${w}" height="${h}" fill="url(#vignette)"/>` : ""}`,
    close: `</svg>`,
  };
}

/** Candlestick series inside a box. */
function candles(x, y, w, h, count, seed, options = {}) {
  const r = rng(seed);
  const step = w / count;
  const { trend = 0.45, opacity = 1, bodyWidth = 0.5 } = options;
  let out = `<g opacity="${opacity}">`;
  let prev = h * (1 - trend);
  for (let i = 0; i < count; i += 1) {
    const cx = x + step * (i + 0.5);
    const drift = (r() - 0.5) * h * 0.16;
    const close = Math.max(h * 0.14, Math.min(h * 0.86, prev + drift + (trend - 0.5) * h * 0.08));
    const open = prev;
    const up = close < open;
    const top = Math.min(open, close);
    const bottom = Math.max(open, close);
    const bodyH = Math.max(h * 0.035, bottom - top);
    const wickTop = top - r() * h * 0.09;
    const wickBottom = bottom + r() * h * 0.09;
    const color = up ? C.emerald : C.muted;
    out += line(cx, y + wickTop, cx, y + wickBottom, {
      stroke: color,
      width: Math.max(1, step * 0.05),
      opacity: up ? 0.95 : 0.42,
    });
    out += `<rect x="${round(cx - step * bodyWidth * 0.5)}" y="${round(y + top)}" width="${round(step * bodyWidth)}" height="${round(bodyH)}" rx="${round(step * 0.08)}" fill="${color}" opacity="${up ? 0.92 : 0.38}"/>`;
    prev = close;
  }
  out += `</g>`;
  return out;
}

function network(x, y, w, h, seed = 7, count = 9) {
  const r = rng(seed);
  const nodes = Array.from({ length: count }, (_, i) => ({
    x: x + w * (0.1 + r() * 0.8),
    y: y + h * (0.12 + r() * 0.76),
    r: 6 + r() * 8,
  }));
  let out = `<g>`;
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist < w * 0.46)
        out += line(a.x, a.y, b.x, b.y, { stroke: C.emerald, width: 1.2, opacity: 0.2 });
    }
  }
  for (const n of nodes) {
    out += circle(n.x, n.y, n.r, { stroke: C.emerald, width: 2, opacity: 0.65 });
    out += circle(n.x, n.y, n.r * 0.34, { fill: C.emerald, stroke: "none", opacity: 0.85 });
  }
  out += `</g>`;
  return out;
}

function zones(x, y, w, h, seed = 3) {
  const r = rng(seed);
  let out = `<g>`;
  for (let i = 0; i < 4; i += 1) {
    const zy = y + h * (0.12 + i * 0.2);
    const zh = h * (0.06 + r() * 0.06);
    out += `<rect x="${round(x + w * 0.08)}" y="${round(zy)}" width="${round(w * (0.62 + r() * 0.28))}" height="${round(zh)}" rx="6" fill="${C.emerald}" fill-opacity="${0.05 + i * 0.015}" stroke="${C.emerald}" stroke-opacity="0.24"/>`;
  }
  out += candles(x + w * 0.14, y + h * 0.08, w * 0.72, h * 0.78, 13, seed + 20, { trend: 0.62 });
  out += line(x + w * 0.06, y + h * 0.72, x + w * 0.94, y + h * 0.72, {
    stroke: C.muted,
    width: 1.5,
    opacity: 0.32,
    dash: "8 10",
  });
  out += `</g>`;
  return out;
}

function balance(x, y, w, h) {
  const cx = x + w / 2;
  const top = y + h * 0.18;
  const bottom = y + h * 0.82;
  let out = `<g>`;
  out += line(cx, top, cx, bottom, { stroke: C.emerald, width: 4, opacity: 0.8 });
  out += line(cx, top, cx, top + h * 0.08, { stroke: C.emerald, width: 5 });
  out += line(x + w * 0.12, top, x + w * 0.88, top, { stroke: C.emerald, width: 3, opacity: 0.8 });
  for (const side of [-1, 1]) {
    const px = cx + side * w * 0.34;
    out += line(px, top, px - side * w * 0.1, top + h * 0.3, {
      stroke: C.emerald,
      width: 1.5,
      opacity: 0.45,
    });
    out += line(px, top, px + side * w * 0.1, top + h * 0.3, {
      stroke: C.emerald,
      width: 1.5,
      opacity: 0.45,
    });
    out += svgCurve(
      `M${round(px - w * 0.12)} ${round(top + h * 0.3)} Q${round(px)} ${round(top + h * 0.42)} ${round(px + w * 0.12)} ${round(top + h * 0.3)}`,
      { stroke: C.emerald, width: 2, opacity: 0.7 },
    );
  }
  out += svgCurve(
    `M${round(x + w * 0.18)} ${round(bottom)} L${round(x + w * 0.42)} ${round(bottom - h * 0.18)} L${round(x + w * 0.66)} ${round(bottom - h * 0.1)} L${round(x + w * 0.86)} ${round(bottom - h * 0.34)}`,
    { stroke: C.emerald, width: 3, opacity: 0.55 },
  );
  out += `</g>`;
  return out;
}

function flow(x, y, w, h, seed = 5) {
  const r = rng(seed);
  const nodes = [
    { x: x + w * 0.16, y: y + h * 0.22 },
    { x: x + w * 0.5, y: y + h * 0.14 },
    { x: x + w * 0.84, y: y + h * 0.28 },
    { x: x + w * 0.32, y: y + h * 0.68 },
    { x: x + w * 0.68, y: y + h * 0.76 },
  ];
  let out = `<g>`;
  for (let i = 0; i < nodes.length - 1; i += 1) {
    out += line(nodes[i].x, nodes[i].y, nodes[i + 1].x, nodes[i + 1].y, {
      stroke: C.emerald,
      width: 2,
      opacity: 0.4,
    });
    out += circle((nodes[i].x + nodes[i + 1].x) / 2, (nodes[i].y + nodes[i + 1].y) / 2, 3, {
      fill: C.emerald,
      stroke: "none",
      opacity: 0.7,
    });
  }
  nodes.forEach((n, i) => {
    const rr = 16 + r() * 10;
    out += circle(n.x, n.y, rr, { stroke: C.emerald, width: 2, opacity: 0.65 });
    out += circle(n.x, n.y, rr * 0.35, { fill: C.emerald, stroke: "none", opacity: 0.8 });
  });
  out += `</g>`;
  return out;
}

function monitor(x, y, w, h, seed = 11) {
  let out = `<g>`;
  out += panel(x, y, w, h, { rx: 18, fill: C.surface2, stroke: C.border });
  out += panel(x + w * 0.06, y + h * 0.1, w * 0.88, h * 0.72, {
    rx: 10,
    fill: C.bg,
    stroke: C.border,
    opacity: 0.95,
  });
  out += candles(x + w * 0.1, y + h * 0.16, w * 0.8, h * 0.55, 16, seed, {
    trend: 0.6,
    opacity: 0.85,
  });
  out += line(x + w * 0.06, y + h * 0.88, x + w * 0.94, y + h * 0.88, {
    stroke: C.emerald,
    width: 2,
    opacity: 0.35,
  });
  out += `</g>`;
  return out;
}

function courseArt(kind, x, y, w, h, seed) {
  switch (kind) {
    case "forex":
      return network(x, y, w, h, seed, 11);
    case "price":
      return `<g>${candles(x + w * 0.08, y + h * 0.1, w * 0.84, h * 0.72, 15, seed, { trend: 0.66 })}
        ${line(x + w * 0.06, y + h * 0.78, x + w * 0.94, y + h * 0.78, { stroke: C.muted, width: 2, opacity: 0.35, dash: "10 12" })}
        ${line(x + w * 0.06, y + h * 0.34, x + w * 0.94, y + h * 0.34, { stroke: C.emerald, width: 2, opacity: 0.28, dash: "10 12" })}</g>`;
    case "smc":
      return zones(x, y, w, h, seed);
    case "ict":
      return `<g>${zones(x, y, w, h, seed + 4)}
        ${svgCurve(`M${round(x + w * 0.2)} ${round(y + h * 0.72)} L${round(x + w * 0.5)} ${round(y + h * 0.42)} L${round(x + w * 0.78)} ${round(y + h * 0.46)}`, { stroke: C.emerald, width: 3, opacity: 0.75 })}
        ${circle(x + w * 0.78, y + h * 0.46, 7, { fill: C.emerald, stroke: "none" })}</g>`;
    case "risk":
      return balance(x, y, w, h);
    case "strategy":
      return flow(x, y, w, h, seed);
    default:
      return network(x, y, w, h, seed, 8);
  }
}

function courseCover(kind, seed) {
  const w = 1600;
  const h = 1000;
  const f = frame(w, h, { glowX: w * 0.76, glowY: h * 0.44, glowR: w * 0.42 });
  const artX = w * 0.5;
  const artY = h * 0.13;
  const artW = w * 0.44;
  const artH = h * 0.74;
  return `${f.open}
    ${panel(0, 0, w * 0.43, h, { rx: 0, fill: C.bg, stroke: C.bg, opacity: 0.72 })}
    ${courseArt(kind, artX, artY, artW, artH, seed)}
    ${line(w * 0.46, h * 0.18, w * 0.46, h * 0.82, { stroke: C.emerald, width: 2, opacity: 0.22 })}
  ${f.close}`;
}

function resourceThumb(kind, seed) {
  const s = 1024;
  const f = frame(s, s, { glowX: s * 0.58, glowY: s * 0.44, glowR: s * 0.48 });
  return `${f.open}
    ${courseArt(kind, s * 0.16, s * 0.16, s * 0.68, s * 0.68, seed)}
    ${circle(s / 2, s / 2, s * 0.4, { stroke: C.emerald, width: 1.5, opacity: 0.12 })}
  ${f.close}`;
}

function heroDesktop() {
  const w = 1600;
  const h = 1000;
  const f = frame(w, h, { glowX: w * 0.78, glowY: h * 0.4, glowR: w * 0.4 });
  return `${f.open}
    ${panel(w * 0.54, h * 0.18, w * 0.38, h * 0.6, { rx: 26, fill: C.surface, stroke: C.border })}
    ${monitor(w * 0.57, h * 0.24, w * 0.32, h * 0.38, 21)}
    ${panel(w * 0.52, h * 0.64, w * 0.42, h * 0.13, { rx: 14, fill: C.surface2, stroke: C.border })}
    ${line(w * 0.56, h * 0.7, w * 0.9, h * 0.7, { stroke: C.emerald, width: 2, opacity: 0.3 })}
    ${line(w * 0.56, h * 0.735, w * 0.82, h * 0.735, { stroke: C.muted, width: 2, opacity: 0.25 })}
    ${emblem(w * 0.84, h * 0.83, 54, { opacity: 0.6 })}
  ${f.close}`;
}

function heroMobile() {
  const w = 900;
  const h = 1600;
  const f = frame(w, h, { glowX: w * 0.5, glowY: h * 0.48, glowR: w * 0.7 });
  return `${f.open}
    ${panel(w * 0.12, h * 0.28, w * 0.76, h * 0.4, { rx: 28, fill: C.surface, stroke: C.border })}
    ${monitor(w * 0.17, h * 0.33, w * 0.66, h * 0.25, 31)}
    ${network(w * 0.2, h * 0.67, w * 0.6, h * 0.12, 41, 7)}
    ${emblem(w * 0.5, h * 0.88, 82, { opacity: 0.5 })}
  ${f.close}`;
}

function primaryLogo() {
  const w = 1600;
  const h = 500;
  const f = frame(w, h, { grid: false, glowX: w * 0.2, glowY: h * 0.5, glowR: w * 0.22 });
  return `${f.open}
    <rect x="96" y="110" width="280" height="280" rx="64" fill="${C.surface}" stroke="${C.border}"/>
    ${emblem(236, 250, 190)}
    ${text(450, 222, "NAZBEEN", { size: 96, weight: 700, spacing: 4 })}
    ${text(452, 306, "ACADEMY", { size: 52, weight: 600, spacing: 16, fill: C.emerald })}
    ${text(454, 372, "LEARN THE MARKET. MASTER YOUR PROCESS.", { size: 24, weight: 500, spacing: 5, fill: C.muted })}
  ${f.close}`;
}

function mark() {
  const s = 512;
  const f = frame(s, s, { glowX: s * 0.5, glowY: s * 0.5, glowR: s * 0.46, grid: false });
  return `${f.open}
    <rect x="52" y="52" width="408" height="408" rx="92" fill="${C.surface}" stroke="${C.border}"/>
    ${emblem(s / 2, s / 2, 290)}
  ${f.close}`;
}

function brandPattern() {
  const s = 1024;
  const f = frame(s, s, { glow: false, vignette: false });
  let out = `${f.open}`;
  const r = rng(99);
  for (let i = 0; i < 26; i += 1) {
    const x = r() * s;
    const y = r() * s;
    const w = 28 + r() * 70;
    const h = 40 + r() * 110;
    const up = r() > 0.45;
    out += line(x + w / 2, y, x + w / 2, y + h, { stroke: C.emerald, width: 1.5, opacity: 0.12 });
    out += `<rect x="${round(x)}" y="${round(y + h * 0.28)}" width="${round(w)}" height="${round(h * 0.44)}" rx="5" fill="${up ? C.emerald : C.muted}" fill-opacity="${up ? 0.06 : 0.035}"/>`;
  }
  for (let i = 0; i < 8; i += 1) {
    out += line(0, ((i + 1) * s) / 9, s, ((i + 1) * s) / 9, {
      stroke: C.border,
      width: 1,
      opacity: 0.22,
    });
  }
  out += `${f.close}`;
  return out;
}

function ogImage() {
  const w = 1200;
  const h = 630;
  const f = frame(w, h, { glowX: w * 0.78, glowY: h * 0.4, glowR: w * 0.34 });
  return `${f.open}
    <rect x="64" y="128" width="220" height="220" rx="48" fill="${C.surface}" stroke="${C.border}"/>
    ${emblem(174, 238, 142)}
    ${text(338, 262, "NAZBEEN", { size: 76, weight: 700, spacing: 3 })}
    ${text(340, 330, "ACADEMY", { size: 42, weight: 600, spacing: 14, fill: C.emerald })}
    ${text(342, 392, "Learn the market. Master your process.", { size: 26, weight: 500, fill: C.muted })}
    ${courseArt("price", 820, 130, 320, 370, 77)}
  ${f.close}`;
}

function promoBanner() {
  const w = 1920;
  const h = 640;
  const f = frame(w, h, { glowX: w * 0.78, glowY: h * 0.45, glowR: w * 0.28 });
  return `${f.open}
    ${text(110, 190, "PROFESSIONAL FOREX EDUCATION", { size: 30, weight: 600, spacing: 8, fill: C.emerald })}
    ${text(108, 286, "Knowledge, structure and discipline.", { size: 70, weight: 700 })}
    ${text(110, 356, "Built around risk management and a repeatable learning process.", { size: 32, weight: 500, fill: C.muted })}
    ${panel(110, 430, 420, 76, { rx: 14, fill: C.surface, stroke: C.emerald, strokeOpacity: 0.35 })}
    ${text(320, 478, "EXPLORE THE ACADEMY", { size: 24, weight: 700, spacing: 4, fill: C.emerald, anchor: "middle" })}
    ${courseArt("strategy", 1240, 120, 560, 400, 88)}
  ${f.close}`;
}

function featureArt(kind) {
  const w = 1200;
  const h = 900;
  const f = frame(w, h, { glowX: w * 0.6, glowY: h * 0.45, glowR: w * 0.42 });
  let inner = "";
  if (kind === "tutor") {
    inner = `${panel(120, 150, 420, 600, { rx: 26 })}
      ${panel(160, 200, 340, 90, { rx: 14, fill: C.surface2 })}
      ${line(190, 245, 470, 245, { stroke: C.muted, width: 3, opacity: 0.28 })}
      ${network(170, 340, 320, 300, 51, 8)}
      ${panel(600, 150, 480, 260, { rx: 22 })}
      ${candles(640, 200, 400, 160, 12, 52, { trend: 0.6 })}
      ${panel(600, 450, 480, 300, { rx: 22 })}
      ${flow(640, 490, 400, 220, 53)}`;
  } else if (kind === "journal") {
    inner = `${panel(110, 150, 430, 600, { rx: 26 })}
      ${Array.from({ length: 5 }, (_, i) => panel(150, 200 + i * 100, 350, 68, { rx: 10, fill: C.surface2, strokeOpacity: 0.7 })).join("")}
      ${panel(590, 150, 500, 360, { rx: 22 })}
      ${candles(630, 210, 420, 220, 14, 61, { trend: 0.62 })}
      ${panel(590, 550, 500, 200, { rx: 22 })}
      ${balance(650, 580, 380, 140)}`;
  } else if (kind === "roadmap") {
    inner = `${panel(100, 170, 1000, 560, { rx: 30 })}
      ${svgCurve("M180 600 L360 500 L540 540 L720 360 L920 280", { stroke: C.emerald, width: 5, opacity: 0.7 })}
      ${[
        [180, 600],
        [360, 500],
        [540, 540],
        [720, 360],
        [920, 280],
      ]
        .map(
          ([x, y], i) =>
            `${circle(x, y, 30, { stroke: C.emerald, width: 3 })}${circle(x, y, 10, { fill: C.emerald, stroke: "none", opacity: 0.9 })}`,
        )
        .join("")}
      ${Array.from({ length: 5 }, (_, i) => panel(150 + i * 190, 650, 130, 46, { rx: 8, fill: C.surface2, strokeOpacity: 0.7 })).join("")}`;
  } else {
    inner = `${panel(110, 140, 640, 440, { rx: 26 })}
      ${candles(160, 200, 540, 260, 16, 71, { trend: 0.62 })}
      ${panel(790, 140, 300, 440, { rx: 26 })}
      ${Array.from({ length: 4 }, (_, i) => panel(830, 190 + i * 92, 220, 62, { rx: 10, fill: C.surface2, strokeOpacity: 0.7 })).join("")}
      ${panel(110, 620, 980, 180, { rx: 26 })}
      ${flow(180, 650, 840, 120, 72)}`;
  }
  return `${f.open}${inner}${f.close}`;
}

const assets = [
  ["brand/nazbeen-logo-primary", primaryLogo(), 1600, 500],
  ["brand/nazbeen-mark", mark(), 512, 512],
  ["brand/brand-pattern", brandPattern(), 1024, 1024],
  ["hero/academy-hero", heroDesktop(), 1600, 1000],
  ["hero/academy-hero-mobile", heroMobile(), 900, 1600],
  ["courses/forex-foundations", courseCover("forex", 101), 1600, 1000],
  ["courses/price-action-mastery", courseCover("price", 102), 1600, 1000],
  ["courses/smart-money-concepts", courseCover("smc", 103), 1600, 1000],
  ["courses/ict-concepts", courseCover("ict", 104), 1600, 1000],
  ["courses/risk-management", courseCover("risk", 105), 1600, 1000],
  ["courses/strategy-development", courseCover("strategy", 106), 1600, 1000],
  ["resources/forex-fundamentals", resourceThumb("forex", 201), 1024, 1024],
  ["resources/market-structure", resourceThumb("price", 202), 1024, 1024],
  ["resources/liquidity-concepts", resourceThumb("smc", 203), 1024, 1024],
  ["resources/fair-value-gaps", resourceThumb("ict", 204), 1024, 1024],
  ["resources/order-blocks", resourceThumb("smc", 205), 1024, 1024],
  ["resources/trading-psychology", resourceThumb("strategy", 206), 1024, 1024],
  ["resources/risk-management", resourceThumb("risk", 207), 1024, 1024],
  ["resources/economic-news", resourceThumb("forex", 208), 1024, 1024],
  ["resources/trading-sessions", resourceThumb("forex", 209), 1024, 1024],
  ["resources/strategy-development", resourceThumb("strategy", 210), 1024, 1024],
  ["social/nazbeen-og", ogImage(), 1200, 630],
  ["social/academy-promo-banner", promoBanner(), 1920, 640],
  ["features/ai-forex-tutor", featureArt("tutor"), 1200, 900],
  ["features/trading-journal", featureArt("journal"), 1200, 900],
  ["features/learning-roadmap", featureArt("roadmap"), 1200, 900],
  ["features/live-learning", featureArt("live"), 1200, 900],
];

for (const [name, svg, width, height] of assets) {
  const svgPath = path.join(SOURCE_SVG, `${name}.svg`);
  const pngPath = path.join(SOURCE_PNG, `${name}.png`);
  const webpPath = path.join(PUBLIC_IMAGES, `${name}.webp`);
  const avifPath = path.join(PUBLIC_IMAGES, `${name}.avif`);
  fs.mkdirSync(path.dirname(svgPath), { recursive: true });
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  fs.mkdirSync(path.dirname(webpPath), { recursive: true });
  fs.mkdirSync(path.dirname(avifPath), { recursive: true });
  const buffer = Buffer.from(svg);
  fs.writeFileSync(svgPath, buffer);
  await sharp(buffer).png().toFile(pngPath);
  await sharp(buffer).webp({ quality: 82, effort: 5 }).toFile(webpPath);
  await sharp(buffer).avif({ quality: 55, effort: 5 }).toFile(avifPath);
  console.log(`${name} (${width}x${height})`);
}

console.log(`Generated ${assets.length} assets.`);
