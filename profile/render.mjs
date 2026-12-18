import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const FONTS_DIR = path.join(__dirname, 'fonts');

const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
const regularFontBuf = await fs.readFile(path.join(FONTS_DIR, 'JetBrainsMono-Regular.ttf'));
const boldFontBuf = await fs.readFile(path.join(FONTS_DIR, 'JetBrainsMono-Bold.ttf'));

// Load GitHub data or fall back to sample data
let ghData = null;
let isSample = false;
try {
  ghData = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
} catch {
  isSample = true;
  ghData = buildSampleData();
}

function buildSampleData() {
  const weeks = [];
  const start = new Date('2025-12-21T00:00:00Z');
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start.getTime() + (w * 7 + d) * 86400000);
      const seed = (w * 7 + d) * 2654435761;
      const r = ((seed >>> 0) % 100) / 100;
      let count = 0;
      if (w >= 38 && w <= 40) count = 2 + ((w + d) % 4);
      else if (r > 0.72) count = 1 + (r > 0.88 ? 3 : r > 0.8 ? 2 : 0);
      days.push({
        date: dt.toISOString().slice(0, 10),
        weekday: d,
        contributionCount: count,
      });
    }
    weeks.push({ contributionDays: days });
  }
  return {
    username: config.username,
    followers: 12,
    commits: 240,
    pullRequests: 18,
    issues: 9,
    stars: 24,
    repos: 14,
    totalContributions: 312,
    weeks,
    languages: [
      { name: 'TypeScript', color: '#3178c6', size: 42000 },
      { name: 'Python', color: '#3572A5', size: 28000 },
      { name: 'JavaScript', color: '#f1e05a', size: 16000 },
      { name: 'Go', color: '#00ADD8', size: 9000 },
      { name: 'HTML', color: '#e34c26', size: 5000 },
    ],
  };
}

// ---------------------------------------------------------------------------
// Helpers: XML escaping, deterministic PRNG, font subsetting, icons
// ---------------------------------------------------------------------------
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shortHash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 7);
}

function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

const fontCache = new Map();
async function embedFontCss(usedChars, needBold = false) {
  const unique = [...new Set([...String(usedChars), ' ', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '-', '(', ')', '>', ':', '/'])].sort().join('');
  const keyR = `R:${unique}`;
  let b64R = fontCache.get(keyR);
  if (!b64R) {
    const sub = await subsetFont(regularFontBuf, unique, { targetFormat: 'woff2' });
    b64R = Buffer.from(sub).toString('base64');
    fontCache.set(keyR, b64R);
  }
  let css = `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${b64R}) format('woff2');}`;
  if (needBold) {
    const keyB = `B:${unique}`;
    let b64B = fontCache.get(keyB);
    if (!b64B) {
      const subB = await subsetFont(boldFontBuf, unique, { targetFormat: 'woff2' });
      b64B = Buffer.from(subB).toString('base64');
      fontCache.set(keyB, b64B);
    }
    css += `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${b64B}) format('woff2');}`;
  }
  return css;
}

// Icon lookup using simple-icons + clean line-icon fallbacks
const ICON_SLUG_MAP = {
  typescript: 'siTypescript',
  javascript: 'siJavascript',
  react: 'siReact',
  'next.js': 'siNextdotjs',
  nextjs: 'siNextdotjs',
  'node.js': 'siNodedotjs',
  nodejs: 'siNodedotjs',
  python: 'siPython',
  fastapi: 'siFastapi',
  go: 'siGo',
  'spring boot': 'siSpringboot',
  springboot: 'siSpringboot',
  mongodb: 'siMongodb',
  postgresql: 'siPostgresql',
  redis: 'siRedis',
  docker: 'siDocker',
  'tailwind css': 'siTailwindcss',
  tailwindcss: 'siTailwindcss',
  electron: 'siElectron',
  git: 'siGit',
  github: 'siGithub',
  instagram: 'siInstagram',
  html: 'siHtml5',
  css: 'siCss',
  java: 'siOpenjdk',
  'c++': 'siCplusplus',
  mysql: 'siMysql',
  postman: 'siPostman',
  graphql: 'siGraphql',
  'framer motion': 'siFramer',
  threejs: 'siThreedotjs',
  'three.js': 'siThreedotjs',
};

