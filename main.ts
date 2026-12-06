// THE WORLD TODAY — Sunday 6 December 2026 in one image.
// A one-page newspaper front page, drawn entirely in code: its own
// rasteriser, 5x7 bitmap typeface and PNG encoder (zlib from the Node
// standard library). No image assets, no network, deterministic output.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
type RGB = [number, number, number];
const PAPER: RGB = [246, 240, 223];
const INK: RGB = [22, 19, 14];
const RED: RGB = [179, 39, 30];
const NAVY: RGB = [23, 58, 94];
const SKY: RGB = [168, 205, 226];
const SEA: RGB = [64, 116, 158];
const GOLD: RGB = [217, 164, 65];
const SAND: RGB = [226, 205, 164];
const GREY: RGB = [96, 92, 84];
const WHITE: RGB = [255, 253, 246];
const GREEN: RGB = [58, 110, 66];
const FLAME: RGB = [232, 116, 32];

// ------------------------------------------------------------- framebuffer
const px = new Uint8Array(W * H * 3);
function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) { px[i * 3] = c[0]; px[i * 3 + 1] = c[1]; px[i * 3 + 2] = c[2]; }
}
function set(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, c);
}
function frame(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
  rect(x, y, w, t, c); rect(x, y + h - t, w, t, c);
  rect(x, y, t, h, c); rect(x + w - t, y, t, h, c);
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) {
    if ((i - cx) * (i - cx) + (j - cy) * (j - cy) <= r * r) set(i, j, c);
  }
}
function tri(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: RGB): void {
  const minX = Math.max(0, Math.min(x1, x2, x3)), maxX = Math.min(W - 1, Math.max(x1, x2, x3));
  const minY = Math.max(0, Math.min(y1, y2, y3)), maxY = Math.min(H - 1, Math.max(y1, y2, y3));
  const d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
  if (d === 0) return;
  for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
    const a = ((y2 - y3) * (i - x3) + (x3 - x2) * (j - y3)) / d;
    const b = ((y3 - y1) * (i - x3) + (x1 - x3) * (j - y3)) / d;
    const g = 1 - a - b;
    if (a >= 0 && b >= 0 && g >= 0) set(i, j, c);
  }
}
function line(x1: number, y1: number, x2: number, y2: number, t: number, c: RGB): void {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x1 + ((x2 - x1) * s) / steps);
    const y = Math.round(y1 + ((y2 - y1) * s) / steps);
    disc(x, y, Math.floor(t / 2), c);
  }
}

// ------------------------------------------------------------------- font
// 5x7 glyphs, seven rows of five bits, '#' = ink.
const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '....#', '....#', '....#', '....#', '#...#', '.###.'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '.#.#.', '..#..', '..#..', '..#..', '.#.#.', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '##..#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '#####'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  "'": ['..#..', '..#..', '..#..', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '(': ['...##', '..#..', '.#...', '.#...', '.#...', '..#..', '...##'],
  ')': ['##...', '..#..', '...#.', '...#.', '...#.', '..#..', '##...'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '"': ['.#.#.', '.#.#.', '.#.#.', '.....', '.....', '.....', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
};
function textW(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}
function drawText(x: number, y: number, s: string, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] ?? FONT['?']!;
    for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++) {
      if (g[r]![col] === '#') rect(cx + col * scale, y + r * scale, scale, scale, c);
    }
    cx += 6 * scale;
  }
  return cx - x;
}
function centered(y: number, s: string, scale: number, c: RGB): void {
  drawText(Math.round((W - textW(s, scale)) / 2), y, s, scale, c);
}
function wrap(s: string, maxChars: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur.length === 0) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur.length > 0) lines.push(cur);
  return lines;
}
function para(x: number, y: number, s: string, maxChars: number, scale: number, c: RGB, leading: number): number {
  let cy = y;
  for (const ln of wrap(s, maxChars)) { drawText(x, cy, ln, scale, c); cy += leading; }
  return cy;
}