function getIconSvg(name, size, x, y, fallbackColor) {
  const key = name.toLowerCase().trim();
  const siKey = ICON_SLUG_MAP[key];
  const icon = siKey ? simpleIcons[siKey] : null;
  if (icon) {
    const scale = size / 24;
    return `<g transform="translate(${x},${y}) scale(${scale.toFixed(4)})"><path d="${icon.path}" fill="#${icon.hex}"/></g>`;
  }
  // Clean line icons for LinkedIn, Email, Portfolio, or unknown tools
  const s = size / 24;
  if (key === 'linkedin') {
    return `<g transform="translate(${x},${y}) scale(${s.toFixed(4)})" fill="none" stroke="#0A66C2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><line x1="8" y1="11" x2="8" y2="16"/><line x1="8" y1="8" x2="8" y2="8.01"/><path d="M12 16v-5m0 2a2.5 2.5 0 0 1 5 0v3"/></g>`;
  }
  if (key === 'email' || key === 'mail') {
    return `<g transform="translate(${x},${y}) scale(${s.toFixed(4)})" fill="none" stroke="${fallbackColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></g>`;
  }
  if (key === 'portfolio' || key === 'globe' || key === 'web') {
    return `<g transform="translate(${x},${y}) scale(${s.toFixed(4)})" fill="none" stroke="${fallbackColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 0 0 18M12 3a13 13 0 0 1 0 18"/></g>`;
  }
  return `<g transform="translate(${x},${y}) scale(${s.toFixed(4)})" fill="none" stroke="${fallbackColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/></g>`;
}

// ---------------------------------------------------------------------------
// 5x7 Pixel Font for Header Name
// ---------------------------------------------------------------------------
const PIXEL_FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01110', '10001', '10000', '01110', '00001', '10001', '01110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  a: ['00000', '00000', '01110', '00001', '01111', '10001', '01111'],
  b: ['10000', '10000', '10110', '11001', '10001', '10001', '11110'],
  c: ['00000', '00000', '01110', '10001', '10000', '10001', '01110'],
  d: ['00001', '00001', '01101', '10011', '10001', '10001', '01111'],
  e: ['00000', '00000', '01110', '10001', '11111', '10000', '01110'],
  f: ['00110', '01001', '01000', '11110', '01000', '01000', '01000'],
  g: ['00000', '00000', '01111', '10001', '01111', '00001', '01110'],
  h: ['10000', '10000', '10110', '11001', '10001', '10001', '10001'],
  i: ['00100', '00000', '01100', '00100', '00100', '00100', '01110'],
  j: ['00010', '00000', '00110', '00010', '00010', '10010', '01100'],
  k: ['10000', '10000', '10010', '10100', '11000', '10100', '10010'],
  l: ['01100', '00100', '00100', '00100', '00100', '00100', '01110'],
  m: ['00000', '00000', '11010', '10101', '10101', '10001', '10001'],
  n: ['00000', '00000', '10110', '11001', '10001', '10001', '10001'],
  o: ['00000', '00000', '01110', '10001', '10001', '10001', '01110'],
  p: ['00000', '00000', '11110', '10001', '11110', '10000', '10000'],
  q: ['00000', '00000', '01101', '10011', '01111', '00001', '00001'],
  r: ['00000', '00000', '10110', '11001', '10000', '10000', '10000'],
  s: ['00000', '00000', '01111', '10000', '01110', '00001', '11110'],
  t: ['01000', '01000', '11110', '01000', '01000', '01001', '00110'],
  u: ['00000', '00000', '10001', '10001', '10001', '10011', '01101'],
  v: ['00000', '00000', '10001', '10001', '10001', '01010', '00100'],
  w: ['00000', '00000', '10001', '10001', '10101', '10101', '01010'],
  x: ['00000', '00000', '10001', '01010', '00100', '01010', '10001'],
  y: ['00000', '00000', '10001', '10001', '01111', '00001', '01110'],
  z: ['00000', '00000', '11111', '00010', '00100', '01000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// ---------------------------------------------------------------------------
// Face 40x40 pixelization with sharp
// ---------------------------------------------------------------------------
async function loadFaceGrid() {
  const photoPath = path.resolve(ROOT_DIR, config.photo || 'profile/photo.jpg');
  const img = sharp(photoPath);
  const meta = await img.metadata();
  const w = meta.width || 800;
  const h = meta.height || 800;
  // Tighter crop on face, hair, and collar so facial features get maximum 40x40 resolution
  const cropSize = Math.round(Math.min(w, h) * 0.72);
  const left = Math.max(0, Math.round((w - cropSize) / 2));
  const top = Math.max(0, Math.round(h * 0.015));
  const { data } = await img
    .extract({ left, top, width: cropSize, height: cropSize })
    .sharpen({ sigma: 1.6 })
    .normalise()
    .resize(40, 40, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const isPlain = (idx) => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    return a < 40 || (r > 236 && g > 236 && b > 236) || (r < 14 && g < 14 && b < 14);
  };

  // Flood-fill from image borders so outer background becomes empty squares while inner shirt stays visible
  const bg = new Uint8Array(40 * 40);
  const queue = [];
  for (let i = 0; i < 40; i++) {
    queue.push(i, 39 * 40 + i, i * 40, i * 40 + 39);
  }
  while (queue.length > 0) {
    const p = queue.pop();
    if (bg[p]) continue;
    if (!isPlain(p * 4)) continue;
    bg[p] = 1;
    const r = Math.floor(p / 40);
    const c = p % 40;
    if (r > 0) queue.push((r - 1) * 40 + c);
    if (r < 39) queue.push((r + 1) * 40 + c);
    if (c > 0) queue.push(r * 40 + (c - 1));
    if (c < 39) queue.push(r * 40 + (c + 1));
  }

  const grid = [];
  for (let row = 0; row < 40; row++) {
    const line = [];
    for (let col = 0; col < 40; col++) {
      const p = row * 40 + col;
      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const rawLum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      // S-curve contrast boost so eyes, eyebrows, mustache, and jawline read sharply
      const lum = Math.min(1, Math.max(0, 0.5 + (rawLum - 0.5) * 1.35));
      line.push({ isBg: bg[p] === 1, lum });
    }
    grid.push(line);
  }
  return grid;
}

const faceGrid = await loadFaceGrid();

// 7 shades for face portrait in light & dark modes
const FACE_SHADES = {
  light: ['#F1E2DD', '#FBE0DC', '#F7C6BF', '#F29F95', '#E86C63', '#D1191F', '#A30C12', '#6E0509'],
  dark: ['#24100F', '#3A090D', '#580D12', '#7E1016', '#A8141B', '#DC1920', '#FF5257', '#FF8A8E'],
};

function getFaceColor(cell, mode) {
  const palette = FACE_SHADES[mode];
  if (cell.isBg) return palette[0];
  // Flip shades between light and dark so facial features always read clearly
  const t = mode === 'light' ? 1 - cell.lum : cell.lum;
  const idx = 1 + Math.min(6, Math.max(0, Math.floor(t * 7)));
  return palette[idx];
}

// ---------------------------------------------------------------------------
// SVG Wrapper & Base Animation CSS
// ---------------------------------------------------------------------------
async function wrapSvg({ width, height, usedChars, needBold = false, extraCss = '', body, mode, title }) {
  const t = config.theme[mode];
  const fontCss = await embedFontCss(usedChars, needBold);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    ${fontCss}
    svg { font-family: 'JetBrains Mono', monospace; }
    .bg { fill: ${t.card}; stroke: ${t.border}; stroke-width: 1.5; }
    .txt { fill: ${t.text}; }
    .sec { fill: ${t.secondary}; }
    .acc { fill: ${t.squares[3]}; }
    @keyframes popSq {
      0%, 4% { opacity: 0; transform: scale(0.5); }
      10%, 88% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.5); }
    }
    @keyframes fadeRow {
      0%, 4% { opacity: 0; transform: translateX(-8px); }
      12%, 88% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(-8px); }
    }
    @keyframes dropBlock {
      0%, 4% { opacity: 0; transform: translateY(-16px); }
      12%, 88% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(-16px); }
    }
    @keyframes flipTile {
      0%, 4% { opacity: 0; transform: scaleX(0); }
      12%, 88% { opacity: 1; transform: scaleX(1); }
      94%, 100% { opacity: 0; transform: scaleX(0); }
    }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;
        transform: none !important;
        stroke-dashoffset: 0 !important;
      }
    }
  </style>
  <rect class="bg" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="12"/>
  ${body}
</svg>
`;
  return svg;
}

function sampleBadge(x, y, mode) {
  if (!isSample) return '';
  const t = config.theme[mode];
  return `<g transform="translate(${x},${y})">
    <rect x="0" y="0" width="92" height="20" rx="4" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
    <text x="46" y="13.5" text-anchor="middle" font-size="10" fill="${t.secondary}">Sample data</text>
  </g>`;
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280x420)
// ---------------------------------------------------------------------------
async function renderHeader(mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 420;
  const shortName = (config.shortName || 'Dev').slice(0, 8);

  // Face grid: 40x40 squares on left
  const faceSq = 8;
  const faceGap = 1.2;
  const faceStep = faceSq + faceGap;
  const faceX0 = 36;
  const faceY0 = 26;
  let faceRects = '';
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const cell = faceGrid[r][c];
      const fill = getFaceColor(cell, mode);
      const x = (faceX0 + c * faceStep).toFixed(1);
      const y = (faceY0 + r * faceStep).toFixed(1);
      if (cell.isBg) {
        faceRects += `<rect x="${x}" y="${y}" width="${faceSq}" height="${faceSq}" rx="1.5" fill="${fill}"/>`;
      } else {
        const delay = ((r + c) * 0.025).toFixed(2);
        faceRects += `<rect x="${x}" y="${y}" width="${faceSq}" height="${faceSq}" rx="1.5" fill="${fill}" style="transform-box:fill-box;transform-origin:center;animation:popSq 12s ${delay}s infinite"/>`;
      }
    }
  }

  // Pixel font name grid on right
  const letters = [...shortName];
  const cols = letters.length * 6 - 1 + 4; // 2 cols padding on each side
  const rows = 9; // 1 row padding top & bottom
  const availW = 760;
  const cellStep = Math.floor(availW / cols);
  const cellSize = Math.max(14, cellStep - 4);
  const gridW = cols * cellStep - 4;
  const nameX0 = 448 + Math.floor((availW - gridW) / 2);
  const nameY0 = 56;
  const rng = mulberry32(42);

  // Determine which cells belong to the name
  const isNameCell = Array.from({ length: rows }, () => Array(cols).fill(false));
  letters.forEach((ch, li) => {
    const glyph = PIXEL_FONT[ch] || PIXEL_FONT[' '];
    const colOffset = 2 + li * 6;
    for (let gr = 0; gr < 7; gr++) {
      for (let gc = 0; gc < 5; gc++) {
        if (glyph[gr][gc] === '1') {
          isNameCell[gr + 1][colOffset + gc] = true;
        }
      }
    }
  });

  let nameRects = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = nameX0 + c * cellStep;
      const y = nameY0 + r * cellStep;
      const bgLevel = rng() > 0.65 ? 1 : 0;
      const baseFill = t.squares[bgLevel];
      if (isNameCell[r][c]) {
        const delay = (0.15 + c * 0.055 + r * 0.02).toFixed(2);
        const litFill = mode === 'dark' ? '#FF3B41' : t.squares[3];
        nameRects += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${baseFill}"/>`;
        nameRects += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${litFill}" style="animation:nameGlow 12s ${delay}s infinite"/>`;
      } else {
        nameRects += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${baseFill}" opacity="0.85"/>`;
      }
    }
  }

  const extraCss = `
    @keyframes nameGlow {
      0%, 6% { opacity: 0; }
      14%, 88% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
    @keyframes sweep {
      0%, 15% { transform: translateX(-180px); opacity: 0; }
      22% { opacity: 0.35; }
      40% { transform: translateX(820px); opacity: 0; }
      100% { transform: translateX(820px); opacity: 0; }
    }
  `;

  const roleY = nameY0 + rows * cellStep + 48;
  const locY = roleY + 32;
  const body = `
    <defs>
      <clipPath id="nameClip">
        <rect x="${nameX0}" y="${nameY0}" width="${gridW}" height="${rows * cellStep - 4}" rx="4"/>
      </clipPath>
      <linearGradient id="sweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.7"/>
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${faceRects}
    ${nameRects}
    <g clip-path="url(#nameClip)">
      <rect x="${nameX0}" y="${nameY0}" width="140" height="${rows * cellStep}" fill="url(#sweepGrad)" style="animation:sweep 12s infinite"/>
    </g>
    <text x="${nameX0}" y="${roleY}" font-size="20" font-weight="700" class="txt">${esc(config.role)}</text>
    <rect x="${nameX0}" y="${locY - 11}" width="10" height="10" rx="2" class="acc"/>
    <text x="${nameX0 + 18}" y="${locY}" font-size="14" class="sec">${esc(config.location)}</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    usedChars: config.role + config.location + shortName,
    needBold: true,
    extraCss,
    body,
    mode,
    title: `${config.shortName} - ${config.role}`,
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (1280px wide, git log --graph)
// ---------------------------------------------------------------------------
async function renderAbout(mode) {
  const t = config.theme[mode];
  const W = 1280;
  const commits = config.about || [];
  const rowH = 40;
  const startY = 74;
  const H = startY + commits.length * rowH + 20;

  let usedChars = 'about git log --graph (HEAD -> main) ';
  const lineLen = Math.max(0, (commits.length - 1) * rowH);
  let rowsSvg = '';

  commits.forEach((c, i) => {
    const y = startY + i * rowH;
    const hash = shortHash(`${i}:${c.message}:${c.date}`);
    const headTag = i === 0 ? '(HEAD -> main) ' : '';
    const msg = c.message;
    const date = c.date;
    usedChars += hash + headTag + msg + date;
    const delay = (0.15 + i * 0.25).toFixed(2);
    const dotFill = i === 0 ? t.squares[4] : t.squares[3];
    rowsSvg += `
      <g style="animation:fadeRow 12s ${delay}s infinite">
        <circle cx="48" cy="${y - 4}" r="5" fill="${dotFill}"/>
        <text x="72" y="${y}" font-size="13.5" fill="${t.secondary}">${esc(hash)}</text>
        ${i === 0 ? `<text x="142" y="${y}" font-size="13.5" font-weight="700" fill="${t.squares[3]}">(HEAD -&gt; main)</text>` : ''}
        <text x="${i === 0 ? 276 : 142}" y="${y}" font-size="14" class="txt">${esc(msg)}</text>
        <text x="${W - 36}" y="${y}" text-anchor="end" font-size="13" class="sec">${esc(date)}</text>
      </g>
    `;
  });

  const extraCss = lineLen > 0 ? `
    @keyframes drawBranch {
      0%, 4% { stroke-dashoffset: ${lineLen}; }
      20%, 88% { stroke-dashoffset: 0; }
      94%, 100% { stroke-dashoffset: ${lineLen}; }
    }
  ` : '';

  const body = `
    <rect x="28" y="24" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="34" font-size="14" font-weight="700" class="txt">about</text>
    <text x="104" y="34" font-size="13" class="sec">git log --graph</text>
    ${lineLen > 0 ? `<line x1="48" y1="${startY - 4}" x2="48" y2="${startY - 4 + lineLen}" stroke="${t.squares[2]}" stroke-width="2" stroke-dasharray="${lineLen}" style="animation:drawBranch 12s infinite"/>` : ''}
    ${rowsSvg}
  `;

  return wrapSvg({ width: W, height: H, usedChars, needBold: true, extraCss, body, mode, title: 'About - git log' });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (1280px wide, 8 square tiles per row)
// ---------------------------------------------------------------------------
async function renderStack(mode) {
  const t = config.theme[mode];
  const W = 1280;
  const tools = (config.stack || []).slice(0, 16);
  const cols = 8;
  const rows = Math.ceil(tools.length / cols);
  const tileW = 140;
  const tileH = 112;
  const gapX = 14;
  const gapY = 14;
  const x0 = 31;
  const y0 = 60;
  const H = y0 + rows * (tileH + gapY) + 14;

  let usedChars = `stack ls ~/stack | wc -l ${tools.length} `;
  let tilesSvg = '';

  tools.forEach((tool, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = x0 + c * (tileW + gapX);
    const y = y0 + r * (tileH + gapY);
    const delay = (0.1 + i * 0.1).toFixed(2);
    usedChars += tool;
    const iconSvg = getIconSvg(tool, 38, tileW / 2 - 19, 20, t.text);
    tilesSvg += `
      <g transform="translate(${x},${y})">
        <g style="transform-box:fill-box;transform-origin:center;animation:flipTile 12s ${delay}s infinite">
          <rect x="0" y="0" width="${tileW}" height="${tileH}" rx="8" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
          ${iconSvg}
          <text x="${tileW / 2}" y="86" text-anchor="middle" font-size="12.5" font-weight="700" class="txt">${esc(tool)}</text>
        </g>
      </g>
    `;
  });

  const body = `
    <rect x="28" y="24" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="34" font-size="14" font-weight="700" class="txt">stack</text>
    <text x="104" y="34" font-size="13" class="sec">ls ~/stack | wc -l  ${tools.length}</text>
    ${tilesSvg}
  `;

  return wrapSvg({ width: W, height: H, usedChars, needBold: true, body, mode, title: 'Tech Stack' });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (630x340, half width, log-scale block towers)
// ---------------------------------------------------------------------------
async function renderStats(mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 340;
  const items = [
    { label: 'Commits', value: ghData.commits ?? 0 },
    { label: 'PRs', value: ghData.pullRequests ?? 0 },
    { label: 'Issues', value: ghData.issues ?? 0 },
    { label: 'Stars', value: ghData.stars ?? 0 },
    { label: 'Repos', value: ghData.repos ?? 0 },
  ];

  const maxBlocks = 10;
  const blockW = 64;
  const blockH = 16;
  const blockGap = 4;
  const baseY = 278;
  const startX = 56;
  const colGap = 112;

  let usedChars = 'stats github Sample data ';
  let towersSvg = '';

  items.forEach((item, ci) => {
    const x = startX + ci * colGap;
    usedChars += item.label + String(item.value);
    // Log scale: log10(v + 1) mapped onto 1..10 blocks when v > 0
    const blocks = item.value === 0
      ? 0
      : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(item.value + 1) / Math.log10(1000)) * maxBlocks)));

    // Empty ghost tower slots
    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      towersSvg += `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${t.squares[0]}" opacity="0.55"/>`;
    }

    // Filled blocks dropping in
    for (let b = 0; b < blocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = 1 + Math.min(3, Math.floor((b / maxBlocks) * 4));
      const delay = (0.12 + ci * 0.14 + b * 0.08).toFixed(2);
      towersSvg += `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${t.squares[shadeIdx]}" style="animation:dropBlock 12s ${delay}s infinite"/>`;
    }

    const numY = baseY - Math.max(1, blocks) * (blockH + blockGap) - 10;
    const numDelay = (0.15 + ci * 0.14 + blocks * 0.08).toFixed(2);
    towersSvg += `
      <text x="${x + blockW / 2}" y="${numY}" text-anchor="middle" font-size="16" font-weight="700" class="txt" style="animation:fadeRow 12s ${numDelay}s infinite">${item.value}</text>
      <text x="${x + blockW / 2}" y="${baseY + 22}" text-anchor="middle" font-size="13" class="sec">${esc(item.label)}</text>
    `;
  });

  const body = `
    <rect x="28" y="24" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="34" font-size="14" font-weight="700" class="txt">stats</text>
    <text x="104" y="34" font-size="13" class="sec">github</text>
    ${sampleBadge(W - 116, 19, mode)}
    ${towersSvg}
  `;

  return wrapSvg({ width: W, height: H, usedChars, needBold: true, body, mode, title: 'GitHub Stats' });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (630x340, half width, 10x10 percentage grid)