// ------------------------------------------------------------ illustrations
// Lead scene: Reko Diq — desert mountains, a mine headframe, a rescue
// helicopter and an ambulance-white cross tent under a hard sun.
function drawMineScene(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  disc(x + w - 62, y + 52, 30, GOLD);
  disc(x + w - 62, y + 52, 22, [242, 196, 92]);
  tri(x, y + h - 90, x + 150, y + 60, x + 300, y + h - 90, [146, 118, 84]);
  tri(x + 120, y + h - 90, x + 270, y + 90, x + w, y + h - 90, [120, 94, 64]);
  rect(x, y + h - 92, w, 92, SAND);
  // headframe
  const hx = x + 58, hy = y + h - 190;
  line(hx, y + h - 92, hx + 34, hy, 6, INK);
  line(hx + 88, y + h - 92, hx + 54, hy, 6, INK);
  line(hx + 10, y + h - 92, hx + 78, y + h - 92, 6, INK);
  line(hx + 22, hy + 44, hx + 66, hy + 44, 4, INK);
  disc(hx + 44, hy + 16, 15, INK);
  disc(hx + 44, hy + 16, 8, PAPER);
  line(hx + 44, hy + 24, hx + 44, hy + 74, 4, RED);
  rect(hx + 30, hy + 74, 28, 22, RED);
  // buildings / tents
  rect(x + 190, y + h - 128, 84, 36, WHITE);
  tri(x + 184, y + h - 128, x + 232, y + h - 152, x + 280, y + h - 128, NAVY);
  rect(x + 224, y + h - 112, 16, 20, NAVY);
  rect(x + w - 118, y + h - 118, 66, 26, WHITE);
  rect(x + w - 96, y + h - 110, 10, 10, RED);
  rect(x + w - 100, y + h - 106, 18, 3, RED);
  // helicopter
  const cx = x + w - 150, cy = y + 58;
  rect(cx - 34, cy - 8, 62, 18, INK);
  tri(cx + 28, cy - 6, cx + 52, cy + 2, cx + 28, cy + 8, INK);
  line(cx - 34, cy, cx - 66, cy - 12, 5, INK);
  line(cx - 66, cy - 22, cx - 66, cy - 2, 5, INK);
  line(cx - 58, cy - 26, cx + 44, cy - 26, 5, INK);
  disc(cx - 4, cy + 1, 7, SKY);
  line(cx - 20, cy + 16, cx + 16, cy + 16, 4, INK);
  frame(x, y, w, h, 4, INK);
}
function iconJet(x: number, y: number): void {
  rect(x, y, 108, 74, SKY);
  rect(x, y + 52, 108, 22, SEA);
  tri(x + 12, y + 34, x + 62, y + 20, x + 62, y + 40, INK);
  tri(x + 40, y + 26, x + 58, y + 8, x + 66, y + 26, INK);
  tri(x + 16, y + 30, x + 4, y + 16, x + 28, y + 28, INK);
  rect(x + 58, y + 56, 30, 8, WHITE);
  rect(x + 66, y + 50, 14, 8, WHITE);
  frame(x, y, 108, 74, 3, INK);
}
function iconFlag(x: number, y: number): void {
  rect(x, y, 108, 74, [214, 226, 238]);
  line(x + 22, y + 66, x + 22, y + 8, 5, INK);
  rect(x + 25, y + 10, 62, 10, RED);
  rect(x + 25, y + 20, 62, 10, WHITE);
  rect(x + 25, y + 30, 62, 10, NAVY);
  rect(x + 25, y + 10, 26, 15, NAVY);
  disc(x + 38, y + 17, 3, WHITE);
  frame(x, y, 108, 74, 3, INK);
}
function iconTunnel(x: number, y: number): void {
  rect(x, y, 108, 74, [70, 66, 60]);
  tri(x + 54, y + 8, x + 14, y + 70, x + 94, y + 70, [38, 36, 32]);
  tri(x + 54, y + 20, x + 26, y + 70, x + 82, y + 70, [16, 15, 13]);
  tri(x + 54, y + 34, x + 42, y + 62, x + 66, y + 62, FLAME);
  tri(x + 54, y + 44, x + 47, y + 62, x + 61, y + 62, GOLD);
  frame(x, y, 108, 74, 3, INK);
}
function iconGlobe(x: number, y: number): void {
  rect(x, y, 108, 74, NAVY);
  disc(x + 54, y + 37, 27, [126, 178, 214]);
  disc(x + 44, y + 28, 9, GREEN);
  disc(x + 64, y + 46, 11, GREEN);
  disc(x + 66, y + 24, 6, GREEN);
  line(x + 27, y + 37, x + 81, y + 37, 2, NAVY);
  frame(x, y, 108, 74, 3, INK);
}

// ------------------------------------------------------------------- page
fillAll(PAPER);
frame(14, 14, W - 28, H - 28, 5, INK);
frame(26, 26, W - 52, H - 52, 2, INK);

// Masthead
centered(42, 'ONE PAGE - THE WHOLE DAY - EVERY STORY SOURCED AND DATED', 2, GREY);
centered(70, 'THE WORLD TODAY', 10, INK);
rect(40, 152, W - 80, 4, RED);
rect(40, 162, W - 80, 46, INK);
centered(174, 'SUNDAY 6 DECEMBER 2026', 4, WHITE);
centered(218, 'THE NEWS OF ONE DAY, SUMMED UP IN ONE IMAGE', 2, RED);