// ---------------------------------------------------------------------------
async function renderLanguages(mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 340;
  const raw = (ghData.languages || []).filter((l) => l.size > 0);
  const totalSize = raw.reduce((s, l) => s + l.size, 0) || 1;
  const top = raw.slice(0, 5);
  const otherSize = raw.slice(5).reduce((s, l) => s + l.size, 0);
  if (otherSize > 0) top.push({ name: 'Other', size: otherSize });

  // Allocate exact 100 squares using largest-remainder method
  const exact = top.map((l) => ({ name: l.name, pctExact: (l.size / totalSize) * 100 }));
  const counts = exact.map((l) => Math.floor(l.pctExact));
  let rem = 100 - counts.reduce((s, n) => s + n, 0);
  const order = exact
    .map((l, idx) => ({ idx, frac: l.pctExact - Math.floor(l.pctExact) }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < rem && i < order.length; i++) counts[order[i].idx]++;

  const palette = mode === 'dark'
    ? [t.squares[4], t.squares[3], t.squares[2], t.squares[1], '#D97B76', t.squares[0]]
    : [t.squares[4], t.squares[3], t.squares[2], t.squares[1], '#B85D57', t.squares[0]];

  const cellColors = [];
  top.forEach((l, idx) => {
    for (let k = 0; k < counts[idx]; k++) cellColors.push(palette[idx % palette.length]);
  });
  while (cellColors.length < 100) cellColors.push(t.squares[0]);

  const sq = 20;
  const gap = 4;
  const step = sq + gap;
  const gx = 32;
  const gy = 68;
  let gridSvg = '';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      const idx = r * 10 + c;
      const x = gx + c * step;
      const y = gy + r * step;
      const delay = (0.08 + idx * 0.02).toFixed(2);
      gridSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${cellColors[idx]}" style="transform-box:fill-box;transform-origin:center;animation:popSq 12s ${delay}s infinite"/>`;
    }
  }

  let usedChars = 'languages top Sample data % ';
  let legendSvg = '';
  const lx = 310;
  const ly0 = 86;
  top.forEach((l, idx) => {
    const pct = counts[idx];
    const y = ly0 + idx * 40;
    usedChars += `${l.name}${pct}`;
    const delay = (0.2 + idx * 0.15).toFixed(2);
    legendSvg += `
      <g style="animation:fadeRow 12s ${delay}s infinite">
        <rect x="${lx}" y="${y - 12}" width="14" height="14" rx="3" fill="${palette[idx % palette.length]}"/>
        <text x="${lx + 24}" y="${y}" font-size="14" font-weight="700" class="txt">${esc(l.name)}</text>
        <text x="${W - 32}" y="${y}" text-anchor="end" font-size="14" class="sec">${pct}%</text>
      </g>
    `;
  });

  const body = `
    <rect x="28" y="24" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="34" font-size="14" font-weight="700" class="txt">languages</text>
    <text x="136" y="34" font-size="13" class="sec">top</text>
    ${sampleBadge(W - 116, 19, mode)}
    ${gridSvg}
    ${legendSvg}
  `;

  return wrapSvg({ width: W, height: H, usedChars, needBold: true, body, mode, title: 'Top Languages' });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280x260, full-year graph + longest streak animation)
// ---------------------------------------------------------------------------
function computeStreaks(weeks) {
  const days = [];
  for (const w of weeks) {
    for (const d of w.contributionDays || []) {
      days.push({ date: d.date, count: d.contributionCount || 0 });
    }
  }
  let longest = { len: 0, start: '', end: '' };
  let cur = { len: 0, start: '', end: '' };
  for (const d of days) {
    if (d.count > 0) {
      if (cur.len === 0) cur.start = d.date;
      cur.len++;
      cur.end = d.date;
      if (cur.len > longest.len) longest = { ...cur };
    } else {
      cur = { len: 0, start: '', end: '' };
    }
  }
  // Current streak (from end, allowing today to be 0 if yesterday > 0)
  let current = { len: 0, start: '', end: '' };
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  while (i >= 0 && days[i].count > 0) {
    if (current.len === 0) current.end = days[i].date;
    current.start = days[i].date;
    current.len++;
    i--;
  }
  return { days, longest, current };
}

async function renderStreak(mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 250;
  const weeks = (ghData.weeks || []).slice(-53);
  const { longest, current } = computeStreaks(weeks);
  const total = ghData.totalContributions ?? 0;

  const sq = 13;
  const gap = 3.5;
  const step = sq + gap;
  const gx = 32;
  const gy = 64;

  let streakIdx = 0;
  let graphSvg = '';
  weeks.forEach((w, wi) => {
    (w.contributionDays || []).forEach((d) => {
      const x = (gx + wi * step).toFixed(1);
      const y = (gy + d.weekday * step).toFixed(1);
      const cnt = d.contributionCount || 0;
      const lvl = cnt === 0 ? 0 : cnt >= 8 ? 4 : cnt >= 4 ? 3 : cnt >= 2 ? 2 : 1;
      const inLongest = longest.len > 0 && d.date >= longest.start && d.date <= longest.end;
      if (inLongest) {
        const delay = (0.35 + streakIdx * 0.08).toFixed(2);
        streakIdx++;
        graphSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${t.squares[1]}"/>`;
        graphSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${t.squares[4]}" style="transform-box:fill-box;transform-origin:center;animation:popSq 12s ${delay}s infinite"/>`;
      } else {
        graphSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${t.squares[lvl]}"/>`;
      }
    });
  });

  const rightX = 945;
  const fmtRange = (s) => (s.len > 0 ? `${s.start} - ${s.end}` : 'No active streak');
  const curRange = fmtRange(current);
  const longRange = fmtRange(longest);
  const usedChars = `streak contributions Sample data Total Current Streak Longest ${total} ${current.len} ${longest.len} ${curRange} ${longRange}`;

  const body = `
    <rect x="28" y="24" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="34" font-size="14" font-weight="700" class="txt">streak</text>
    <text x="112" y="34" font-size="13" class="sec">contributions</text>
    ${sampleBadge(W - 116, 19, mode)}
    ${graphSvg}
    <g transform="translate(${rightX}, 68)">
      <text x="0" y="16" font-size="12" class="sec">TOTAL CONTRIBUTIONS</text>
      <text x="0" y="42" font-size="24" font-weight="700" class="txt">${total}</text>

      <text x="0" y="82" font-size="12" class="sec">CURRENT STREAK</text>
      <text x="0" y="106" font-size="22" font-weight="700" class="txt">${current.len} days</text>
      <text x="0" y="123" font-size="11" class="sec">${esc(curRange)}</text>

      <text x="168" y="82" font-size="12" class="sec">LONGEST STREAK</text>
      <text x="168" y="106" font-size="22" font-weight="700" fill="${t.squares[3]}">${longest.len} days</text>
      <text x="168" y="123" font-size="11" class="sec">${esc(longRange)}</text>
    </g>
  `;

  return wrapSvg({ width: W, height: H, usedChars, needBold: true, body, mode, title: 'Contribution Streak' });
}