// Lead story
const LY = 246;
drawText(40, LY, 'LEAD STORY - PAKISTAN', 3, RED);
drawText(40, LY + 34, 'MINE SIEGE ENDS:', 6, INK);
drawText(40, LY + 82, '8 HOSTAGES DEAD', 6, INK);
drawMineScene(648, LY, 336, 252);
para(40, LY + 134,
  'GUNMEN STORMED THE REKO DIQ COPPER-GOLD MINE IN BALOCHISTAN, SEIZING DOZENS OF HOSTAGES. ' +
  'ALL SEVEN ATTACKERS WERE KILLED AND 950 STAFF EVACUATED, BUT EIGHT CAPTIVES DIED: ONE ' +
  'AUSTRALIAN, TWO SOUTH AFRICANS AND FIVE PAKISTANIS. BARRICK HALTED ALL WORK AT THE MINE.',
  49, 2, INK, 19);
drawText(40, LY + 256, 'SOURCES: CNN - REUTERS - AP - 6 DEC 2026', 2, NAVY);
rect(40, LY + 268, W - 80, 4, INK);

// Panels
interface Panel { kicker: string; color: RGB; head: string[]; body: string; src: string; icon: (x: number, y: number) => void; }
const panels: Panel[] = [
  {
    kicker: 'MIDDLE EAST - HORMUZ', color: RED,
    head: ['F-16 DOWN: US', 'PROBES OWN FIRE'],
    body: 'US INVESTIGATORS PROBE WHETHER ITS OWN JET DOWNED AN F-16 NEAR HORMUZ. THE PILOT EJECTED AND WAS RESCUED BY A DRONE BOAT.',
    src: 'CNN - 6 DEC', icon: iconJet,
  },
  {
    kicker: 'UNITED STATES', color: NAVY,
    head: ['FORT HOOD GUNMAN', 'EXECUTED AT LAST'],
    body: 'THE ARMY EXECUTED NIDAL HASAN BY FIRING SQUAD AT FORT HOOD, THE FIRST US MILITARY EXECUTION IN 65 YEARS. HE KILLED 13 IN 2009.',
    src: 'REUTERS - 6 DEC', icon: iconFlag,
  },
  {
    kicker: 'CHINA', color: RED,
    head: ['TUNNEL FIRE KILLS', '26 - FIVE HELD'],
    body: 'THE FUJIAN TUNNEL FIRE TOLL STANDS AT 26, ALL BUS PASSENGERS, 10 INJURED. FIVE PEOPLE, INCLUDING BOTH DRIVERS, WERE DETAINED.',
    src: 'XINHUA - CCTV', icon: iconTunnel,
  },
  {
    kicker: 'DIPLOMACY - DOHA', color: NAVY,
    head: ['WORLD LEADERS END', 'DOHA TRUST FORUM'],
    body: 'THE 24TH DOHA FORUM ENDS TODAY, THEME REDEFINING GLOBAL TRUST: 6,750 GUESTS, 126 COUNTRIES, SYRIA\'S AL-SHARAA, UN CHIEF GUTERRES.',
    src: 'QNA - 6 DEC', icon: iconGlobe,
  },
];
const PY = LY + 286;
const PW = 464, PH = 196, GAP = 12;
for (let i = 0; i < panels.length; i++) {
  const p = panels[i]!;
  const x = 40 + (i % 2) * (PW + GAP);
  const y = PY + Math.floor(i / 2) * (PH + GAP);
  frame(x, y, PW, PH, 3, INK);
  rect(x, y, PW, 30, p.color);
  drawText(x + 12, y + 7, p.kicker, 2, WHITE);
  drawText(x + PW - 12 - textW(p.src, 2), y + 7, p.src, 2, WHITE);
  p.icon(x + PW - 122, y + 42);
  let hy = y + 46;
  for (const hl of p.head) { drawText(x + 12, hy, hl, 3, INK); hy += 30; }
  para(x + 12, y + 122, p.body, 37, 2, INK, 17);
}

// Sport strip
const SY = PY + 2 * (PH + GAP) + 4;
rect(40, SY, W - 80, 48, NAVY);
drawText(56, SY + 14, 'SPORT', 3, GOLD);
para(176, SY + 7,
  'ABU DHABI GP TODAY: HADJAR STARTS THE F1 SEASON FINALE ON HIS FIRST POLE, 1:23.956, AHEAD OF ANTONELLI.',
  66, 2, WHITE, 18);

// -------------------------------------------------------------------- PNG
function crc32(buf: Buffer): number {
  let table = crcTable;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    crcTable = table;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
let crcTable: Int32Array | null = null;
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
const raw = Buffer.alloc(H * (1 + W * 3));
for (let j = 0; j < H; j++) {
  raw[j * (1 + W * 3)] = 0;
  Buffer.from(px.buffer, j * W * 3, W * 3).copy(raw, j * (1 + W * 3) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // colour type RGB
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote entry.png ${png.length} bytes ${W}x${H}`);