// ---------------------------------------------------------------------------
// 7. PROJECTS HEADING & 4 HALF-WIDTH PROJECT CARDS
// ---------------------------------------------------------------------------
async function renderProjectsHeading(mode) {
  const W = 1280;
  const H = 64;
  const count = (config.projects || []).length;
  const usedChars = `projects featured (${count})`;
  const body = `
    <rect x="28" y="27" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="37" font-size="14" font-weight="700" class="txt">projects</text>
    <text x="128" y="37" font-size="13" class="sec">featured (${count})</text>
  `;
  return wrapSvg({ width: W, height: H, usedChars, needBold: true, body, mode, title: 'Featured Projects' });
}

async function renderProjectCard(proj, idx, mode) {
  const t = config.theme[mode];
  const W = 630;
  const H = 196;
  const lines = wrapText(proj.description, 56).slice(0, 2);
  let usedChars = `${proj.name} ${proj.language} ${lines.join(' ')} ${(proj.tags || []).join(' ')}`;

  let tagsSvg = '';
  let tx = 28;
  (proj.tags || []).slice(0, 3).forEach((tag, ti) => {
    const pw = tag.length * 8 + 20;
    const delay = (0.25 + ti * 0.1).toFixed(2);
    tagsSvg += `
      <g style="animation:fadeRow 12s ${delay}s infinite">
        <rect x="${tx}" y="146" width="${pw}" height="24" rx="4" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
        <text x="${tx + pw / 2}" y="162" text-anchor="middle" font-size="11.5" class="sec">${esc(tag)}</text>
      </g>
    `;
    tx += pw + 8;
  });

  const body = `
    <rect x="28" y="28" width="10" height="10" rx="2" class="acc"/>
    <text x="46" y="38" font-size="17" font-weight="700" class="txt">${esc(proj.name)}</text>
    <circle cx="${W - 126}" cy="33" r="5" fill="${t.squares[3]}"/>
    <text x="${W - 114}" y="38" font-size="12.5" class="sec">${esc(proj.language)}</text>
    <text x="28" y="76" font-size="13.5" class="sec">${esc(lines[0] || '')}</text>
    ${lines[1] ? `<text x="28" y="98" font-size="13.5" class="sec">${esc(lines[1])}</text>` : ''}
    ${tagsSvg}
  `;

  return wrapSvg({ width: W, height: H, usedChars, needBold: true, body, mode, title: proj.name });
}

// ---------------------------------------------------------------------------
// 8. LINKS (4 small button cards)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, idx, mode) {
  const t = config.theme[mode];
  const W = 295;
  const H = 74;
  const delay = (0.1 + idx * 0.12).toFixed(2);
  const iconSvg = getIconSvg(link.icon || link.label, 26, 26, 24, t.text);
  const body = `
    <g style="animation:fadeRow 12s ${delay}s infinite">
      ${iconSvg}
      <text x="66" y="42" font-size="15" font-weight="700" class="txt">${esc(link.label)}</text>
      <rect x="${W - 30}" y="32" width="10" height="10" rx="2" class="acc"/>
    </g>
  `;
  return wrapSvg({ width: W, height: H, usedChars: link.label, needBold: true, body, mode, title: link.label });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (1280x104)
// ---------------------------------------------------------------------------
async function renderFooter(mode) {
  const t = config.theme[mode];
  const W = 1280;
  const H = 104;
  const leftText = '$ git push origin main';
  const rightText = 'Everything up-to-date';
  const sqCount = 34;
  const sqSize = 14;
  const sqGap = 4;
  const barX = 250;
  const barY = 45;

  let barSvg = '';
  for (let i = 0; i < sqCount; i++) {
    const x = barX + i * (sqSize + sqGap);
    const delay = (0.1 + i * 0.045).toFixed(2);
    const shade = t.squares[1 + Math.min(3, Math.floor((i / sqCount) * 4))];
    barSvg += `<rect x="${x}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${t.squares[0]}"/>`;
    barSvg += `<rect x="${x}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${shade}" style="transform-box:fill-box;transform-origin:center;animation:popSq 12s ${delay}s infinite"/>`;
  }

  const body = `
    <text x="32" y="57" font-size="13.5" font-weight="700" class="txt">${esc(leftText)}</text>
    ${barSvg}
    <text x="${W - 32}" y="57" text-anchor="end" font-size="13.5" class="sec" style="animation:fadeRow 12s 1.7s infinite">${esc(rightText)}</text>
  `;

  return wrapSvg({
    width: W,
    height: H,
    usedChars: leftText + rightText,
    needBold: true,
    body,
    mode,
    title: 'Footer - Everything up-to-date',
  });
}

// ---------------------------------------------------------------------------
// Generate all cards + README.md
// ---------------------------------------------------------------------------
await fs.mkdir(CARDS_DIR, { recursive: true });

async function writeBoth(baseName, renderFn) {
  const [light, dark] = await Promise.all([renderFn('light'), renderFn('dark')]);
  await Promise.all([
    fs.writeFile(path.join(CARDS_DIR, `${baseName}-light.svg`), light, 'utf8'),
    fs.writeFile(path.join(CARDS_DIR, `${baseName}-dark.svg`), dark, 'utf8'),
  ]);
}

await writeBoth('header', renderHeader);
await writeBoth('about', renderAbout);
await writeBoth('stack', renderStack);
await writeBoth('stats', renderStats);
await writeBoth('languages', renderLanguages);
await writeBoth('streak', renderStreak);
await writeBoth('projects-heading', renderProjectsHeading);

const projects = (config.projects || []).slice(0, 4);
for (let i = 0; i < projects.length; i++) {
  await writeBoth(`project-${i + 1}`, (mode) => renderProjectCard(projects[i], i, mode));
}

const links = (config.links || []).slice(0, 4);
for (let i = 0; i < links.length; i++) {
  await writeBoth(`link-${i + 1}`, (mode) => renderLinkCard(links[i], i, mode));
}

await writeBoth('footer', renderFooter);

function pictureTag(baseName, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${baseName}-light.svg"><img src="profile/cards/${baseName}-light.svg" alt="${esc(alt)}" width="${width}"></picture>`;
}

const readmeLines = [
  pictureTag('header', `${config.shortName} - ${config.role}`, '100%'),
  '',
  pictureTag('about', 'About - git log timeline', '100%'),
  '',
  pictureTag('stack', 'Tech Stack', '100%'),
  '',
  `<p align="center">\n  ${pictureTag('stats', 'GitHub Stats', '49%')}\n  ${pictureTag('languages', 'Top Languages', '49%')}\n</p>`,
  '',
  pictureTag('streak', 'GitHub Contribution Streak', '100%'),
  '',
  pictureTag('projects-heading', 'Featured Projects', '100%'),
  '',
  `<p align="center">\n  <a href="${esc(projects[0]?.url || '#')}">${pictureTag('project-1', projects[0]?.name || 'Project 1', '49%')}</a>\n  <a href="${esc(projects[1]?.url || '#')}">${pictureTag('project-2', projects[1]?.name || 'Project 2', '49%')}</a>\n</p>`,
  '',
  `<p align="center">\n  <a href="${esc(projects[2]?.url || '#')}">${pictureTag('project-3', projects[2]?.name || 'Project 3', '49%')}</a>\n  <a href="${esc(projects[3]?.url || '#')}">${pictureTag('project-4', projects[3]?.name || 'Project 4', '49%')}</a>\n</p>`,
  '',
  `<p align="center">\n  ${links.map((l, i) => `<a href="${esc(l.url)}">${pictureTag(`link-${i + 1}`, l.label, '23%')}</a>`).join('\n  ')}\n</p>`,
  '',
  pictureTag('footer', 'git push origin main - Everything up-to-date', '100%'),
  '',
];

await fs.writeFile(path.join(ROOT_DIR, 'README.md'), readmeLines.join('\n'), 'utf8');
console.log(`Rendered ${16 + projects.length * 2 + links.length * 2} SVG cards and wrote README.md`);
