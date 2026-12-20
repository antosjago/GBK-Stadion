'use strict';

if (typeof THREE === 'undefined') {
  const b = document.getElementById('enter-btn');
  if (b) b.textContent = 'Gagal memuat three.js — cek koneksi / file three.min.js';
  throw new Error('three.js tidak ditemukan.');
}

const $ = (id) => document.getElementById(id);
const dashEl = $('dashboard');
// Grading sinematik (saturasi 0.88, kontras 1.06) dipindah dari CSS filter ke shader:
// hasil visual sama, tapi tidak ada lagi pass filter layar penuh per frame.
THREE.ShaderChunk.encodings_fragment += `
{ float _l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 _c = mix(vec3(_l), gl_FragColor.rgb, 0.88);
  gl_FragColor.rgb = clamp((_c - 0.5) * 1.06 + 0.5, 0.0, 1.0); }`;
const PI = Math.PI;
const rupiah = (n) => 'Rp ' + n.toLocaleString('id-ID');
const rupiahShort = (n) => 'Rp ' + Math.round(n / 1000) + 'K';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let FDT = 1 / 60; // durasi frame (detik), dipakai agar animasi sama halus di 60/120/144Hz
const kLerp = (k) => 1 - Math.pow(1 - k, FDT * 60);
// warna hex (sRGB) -> THREE.Color linear, supaya warna tampil sesuai aslinya
const C = (hex) => new THREE.Color(hex).convertSRGBToLinear();

function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h += h << 13; h ^= h >>> 7; h += h << 3; h ^= h >>> 17; h += h << 5;
  return ((h >>> 0) % 100000) / 100000;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* =====================================================================
   DATA STADION (satuan meter)
   ===================================================================== */
const TIERS = {
  lower: { rows: 13, seats: 22, prefix: 100, label: 'Lantai Bawah', a: 62, b: 88, da: 13, db: 13, h: 1.6, dh: 9.6 },
  upper: { rows: 16, seats: 30, prefix: 200, label: 'Lantai Atas', a: 78, b: 104, da: 22, db: 22, h: 15.0, dh: 17.5 },
};
const STANDS = [
  { id: 'east', name: 'Timur', from: -40, to: 40 },
  { id: 'south', name: 'Selatan', from: 40, to: 140 },
  { id: 'west', name: 'Barat', from: 140, to: 220 },
  { id: 'north', name: 'Utara', from: 220, to: 320 },
];
// kategori & warna mengikuti denah resmi: VIP (ungu), Kategori 1 (hijau), Kategori 2 (biru), Kategori 3 (oranye)
const CAT = { vip: ['#a24fd0', 750000, 'VIP'], k1: ['#2fb872', 500000, 'Kategori 1'], k2: ['#2f6fe0', 300000, 'Kategori 2'], k3: ['#f59a23', 175000, 'Kategori 3'] };
const mkZone = (n, c) => ({ name: n, price: CAT[c][1], color: CAT[c][0], cat: CAT[c][2] });
const ZONES = {
  'west-lower':  mkZone('VIP Barat', 'vip'),
  'east-lower':  mkZone('VIP Timur', 'vip'),
  'west-upper':  mkZone('Kategori 1 Barat', 'k1'),
  'east-upper':  mkZone('Kategori 1 Timur', 'k1'),
  'north-lower': mkZone('Kategori 2 Utara', 'k2'),
  'south-lower': mkZone('Kategori 2 Selatan', 'k2'),
  'north-upper': mkZone('Kategori 3 Utara', 'k3'),
  'south-upper': mkZone('Kategori 3 Selatan', 'k3'),
};
Object.entries(ZONES).forEach(([key, z]) => {
  const [stand, tier] = key.split('-');
  z.key = key; z.standId = stand; z.tier = tier;
  z.standName = STANDS.find((s) => s.id === stand).name;
});

const PITCH_W = 68, PITCH_L = 105;
// elips stadion (dipakai untuk plaza, jalan, pohon)
const EA = 110, EB = 136;
// permukaan tribun (tinggi sebagai fungsi radius): dipakai kursi, tangga, kamera, fasad
const SURF = { lower: (a) => 1.2 + 0.74 * (a - 60.8), upper: (a) => 15.5 + 0.76 * (a - 77) };

function ep(a, b, h, deg) {
  const t = (deg * PI) / 180;
  return [a * Math.cos(t), h, -b * Math.sin(t)];
}
function seatWorld(b, r, s) {
  const T = TIERS[b.tier];
  const v = (r - 0.5) / T.rows;
  const u = 0.07 + 0.86 * ((s - 0.5) / T.seats);
  const deg = lerp(b.d0, b.d1, u);
  const aa = T.a + T.da * v;
  const p = ep(aa, T.b + T.db * v, SURF[b.tier](aa) + 0.02, deg);
  return { x: p[0], y: p[1], z: p[2], rot: Math.atan2(-p[0], -p[2]) };
}

const blocks = [];
const blockByNum = {};
const zoneBlocks = {};
Object.keys(ZONES).forEach((k) => (zoneBlocks[k] = []));
(function buildBlocks() {
  let gi = 0;
  STANDS.forEach((st) => {
    const n = Math.round((st.to - st.from) / 20);
    for (let k = 0; k < n; k++) {
      ['lower', 'upper'].forEach((tier) => {
        const num = TIERS[tier].prefix + 1 + gi;
        const zoneKey = st.id + '-' + tier;
        const b = {
          num, tier, zoneKey, zone: ZONES[zoneKey],
          d0: st.from + k * 20 + 0.9, d1: st.from + k * 20 + 20 - 0.9,
          soldRatio: 0.28 + hash01('ratio' + num) * 0.36,
          freeCache: null,
        };
        blocks.push(b); blockByNum[num] = b; zoneBlocks[zoneKey].push(b);
      });
      gi++;
    }
  });
})();

const soldByUser = new Set();
const seatKey = (b, r, s) => `${b.num}-${r}-${s}`;
// kursi yang tertutup platform kamera siaran (barat & timur) ditiadakan
const CAM_DECKS = [180, 0].map((dg) => { const p = ep(74.2, 100.2, 12.45, dg); return { x: p[0], z: p[2] }; });
const BLOCKED = new Set();
blocks.forEach((b) => {
  if (b.tier !== 'lower') return;
  const T = TIERS[b.tier];
  for (let r = 1; r <= T.rows; r++) for (let s = 1; s <= T.seats; s++) {
    const p = seatWorld(b, r, s);
    if (CAM_DECKS.some((d) => Math.abs(p.x - d.x) < 2.1 && Math.abs(p.z - d.z) < 6.6)) BLOCKED.add(seatKey(b, r, s));
  }
});
function isSold(b, r, s) {
  const k = seatKey(b, r, s);
  return soldByUser.has(k) || BLOCKED.has(k) || hash01('seat' + k) < b.soldRatio;
}
const totalSeats = (b) => TIERS[b.tier].rows * TIERS[b.tier].seats;
function freeSeats(b) {
  if (b.freeCache == null) {
    const T = TIERS[b.tier];
    let n = 0;
    for (let r = 1; r <= T.rows; r++) for (let s = 1; s <= T.seats; s++) if (!isSold(b, r, s)) n++;
    b.freeCache = n;
  }
  return b.freeCache;
}
function zoneStats(key) {
  let free = 0, total = 0;
  zoneBlocks[key].forEach((b) => { free += freeSeats(b); total += totalSeats(b); });
  return { free, total };
}

/* =====================================================================
   STATE & THREE.JS
   ===================================================================== */
let state = 'overview'; // overview | zone | block | pov
let activeZone = null;
let activeBlock = null;
let selectedSeat = null;

const canvas = $('gl');
const isSmall = Math.min(innerWidth, innerHeight) < 700 || matchMedia('(pointer:coarse)').matches;
const _dpr0 = window.devicePixelRatio || 1;
// MSAA hanya berguna kalau layar low-dpi; di layar dpr tinggi supersampling sudah cukup (hemat bandwidth besar)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: _dpr0 < 1.5, alpha: true, stencil: false, powerPreference: 'high-performance' });
const HQ = !isSmall;
const SHADOWS = true; // bayangan aktif di semua perangkat (peta bayangan lebih kecil di ponsel)
renderer.shadowMap.enabled = SHADOWS;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // bayangan statis: dirender ulang hanya saat perlu
renderer.shadowMap.needsUpdate = true;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.setClearColor(0x000000, 0);
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
const MAX_ANISO = Math.min(isSmall ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
const Q = { mode: 'ultra', locked: false, scale: 1 };
const MIN_SCALE = isSmall ? 0.6 : 0.75;
let baseExposure = 1;
function basePR() {
  const dpr = window.devicePixelRatio || 1;
  // Ultra: tetap supersampling (tajam walau dpr 1) tapi dibatasi supaya jumlah piksel tidak meledak
  if (Q.mode === 'ultra') return isSmall ? clamp(dpr, 1.25, 1.75) : clamp(Math.max(dpr, 1.25), 1, 2);
  return isSmall ? clamp(dpr, 1, 1.25) : clamp(dpr, 1, 1.5);
}
function applyRes() { renderer.setPixelRatio(clamp(basePR() * Q.scale, 0.7, 3)); }
function applyQuality() {
  applyRes(); renderer.setSize(innerWidth, innerHeight);
  document.querySelectorAll('.quality-toggle').forEach((btn) => { btn.textContent = Q.mode === 'ultra' ? 'Ultra HD' : 'HD'; });
}
// resolusi dinamis: hanya turun tipis kalau FPS benar-benar drop; tidak aktif saat pemuatan awal
let _gf = performance.now(), _ga = 0, _gn = 0, _gcool = 0, _lite = false;
function perfGovernor() {
  const n = performance.now(), dt = n - _gf; _gf = n;
  if (n < 2500 || dt > 250 || document.hidden) { _ga = _gn = 0; return; }
  _ga += dt; _gn++;
  if (_gn < 30) return;
  const avg = _ga / _gn; _ga = _gn = 0;
  if (n < _gcool) return;
  if (avg > 20 && Q.scale > MIN_SCALE) { Q.scale = Math.max(MIN_SCALE, Q.scale - 0.1); applyRes(); _gcool = n + 900; }
  else if (avg < 17.5 && Q.scale < 1) { Q.scale = Math.min(1, Q.scale + 0.05); applyRes(); _gcool = n + 4000; }
  const lite = Q.scale <= MIN_SCALE + 0.01 && avg > 20;   // sudah di resolusi minimum tapi tetap berat -> blur kaca UI dimatikan
  if (lite && !_lite) { _lite = true; document.body.classList.add('lite-ui'); }
  else if (_lite && Q.scale > MIN_SCALE + 0.2) { _lite = false; document.body.classList.remove('lite-ui'); }
}

const _deferQ = []; function defer(fn) { _deferQ.push(fn); }
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a1640, 0.0009);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 4000);

const hemi = new THREE.HemisphereLight(0xc5d5e8, 0x343b3d, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe8c7, 1.05);
sun.position.set(-140, 260, 120);
scene.add(sun);
const fill = new THREE.DirectionalLight(0x9eb8d4, 0.3);
fill.position.set(160, 120, -140);
scene.add(fill);
const SUN_N = new THREE.Vector3(-170, 250, -205), SUN_D = new THREE.Vector3(-330, 130, 170);
if (SHADOWS) {
  sun.castShadow = true;
  { const ms = Math.min(HQ ? 3072 : 2048, renderer.capabilities.maxTextureSize); sun.shadow.mapSize.set(ms, ms); }
  const sc = sun.shadow.camera;
  sc.left = -195; sc.right = 195; sc.top = 195; sc.bottom = -195; sc.near = 20; sc.far = 850;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.3; sun.shadow.radius = 2.2;
}

/* =====================================================================
   TEMA SIANG / MALAM
   ===================================================================== */
const THEME_KEY = 'sugbk-theme';
const theme = { t: 0, target: 0 };
const themeFns = [];
const onTheme = (fn) => themeFns.push(fn);
const _tc = new THREE.Color();
function mixCol(out, a, b, t) { out.set(a).lerp(_tc.set(b), t); return out.convertSRGBToLinear(); }
const SKY = { night: ['#03060d', '#0e1a2e', '#27374c'], day: ['#2f4b7e', '#e7a46f', '#f5d3a8'] };

function applyTheme(raw) {
  const t = raw * raw * (3 - 2 * raw);
  themeFns.forEach((fn) => fn(t));
}
onTheme((t) => {
  const c = SKY.night.map((n, i) => new THREE.Color(n).lerp(new THREE.Color(SKY.day[i]), t));
  scene.fog.color.copy(c[1]).convertSRGBToLinear();
  scene.fog.density = lerp(0.0013, 0.00115, t);
  mixCol(hemi.color, '#8d98b0', '#a9b7d6', t);
  mixCol(hemi.groundColor, '#14161c', '#6b5646', t);
  hemi.intensity = lerp(0.3, 0.45, t);
  baseExposure = lerp(0.78, 0.74, t);
  mixCol(sun.color, '#c3cfe6', '#ffb982', t);
  sun.intensity = lerp(0.7, 2.1, t);
  sun.position.lerpVectors(SUN_N, SUN_D, t);
  mixCol(fill.color, '#7d8aa6', '#8fa6cf', t);
  fill.intensity = lerp(0.22, 0.25, t);
  const hx = c.map((x) => '#' + x.getHexString());
  document.body.style.background = `linear-gradient(180deg, ${hx[0]} 0%, ${hx[1]} 58%, ${hx[2]} 100%)`;
  document.body.classList.toggle('day', t > 0.5);
  const mt = document.querySelector('meta[name="theme-color"]');
  if (mt) mt.content = hx[0];
});

const ICON_SUN = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.8 6.8 0 0 0 9.7 9.7z"/></svg>';

function setTheme(dayOn, instant) {
  theme.target = dayOn ? 1 : 0;
  if (instant) { theme.t = theme.target; applyTheme(theme.t); }
  try { localStorage.setItem(THEME_KEY, dayOn ? 'day' : 'night'); } catch (e) {}
  document.querySelectorAll('.theme-toggle').forEach((b) => {
    b.innerHTML = dayOn ? ICON_MOON + '<span>Malam</span>' : ICON_SUN + '<span>Sore</span>';
    b.setAttribute('aria-label', dayOn ? 'Ganti ke mode malam' : 'Ganti ke mode sore');
  });
}

/* =====================================================================
   TEKSTUR PROSEDURAL REALISTIS & PBR ENV
   ===================================================================== */
// srgb=true untuk tekstur warna, false untuk alpha/bump
const textRedraws = [];
// live=true: tekstur berisi teks, digambar ulang otomatis setelah font web selesai dimuat
function makeCanvas(w, h, draw, srgb = true, live = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = MAX_ANISO;
  if (srgb) t.encoding = THREE.sRGBEncoding;
  if (live) textRedraws.push(() => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; });
  return t;
}
if (document.fonts && document.fonts.load) {
  Promise.all([document.fonts.load('800 30px "Sora"'), document.fonts.load('700 30px "Plus Jakarta Sans"')])
    .then(() => textRedraws.forEach((f) => f())).catch(() => {});
}
function wrapTex(t, rx, ry) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; }
// gambar elemen dengan salinan di tepi agar tekstur bisa di-tile mulus
function tiled(g, w, h, x, y, pad, fn) {
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const ox = dx * w, oy = dy * h;
    if ((dx === -1 && x > pad) || (dx === 1 && x < w - pad) || (dy === -1 && y > pad) || (dy === 1 && y < h - pad)) continue;
    fn(x + ox, y + oy);
  }
}

const glowTex = makeCanvas(64, 64, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.1, 'rgba(255,255,255,.75)'); r.addColorStop(0.28, 'rgba(255,255,255,.16)'); r.addColorStop(0.6, 'rgba(255,255,255,.03)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});

const concreteTex = makeCanvas(256, 256, (g, w, h) => {
  const r = mulberry32(31); g.fillStyle = '#a3a5aa'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) {
    const x = r() * w, y = r() * h, rad = 6 + r() * 26, v = Math.round(130 + r() * 60);
    tiled(g, w, h, x, y, rad, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, rad); gr.addColorStop(0, `rgba(${v},${v},${v + 4},.14)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2); });
  }
  for (let i = 0; i < 6500; i++) { const v = Math.round(100 + r() * 100); g.fillStyle = `rgba(${v},${v},${v + 4},0.16)`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
});
wrapTex(concreteTex, 70, 2);

// tribun beton bertingkat (anak tangga + lorong tangga antar blok tiap 20°)
const stepTex = makeCanvas(256, 320, (g, w, h) => {
  const r = mulberry32(55);
  g.fillStyle = '#9b9ea6'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { const v = Math.round(110 + r() * 90); g.fillStyle = `rgba(${v},${v},${v + 4},0.15)`; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
  const sh = h / 10;
  for (let i = 0; i < 10; i++) {
    const y = i * sh;
    const gr = g.createLinearGradient(0, y, 0, y + sh); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.20)');
    g.fillStyle = gr; g.fillRect(0, y, w, sh);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, y, w, 3);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, y + 3, w, 2);
  }
  g.fillStyle = 'rgba(26,30,38,.62)'; g.fillRect(0, 0, 15, h); g.fillRect(w - 15, 0, 15, h);
  g.fillStyle = 'rgba(230,232,236,.45)';
  for (let i = 0; i < 40; i++) { const y = (i * h) / 40; g.fillRect(2, y, 11, 2); g.fillRect(w - 13, y, 11, 2); }
});
wrapTex(stepTex, 18, 1);

const roofTex = makeCanvas(64, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, '#aab1bc'); gr.addColorStop(0.5, '#e1e5ec'); gr.addColorStop(1, '#b6bcc7');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = mulberry32(12);
  for (let i = 0; i < 700; i++) { const v = Math.round(150 + r() * 90); g.fillStyle = `rgba(${v},${v},${v + 4},0.10)`; g.fillRect(r() * w, r() * h, 1, 2 + r() * 6); }
  g.fillStyle = 'rgba(30,36,48,.55)'; g.fillRect(0, 0, 2, h);      // sambungan panel radial
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(2, 0, 1, h);
  g.fillStyle = 'rgba(30,36,48,.38)'; g.fillRect(0, 0, w, 2); g.fillRect(0, h / 2, w, 2);
});
wrapTex(roofTex, 360, 3);

const winTex = makeCanvas(32, 64, (g, w, h) => {
  const r = mulberry32(8); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  for (let y = 3; y < h - 3; y += 5) for (let x = 3; x < w - 3; x += 5) {
    if (r() > 0.55) { g.fillStyle = r() > 0.8 ? '#bcd6ff' : '#ffd59a'; g.fillRect(x, y, 3, 3); }
  }
});

/* ---------- RUMPUT ---------- */
// ubin rumput halaman (di-tile ke seluruh tanah)
const grassTex = makeCanvas(512, 512, (g, w, h) => {
  const r = mulberry32(77);
  g.fillStyle = '#4b7b2c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    const x = r() * w, y = r() * h, rad = 24 + r() * 70, hue = 72 + r() * 40, l = 20 + r() * 16;
    tiled(g, w, h, x, y, rad, (X, Y) => {
      const gr = g.createRadialGradient(X, Y, 0, X, Y, rad);
      gr.addColorStop(0, `hsla(${hue},45%,${l}%,.30)`); gr.addColorStop(1, 'hsla(0,0%,0%,0)');
      g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
    });
  }
  g.lineCap = 'round';
  for (let i = 0; i < 7500; i++) {
    const x = r() * w, y = r() * h, len = 5 + r() * 11, ang = -PI / 2 + (r() - 0.5) * 1.3;
    g.strokeStyle = `hsla(${70 + r() * 42},${42 + r() * 28}%,${16 + r() * 34}%,${0.45 + r() * 0.3})`;
    g.lineWidth = 0.8 + r() * 1.1;
    tiled(g, w, h, x, y, 16, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(ang) * len, Y + Math.sin(ang) * len); g.stroke(); });
  }
});
wrapTex(grassTex, 1, 1);

// lapangan: garis potong rumput, helai rumput halus, garis kapur, bekas injakan
const pitchTex = (function () {
  const BIG = HQ ? 1.5 : 1;
  const W0 = 1024, H0 = 1536, k = BIG;
  return makeCanvas(W0 * k, H0 * k, (g, w, h) => {
    g.scale(k, k);
    const stripes = 22;
    for (let i = 0; i < stripes; i++) {
      const y = (i * H0) / stripes;
      const gr = g.createLinearGradient(0, y, 0, y + H0 / stripes);
      if (i % 2 === 0) { gr.addColorStop(0, '#2b6a33'); gr.addColorStop(1, '#2e7036'); }
      else { gr.addColorStop(0, '#3d7f43'); gr.addColorStop(1, '#397a40'); }
      g.fillStyle = gr; g.fillRect(0, y, W0, H0 / stripes + 1);
    }
    for (let j = 0; j < 8; j++) if (j % 2) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect((j * W0) / 8, 0, W0 / 8, H0); }   // pola kotak potongan rumput seperti stadion asli
    const rnd = mulberry32(101);
    // bercak warna halus
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W0, y = rnd() * H0, rad = 40 + rnd() * 120, hue = 88 + rnd() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `hsla(${hue},45%,${22 + rnd() * 14}%,.16)`); gr.addColorStop(1, 'hsla(0,0%,0%,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // bekas injakan area gawang & tengah
    [[W0 / 2, 170, 130, 80], [W0 / 2, H0 - 170, 130, 80], [W0 / 2, H0 / 2, 90, 90]].forEach(([x, y, rx, ry]) => {
      g.save(); g.translate(x, y); g.scale(rx / ry, 1);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, ry); gr.addColorStop(0, 'rgba(108,92,52,.34)'); gr.addColorStop(1, 'rgba(108,92,52,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, ry, 0, PI * 2); g.fill(); g.restore();
    });
    // garis lapangan
    g.strokeStyle = 'rgba(244,246,240,0.94)'; g.lineWidth = 7; g.lineJoin = 'miter';
    const padX = 56, padY = 64;
    g.strokeRect(padX, padY, W0 - padX * 2, H0 - padY * 2);
    g.beginPath(); g.moveTo(padX, H0 / 2); g.lineTo(W0 - padX, H0 / 2); g.stroke();
    g.beginPath(); g.arc(W0 / 2, H0 / 2, 118, 0, PI * 2); g.stroke();
    g.fillStyle = 'rgba(244,246,240,.95)'; g.beginPath(); g.arc(W0 / 2, H0 / 2, 8, 0, PI * 2); g.fill();
    g.strokeRect((W0 - 520) / 2, padY, 520, 210); g.strokeRect((W0 - 240) / 2, padY, 240, 74);
    g.strokeRect((W0 - 520) / 2, H0 - padY - 210, 520, 210); g.strokeRect((W0 - 240) / 2, H0 - padY - 74, 240, 74);
    g.beginPath(); g.arc(W0 / 2, padY + 145, 7, 0, PI * 2); g.fill();
    g.beginPath(); g.arc(W0 / 2, H0 - padY - 145, 7, 0, PI * 2); g.fill();
    g.beginPath(); g.arc(W0 / 2, padY + 145, 110, 0.22 * PI, 0.78 * PI); g.stroke();
    g.beginPath(); g.arc(W0 / 2, H0 - padY - 145, 110, 1.22 * PI, 1.78 * PI); g.stroke();
    [[padX, padY, 0, PI / 2], [W0 - padX, padY, PI / 2, PI], [W0 - padX, H0 - padY, PI, 1.5 * PI], [padX, H0 - padY, 1.5 * PI, 2 * PI]].forEach(([x, y, a0, a1]) => { g.beginPath(); g.arc(x, y, 22, a0, a1); g.stroke(); });
    // helai rumput halus di atas garis (garis kapur tampak menyatu)
    g.lineCap = 'round';
    const blades = HQ ? 52000 : 30000;
    for (let i = 0; i < blades; i++) {
      const x = rnd() * W0, y = rnd() * H0, len = 3 + rnd() * 6, ang = -PI / 2 + (rnd() - 0.5) * 0.9;
      const stripe = Math.floor(y / (H0 / stripes)) % 2;
      g.strokeStyle = `hsla(${96 + rnd() * 20},${46 + rnd() * 20}%,${(stripe ? 30 : 22) + rnd() * 20}%,${0.28 + rnd() * 0.28})`;
      g.lineWidth = 0.7 + rnd() * 0.7;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
    }
  });
})();

/* ---------- Lintasan, plaza, jalan, papan iklan ---------- */
const plazaTex = makeCanvas(256, 256, (g, w, h) => {
  const r = mulberry32(14), n = 8, s = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = Math.round(150 + r() * 34); g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect(i * s, j * s, s, s);
    g.fillStyle = 'rgba(0,0,0,.05)'; for (let q = 0; q < 28; q++) g.fillRect(i * s + r() * s, j * s + r() * s, 1.5, 1.5);
  }
  g.strokeStyle = 'rgba(40,40,44,.55)'; g.lineWidth = 1.6;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
});
wrapTex(plazaTex, 130, 6);

const roadTex = makeCanvas(256, 128, (g, w, h) => {
  const r = mulberry32(19); g.fillStyle = '#34373d'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4200; i++) { const v = Math.round(40 + r() * 60); g.fillStyle = `rgba(${v},${v},${v + 3},.35)`; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
  g.fillStyle = 'rgba(235,235,225,.9)'; g.fillRect(0, 6, w, 3); g.fillRect(0, h - 9, w, 3);
  g.fillStyle = 'rgba(240,200,70,.92)'; g.fillRect(0, h / 2 - 1.5, w * 0.55, 3);
});
wrapTex(roadTex, 110, 1);

/* ---- SPONSOR & PAPAN LED (bergulir) ---- */
const SPONSORS = [['#0b2a6b', 'GBK ARENA', '#ffffff'], ['#e4002b', 'PERTAMINA', '#ffffff'], ['#00529c', 'BRI', '#ffcc00'], ['#f4f4f4', 'TELKOMSEL', '#e60012'],
  ['#003d79', 'MANDIRI', '#fcb017'], ['#0f7b5b', 'TOKOPEDIA', '#ffffff'], ['#c8102e', 'INDOMIE', '#ffffff'], ['#101418', 'GOJEK', '#00c853']];
const TICKER = [['#0a1d44', 'INDONESIA vs JAPAN', '#ffffff'], ['#c8102e', 'GBK ARENA • 19:00 WIB', '#ffffff'], ['#111826', 'TIKET RESMI: GBK.ID', '#ffd34d'], ['#0f7b5b', 'GARUDA DI DADAKU!', '#ffffff']];
const rotList = (arr, n) => arr.map((_, i) => arr[(i + n) % arr.length]);
function drawLed(g, w, h, items) {
  g.fillStyle = '#05070c'; g.fillRect(0, 0, w, h);
  const pw = w / items.length;
  items.forEach(([bg, tx, fg], i) => {
    const x = i * pw, gr = g.createLinearGradient(0, 0, 0, h);
    g.fillStyle = bg; g.fillRect(x + 3, 6, pw - 6, h - 12);
    gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = gr; g.fillRect(x + 3, 6, pw - 6, h - 12);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = h * 0.34; g.font = `800 ${px}px "Sora", Arial, sans-serif`;
    const m = g.measureText(tx).width, mx = pw - 40; if (m > mx) { px = Math.floor((px * mx) / m); g.font = `800 ${px}px "Sora", Arial, sans-serif`; }
    g.fillText(tx, x + pw / 2, h / 2 + 2);
  });
  g.fillStyle = 'rgba(0,0,0,.26)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
}
const adBase = makeCanvas(2048, 128, (g, w, h) => drawLed(g, w, h, SPONSORS), true, true);
const adScroll = [], ledScroll = [];
function adMat(rx) {
  const t = adBase.clone(); t.needsUpdate = true; wrapTex(t, rx, 1); textRedraws.push(() => { t.needsUpdate = true; }); adScroll.push(t);
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.65, roughness: 0.35, metalness: 0.1 });
}

const pbrMats = [];
let envNight = null, envDay = null;
(function buildEnv() {
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    const mk = (day) => {
      const es = new THREE.Scene();
      const gt = makeCanvas(8, 128, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        if (day) { gr.addColorStop(0, '#4f8fdc'); gr.addColorStop(0.5, '#e8f3ff'); gr.addColorStop(1, '#5f6b52'); }
        else { gr.addColorStop(0, '#070d22'); gr.addColorStop(0.5, '#3a5599'); gr.addColorStop(1, '#0a0f1f'); }
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      });
      es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ map: gt, side: THREE.BackSide })));
      return pm.fromScene(es, 0.02).texture;
    };
    envNight = mk(false); envDay = mk(true);
  } catch (e) { envNight = envDay = null; }
})();
const HAS_ENV = !!envNight;
function pbr(opts, env = 1) {
  const o = Object.assign({}, opts);
  if (o.color !== undefined) o.color = C(o.color);
  if (o.emissive !== undefined) o.emissive = C(o.emissive);
  const m = new THREE.MeshStandardMaterial(o);
  m.userData.env = env;
  if (HAS_ENV) { m.envMap = envNight; m.envMapIntensity = env; }
  pbrMats.push(m); return m;
}
onTheme((t) => {
  if (!HAS_ENV) return;
  const e = t < 0.5 ? envNight : envDay, k = 0.35 + 0.65 * Math.abs(t - 0.5) * 2;
  pbrMats.forEach((m) => { m.envMap = e; m.envMapIntensity = m.userData.env * k; });
});

function pathE(a, b, h, N = 360) {
  const out = [];
  for (let i = 0; i <= N; i++) out.push(ep(a, b, h, (i / N) * 360));
  return out;
}
// jalur persegi panjang bersudut bulat (bentuk lintasan lari stadion); jumlah titik sama untuk dalam & luar
function rrPath(hx, hz, r, h, ns = 20, na = 14) {
  const sx = hx - r, sz = hz - r, out = [];
  const seg = (n, f) => { for (let i = 0; i < n; i++) out.push(f(i / n)); };
  seg(ns, (u) => [hx, h, -sz + 2 * sz * u]);
  seg(na, (u) => { const a = u * PI / 2; return [sx + r * Math.cos(a), h, sz + r * Math.sin(a)]; });
  seg(ns, (u) => [sx - 2 * sx * u, h, hz]);
  seg(na, (u) => { const a = PI / 2 + u * PI / 2; return [-sx + r * Math.cos(a), h, sz + r * Math.sin(a)]; });
  seg(ns, (u) => [-hx, h, sz - 2 * sz * u]);
  seg(na, (u) => { const a = PI + u * PI / 2; return [-sx + r * Math.cos(a), h, -sz + r * Math.sin(a)]; });
  seg(ns, (u) => [-sx + 2 * sx * u, h, -hz]);
  seg(na, (u) => { const a = 1.5 * PI + u * PI / 2; return [sx + r * Math.cos(a), h, -sz + r * Math.sin(a)]; });
  out.push(out[0].slice());
  return out;
}
function ringGeo(A, B, uRepeat = 1) {
  const n = A.length, pos = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    pos.push(A[i][0], A[i][1], A[i][2], B[i][0], B[i][1], B[i][2]);
    const u = (i / (n - 1)) * uRepeat; uv.push(u, 0, u, 1);
  }
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* =====================================================================
   DIRECTIONAL CLIPPING (CUTAWAY HALUS SAAT ZOOM BLOK & POV)
   ===================================================================== */
const shellClipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6);
const shellClipMats = [];
function registerShellMat(m) {
  m.clippingPlanes = [shellClipPlane];
  m.clipShadows = true;
  shellClipMats.push(m);
  return m;
}

/* =====================================================================
   RUMPUT 3D (INSTANCED, BERGOYANG ANGIN) & POHON
   ===================================================================== */
const windTime = { value: 0 };
const tuftTex = makeCanvas(128, 128, (g, w, h) => {
  const r = mulberry32(5);
  for (let i = 0; i < 18; i++) {
    const x0 = 12 + r() * 104, ht = 46 + r() * 78, lean = (r() - 0.5) * 36, bw = 2.2 + r() * 2.8;
    const gr = g.createLinearGradient(0, h, 0, h - ht), hue = 76 + r() * 36, sat = 42 + r() * 26;
    gr.addColorStop(0, `hsl(${hue},${sat}%,${25 + r() * 9}%)`);
    gr.addColorStop(1, `hsl(${hue + 5},${sat + 10}%,${38 + r() * 22}%)`);
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0 - bw, h);
    g.quadraticCurveTo(x0 - bw * 0.4 + lean * 0.3, h - ht * 0.55, x0 + lean, h - ht);
    g.quadraticCurveTo(x0 + bw * 0.4 + lean * 0.5, h - ht * 0.55, x0 + bw, h);
    g.closePath(); g.fill();
  }
});
function mergeGeos(list) {
  const pos = [], uv = [], nor = [], idx = []; let off = 0;
  list.forEach((g) => {
    const p = g.attributes.position, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); uv.push(u.getX(i), u.getY(i)); nor.push(0, 1, 0); }
    Array.from(g.index.array).forEach((i) => idx.push(i + off)); off += p.count;
  });
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  m.setIndex(idx); return m;
}
const tuftGeo = (function () {
  const base = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  return mergeGeos([base, base.clone().rotateY(PI / 3), base.clone().rotateY((2 * PI) / 3)]);
})();
const tuftMat = new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, metalness: 0, emissive: 0x1f3d16 });
onTheme((t) => { tuftMat.emissiveIntensity = lerp(1, 0.25, t); });
tuftMat.onBeforeCompile = (sh) => {
  sh.uniforms.uWind = windTime;
  sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    float hh = position.y * position.y;
    transformed.x += sin(uWind * 1.7 + instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17) * 0.16 * hh;
    transformed.z += cos(uWind * 1.3 + instanceMatrix[3].z * 0.23 + instanceMatrix[3].x * 0.05) * 0.10 * hh;
  `);
};
const tuftMeshes = [];
function scatterTufts(count, seed, sampler, hMin, hMax, widthK = 1) {
  const mesh = new THREE.InstancedMesh(tuftGeo, tuftMat, count);
  const d = new THREE.Object3D(), col = new THREE.Color(), rnd = mulberry32(seed);
  let n = 0;
  for (let tries = 0; n < count && tries < count * 8; tries++) {
    const p = sampler(rnd); if (!p) continue;
    const h = lerp(hMin, hMax, rnd());
    d.position.set(p[0], p[1], p[2]); d.rotation.y = rnd() * PI;
    d.scale.set(h * (1.5 + rnd() * 0.9) * widthK, h, h * (1.5 + rnd() * 0.9) * widthK); d.updateMatrix();
    mesh.setMatrixAt(n, d.matrix);
    col.setRGB(0.5 + rnd() * 0.35, 0.6 + rnd() * 0.3, 0.38 + rnd() * 0.3);
    mesh.setColorAt(n, col); n++;
  }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false; mesh.receiveShadow = false;
  scene.add(mesh); tuftMeshes.push(mesh); return mesh;
}
const ellAt = (q, deg) => ep(EA * q, EB * q, 0, deg);
/* ----- tata letak kota (dipakai pohon/rumput agar tidak menembus aspal) ----- */
const AVE_DEG = [45, 135, 225, 315];
const LOTS = [0, 90, 180].map((deg) => { const p = ellAt(1.86, deg); return { deg, x: p[0], z: p[2], rot: Math.atan2(p[0], p[2]) }; });
function blocked(x, z) {
  const q = Math.hypot(x / EA, z / EB);
  if ((q > 2.47 && q < 2.66) || (q > 2.72 && q < 3.3)) return true;
  if (Math.hypot(x, z) > 120) for (const dg of AVE_DEG) { const a = (dg * PI) / 180, dx = Math.cos(a), dz = -Math.sin(a); if (x * dx + z * dz > 0 && Math.abs(-x * dz + z * dx) < 15) return true; }
  if (Math.abs(x + 20) < 130 && Math.abs(z - 281) < 72) return true; // kompleks Stadion Madya
  for (const L of LOTS) { const ex = x - L.x, ez = z - L.z, c = Math.cos(L.rot), s = Math.sin(L.rot); if (Math.abs(ex * c - ez * s) < 50 && Math.abs(ex * s + ez * c) < 32) return true; }
  return false;
}

const PARKS = [[17, 38], [52, 73], [107, 128], [142, 163], [197, 218], [322, 343]];
function inPark(x, z) {
  const q = Math.hypot(x / EA, z / EB); if (q < 1.6 || q > 2.4) return false;
  let a = (Math.atan2(-z / EB, x / EA) * 180) / PI; if (a < 0) a += 360;
  return PARKS.some(([a0, a1]) => a >= a0 - 1 && a <= a1 + 1);
}
const MAIN_GATE_K = 10, MAIN_GATE_DEG = 15 + MAIN_GATE_K * 30;
function gateFrame(deg) {
  const t = (deg * PI) / 180, p = ep(105, 131, 0, deg);
  let nx = Math.cos(t) / 105, nz = -Math.sin(t) / 131; const L = Math.hypot(nx, nz); nx /= L; nz /= L;
  const rot = Math.atan2(nx, nz);
  return { x: p[0], z: p[2], rot, c: Math.cos(rot), sn: Math.sin(rot) };
}
const MAIN_GATE = gateFrame(MAIN_GATE_DEG), STATUE_Z = 34;
const STATUE_POS = { x: MAIN_GATE.x + STATUE_Z * MAIN_GATE.sn, z: MAIN_GATE.z + STATUE_Z * MAIN_GATE.c };
const CLOUDS = [];
const floodLights = [];
(function buildWorld() {
  /* ----- Tanah rumput Senayan ----- */
  const gTex = grassTex.clone(); gTex.needsUpdate = true; wrapTex(gTex, 280, 280);
  const groundMat = new THREE.MeshStandardMaterial({ map: gTex, bumpMap: gTex, bumpScale: 1.6, roughness: 1, metalness: 0, color: 0xffffff });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1700, 72), groundMat);
  ground.rotation.x = -PI / 2; ground.position.y = -0.25; ground.receiveShadow = SHADOWS; scene.add(ground);

  /* ----- Plaza paving & jalan lingkar ----- */
  const plazaMat = pbr({ map: plazaTex, bumpMap: plazaTex, bumpScale: 0.5, color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide }, 0.25);
  const plaza = new THREE.Mesh(ringGeo(pathE(104, 130, 0.03, 200), pathE(EA * 1.36, EB * 1.36, 0.03, 200), 1), plazaMat);
  plaza.receiveShadow = true; scene.add(plaza);
  const roadMat = pbr({ map: roadTex, bumpMap: roadTex, bumpScale: 0.4, color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide }, 0.3);
  const road = new THREE.Mesh(ringGeo(pathE(EA * 1.43, EB * 1.43, 0.05, 220), pathE(EA * 1.52, EB * 1.52, 0.05, 220), 1), roadMat);
  road.receiveShadow = true; scene.add(road);
  // bahu rumput pendek antara plaza dan jalan
  const curb = new THREE.Mesh(ringGeo(pathE(EA * 1.425, EB * 1.425, 0.1, 220), pathE(EA * 1.43, EB * 1.43, 0.1, 220), 1), pbr({ color: 0xb9bcc0, roughness: 0.8, side: THREE.DoubleSide }));
  scene.add(curb);

  /* ----- Skyline Jakarta ----- */
  const N = 190;
  const cityMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.85 });
  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cityMat, N);
  const d = new THREE.Object3D(), rnd = mulberry32(21);
  for (let i = 0; i < N; i++) {
    let a = rnd() * 2 * PI;
    let r = 700 + rnd() * 400;
    const w = 18 + rnd() * 30, h = 34 + rnd() * (70 + rnd() * 150) * (1 - (r - 700) / 1700);
    d.position.set(Math.cos(a) * r, h / 2 - 0.2, Math.sin(a) * r);
    d.scale.set(w, h, w + rnd() * 14); d.rotation.y = rnd() * PI; d.updateMatrix();
    boxes.setMatrixAt(i, d.matrix);
    boxes.setColorAt(i, new THREE.Color().setHSL(0.6 + rnd() * 0.06, 0.28, 0.32 + rnd() * 0.2).convertSRGBToLinear());
  }
  scene.add(boxes);

  // Lampu kota
  const pts = [], rnd2 = mulberry32(9);
  for (let i = 0; i < 520; i++) { const a = rnd2() * 2 * PI, r = 360 + rnd2() * 560; pts.push(Math.cos(a) * r, 2 + rnd2() * 30, Math.sin(a) * r); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const cityLights = new THREE.Points(lg, new THREE.PointsMaterial({ size: 4.2, map: glowTex, color: 0xffd79a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.88, fog: false }));
  scene.add(cityLights);

  // Bintang
  const sp = [], rs = mulberry32(3);
  for (let i = 0; i < 450; i++) { const a = rs() * 2 * PI, e = 0.12 + rs() * 1.3, r = 1800; sp.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, color: 0xcfe0ff, transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
  scene.add(stars);

  // Bulan, matahari & awan
  const sprite = (color, scale, pos) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.scale.set(scale, scale, 1); s.position.set(...pos); scene.add(s); return s;
  };
  const moon = sprite(0xd8e6ff, 170, [720, 560, -980]);
  const sunS = sprite(0xffb070, 760, [-1400, 400, 660]);
  const cloudTex = makeCanvas(512, 256, (g, w, h) => {
    const rc = mulberry32(11);
    for (let i = 0; i < 70; i++) {
      const t = rc(), x = w * (0.12 + 0.76 * t), y = h * (0.62 - 0.22 * Math.sin(t * PI) - rc() * 0.12), r = h * (0.1 + 0.2 * Math.sin(t * PI) * (0.5 + rc() * 0.7));
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    g.globalCompositeOperation = 'source-atop';           // dasar awan lebih gelap, puncak terang (volume)
    const sh = g.createLinearGradient(0, h * 0.25, 0, h * 0.75); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(70,60,90,.55)');
    g.fillStyle = sh; g.fillRect(0, 0, w, h);
  });
  const cloudMats = [0.5, 0.75, 1].map((k) => { const m = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false }); m.userData.k = k; return m; });
  const rcl = mulberry32(17);
  for (let i = 0; i < 38; i++) {
    const far = i > 12, ang = rcl() * PI * 2, dist = far ? 900 + rcl() * 700 : 150 + rcl() * 500;
    const cl = new THREE.Sprite(cloudMats[i % 3]), sw = far ? 520 + rcl() * 420 : 260 + rcl() * 200;
    cl.scale.set(sw, sw * (0.34 + rcl() * 0.1), 1);
    cl.position.set(Math.sin(ang) * dist, far ? 110 + rcl() * 150 : 200 + rcl() * 120, Math.cos(ang) * dist);
    scene.add(cl); CLOUDS.push(cl);
  }
  onTheme((t) => cloudMats.forEach((m) => { m.color.set('#6d7894').lerp(_tc.set('#ffbf94'), t); m.opacity = lerp(0.22, 0.95, t) * m.userData.k; }));

  /* ----- Infield: rumput pendek di sekeliling lapangan ----- */
  const inTex = grassTex.clone(); inTex.needsUpdate = true; wrapTex(inTex, 16, 25);
  // area di luar lintasan sampai tembok tribun: karet merah seperti lintasan GBK asli (bukan beton)
  const redTex = makeCanvas(256, 256, (g, w, h) => {
    g.fillStyle = '#9d4733'; g.fillRect(0, 0, w, h);
    const r = mulberry32(11);
    for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,205,185' : '62,12,9'},${0.035 + r() * 0.07})`; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); }
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,40,28' : '175,90,70'},${0.05 + r() * 0.05})`; g.beginPath(); g.ellipse(r() * w, r() * h, 8 + r() * 26, 6 + r() * 18, r() * 3, 0, PI * 2); g.fill(); }
  });
  wrapTex(redTex, 30, 42); redTex.anisotropy = MAX_ANISO;
  const infield = new THREE.Mesh(new THREE.CircleGeometry(1, 96), pbr({ map: redTex, color: 0xffffff, roughness: 0.9 }, 0.15));
  infield.rotation.x = -PI / 2; infield.scale.set(61, 87, 1); infield.position.y = -0.03; infield.receiveShadow = true; scene.add(infield);

  const PX = 1024 / (912 / PITCH_W), PZ = 1536 / (912 / PITCH_W); // 13,41 px/m: garis kapur tepat 105 x 68 m
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PX, PZ), pbr({ map: pitchTex, color: 0x93ad90, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, 0.2));
  pitch.rotation.x = -PI / 2; pitch.position.y = 0.07; pitch.receiveShadow = true; scene.add(pitch);

  // Gawang + jaring
  const goalMat = pbr({ color: 0xf4f6f9, roughness: 0.3, metalness: 0.6 });
  const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.28 });
  [-PITCH_L / 2, PITCH_L / 2].forEach((zPos) => {
    const dir = zPos > 0 ? 1 : -1;
    const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.44, 12), goalMat); pL.position.set(-3.66, 1.22, zPos);
    const pR = pL.clone(); pR.position.x = 3.66;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.32, 12), goalMat); bar.rotation.z = PI / 2; bar.position.set(0, 2.44, zPos);
    const net = new THREE.Mesh(new THREE.BoxGeometry(7.32, 2.44, 2.2, 14, 5, 4), netMat); net.position.set(0, 1.22, zPos + dir * 1.1);
    [pL, pR, bar].forEach((m) => { m.castShadow = SHADOWS; });
    scene.add(pL, pR, bar, net);
  });

  // Papan LED pinggir lapangan (sisi & belakang gawang)
  const sideAd = adMat(5), endAd = adMat(2);
  // papan iklan putih terpisah di tiap pinggir lapangan (seperti foto)
  (function whiteBoards() {
    const bm = pbr({ color: 0xf4f5f7, emissive: '#c9d2e3', emissiveIntensity: 0.3, roughness: 0.5, metalness: 0.05 }, 0.5);
    const L = [];
    for (let z = -54; z <= 54; z += 6.6) { L.push([39.7, z, PI / 2]); L.push([-39.7, z, PI / 2]); }
    for (let x = -26.4; x <= 26.5; x += 6.6) { L.push([x, 58.7, 0]); L.push([x, -58.7, 0]); }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.9, 0.12).translate(0, 0.45, 0), bm, L.length), o = new THREE.Object3D();
    L.forEach(([x, z, ry], i) => { o.position.set(x, 0.02, z); o.rotation.set(0, ry, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = SHADOWS; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
    onTheme((t) => { bm.emissiveIntensity = lerp(0.35, 0.0, t); });
  })();

  // ---- Tribun BERUNDAK NYATA: tiap baris = pijakan datar (tread) + tegakan vertikal (riser), pagar kaca & railing lorong ----
  // beton halus: bercak lembut + butiran sangat tipis (tanpa bump kasar), tile ~1,4 m
  const concreteDraw = (base, nose) => (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = mulberry32(nose ? 31 : 32);
    for (let i = 0; i < 46; i++) {
      const x = r() * w, y = r() * h, rad = 30 + r() * 80, light = r() < 0.5;
      tiled(g, w, h, x, y, rad, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, rad); gr.addColorStop(0, light ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2); });
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.018 + r() * 0.03})`; g.fillRect(r() * w, r() * h, 1, 1); }
    if (nose) { g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, h - 10, w, 10); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 0, w, 8); }
    else { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,.22)'); gr.addColorStop(0.4, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  };
  const treadTex = makeCanvas(256, 256, concreteDraw('#8b8e95', true));
  const riserTex = makeCanvas(256, 256, concreteDraw('#70747b', false));
  wrapTex(treadTex, 1, 1); wrapTex(riserTex, 1, 1);
  const treadMat = pbr({ map: treadTex, color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }, 0.2);
  const riserMat = pbr({ map: riserTex, color: 0xffffff, roughness: 0.94, side: THREE.DoubleSide }, 0.2);
  const SN = 300, TP = [], TU = [], TI = [], RP = [], RU = [], RI = [];
  const strip = (P, U, I, A, B, rep) => {
    const o = P.length / 3;
    for (let i = 0; i <= SN; i++) { const u = (i / SN) * rep; P.push(A[i][0], A[i][1], A[i][2], B[i][0], B[i][1], B[i][2]); U.push(u, 0, u, 1); }
    for (let i = 0; i < SN; i++) { const k = o + i * 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  };
  const P26 = (a, y) => pathE(a, a + 26, y, SN);
  // satu tier: n anak tangga dari aFrom, kedalaman depth; riser dari tinggi baseY ke tread pertama
  function stairTier(yFn, aFrom, depth, n, baseY) {
    let prevY = baseY;
    for (let k = 0; k < n; k++) {
      const a0 = aFrom + k * depth, a1 = a0 + depth, y = yFn(a0 + depth / 2);
      strip(RP, RU, RI, P26(a0, prevY), P26(a0, y), 420);      // tegakan di depan pijakan
      strip(TP, TU, TI, P26(a0, y), P26(a1, y), 420);          // pijakan datar
      prevY = y;
    }
    return prevY;
  }
  const lowerTop = stairTier(SURF.lower, 61, 1, 15, 0);          // 13 baris + 1 depan + 1 belakang
  strip(RP, RU, RI, P26(76, lowerTop), P26(76, 15.5), 420);      // dinding konkors lantai bawah
  strip(TP, TU, TI, P26(76, 15.5), P26(76.625, 15.5), 420);      // lorong konkors
  const upperTop = stairTier(SURF.upper, 76.625, 1.375, 18, 15.5);
  const wallAt = (h) => 105 + (5 * h) / 40;
  strip(TP, TU, TI, P26(101.375, upperTop), P26(wallAt(upperTop), upperTop), 420); // lorong belakang tier atas, rapat ke dinding
  const mkGeo = (P, U, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const treads = new THREE.Mesh(mkGeo(TP, TU, TI), treadMat), risers = new THREE.Mesh(mkGeo(RP, RU, RI), riserMat);
  treads.receiveShadow = risers.receiveShadow = true; risers.castShadow = SHADOWS;
  treads.frustumCulled = risers.frustumCulled = false;
  scene.add(treads, risers);
  // dinding bawah penahan tribun (tertutup penuh, tidak ada celah ke ruang kosong di bawah)
  const understruct = new THREE.Mesh(ringGeo(pathE(76, 102, 0, 180), pathE(76, 102, 15.5, 180), 420), riserMat); scene.add(understruct);
  const understruct2 = new THREE.Mesh(ringGeo(pathE(101.375, 127.375, 0, 180), pathE(101.375, 127.375, upperTop, 180), 420), riserMat); scene.add(understruct2);
  // pagar kaca di depan tribun bawah & belakang tribun atas
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe6f2, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  const barMat = pbr({ color: 0xc8ced8, roughness: 0.3, metalness: 0.85 }, 0.8);
  [[61, 1.2 + 0.74 * 0.2], [101.375, upperTop]].forEach(([a, y]) => {
    scene.add(new THREE.Mesh(ringGeo(pathE(a, a + 26, y, 180), pathE(a, a + 26, y + 1.05, 180), 60), glassMat));
    scene.add(new THREE.Mesh(ringGeo(pathE(a - 0.05, a + 25.95, y + 1.07, 180), pathE(a + 0.08, a + 26.08, y + 1.07, 180), 1), barMat));
  });
  // railing lorong (di batas tiap blok) mengikuti kemiringan tangga
  (function aisleRails() {
    const geo = new THREE.CylinderGeometry(0.04, 0.04, 1, 6), n = blocks.length, im = new THREE.InstancedMesh(geo, barMat, n), dm = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
    blocks.forEach((b, i) => {
      const lo = b.tier === 'lower', a0 = lo ? 61.5 : 77.3, a1 = lo ? 75.5 : 101.0, fn = lo ? SURF.lower : SURF.upper;
      const v1 = new THREE.Vector3(...ep(a0, a0 + 26, fn(a0) + 1.0, b.d0 - 0.9)), v2 = new THREE.Vector3(...ep(a1, a1 + 26, fn(a1) + 1.0, b.d0 - 0.9)), dir = new THREE.Vector3().subVectors(v2, v1), L = dir.length();
      dm.position.copy(v1).add(v2).multiplyScalar(0.5); dm.quaternion.setFromUnitVectors(up, dir.normalize()); dm.scale.set(1, L, 1); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix);
    });
    im.frustumCulled = false; scene.add(im);
  })();

  // Dinding luar & atap temu gelang (di-clip otomatis saat zoom blok / POV)
  const wallMat = registerShellMat(pbr({ map: concreteTex, bumpMap: concreteTex, bumpScale: 1.2, color: 0xd6d6d2, roughness: 0.85, side: THREE.DoubleSide }, 0.2));
  const wallOuter = new THREE.Mesh(ringGeo(pathE(105, 131, 0, 180), pathE(110, 136, 40, 180), 12), wallMat);
  wallOuter.castShadow = wallOuter.receiveShadow = true; scene.add(wallOuter);

  const roofMat = registerShellMat(pbr({ map: roofTex, color: 0xffffff, roughness: 0.42, metalness: 0.45, side: THREE.DoubleSide }, 0.8));
  const roof = new THREE.Mesh(ringGeo(pathE(66, 92, 40.8, 180), pathE(111.4, 137.4, 44.4, 180), 8), roofMat);
  roof.castShadow = SHADOWS; roof.receiveShadow = true; scene.add(roof);

  // ---- Atap tertutup rapat: tidak ada celah ke luar (fascia), sisi bawah (soffit) gelap, rusuk baja & strip lampu ----
  // fascia luar: menutup celah antara puncak dinding (31.5) dan tepi atap (35.8)
  const fascia = new THREE.Mesh(ringGeo(pathE(109.6, 135.6, 39.2, 180), pathE(111.6, 137.6, 44.6, 180), 12), registerShellMat(pbr({ color: 0xf4f5f7, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide }, 0.5)));
  fascia.castShadow = fascia.receiveShadow = true; scene.add(fascia);
  // lapisan bawah atap (soffit) lebih gelap, seperti panel baja berlapis
  const soffitMat = registerShellMat(new THREE.MeshStandardMaterial({ color: 0x2b313c, roughness: 0.78, metalness: 0.35, side: THREE.DoubleSide }));
  const soffit = new THREE.Mesh(ringGeo(pathE(66, 92, 40.64, 180), pathE(111.2, 137.2, 44.24, 180), 8), soffitMat);
  scene.add(soffit);
  // bibir (valance) tepi dalam atap yang menggantung ke bawah
  const valMat = registerShellMat(new THREE.MeshStandardMaterial({ color: 0x3a414d, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }));
  const valance = new THREE.Mesh(ringGeo(pathE(66, 92, 40.8, 180), pathE(65.7, 91.7, 39.0, 180), 8), valMat);
  valance.castShadow = SHADOWS; scene.add(valance);
  // cincin lampu putih menyala di tepi dalam atap
  { const rg2 = new THREE.MeshBasicMaterial({ color: 0xeaf1ff, transparent: true, opacity: 0.95, fog: false, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(ringGeo(pathE(65.5, 91.5, 38.6, 240), pathE(65.5, 91.5, 40.0, 240), 1), rg2));
    onTheme((t) => { rg2.opacity = lerp(0.95, 0.15, t); }); }
  // rusuk baja radial di bawah atap
  (function ribs() {
    const NR = 96, rg = new THREE.BoxGeometry(0.5, 0.75, 1), im = new THREE.InstancedMesh(rg, beamMatRib(), NR), dm = new THREE.Object3D();
    const up = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < NR; i++) {
      const dg = (i / NR) * 360;
      const v1 = new THREE.Vector3(...ep(66.2, 92.2, 40.65, dg)), v2 = new THREE.Vector3(...ep(111, 137, 44.25, dg));
      const dir = new THREE.Vector3().subVectors(v2, v1), L = dir.length();
      dm.position.copy(v1).add(v2).multiplyScalar(0.5); dm.quaternion.setFromUnitVectors(up, dir.normalize()); dm.scale.set(1, 1, L); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix);
    }
    im.frustumCulled = false; scene.add(im);
    function beamMatRib() { return registerShellMat(new THREE.MeshStandardMaterial({ color: 0x2a2f39, roughness: 0.45, metalness: 0.8 })); }
  })();
  // strip lampu LED memanjang di bawah atap
  const stripMats = [0.3, 0.62, 0.9].map((u) => {
    const a = 66 + 45.2 * u, b = a + 26, h = 40.8 + 3.6 * u - 0.28;
    const m = registerShellMat(new THREE.MeshBasicMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0.9, fog: false, side: THREE.DoubleSide }));
    scene.add(new THREE.Mesh(ringGeo(pathE(a, b, h, 180), pathE(a + 0.8, b + 0.8, h, 180), 1), m)); return m;
  });
  onTheme((t) => stripMats.forEach((m) => { m.opacity = lerp(0.42, 0.08, t); }));

  // Tiang & rangka baja atap
  const beamMat = registerShellMat(pbr({ color: 0xb4bfd0, roughness: 0.4, metalness: 0.7 }, 0.9));
  for (let dg = 0; dg < 360; dg += 15) {
    const v1 = new THREE.Vector3(...ep(105, 131, 0, dg)), v2 = new THREE.Vector3(...ep(110.5, 136.5, 43.9, dg));
    const dir = new THREE.Vector3().subVectors(v2, v1);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, dir.length(), 8), beamMat);
    beam.position.copy(v1).add(v2).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    beam.castShadow = SHADOWS; scene.add(beam);
  }

  // Lampu atap & lampu sorot
  const lampP = [];
  for (let dg = 0; dg < 360; dg += 2.5) { const p = ep(72, 98, 40.4, dg); lampP.push(p[0], p[1], p[2]); }
  const lampG = new THREE.BufferGeometry(); lampG.setAttribute('position', new THREE.Float32BufferAttribute(lampP, 3));
  const roofLight = new THREE.Points(lampG, registerShellMat(new THREE.PointsMaterial({ size: 2.6, map: glowTex, color: 0xffe9c4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  scene.add(roofLight);

  [[-84, 43, -108], [84, 43, -108], [-84, 43, 108], [84, 43, 108]].forEach(([x, y, z], li) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.2, 2.8), registerShellMat(new THREE.MeshBasicMaterial({ color: 0xcfc3a6 })));
    lamp.position.set(x, y, z); lamp.lookAt(0, 0, 0); scene.add(lamp);
    if (isSmall && li % 3 !== 0) return; // HP: 2 lampu sorot cukup, jauh lebih ringan
    const light = new THREE.PointLight(0xffe6bd, 1.0, 300, 1.5);
    light.position.set(x * 0.9, y - 2, z * 0.9); scene.add(light); floodLights.push(light);
  });

  /* ----- Tiang lampu jalan ----- */
  const NL = 44, postGeo = new THREE.CylinderGeometry(0.13, 0.2, 10, 8).translate(0, 5, 0);
  const posts = new THREE.InstancedMesh(postGeo, pbr({ color: 0x4a5160, roughness: 0.5, metalness: 0.7 }), NL);
  const lampPts = [];
  for (let i = 0; i < NL; i++) {
    const p = ellAt(1.395, (i / NL) * 360);
    d.position.set(p[0], 0, p[2]); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); posts.setMatrixAt(i, d.matrix);
    lampPts.push(p[0], 10.2, p[2]);
  }
  scene.add(posts);
  const lpG = new THREE.BufferGeometry(); lpG.setAttribute('position', new THREE.Float32BufferAttribute(lampPts, 3));
  const lampGlow = new THREE.Points(lpG, new THREE.PointsMaterial({ size: 6, map: glowTex, color: 0xffc98a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  scene.add(lampGlow);

  /* ----- Rumput 3D ----- */
  // lintasan lari merah mengelilingi lapangan (seperti GBK asli)
  const trackTex = makeCanvas(64, 256, (g, w, h) => {
    g.fillStyle = '#9d4733'; g.fillRect(0, 0, w, h);
    const r = mulberry32(5);
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,200,180' : '60,10,8'},${0.04 + r() * 0.07})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
    g.fillStyle = 'rgba(245,240,235,.9)';
    for (let i = 0; i <= 8; i++) g.fillRect(0, (i / 8) * (h - 4), w, i % 8 === 0 ? 5 : 3);
  });
  wrapTex(trackTex, 70, 1);
  // lintasan merah berbentuk stadion (sisi lurus + ujung melengkung), 8 lajur, seperti foto udara
  const TRK_IN = [41, 60.5, 20], TRK_OUT = [49.6, 69.1, 28.6];
  const track = new THREE.Mesh(ringGeo(rrPath(TRK_IN[0], TRK_IN[1], TRK_IN[2], 0.012), rrPath(TRK_OUT[0], TRK_OUT[1], TRK_OUT[2], 0.012), 1), pbr({ map: trackTex, bumpMap: trackTex, bumpScale: 0.4, color: 0xffffff, roughness: 0.88, side: THREE.DoubleSide }, 0.15));
  track.receiveShadow = true; scene.add(track);
  const lineMat = pbr({ color: 0xf1f2ee, roughness: 0.7, side: THREE.DoubleSide }, 0.2);
  scene.add(new THREE.Mesh(ringGeo(rrPath(40.55, 60.05, 19.55, 0.03), rrPath(41, 60.5, 20, 0.03), 1), lineMat));
  scene.add(new THREE.Mesh(ringGeo(rrPath(49.6, 69.1, 28.6, 0.03), rrPath(49.95, 69.45, 28.95, 0.03), 1), lineMat));
  // pinggir rumput hijau tua antara lapangan dan lintasan
  { const pts = rrPath(41, 60.5, 20, 0.005, 10, 8), pos = [0, 0.005, 0], idx = [];
    pts.forEach((q) => pos.push(q[0], q[1], q[2]));
    for (let i = 1; i < pts.length; i++) idx.push(0, i + 1, i);   // kipas dari tengah: bentuk cembung, tanpa glitch segitiga
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setIndex(idx); bg.computeVertexNormals();
    const bd = new THREE.Mesh(bg, pbr({ color: '#2f5f33', roughness: 1, side: THREE.DoubleSide }, 0.1));
    bd.receiveShadow = true; scene.add(bd); }
  // rumput pendek di infield (di luar garis lapangan & papan iklan)
  if (false) scatterTufts(HQ ? 4400 : 1900, 41, (rnd) => {
    const x = (rnd() * 2 - 1) * 47, z = (rnd() * 2 - 1) * 73.5;
    if ((x * x) / (46.6 * 46.6) + (z * z) / (73 * 73) > 1) return null;
    if (Math.abs(x) < 34.2 && Math.abs(z) < 52.8) return null;
    if ((x * x) / (40.2 * 40.2) + (z * z) / (64.2 * 64.2) > 1) return null; // area lintasan merah
    if (Math.abs(x) > 37.8 && Math.abs(x) < 39 && Math.abs(z) < 41.5) return null;
    if (Math.abs(z) > 60.5 && Math.abs(z) < 61.6 && Math.abs(x) < 19.2) return null;
    return [x, -0.02, z];
  }, 0.22, 0.45, 0.55);
  // bahu rumput antara plaza dan jalan
  scatterTufts(HQ ? 3000 : 1100, 42, (rnd) => {
    const p = ellAt(lerp(1.36, 1.425, rnd()), rnd() * 360); return [p[0], -0.1, p[2]];
  }, 0.5, 0.9);
  // padang rumput luar
  scatterTufts(HQ ? 15000 : 5500, 43, (rnd) => {
    const q = 1.53 + (3.1 - 1.53) * Math.pow(rnd(), 1.5); const p = ellAt(q, rnd() * 360);
    return blocked(p[0], p[2]) || inPark(p[0], p[2]) ? null : [p[0], -0.22, p[2]];
  }, 0.9, 1.9);

  /* ----- Pohon realistis (batang + tajuk daun) ----- */
  const leafTex = makeCanvas(256, 256, (g, w, h) => {
    const r = mulberry32(61); g.fillStyle = '#2a5a22'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const x = r() * w, y = r() * h, rx = 4 + r() * 9, hue = 78 + r() * 44, l = 12 + r() * 34;
      tiled(g, w, h, x, y, 14, (X, Y) => { g.fillStyle = `hsla(${hue},${44 + r() * 24}%,${l}%,.75)`; g.beginPath(); g.ellipse(X, Y, rx, rx * 0.5, r() * PI, 0, PI * 2); g.fill(); });
    }
  });
  wrapTex(leafTex, 2, 2);
  const leafGeo = new THREE.IcosahedronGeometry(1, 2);
  (function jitter() {
    const p = leafGeo.attributes.position, nrm = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), L = Math.hypot(x, y, z);
      const nx = x / L, ny = y / L, nz = z / L;
      const nz1 = hash01(`${nx.toFixed(2)},${ny.toFixed(2)},${nz.toFixed(2)}`);
      const f = 0.82 + nz1 * 0.3 + Math.sin(nx * 7) * Math.cos(nz * 6) * 0.07;
      p.setXYZ(i, nx * f, ny * f * 0.86, nz * f); nrm.push(nx, ny, nz);
    }
    leafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  })();
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, bumpMap: leafTex, bumpScale: 2.5, roughness: 0.95, metalness: 0 });
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.46, 1, 7).translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: C('#4b3626'), roughness: 1 });

  const trees = [], rt = mulberry32(88);
  for (let i = 0; i < 90; i++) { // baris di tepi jalan
    const p = ellAt(1.585 + (rt() - 0.5) * 0.03, (i / 90) * 360 + (rt() - 0.5) * 2); if (!blocked(p[0], p[2])) trees.push([p[0], p[2], 8 + rt() * 4]);
  }
  for (let i = 0; i < (HQ ? 360 : 180); i++) { // hutan kota
    const q = 1.7 + Math.pow(rt(), 1.3) * 1.9; const p = ellAt(q, rt() * 360); if (!blocked(p[0], p[2])) trees.push([p[0], p[2], 8 + rt() * 9]);
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const crowns = new THREE.InstancedMesh(leafGeo, leafMat, trees.length * 3);
  const cc = new THREE.Color();
  trees.forEach(([x, z, H], i) => {
    d.position.set(x, -0.2, z); d.rotation.set(0, rt() * PI, 0); d.scale.set(H * 0.1, H * 0.62, H * 0.1); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix);
    const R = H * (0.28 + rt() * 0.08), hue = 0.25 + rt() * 0.07, lum = 0.3 + rt() * 0.1;
    const blobs = [[0, 0.78, 0, 1], [R * 0.6, 0.62, R * 0.3, 0.78], [-R * 0.55, 0.64, -R * 0.35, 0.8]];
    blobs.forEach(([ox, oy, oz, s], k) => {
      d.position.set(x + ox, -0.2 + H * oy, z + oz); d.rotation.set(0, rt() * PI, 0);
      d.scale.set(R * s * 1.15, R * s * 1.05, R * s * 1.15); d.updateMatrix(); crowns.setMatrixAt(i * 3 + k, d.matrix);
      cc.setHSL(hue, 0.38, lum * 0.8 + rt() * 0.05).convertSRGBToLinear(); crowns.setColorAt(i * 3 + k, cc);
    });
  });
  trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = true; crowns.instanceColor.needsUpdate = true;
  trunks.frustumCulled = crowns.frustumCulled = false;
  scene.add(trunks, crowns);

  onTheme((t) => {
    groundMat.color.copy(C('#8ea4a4')).lerp(new THREE.Color(1, 1, 1), t);
    cityMat.emissiveIntensity = lerp(0.6, 0.0, t);
    cityLights.material.opacity = lerp(0.88, 0.0, t);
    lampGlow.material.opacity = lerp(1, 0.0, t);
    stars.material.opacity = lerp(0.8, 0.0, t);
    moon.material.opacity = lerp(0.85, 0.0, t);
    sunS.material.opacity = lerp(0.0, 0.8, t);
    roofLight.material.opacity = lerp(0.5, 0.1, t);
    floodLights.forEach((l) => { l.intensity = lerp(0.85, 0.08, t) * (isSmall ? 1.5 : 1); });
    sideAd.emissiveIntensity = endAd.emissiveIntensity = lerp(0.55, 0.28, t);
  });
})();

/* =====================================================================
   DUNIA HIDUP: FASAD, LAYAR, MOBIL, BENDERA, STAF, PEMAIN, BANGKU PEMAIN, KAMERA
   ===================================================================== */
let liveUpdate = () => {};
const SKINS = ['#c08a64', '#a87550', '#8b5a3c', '#d2a07a', '#6e4430'];
function mergeKeep(list) {
  const pos = [], nor = [], uv = [], idx = []; let off = 0;
  list.forEach((g) => {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx.push(a[i] + off); } else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  });
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  m.setIndex(idx); return m;
}
const peopleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
// penonton hidup: sebagian melompat-lompat, sebagian bergoyang, plus "ombak" mengelilingi tribun (hanya instance di ketinggian tribun)
peopleMat.onBeforeCompile = (sh) => {
  sh.uniforms.uT = windTime;
  sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
    if (ip.y > 1.8) {
      float hh = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float wave = pow(max(0.0, sin(atan(ip.z, ip.x) * 3.0 - uT * 1.2)), 5.0);
      float jump = step(0.4, hh) * pow(max(0.0, sin(uT * (3.2 + hh * 2.4) + hh * 40.0)), 2.0);
      transformed.y += jump * 0.2 + wave * 0.32;
      transformed.x += sin(uT * 1.7 + hh * 20.0) * 0.025;
    }
    #endif`);
};
/* Generator manusia: pose duduk/berdiri, 3 gaya rambut (pendek, panjang, hijab), 2 level detail.
   Bagian dipisah per kanal warna: pants / shirt / skin / hair (rambut + sepatu + aksesori gelap). */
const _pgCache = {};
function personGeos(pose, hs = 0, lod = 1) {
  if (pose === true) pose = 'sit'; else if (!pose) pose = 'stand';
  const ck = pose + '|' + hs + '|' + lod; if (_pgCache[ck]) return _pgCache[ck];
  const hi = lod > 0, SG = hi ? 7 : 4, OPEN = !hi, BW = hi ? 10 : 6, BH = hi ? 8 : 4;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const limb = (a, b, r1, r2, seg = SG) => {
    const d = new THREE.Vector3().subVectors(b, a), L = Math.max(d.length(), 1e-3);
    const g = new THREE.CylinderGeometry(r2, r1, L, seg, 1, OPEN);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())));
    return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  };
  const ball = (x, y, z, r, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, BW, BH).scale(sx, sy, sz).translate(x, y, z);
  const box = (x, y, z, w, h, d, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); return g.translate(x, y, z); };
  const sit = pose === 'sit' || pose === 'cheer' || pose === 'clap' || pose === 'phone' || pose === 'desk';
  const headset = hi && (pose === 'op' || pose === 'desk');
  const lean = pose === 'op' ? 0.22 : sit ? 0.05 : 0;
  const hip = sit ? V(0, 0.52, -0.07) : V(0, 0.93, 0), Lt = sit ? 0.46 : 0.5;
  const dir = V(0, Math.cos(lean), Math.sin(lean));
  const neck = hip.clone().addScaledVector(dir, Lt), shC = hip.clone().addScaledVector(dir, Lt - 0.05), HC = hip.clone().addScaledVector(dir, Lt + 0.2);
  const AR = {
    sit: [[0.27, 0.70, -0.02], [0.14, 0.62, 0.22]], cheer: [[0.36, 1.18, 0.02], [0.38, 1.50, 0.06]],
    clap: [[0.26, 0.74, 0.16], [0.06, 0.98, 0.28]], phone: [[0.26, 0.78, 0.20], [0.08, 1.02, 0.33]],
    desk: [[0.25, 0.76, 0.12], [0.12, 0.80, 0.38]], stand: [[0.255, 1.13, 0.02], [0.245, 0.87, 0.06]],
    op: [[0.27, 1.14, 0.19], [0.11, 1.28, 0.40]],
  }[pose] || [[0.255, 1.13, 0.02], [0.245, 0.87, 0.06]];
  const P = [], S = [], K = [], H = [];

  // kaki + sepatu
  const legs = sit
    ? { k: [0.11, 0.56, 0.40], a: [0.115, 0.09, 0.46], h: [0.1, 0.52, -0.04], sh: [0.115, 0.03, 0.54] }
    : { k: [0.1, 0.5, 0.02], a: [0.1, 0.07, 0], h: [0.1, 0.93, 0], sh: [0.1, 0.03, 0.06] };
  [-1, 1].forEach((sx) => {
    const h0 = V(sx * legs.h[0], legs.h[1], legs.h[2]), k0 = V(sx * legs.k[0], legs.k[1], legs.k[2]), a0 = V(sx * legs.a[0], legs.a[1], legs.a[2]);
    P.push(limb(h0, k0, 0.088, 0.07), limb(k0, a0, 0.066, 0.048));
    if (hi) { P.push(ball(k0.x, k0.y, k0.z, 0.07)); H.push(box(sx * legs.sh[0], legs.sh[1], legs.sh[2], 0.11, 0.07, 0.27)); }
  });
  P.push(ball(hip.x, hip.y, hip.z, 0.155, 1.15, 0.66, 0.95));

  // badan
  const tg = new THREE.CylinderGeometry(0.15, 0.14, Lt, hi ? 9 : 6, 1, OPEN).scale(1.32, 1, 0.8);
  tg.translate(0, Lt / 2, 0); tg.rotateX(lean); tg.translate(hip.x, hip.y, hip.z); S.push(tg);

  // lengan: lengan baju pendek + kulit
  [-1, 1].forEach((sx) => {
    const Sp = V(sx * 0.215, shC.y, shC.z), E = V(sx * AR[0][0], AR[0][1], AR[0][2]), Hd = V(sx * AR[1][0], AR[1][1], AR[1][2]);
    if (hi) {
      const M = Sp.clone().lerp(E, 0.5);
      S.push(ball(Sp.x, Sp.y, Sp.z, 0.078), limb(Sp, M, 0.062, 0.055)); K.push(limb(M, E, 0.047, 0.042), limb(E, Hd, 0.042, 0.034), ball(Hd.x, Hd.y, Hd.z, 0.042, 1, 0.9, 1.15));
    } else { S.push(limb(Sp, E, 0.06, 0.05)); K.push(limb(E, Hd, 0.042, 0.036)); }
  });

  // kepala
  K.push(ball(HC.x, HC.y, HC.z, 0.105, 0.93, 1.12, 1.0));
  if (hi) {
    K.push(limb(neck, V(HC.x, HC.y - 0.07, HC.z), 0.046, 0.04, 6), ball(HC.x, HC.y - 0.015, HC.z + 0.1, 0.018), ball(HC.x - 0.098, HC.y, HC.z - 0.01, 0.02, 0.5, 1, 1), ball(HC.x + 0.098, HC.y, HC.z - 0.01, 0.02, 0.5, 1, 1));
  }
  if (hs === 2) {
    S.push(new THREE.SphereGeometry(0.124, BW + 4, BH, PI / 2 + 0.75, PI * 2 - 1.5, 0, PI).scale(0.95, 1.17, 1.09).translate(HC.x, HC.y + 0.002, HC.z - 0.02));
    S.push(limb(V(neck.x, neck.y + 0.1, neck.z - 0.03), V(neck.x, neck.y - 0.08, neck.z), 0.115, 0.2));
  } else {
    H.push(new THREE.SphereGeometry(0.114, BW + 2, BH, 0, PI * 2, 0, PI * 0.58).scale(0.95, 1.14, 1.05).rotateX(-0.3).translate(HC.x, HC.y + 0.012, HC.z - 0.02));
    if (hs === 1) H.push(limb(V(HC.x, HC.y + 0.03, HC.z - 0.1), V(HC.x, HC.y - 0.21, HC.z - 0.12 + (hi ? 0 : 0.02)), 0.1, 0.075));
  }
  if (headset) {
    [-1, 1].forEach((sx) => { H.push(ball(HC.x + sx * 0.112, HC.y, HC.z, 0.042, 0.6, 1, 1), limb(V(HC.x + sx * 0.108, HC.y + 0.03, HC.z), V(HC.x, HC.y + 0.122, HC.z - 0.02), 0.008, 0.008, 4)); });
    H.push(limb(V(HC.x + 0.112, HC.y, HC.z + 0.01), V(HC.x + 0.06, HC.y - 0.07, HC.z + 0.1), 0.006, 0.006, 4));
  }
  if (pose === 'phone') H.push(box(0, 1.05, 0.35, 0.075, 0.15, 0.014, 0.35));

  const out = { pants: mergeKeep(P), shirt: mergeKeep(S), skin: mergeKeep(K), hair: mergeKeep(H) };
  _pgCache[ck] = out; return out;
}
function spawnPeople(list) {
  const groups = {};
  list.forEach((p) => { const pose = p.pose || 'stand', hs = p.hs !== undefined ? p.hs : 0, k = pose + '|' + hs; (groups[k] = groups[k] || { pose, hs, L: [] }).L.push(p); });
  Object.values(groups).forEach(({ pose, hs, L }) => {
    const g = personGeos(pose, hs, 1), mk = (geo) => new THREE.InstancedMesh(geo, peopleMat, L.length);
    const parts = [mk(g.pants), mk(g.shirt), mk(g.skin), mk(g.hair)], d = new THREE.Object3D();
    L.forEach((p, i) => {
      d.position.set(p.x, p.y || 0, p.z); d.rotation.set(0, p.rot || 0, 0); d.scale.setScalar(p.s || 1); d.updateMatrix();
      parts.forEach((m) => m.setMatrixAt(i, d.matrix));
      parts[0].setColorAt(i, C(p.pants || '#20242e')); parts[1].setColorAt(i, C(p.shirt || '#888888'));
      parts[2].setColorAt(i, C(p.skin || SKINS[i % 5])); parts[3].setColorAt(i, C(p.hair || '#15110e'));
    });
    parts.forEach((m) => { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.frustumCulled = false; m.castShadow = HQ; m.receiveShadow = true; scene.add(m); });
  });
}
const arcPts = (a, b, h, d0, d1, N) => { const o = []; for (let i = 0; i <= N; i++) o.push(ep(a, b, h, d0 + ((d1 - d0) * i) / N)); return o; };
const wallA = (h, off = 0) => 105 + (5 * h) / 40 + off, wallB = (h, off = 0) => 131 + (5 * h) / 40 + off;
const surfY = (tier, a) => SURF[tier](a);

(function buildLive() {
  const d = new THREE.Object3D(), rr = mulberry32(2024), DS = THREE.DoubleSide;
  const people = [];
  const reg = (m) => registerShellMat(m);

  /* ---------- FASAD GBK: kolom beton raksasa, lantai kaca, pelat putih, rangka baja ---------- */
  const NR = 120, ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1, 1.35).translate(0, 0.5, 0), reg(pbr({ color: 0xf3f2ed, roughness: 0.6, metalness: 0.05, side: DS }, 0.45)), NR);
  const _m = new THREE.Matrix4(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3();
  for (let i = 0; i < NR; i++) {
    const dg = i * 3, bot = new THREE.Vector3(...ep(105.15, 131.15, 0, dg)), top = new THREE.Vector3(...ep(110.2, 136.2, 40, dg));
    _u.subVectors(top, bot); const len = _u.length(); _u.normalize();
    const rad = (dg * PI) / 180; _n.set(Math.cos(rad) / 105, 0, -Math.sin(rad) / 131).normalize();
    _n.addScaledVector(_u, -_n.dot(_u)).normalize(); _t.crossVectors(_u, _n);
    _m.makeBasis(_t, _u, _n); _m.setPosition(bot.x + _n.x * 0.2, bot.y, bot.z + _n.z * 0.2);
    _m.multiply(new THREE.Matrix4().makeScale(1, len, 1)); ribs.setMatrixAt(i, _m);
  }
  ribs.instanceMatrix.needsUpdate = true; ribs.frustumCulled = false; ribs.castShadow = false; scene.add(ribs);

  const GN = 240, arcAt = (h, off) => arcPts(wallA(h, off), wallB(h, off), h, 0, 360, GN);
  const band = (h0, h1, off, mat, rep = 1) => { const m = new THREE.Mesh(ringGeo(arcAt(h0, off), arcAt(h1, off), rep), mat); scene.add(m); return m; };
  const flat = (h, o0, o1, mat) => scene.add(new THREE.Mesh(ringGeo(arcAt(h, o0), arcAt(h, o1), 1), mat));

  // kaca 3 lantai: panel biru memantul + jendela menyala di malam hari
  const litPane = (() => { const rl = mulberry32(71), o = []; for (let i = 0; i < 16; i++) o.push(rl() > 0.42 ? (rl() > 0.5 ? 1 : 2) : 0); return o; })();
  const mkGlassTex = (emi) => makeCanvas(512, 128, (g, w, h) => {
    g.fillStyle = emi ? '#000' : '#0d1624'; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 8; c++) for (let q = 0; q < 2; q++) {
      const x = c * 64, y = q * 64, lit = litPane[c * 2 + q];
      if (emi) {
        if (lit) { g.fillStyle = lit === 1 ? '#ffcf86' : '#eaf2ff'; g.fillRect(x + 5, y + 5, 54, 54); g.fillStyle = 'rgba(0,0,0,.28)'; for (let k = 0; k < 5; k++) g.fillRect(x + 5, y + 9 + k * 11, 54, 3); }
      } else {
        const gr = g.createLinearGradient(x, y, x + 64, y + 64); gr.addColorStop(0, '#5f86b8'); gr.addColorStop(0.55, '#2a4468'); gr.addColorStop(1, '#13203a');
        g.fillStyle = gr; g.fillRect(x + 3, y + 3, 58, 58);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(x + 3, y + 3); g.lineTo(x + 40, y + 3); g.lineTo(x + 3, y + 40); g.fill();
        g.fillStyle = '#d6d9de'; g.fillRect(x, y, 64, 3); g.fillRect(x, y, 3, 64);
      }
    }
  });
  const glassMat = reg(pbr({ color: 0xffffff, map: wrapTex(mkGlassTex(false), 1, 1), emissiveMap: wrapTex(mkGlassTex(true), 1, 1), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.5, side: DS }, 1.2));
  [[1.0, 9.0], [10.2, 19.0], [20.2, 29.0]].forEach(([a, b]) => band(a, b, 0.35, glassMat, 30));

  // pelat lantai putih menjorok, plinth batu & pita merah
  const slabMat = reg(pbr({ color: 0xf4f3ee, roughness: 0.55, metalness: 0.05, side: DS }, 0.5));
  const plinthMat = reg(pbr({ color: 0x6f737b, roughness: 0.8, metalness: 0.1, side: DS }, 0.3));
  const slab = (h0, h1, off, mat = slabMat) => { band(h0, h1, off, mat); flat(h1, 0.0, off, mat); flat(h0, 0.0, off, mat); };
  slab(0, 1.0, 0.9, plinthMat); slab(9.0, 10.2, 0.6); slab(19.0, 20.2, 0.6); slab(29.0, 31.6, 0.9);
  const redMat = reg(pbr({ color: 0xc8102e, roughness: 0.45, metalness: 0.1, side: DS }, 0.5));
  band(30.0, 30.7, 1.0, redMat);

  // lampu sorot fasad: merah menyala di sebagian besar sisi, putih dingin di satu segmen (seperti foto malam)
  (function facadeWash() {
    const RED = [1, 0.1, 0.16], WHT = [0.88, 0.94, 1];
    const colAt = (deg) => { const d = ((deg % 360) + 360) % 360, k = clamp(Math.min(d - 15, 75 - d) / 6 + 0.5, 0, 1); return [lerp(RED[0], WHT[0], k), lerp(RED[1], WHT[1], k), lerp(RED[2], WHT[2], k)]; };
    const withColors = (geo, f0, f1, n) => { const col = []; for (let i = 0; i < n; i++) { const c = colAt((i / (n - 1)) * 360); col.push(c[0] * f0, c[1] * f0, c[2] * f0, c[0] * f1, c[1] * f1, c[2] * f1); } geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return geo; };
    const mat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: DS, fog: false });
    const wallM = mat(), groundM = mat();
    scene.add(new THREE.Mesh(withColors(ringGeo(arcAt(0.6, 1.25), arcAt(31.4, 1.25), 1), 0.8, 0.42, GN + 1), wallM));
    scene.add(new THREE.Mesh(withColors(ringGeo(pathE(106.5, 132.5, 0.14, 240), pathE(EA * 1.18, EB * 1.18, 0.14, 240), 1), 0.55, 0.0, 241), groundM));
    onTheme((t) => { wallM.opacity = lerp(0.75, 0.05, t); groundM.opacity = lerp(0.7, 0.0, t); });
  })();

  // zona rangka baja (truss) di bawah atap
  const backMat = reg(pbr({ color: 0x151b27, emissive: 0x0b1a3d, emissiveIntensity: 1, roughness: 0.55, metalness: 0.5, side: DS }, 0.6));
  band(31.6, 39.0, 0.3, backMat);
  const steel = reg(pbr({ color: 0xe4e9f1, roughness: 0.28, metalness: 0.85, side: DS }, 1.0));
  band(32.0, 32.5, 0.95, steel); band(38.4, 38.9, 0.95, steel);
  (function truss() {
    const NT = 144, tr = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 5), steel, NT * 3), o3 = new THREE.Object3D(), upY = new THREE.Vector3(0, 1, 0);
    const node = (hh, k) => new THREE.Vector3(...ep(wallA(hh, 0.9), wallB(hh, 0.9), hh, (k / NT) * 360));
    let ti = 0;
    const seg = (a, b) => { const dir = new THREE.Vector3().subVectors(b, a), len = dir.length(); o3.position.copy(a).add(b).multiplyScalar(0.5); o3.quaternion.setFromUnitVectors(upY, dir.normalize()); o3.scale.set(1, len, 1); o3.updateMatrix(); tr.setMatrixAt(ti++, o3.matrix); };
    for (let k = 0; k < NT; k++) {
      const b0 = node(32.25, k), b1 = node(32.25, k + 1), t0 = node(38.65, k), t1 = node(38.65, k + 1);
      seg(b0, t1); seg(t0, b1); seg(b0, t0);
    }
    tr.instanceMatrix.needsUpdate = true; tr.frustumCulled = false; scene.add(tr);
  })();

  // panel skylight menonjol di permukaan atap
  (function skylights() {
    const sk = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 1.0, 7.5).translate(0, 0.4, 0), reg(pbr({ color: 0xdfe4ec, roughness: 0.3, metalness: 0.6 }, 1.0)), 144);
    let k = 0;
    [0.36, 0.74].forEach((u) => {
      const a = 66 + 45.4 * u, b = a + 26, h = 40.8 + 3.6 * u;
      for (let i = 0; i < 72; i++) {
        const p = ep(a, b, h, (i / 72) * 360 + (u > 0.5 ? 2.5 : 0));
        d.position.set(p[0], p[1], p[2]); d.rotation.set(0, Math.atan2(p[0] / (a * a), p[2] / (b * b)), 0); d.scale.set(1, 1, 1); d.updateMatrix(); sk.setMatrixAt(k++, d.matrix);
      }
    });
    sk.instanceMatrix.needsUpdate = true; sk.frustumCulled = false; scene.add(sk);
  })();

  // tulisan GELORA BUNG KARNO di 4 sisi (di atas kaca lantai 3)
  const signTex = makeCanvas(2048, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.font = '800 128px "Sora", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText('GELORA BUNG KARNO', w / 2 + 5, h / 2 + 7);
    g.fillStyle = '#ffffff'; g.fillText('GELORA BUNG KARNO', w / 2, h / 2);
  }, true, true);
  const signMat = reg(new THREE.MeshStandardMaterial({ map: signTex, transparent: true, roughness: 0.6, side: DS, emissive: 0x444444 }));
  [0, 90, 180, 270].forEach((c) => {
    scene.add(new THREE.Mesh(ringGeo(arcPts(wallA(21.2, 1.05), wallB(21.2, 1.05), 21.2, c - 15, c + 15, 40), arcPts(wallA(28.2, 1.05), wallB(28.2, 1.05), 28.2, c - 15, c + 15, 40), 1), signMat));
  });


  /* ---------- LENCANA LOGO GBK di rangka fasad (4 sisi) ---------- */
  const logoTex = makeCanvas(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); const cx = w / 2;
    g.fillStyle = '#c8102e'; g.beginPath(); g.arc(cx, cx, 250, 0, PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cx, 222, 0, PI * 2); g.fill();
    const gr = g.createLinearGradient(0, 40, 0, 480); gr.addColorStop(0, '#12306b'); gr.addColorStop(1, '#071a42'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cx, 196, 0, PI * 2); g.fill();
    g.strokeStyle = '#ffd34d'; g.lineWidth = 7; g.beginPath(); g.ellipse(cx, 322, 150, 52, 0, PI * 1.02, PI * 1.98); g.stroke(); g.beginPath(); g.ellipse(cx, 322, 150, 52, 0, 0.02, PI * 0.98); g.stroke();
    g.fillStyle = '#ffd34d'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 30px "Sora", Arial, sans-serif'; g.fillText('★  ★  ★', cx, 120);
    g.fillStyle = '#ffffff'; g.font = '800 150px "Sora", Arial, sans-serif'; g.fillText('GBK', cx, 235);
    g.fillStyle = '#9fb4de'; g.font = '700 30px "Sora", Arial, sans-serif'; g.fillText('SENAYAN • JAKARTA', cx, 398);
  }, true, true);
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, toneMapped: false, side: DS });
  [0, 90, 180, 270].forEach((dg) => {
    const hh = 35.2, a = wallA(hh, 1.75), b = wallB(hh, 1.75), p = ep(a, b, hh, dg), th = (dg * PI) / 180;
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), logoMat); lg.position.set(p[0], p[1], p[2]); lg.rotation.y = Math.atan2(Math.cos(th) / a, -Math.sin(th) / b); scene.add(lg);
  });

  /* ---------- LAYAR RAKSASA ---------- */
  const scoreCv = document.createElement('canvas'); scoreCv.width = 1024; scoreCv.height = 320;
  const sg = scoreCv.getContext('2d'), scoreTex = new THREE.CanvasTexture(scoreCv); scoreTex.encoding = THREE.sRGBEncoding; scoreTex.anisotropy = MAX_ANISO;
  function drawScore(sec) {
    const w = 1024, h = 320, gr = sg.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0a1d44'); gr.addColorStop(1, '#050b1c');
    sg.fillStyle = gr; sg.fillRect(0, 0, w, h);
    sg.fillStyle = '#c8102e'; sg.fillRect(0, 0, 330, 190); sg.fillStyle = '#1d4fd0'; sg.fillRect(w - 330, 0, 330, 190);
    sg.fillStyle = '#fff'; sg.textAlign = 'center'; sg.textBaseline = 'middle';
    const fit = (txt, cx, cy, px, maxW) => { sg.font = `800 ${px}px "Sora", Arial, sans-serif`; const m = sg.measureText(txt).width; if (m > maxW) sg.font = `800 ${Math.floor((px * maxW) / m)}px "Sora", Arial, sans-serif`; sg.fillText(txt, cx, cy); };
    fit('INDONESIA', 165, 95, 58, 296); fit('JAPAN', w - 165, 95, 58, 296);
    sg.font = '800 130px "Sora", Arial'; sg.fillText('0 - 0', w / 2, 98);
    const m = Math.floor(sec / 60) % 90, s = Math.floor(sec) % 60;
    sg.fillStyle = '#ffd34d'; sg.font = '700 70px "Sora", Arial'; sg.fillText(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, w / 2, 245);
    sg.fillStyle = '#9fb4de'; sg.font = '600 34px "Sora", Arial'; sg.fillText('GBK ARENA • JAKARTA', 250, 270); sg.fillText('LIVE', w - 200, 270);
    scoreTex.needsUpdate = true;
  }
  drawScore(0);
  const scoreMat = new THREE.MeshBasicMaterial({ map: scoreTex, toneMapped: false, color: 0xd0d0d0 });
  [90, 270].forEach((dg) => {
    const p = ep(94, 99, 37.0, dg), s = new THREE.Mesh(new THREE.PlaneGeometry(24, 7.5), scoreMat);
    s.position.set(p[0], p[1], p[2]); s.lookAt(0, p[1], 0);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(25, 8.5, 0.8), pbr({ color: 0x15181f, roughness: 0.6, metalness: 0.5 }));
    fr.position.copy(s.position).addScaledVector(new THREE.Vector3(-p[0], 0, -p[2]).normalize(), -0.5); fr.quaternion.copy(s.quaternion);
    scene.add(fr, s);
  });

  /* ---------- BENDERA MERAH PUTIH ---------- */
  const flagTex = makeCanvas(128, 86, (g, w, h) => { g.fillStyle = '#d8142a'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f4f4f4'; g.fillRect(0, h / 2, w, h / 2); });
  const NF = 23, flagMat = new THREE.MeshStandardMaterial({ map: flagTex, side: DS, roughness: 0.85 });
  flagMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float wv = position.x * 0.28;
      transformed.z += sin(uWind * 4.0 - position.x * 2.3 + instanceMatrix[3].x * 0.1) * 0.4 * wv;
      transformed.y += sin(uWind * 3.0 - position.x * 1.7) * 0.09 * wv;`);
  };
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.4, 2.9, 14, 6).translate(2.2, 0, 0), flagMat, NF);
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.14, 16, 8).translate(0, 8, 0), pbr({ color: 0xcfd3da, roughness: 0.35, metalness: 0.8 }), NF);
  const toMG = (lx, lz) => [MAIN_GATE.x + lx * MAIN_GATE.c + lz * MAIN_GATE.sn, MAIN_GATE.z - lx * MAIN_GATE.sn + lz * MAIN_GATE.c];
  for (let i = 0; i < NF; i++) {
    const deg = (i / 22) * 360 + 4; let px, pz, k = 1;
    if (i < 22 && Math.abs(((deg - MAIN_GATE_DEG + 540) % 360) - 180) > 4) { const p = ellAt(1.2, deg); px = p[0]; pz = p[2]; }
    else { [px, pz] = toMG(i < 22 ? -14 : 14, STATUE_Z); k = 1.55; }
    d.position.set(px, 0.03, pz); d.rotation.set(0, 0, 0); d.scale.set(1, k, 1); d.updateMatrix(); poles.setMatrixAt(i, d.matrix);
    d.position.set(px, 14.2 * k, pz); d.rotation.set(0, 0.5, 0); d.scale.setScalar(k); d.updateMatrix(); flags.setMatrixAt(i, d.matrix);
  }
  flags.frustumCulled = poles.frustumCulled = false; scene.add(flags, poles);

  /* ---------- MOBIL & BUS BERJALAN DI JALAN LINGKAR ---------- */
  const carBodyGeo = mergeKeep([new THREE.BoxGeometry(1.85, 0.56, 4.4).translate(0, 0.62, 0), new THREE.BoxGeometry(1.7, 0.1, 1.1).translate(0, 0.94, 1.45)]);
  const carCabinGeo = new THREE.BoxGeometry(1.6, 0.5, 2.3).translate(0, 1.17, -0.3);
  const wheelG = []; [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]].forEach(([x, z]) => wheelG.push(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14).rotateZ(PI / 2).translate(x, 0.34, z)));
  const carWheelGeo = mergeKeep(wheelG);
  const palette = ['#f2f2f2', '#c9ccd1', '#1a1c20', '#16335f', '#a01822', '#6c7078', '#e8e8e8', '#2f5d3a', '#5dbdea', '#c9ccd1'];
  const cars = [];
  [[0, 1.457, 1, 5.2, 11], [1, 1.495, -1, 4.5, 9]].forEach(([lane, q, dir, sp, n]) => {
    for (let i = 0; i < n; i++) {
      const bus = i % 7 === 3, suv = !bus && rr() > 0.75;
      cars.push({ q, dir, sp, deg0: (i / n) * 360 + (rr() - 0.5) * 6, s: bus ? [1.4, 2.7, 2.5] : suv ? [1.08, 1.25, 1.06] : [1, 1, 1], col: bus ? '#1f5fae' : palette[Math.floor(rr() * palette.length)], bus });
    }
  });
  const CN = cars.length;
  const bodyMat = pbr({ color: 0xffffff, roughness: 0.28, metalness: 0.55 }, 1), cabinMat = pbr({ color: 0x0e141c, roughness: 0.06, metalness: 0.85 }, 1), wheelMat = pbr({ color: 0x0b0b0c, roughness: 0.9 }, 0.1);
  const carBody = new THREE.InstancedMesh(carBodyGeo, bodyMat, CN), carCabin = new THREE.InstancedMesh(carCabinGeo, cabinMat, CN), carWheel = new THREE.InstancedMesh(carWheelGeo, wheelMat, CN);
  cars.forEach((c, i) => carBody.setColorAt(i, C(c.col)));
  [carBody, carCabin, carWheel].forEach((m) => { m.frustumCulled = false; m.castShadow = false; scene.add(m); });
  const hlPos = new Float32Array(CN * 6), tlPos = new Float32Array(CN * 6);
  const mkPts = (arr, col, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); p.frustumCulled = false; scene.add(p); return p; };
  const headPts = mkPts(hlPos, 0xfff2d6, 2.3), tailPts = mkPts(tlPos, 0xff2a1a, 1.5);
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xfff0d2, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const carPool = new THREE.InstancedMesh(new THREE.PlaneGeometry(5.5, 11).rotateX(-PI / 2), poolMat, CN); carPool.frustumCulled = false; scene.add(carPool);
  const _pm = new THREE.Object3D(); onTheme((t) => { poolMat.opacity = lerp(0.3, 0, t); });
  let _carTick = 0;
  function updateCars(t) {
    if ((_carTick ^= 1) === 0) return;
    cars.forEach((c, i) => {
      const dg = c.deg0 + c.dir * c.sp * t, rad = (dg * PI) / 180, a = EA * c.q, b = EB * c.q;
      const p = ep(a, b, 0.06, dg), rot = Math.atan2(c.dir * -a * Math.sin(rad), c.dir * -b * Math.cos(rad));
      d.position.set(p[0], p[1], p[2]); d.rotation.set(0, rot, 0); d.scale.set(c.s[0], c.s[1], c.s[2]); d.updateMatrix();
      carBody.setMatrixAt(i, d.matrix); carCabin.setMatrixAt(i, d.matrix); carWheel.setMatrixAt(i, d.matrix);
      _pm.position.set(p[0] + Math.sin(rot) * 7.2, p[1] + 0.05, p[2] + Math.cos(rot) * 7.2); _pm.rotation.set(0, rot, 0); _pm.updateMatrix(); carPool.setMatrixAt(i, _pm.matrix);
      const cs = Math.cos(rot), sn = Math.sin(rot);
      [[-1, 1], [1, 1]].forEach(([sx], k) => {
        const lx = sx * 0.62 * c.s[0], lz = 2.2 * c.s[2], y = p[1] + 0.72 * c.s[1];
        hlPos.set([p[0] + lx * cs + lz * sn, y, p[2] - lx * sn + lz * cs], i * 6 + k * 3);
        const tz = -2.2 * c.s[2]; tlPos.set([p[0] + lx * cs + tz * sn, y, p[2] - lx * sn + tz * cs], i * 6 + k * 3);
      });
    });
    carBody.instanceMatrix.needsUpdate = carCabin.instanceMatrix.needsUpdate = carWheel.instanceMatrix.needsUpdate = carPool.instanceMatrix.needsUpdate = true;
    headPts.geometry.attributes.position.needsUpdate = tailPts.geometry.attributes.position.needsUpdate = true;
  }

  /* ---------- STAF SECURITY & STEWARD ---------- */
  const vestCols = ['#d6e51a', '#d6e51a', '#d6e51a', '#f0701a', '#d6e51a', '#17191f'];
  const steward = (x, y, z, rot) => { const c = vestCols[Math.floor(rr() * vestCols.length)]; people.push({ x, y, z, rot, shirt: c, pants: '#1b1f27', hair: '#101010', skin: SKINS[Math.floor(rr() * 5)], s: 0.97 + rr() * 0.1 }); };
  for (let z = -38; z <= 38; z += 6.4) { steward(40.6, 0, z, PI / 2); if (Math.abs(z) > 24) steward(-40.2, 0, z, -PI / 2); }
  for (let x = -18; x <= 18; x += 6) { steward(x, 0, -63, PI); steward(x, 0, 63, 0); }
  for (let i = 0; i < 40; i++) { const p = ellAt(1.23 + (i % 2) * 0.07, (i / 40) * 360 + 2); steward(p[0], 0.03, p[2], Math.atan2(p[0], p[2]) + (rr() - 0.5)); }
  for (let i = 0; i < 24; i++) { const p = ellAt(1.22 + rr() * 0.12, rr() * 360); people.push({ x: p[0], y: 0.03, z: p[2], rot: rr() * PI * 2, shirt: ['#c8102e', '#f2f2f2', '#1c3f78', '#2a2f3a'][Math.floor(rr() * 4)], pants: '#2a3040', hair: '#15110e', skin: SKINS[i % 5] }); }

  /* ---------- PEMAIN, WASIT, BOLA ---------- */
  const kitA = { shirt: '#c8102e', pants: '#f2f2f2' }, kitB = { shirt: '#1d4fd0', pants: '#1d4fd0' };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), pbr({ color: 0xf5f5f5, roughness: 0.4 })); ball.position.set(0, 0.13, 0); ball.castShadow = false; scene.add(ball);

  /* ---------- PERTANDINGAN SIMULASI: pemain berlari, mengoper, menembak; wasit & hakim garis ikut bergerak ---------- */
  const matchStep = (function () {
    const form = [[0, 49, 1], [-18, 30], [-6, 30], [6, 30], [18, 30], [-20, 17], [-7, 17], [7, 17], [20, 17], [-5, 5], [5, 7]];
    const rm = mulberry32(606), ents = [];
    [[1, kitA, 0], [-1, kitB, 1]].forEach(([sg, kit, team]) => form.forEach(([x, z, gk]) => ents.push({ team, gk: !!gk, sg, hx: x, hz: sg * z, x, z: sg * z, vx: 0, vz: 0, yaw: sg > 0 ? PI : 0, ph: rm() * 6, mx: 5.4 + rm() * 1.4, sc: 0.96 + rm() * 0.1,
      shirt: gk ? '#e6a61e' : kit.shirt, pants: gk ? '#1a1a1a' : kit.pants, sock: gk ? '#1a1a1a' : team ? '#f2f2f2' : kit.shirt })));
    const extra = (x, z, shirt, mx) => ents.push({ team: -1, gk: false, sg: 0, hx: x, hz: z, x, z, vx: 0, vz: 0, yaw: 0, ph: rm() * 6, mx, sc: 1, shirt, pants: '#111111', sock: '#111111' });
    extra(2, 3, '#111111', 5.2); extra(35.4, 14, '#e8d12a', 5.2); extra(-35.4, -14, '#e8d12a', 5.2);
    const N = ents.length, mk = (geo) => { const m = new THREE.InstancedMesh(geo, peopleMat, N); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; scene.add(m); return m; };
    const cyl = (rt, rb, L) => new THREE.CylinderGeometry(rt, rb, L, 7).translate(0, -L / 2, 0);
    const M = {
      torso: mk(new THREE.CylinderGeometry(0.15, 0.14, 0.5, 10).scale(1.32, 1, 0.8).translate(0, 0.25, 0)), shorts: mk(new THREE.SphereGeometry(0.155, 10, 8).scale(1.15, 0.66, 0.95)),
      thL: mk(cyl(0.088, 0.07, 0.46)), thR: mk(cyl(0.088, 0.07, 0.46)), shL: mk(cyl(0.066, 0.048, 0.46)), shR: mk(cyl(0.066, 0.048, 0.46)),
      arL: mk(cyl(0.055, 0.04, 0.58)), arR: mk(cyl(0.055, 0.04, 0.58)), head: mk(new THREE.SphereGeometry(0.105, 10, 8).scale(0.93, 1.12, 1)),
      hair: mk(new THREE.SphereGeometry(0.114, 10, 8, 0, PI * 2, 0, PI * 0.58).scale(0.95, 1.14, 1.05).rotateX(-0.3).translate(0, 0.012, -0.02)),
    };
    ents.forEach((e, i) => {
      const skin = C(SKINS[Math.floor(rm() * 5)]), hair = C('#15110e');
      [['torso', e.shirt], ['arL', null], ['arR', null], ['shorts', e.pants], ['thL', e.pants], ['thR', e.pants], ['shL', e.sock], ['shR', e.sock], ['head', null], ['hair', null]].forEach(([k, c]) => M[k].setColorAt(i, c ? C(c) : k === 'hair' ? hair : skin));
    });
    Object.values(M).forEach((m) => { m.instanceColor.needsUpdate = true; });
    const S = { car: 9, mode: 'carry', timer: 2, k: 0, dur: 1, from: new THREE.Vector3(), to: new THREE.Vector3(), tgt: 0, peak: 0.5, shot: false, team: 0 };
    const bp = ball.position, mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mBase = new THREE.Matrix4(), mU = new THREE.Matrix4(), mX = new THREE.Matrix4(), mY = new THREE.Matrix4();
    const wrap = (a) => ((((a + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;
    const place = (mesh, i, parent, x, y, z, rx) => { mX.copy(parent).multiply(mA.makeTranslation(x, y, z)); if (rx) mX.multiply(mB.makeRotationX(rx)); mesh.setMatrixAt(i, mX); return mX; };
    const startPass = (from, to, dur, peak, tgt, shot) => { S.mode = 'pass'; S.k = 0; S.dur = dur; S.from.copy(from); S.to.copy(to); S.peak = peak; S.tgt = tgt; S.shot = shot; };
    const decide = () => {
      const c = ents[S.car], goalZ = -c.sg * 52.5, dG = Math.abs(c.z - goalZ);
      if (!c.gk && dG < 24 && rm() < 0.75) { startPass(bp, new THREE.Vector3((rm() - 0.5) * 6, 0.9, goalZ), clamp(dG / 22, 0.5, 1.2), 0.25, -1, true); return; }
      let best = -1, bs = -1e9;
      ents.forEach((m, j) => { if (j === S.car || m.team !== c.team || (m.gk && !c.gk)) return; const d = Math.hypot(m.x - c.x, m.z - c.z); if (d < 7 || d > 34) return; const sc = -Math.abs(m.z - goalZ) * (c.gk ? 0 : 1) + rm() * 22 - d * 0.1; if (sc > bs) { bs = sc; best = j; } });
      if (best < 0) { S.timer = 0.6; return; }
      const m = ents[best], d = Math.hypot(m.x - c.x, m.z - c.z);
      startPass(bp, new THREE.Vector3(m.x + m.vx * 0.7, 0.12, m.z + m.vz * 0.7), clamp(d / 17, 0.5, 2), d > 20 ? 1.8 : 0.3, best, false);
    };
    let last = 0;
    return function (t) {
      const dt = clamp(t - last, 0, 0.05); last = t; if (dt <= 0) return;
      // ---- bola ----
      const c = ents[S.car];
      if (S.mode === 'carry') {
        const dr = 0.6 + 0.12 * Math.sin(c.ph * 2); bp.set(c.x + Math.sin(c.yaw) * dr, 0.12 + Math.abs(Math.sin(c.ph * 2)) * 0.07, c.z + Math.cos(c.yaw) * dr);
        S.timer -= dt; if (S.timer <= 0) decide();
      } else {
        S.k += dt / S.dur; const k = Math.min(S.k, 1);
        bp.lerpVectors(S.from, S.to, k); bp.y = lerp(S.from.y, S.to.y, k) + Math.sin(PI * k) * S.peak + 0.11;
        if (S.k >= 1) {
          if (S.shot) { S.car = ents.findIndex((e) => e.gk && e.sg === c.sg * -1); if (S.car < 0) S.car = 0; S.timer = 1.4; }
          else if (rm() < 0.8) { S.car = S.tgt; S.timer = 1.0 + rm() * 2.0; }
          else { let bi = 0, bd = 1e9; ents.forEach((e, j) => { if (e.team === c.team || e.team < 0 || e.gk) return; const d = Math.hypot(e.x - bp.x, e.z - bp.z); if (d < bd) { bd = d; bi = j; } }); S.car = bi; S.timer = 1.0 + rm() * 1.5; }
          S.mode = 'carry';
        }
      }
      const cur = ents[S.car], poss = cur.team;
      // pengejar terdekat tiap tim
      const chase = [-1, -1]; [0, 1].forEach((tm) => { let bd = 1e9; ents.forEach((e, j) => { if (e.team !== tm || e.gk || j === S.car) return; const d = Math.hypot(e.x - bp.x, e.z - bp.z); if (d < bd) { bd = d; chase[tm] = j; } }); });
      // ---- pemain ----
      ents.forEach((e, i) => {
        let tx = e.hx, tz = e.hz, sp = e.mx * 0.75;
        if (i === S.car && S.mode === 'carry') { const gz = -e.sg * 52.5; tx = clamp(e.x * 0.92 + Math.sin(t * 0.5 + e.ph) * 9, -30, 30); tz = e.gk ? e.hz : e.z + Math.sign(gz - e.z) * 14; sp = e.gk ? 0 : 5.0; }
        else if (e.team < 0) {
          if (i === ents.length - 3) { tx = clamp(bp.x * 0.7 + 8, -30, 30); tz = clamp(bp.z * 0.85 - 7, -50, 50); sp = 5.0; }
          else { tx = e.hx; tz = clamp(bp.z * 0.9, -50, 50); sp = 5.4; }
        } else if (e.gk) { tx = clamp(bp.x * 0.25, -4.5, 4.5); tz = e.hz - e.sg * clamp((30 - Math.abs(bp.z - e.hz)) / 30, 0, 1) * 4; sp = 4; }
        else if (chase[e.team] === i) { tx = S.mode === 'pass' && e.team === poss ? S.to.x : bp.x; tz = S.mode === 'pass' && e.team === poss ? S.to.z : bp.z; sp = e.mx; }
        else { const atk = e.team === poss ? 1 : -0.4; tx = clamp(e.hx * 0.95 + bp.x * 0.4, -31, 31); tz = clamp(e.hz + bp.z * 0.5 - e.sg * atk * 9, -50, 50); }
        const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz) || 1, v = Math.min(sp, d * 1.2);
        e.vx += ((dx / d) * v - e.vx) * Math.min(1, dt * 4); e.vz += ((dz / d) * v - e.vz) * Math.min(1, dt * 4);
        ents.forEach((o, j) => { if (j <= i) return; const ox = e.x - o.x, oz = e.z - o.z, dd = Math.hypot(ox, oz); if (dd < 1.3 && dd > 1e-3) { const f = (1.3 - dd) * 2.2 * dt; e.x += (ox / dd) * f; e.z += (oz / dd) * f; o.x -= (ox / dd) * f; o.z -= (oz / dd) * f; } });
        e.x += e.vx * dt; e.z += e.vz * dt;
        const spd = Math.hypot(e.vx, e.vz), want = spd > 0.7 ? Math.atan2(e.vx, e.vz) : Math.atan2(bp.x - e.x, bp.z - e.z);
        e.yaw += wrap(want - e.yaw) * Math.min(1, dt * 8); e.ph += spd * dt * 2.1;
      });
      ents.forEach((e, i) => {
        const spd = Math.hypot(e.vx, e.vz), k = Math.min(spd / 6, 1), sw = Math.sin(e.ph) * 0.85 * k, bob = Math.abs(Math.cos(e.ph)) * 0.07 * k, lean = 0.04 + 0.18 * k;
        mBase.makeRotationY(e.yaw).setPosition(e.x, 0.02 + bob, e.z); if (e.sc !== 1) mBase.multiply(mA.makeScale(e.sc, e.sc, e.sc));
        mU.copy(mBase).multiply(mA.makeTranslation(0, 0.93, 0)).multiply(mB.makeRotationX(lean)); M.torso.setMatrixAt(i, mU);
        place(M.shorts, i, mBase, 0, 0.93, 0, 0);
        const bendL = k * 0.9 * Math.max(0, Math.sin(e.ph + 1.2)), bendR = k * 0.9 * Math.max(0, Math.sin(e.ph + PI + 1.2));
        mY.copy(place(M.thL, i, mBase, 0.1, 0.93, 0, sw)); place(M.shL, i, mY, 0, -0.46, 0, bendL);
        mY.copy(place(M.thR, i, mBase, -0.1, 0.93, 0, -sw)); place(M.shR, i, mY, 0, -0.46, 0, bendR);
        place(M.arL, i, mU, 0.215, 0.45, 0, -sw * 0.9); place(M.arR, i, mU, -0.215, 0.45, 0, sw * 0.9);
        place(M.head, i, mU, 0, 0.7, 0, 0); place(M.hair, i, mU, 0, 0.7, 0, 0);
      });
      Object.values(M).forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    };
  })();

  const flagPoleMat = pbr({ color: 0xf2c200, roughness: 0.5 });
  [[-34, -52.5], [34, -52.5], [-34, 52.5], [34, 52.5]].forEach(([x, z]) => {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), flagPoleMat); pl.position.set(x, 0.8, z);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshStandardMaterial({ color: C('#d8142a'), side: DS })); fl.position.set(x + 0.2, 1.45, z);
    scene.add(pl, fl);
  });

  /* ---------- BANGKU PEMAIN (DUGOUT) ---------- */
  const dark = pbr({ color: 0x252a33, roughness: 0.7 }), glassM = new THREE.MeshStandardMaterial({ color: C('#8fa9c0'), transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.2, side: DS, depthWrite: false });
  function dugout(cz, kit, seatCol) {
    const g = new THREE.Group(); g.position.set(-42.3, 0, cz); scene.add(g);
    const box = (w, h, dd, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat); m.position.set(x, y, z); g.add(m); return m; };
    box(3.4, 0.12, 15.4, dark, 0, 0.06, 0);
    box(0.14, 2.3, 15, dark, -1.55, 1.2, 0);
    const roof = box(3.5, 0.1, 15.4, glassM, 0, 2.45, 0); roof.rotation.z = 0.06;
    box(3.2, 2.3, 0.08, glassM, 0, 1.2, -7.6); box(3.2, 2.3, 0.08, glassM, 0, 1.2, 7.6);
    const frameM = pbr({ color: 0xb9c0cc, roughness: 0.3, metalness: 0.8 });
    for (let z = -7.5; z <= 7.5; z += 2.5) { const pst = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), frameM); pst.position.set(1.65, 1.2, z); g.add(pst); }
    const sm = pbr({ color: seatCol, roughness: 0.5 });
    for (let i = 0; i < 12; i++) {
      const z = -6.1 + i * 1.1;
      box(0.5, 0.08, 0.5, sm, -0.5, 0.51, z); box(0.06, 0.5, 0.5, sm, -0.78, 0.8, z);
      box(0.06, 0.38, 0.06, dark, -0.5, 0.31, z);
      people.push({ x: -42.3 - 0.5, y: 0.12, z: cz + z, rot: PI / 2, pose: 'sit', shirt: i < 3 ? '#e8e8e8' : kit.shirt, pants: kit.pants, skin: SKINS[Math.floor(rr() * 5)], hair: '#15110e' });
    }
    [[1.6, -3.5], [1.9, 0.5], [1.3, 3.8]].forEach(([x, z]) => people.push({ x: -42.3 + x, y: 0.12, z: cz + z, rot: PI / 2, shirt: '#14171d', pants: '#14171d', skin: SKINS[Math.floor(rr() * 5)] }));
  }
  dugout(-14, kitA, 0x1a1d24); dugout(14, kitB, 0x1a1d24);
  // meja ofisial keempat
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 2.6), dark); desk.position.set(-40.3, 0.45, -5.0); scene.add(desk);
  const dispBoard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 1.2), new THREE.MeshBasicMaterial({ color: 0xffb020 })); dispBoard.position.set(-40.9, 1.3, -5.0); scene.add(dispBoard);
  people.push({ x: -39.4, y: 0, z: -5.6, rot: PI / 2, shirt: '#1c1f26', pants: '#1c1f26' }, { x: -39.4, y: 0, z: -4.4, rot: PI / 2, shirt: '#1c1f26', pants: '#1c1f26' });

  /* ---------- KAMERA TV & PLATFORM SIARAN ---------- */
  const camGrey = pbr({ color: 0xd9dbe0, roughness: 0.38, metalness: 0.35 }, 0.8), camBlack = pbr({ color: 0x15161a, roughness: 0.45, metalness: 0.45 }, 0.8), camLensW = pbr({ color: 0xf2f2ef, roughness: 0.28, metalness: 0.25 }, 0.8);
  const camGlass = pbr({ color: 0x0a1020, roughness: 0.05, metalness: 0.9 }, 1.4);
  const tally = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  const opMats = {};
  const opMat = (hex) => opMats[hex] || (opMats[hex] = new THREE.MeshStandardMaterial({ color: C(hex), roughness: 0.85, side: DS }));
  const addM = (parent, geo, mat, x, y, z, rx = 0, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  function makeCrew(pose, c) {
    const g = personGeos(pose, c.hs || 0, 1), grp = new THREE.Group();
    [['pants', c.pants], ['shirt', c.shirt], ['skin', c.skin], ['hair', c.hair]].forEach(([k, hex]) => addM(grp, g[k], opMat(hex), 0, 0, 0));
    return grp;
  }
  const crewColors = (shirt) => ({ shirt, pants: '#1d2027', skin: SKINS[Math.floor(rr() * 5)], hair: '#15110e', hs: rr() < 0.25 ? 1 : 0 });
  // kepala kamera studio: bodi, lensa putih besar, hood, viewfinder, mic, tally
  const camGeo = {
    body: new THREE.BoxGeometry(0.26, 0.28, 0.64), rear: new THREE.BoxGeometry(0.2, 0.2, 0.2), lens: new THREE.CylinderGeometry(0.115, 0.13, 0.62, 18),
    ring: new THREE.CylinderGeometry(0.135, 0.135, 0.08, 18), hood: new THREE.CylinderGeometry(0.2, 0.14, 0.26, 18), front: new THREE.CylinderGeometry(0.12, 0.12, 0.02, 16),
    vf: new THREE.BoxGeometry(0.1, 0.1, 0.22), vfHood: new THREE.BoxGeometry(0.14, 0.14, 0.08), handle: new THREE.BoxGeometry(0.04, 0.04, 0.3),
    mic: new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), bar: new THREE.CylinderGeometry(0.014, 0.014, 0.75, 6), led: new THREE.SphereGeometry(0.025, 6, 6),
  };
  function makeCamHead() {
    const h = new THREE.Group();
    addM(h, camGeo.body, camGrey, 0, 1.58, -0.02); addM(h, camGeo.rear, camBlack, 0, 1.58, -0.42);
    addM(h, camGeo.lens, camLensW, 0, 1.58, 0.62, PI / 2); addM(h, camGeo.ring, camBlack, 0, 1.58, 0.5, PI / 2);
    addM(h, camGeo.hood, camBlack, 0, 1.58, 1.05, PI / 2); addM(h, camGeo.front, camGlass, 0, 1.58, 1.18, PI / 2);
    addM(h, camGeo.vf, camBlack, 0, 1.78, -0.18); addM(h, camGeo.vfHood, camBlack, 0, 1.78, -0.34);
    addM(h, camGeo.handle, camBlack, 0.17, 1.5, 0.12); addM(h, camGeo.mic, camBlack, 0, 1.76, 0.3, PI / 2);
    addM(h, camGeo.bar, camBlack, 0.04, 1.36, -0.46, PI / 2 + 0.1);
    addM(h, camGeo.led, tally, 0, 1.74, 0.42); addM(h, camGeo.led, tally, 0.06, 1.7, -0.46);
    return h;
  }
  const camLeg = new THREE.CylinderGeometry(0.02, 0.012, 1.42, 6), camRing = new THREE.TorusGeometry(0.2, 0.008, 4, 16), camMount = new THREE.CylinderGeometry(0.07, 0.085, 0.12, 10);
  function makeRig(crew) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2 + 0.5; addM(g, camLeg, camBlack, Math.sin(a) * 0.28, 0.69, Math.cos(a) * 0.28).rotation.set(-Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2); }
    addM(g, camRing, camBlack, 0, 0.3, 0, PI / 2); addM(g, camMount, camBlack, 0, 1.4, 0);
    const head = makeCamHead(); g.add(head);
    let op = null; if (crew) { op = makeCrew('op', crew); op.position.set(0, 0, -0.95); g.add(op); }
    return { g, head, op };
  }
  const camAnims = [];
  const faceC = (x, z) => Math.atan2(-x, -z);
  function placeRig(parent, x, y, z, face, amp, crew) {
    const r = makeRig(crew); r.g.position.set(x, y, z); r.g.rotation.y = face; parent.add(r.g);
    camAnims.push({ head: r.head, op: r.op, ph: rr() * 6, amp });
    return r;
  }

  // platform siaran utama (barat & timur): dek baja, scaffolding, kanopi, kru + monitor
  const deckMat = pbr({ color: 0x2a2e37, roughness: 0.5, metalness: 0.6 }, 0.9), steelMat2 = pbr({ color: 0xaab2c0, roughness: 0.32, metalness: 0.85 }, 1.0);
  const trimRed = pbr({ color: 0xcc1f2a, roughness: 0.4, metalness: 0.3 }, 0.6), ledWhite = new THREE.MeshBasicMaterial({ color: 0xfff6e6 });
  const deckSignTex = makeCanvas(1024, 160, (g, w, h) => {
    g.fillStyle = '#0a0e17'; g.fillRect(0, 0, w, h); g.fillStyle = '#cc1f2a'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    g.fillStyle = '#ff2e3a'; g.beginPath(); g.arc(70, h / 2, 20, 0, PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.font = '800 64px "Sora", Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('ON AIR', 112, h / 2 + 3);
    g.textAlign = 'right'; g.fillStyle = '#c9d2e3'; g.font = '700 42px "Sora", Arial, sans-serif'; g.fillText('GBK  TV BROADCAST', w - 46, h / 2 + 3);
  }, true, true);
  const monTex = makeCanvas(160, 100, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1f7a38'); gr.addColorStop(1, '#14562a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2; g.strokeRect(10, 12, w - 20, h - 24); g.beginPath(); g.moveTo(w / 2, 12); g.lineTo(w / 2, h - 12); g.stroke();
    g.beginPath(); g.arc(w / 2, h / 2, 14, 0, PI * 2); g.stroke(); g.fillStyle = '#d8142a'; g.fillRect(w - 38, 4, 34, 10);
  }, true, false);
  const monMat = new THREE.MeshBasicMaterial({ map: monTex });
  const DECK_W = 12.4, DECK_D = 3.5, DECK_Y = 12.45, DECK_A = 74.2, DECK_B = 100.2;
  const treadY = (a) => SURF.lower(61.5 + Math.floor(a - 61));
  function buildDeck(dg) {
    const c = ep(DECK_A, DECK_B, DECK_Y, dg), D = new THREE.Group(), face = faceC(c[0], c[2]), hz = DECK_D / 2, hx = DECK_W / 2;
    D.position.set(c[0], c[1], c[2]); D.rotation.y = face; scene.add(D); D.updateMatrixWorld(true);
    const bx = (w, h, d, mat, x, y, z, rx = 0) => addM(D, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx);
    bx(DECK_W, 0.14, DECK_D, deckMat, 0, -0.07, 0);
    bx(DECK_W + 0.1, 0.2, 0.1, steelMat2, 0, -0.18, hz); bx(DECK_W + 0.1, 0.2, 0.1, steelMat2, 0, -0.18, -hz);
    bx(DECK_W, 0.8, 0.06, deckMat, 0, -0.54, hz + 0.05); bx(DECK_W, 0.035, 0.05, ledWhite, 0, -0.96, hz + 0.075); bx(DECK_W, 0.06, 0.08, trimRed, 0, -0.12, hz + 0.09);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.75), new THREE.MeshBasicMaterial({ map: deckSignTex })); sign.position.set(0, -0.54, hz + 0.085); D.add(sign);
    // pagar pengaman
    for (let i = 0; i <= 8; i++) bx(0.05, 1.05, 0.05, steelMat2, -hx + 0.05 + (i * (DECK_W - 0.1)) / 8, 0.525, hz - 0.05);
    bx(DECK_W, 0.05, 0.06, steelMat2, 0, 1.05, hz - 0.05); bx(DECK_W, 0.03, 0.04, steelMat2, 0, 0.55, hz - 0.05); bx(DECK_W, 0.12, 0.03, trimRed, 0, 0.06, hz - 0.02);
    [-1, 1].forEach((sx) => { bx(0.06, 0.05, DECK_D, steelMat2, sx * (hx - 0.05), 1.05, 0); bx(0.04, 0.03, DECK_D, steelMat2, sx * (hx - 0.05), 0.55, 0); });
    // scaffolding di bawah dek mengikuti anak tangga tribun
    const xs = []; for (let i = 0; i <= 6; i++) xs.push(-hx + 0.4 + (i * (DECK_W - 0.8)) / 6);
    const zs = [hz - 0.15, 0.5, -0.6, -hz + 0.15], poleG = new THREE.CylinderGeometry(0.05, 0.05, 1, 6).translate(0, 0.5, 0), brG = new THREE.CylinderGeometry(0.022, 0.022, 1, 5);
    const poles = new THREE.InstancedMesh(poleG, steelMat2, xs.length * zs.length), braces = new THREE.InstancedMesh(brG, steelMat2, (xs.length - 1) * 2), o3 = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
    let pi = 0, bi = 0;
    zs.forEach((z, zi) => {
      const fy = treadY(DECK_A - z) - DECK_Y;
      xs.forEach((x) => { o3.position.set(x, fy, z); o3.quaternion.identity(); o3.scale.set(1, Math.max(-0.14 - fy, 0.05), 1); o3.updateMatrix(); poles.setMatrixAt(pi++, o3.matrix); });
      if (zi === 0) for (let i = 0; i < xs.length - 1; i++) [[fy, -0.2], [-0.2, fy]].forEach(([y0, y1]) => {
        const a = new THREE.Vector3(xs[i], y0, z), b = new THREE.Vector3(xs[i + 1], y1, z), dd = new THREE.Vector3().subVectors(b, a), L = dd.length();
        o3.position.copy(a).add(b).multiplyScalar(0.5); o3.quaternion.setFromUnitVectors(up, dd.normalize()); o3.scale.set(1, L, 1); o3.updateMatrix(); braces.setMatrixAt(bi++, o3.matrix);
      });
    });
    [poles, braces].forEach((m) => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; D.add(m); });
    // kanopi
    [-hx + 0.15, -hx / 2, 0, hx / 2, hx - 0.15].forEach((x) => bx(0.1, 2.95, 0.1, steelMat2, x, 1.475, -hz + 0.2));
    [-1, 1].forEach((sx) => bx(0.1, 2.95, 0.1, steelMat2, sx * (hx - 0.15), 1.475, hz - 0.2));
    bx(DECK_W + 0.6, 0.1, DECK_D + 0.5, deckMat, 0, 3.0, 0.1, 0.035); bx(DECK_W + 0.6, 0.14, 0.05, trimRed, 0, 3.0, hz + 0.37);
    bx(DECK_W - 1, 0.03, 0.12, ledWhite, 0, 2.93, 0.55); bx(DECK_W - 1, 0.03, 0.12, ledWhite, 0, 2.93, -0.7);
    // tiga kamera + operator
    [-4.0, 0, 4.0].forEach((x, i) => {
      const wp = D.localToWorld(new THREE.Vector3(x, 0, 0.45)), base = faceC(wp.x, wp.z) - face;
      placeRig(D, x, 0, 0.45, base, i === 1 ? 0.1 : 0.2, crewColors('#15171c'));
    });
    // meja produser + monitor + kru duduk
    [-2.1, 2.1].forEach((sx, i) => {
      bx(1.9, 0.05, 0.7, deckMat, sx, 0.78, -0.25);
      [-0.85, 0.85].forEach((dx) => [-0.3, 0.3].forEach((dz) => bx(0.05, 0.76, 0.05, steelMat2, sx + dx, 0.38, -0.25 + dz)));
      [-0.5, 0.5].forEach((dx) => {
        const m = new THREE.Group(); m.position.set(sx + dx, 1.04, 0.02); m.rotation.y = PI + dx * 0.25; D.add(m);
        addM(m, new THREE.BoxGeometry(0.5, 0.32, 0.03), camBlack, 0, 0, 0); const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.28), monMat); sc.position.z = 0.017; m.add(sc);
        addM(m, new THREE.BoxGeometry(0.04, 0.2, 0.04), camBlack, 0, -0.2, -0.02);
      });
      addM(D, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12), camBlack, sx, 0.42, -1.05); addM(D, new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), camBlack, sx, 0.2, -1.05);
      const st = makeCrew('desk', crewColors(i ? '#c8102e' : '#15171c')); st.position.set(sx, 0, -1.05); D.add(st);
    });
    // peti peralatan & gulungan kabel
    bx(0.9, 0.5, 0.55, camBlack, -5.4, 0.25, -1.2); bx(0.7, 0.38, 0.5, camBlack, -5.4, 0.69, -1.2); bx(0.9, 0.5, 0.55, camBlack, 5.4, 0.25, -1.2);
    addM(D, new THREE.CylinderGeometry(0.28, 0.28, 0.14, 16), trimRed, 4.5, 0.28, -1.2, 0, 0).rotation.z = PI / 2;
    return D;
  }
  [180, 0].forEach(buildDeck);

  // kamera tepi lapangan (operator memakai rompi oranye)
  [[-9, -56.6], [9, -56.6], [-9, 56.6], [9, 56.6], [36.9, 12], [36.9, -12], [-36.7, 30], [-36.7, -30]].forEach(([x, z]) => placeRig(scene, x, 0, z, faceC(x, z) + (x > 30 ? 0.25 : 0), 0.22, crewColors('#ff7b1c')));
  // kamera crane (jib)
  const jibG = new THREE.Group(); jibG.position.set(36.9, 0, -30); scene.add(jibG);
  const jb = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; return m; };
  jibG.add(jb(new THREE.BoxGeometry(1.2, 0.3, 1.8), camBlack, 0, 0.2, 0), jb(new THREE.CylinderGeometry(0.09, 0.12, 1.6, 8), camGrey, 0, 1.0, 0));
  const jibPivot = new THREE.Group(); jibPivot.position.set(0, 1.8, 0); jibG.add(jibPivot);
  jibPivot.add(jb(new THREE.CylinderGeometry(0.06, 0.06, 11, 8), camGrey, -3.5, 0, 0, PI / 2), jb(new THREE.BoxGeometry(0.8, 0.6, 0.6), camBlack, 2.2, 0, 0), jb(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), camBlack, -8.9, -0.25, 0));
  const jibCam = makeCamHead(); jibCam.scale.setScalar(0.8); jibCam.position.set(-8.9, -1.9, 0); jibCam.rotation.y = -PI / 2; jibPivot.add(jibCam);
  people.push({ x: 38.2, y: 0, z: -29, rot: -PI / 2, shirt: '#ff7b1c', pants: '#22252b' });

  /* ---------- TEROWONGAN PEMAIN, PINTU AMBULANS & PITA LED SPONSOR ---------- */
  const ledMats = [];
  function ledRibbon(items, a, y0, y1, rep, speed, clip) {
    const tex = makeCanvas(2048, 128, (g, w, h) => drawLed(g, w, h, items), true, true);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(-1, 1); ledScroll.push({ tex, speed });
    const m = new THREE.MeshBasicMaterial({ map: tex, side: DS, toneMapped: false }); if (clip) reg(m); ledMats.push(m);
    scene.add(new THREE.Mesh(ringGeo(pathE(a, a + 26, y0, 360), pathE(a, a + 26, y1, 360), rep), m));
  }
  ledRibbon(TICKER, 75.9, 13.0, 15.35, 15, 0.05, false);                 // layar berjalan di dinding konkors antar-tier
  ledRibbon(rotList(SPONSORS, 3), 65.65, 36.5, 38.9, 13, -0.035, true);       // pita LED di bibir atap
  ledRibbon(rotList(SPONSORS, 5), 60.9, 0.15, 1.25, 28, 0.06, false);         // LED di dinding depan tribun bawah
  onTheme((t) => ledMats.forEach((m) => m.color.setScalar(lerp(1.0, 0.8, t))));

  const concM = pbr({ color: 0x8c8f8e, roughness: 0.9, side: DS }, 0.25), carpetM = pbr({ color: 0x1c2a4a, roughness: 0.9 }, 0.2);
  const lightM = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
  const mkSign = (txt, bg, fg) => new THREE.MeshBasicMaterial({ map: makeCanvas(512, 112, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = '800 54px "Sora", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 3); }, true, true), toneMapped: false });
  const tubeTex = makeCanvas(64, 128, (g, w, h) => {
    const r = mulberry32(5); g.fillStyle = '#dedcd6'; g.fillRect(0, 0, w, h); g.fillStyle = '#9c1428'; g.fillRect(0, h / 2, w, h / 2);
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`; g.fillRect(r() * w, r() * h, 1.5, 1.5); }
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, w, 2); g.fillRect(0, h / 2 - 1, w, 2);
  });
  const tubeM = pbr({ map: wrapTex(tubeTex, 1, 6), color: 0xffffff, roughness: 0.88, metalness: 0, side: DS }, 0.12);
  const steelM = pbr({ color: 0x2b2f36, roughness: 0.5, metalness: 0.8 }, 0.8);
  const deepTex = makeCanvas(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h * 0.6, 4, w / 2, h * 0.6, w * 0.75); gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(0.35, '#2a2018'); gr.addColorStop(1, '#050608'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  function portal(rotY, len, label, bg, fg) {
    const G = new THREE.Group(); G.rotation.y = rotY; scene.add(G);
    const bx = (w, h, dd, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat); m.position.set(x, y, z); m.castShadow = SHADOWS; G.add(m); return m; };
    bx(0.7, 4.8, 3.0, concM, -60.9, 2.4, -4.2); bx(0.7, 4.8, 3.0, concM, -60.9, 2.4, 4.2); bx(0.7, 1.5, 5.4, concM, -60.9, 4.05, 0);
    const deep = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.3).rotateY(PI / 2), new THREE.MeshBasicMaterial({ map: deepTex })); deep.position.set(-60.95, 1.65, 0); G.add(deep);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.1).rotateY(PI / 2), mkSign(label, bg, fg)); sign.position.set(-60.5, 4.05, 0); G.add(sign);
    bx(0.25, 1.0, 6.4, adMat(0.4), -60.5, 5.3, 0);
    const cx = -60.55 + len / 2;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, len, 32, 1, true).rotateZ(PI / 2), tubeM); tube.position.set(cx, 0, 0); tube.scale.y = 1.17; tube.castShadow = SHADOWS; G.add(tube);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.1, 10, 48).rotateY(PI / 2), steelM); ring.position.set(-60.55 + len, 0, 0); ring.scale.y = 1.17; G.add(ring);
    for (let x = 1.2; x < len; x += 2.4) { const rb = new THREE.Mesh(new THREE.TorusGeometry(2.92, 0.05, 6, 40).rotateY(PI / 2), steelM); rb.position.set(-60.55 + x, 0, 0); rb.scale.y = 1.17; G.add(rb); }
    bx(0.3, 4.9, 0.3, steelM, -60.45, 2.45, -2.95); bx(0.3, 4.9, 0.3, steelM, -60.45, 2.45, 2.95); bx(0.3, 0.3, 6.2, steelM, -60.45, 4.95, 0);
    bx(len, 0.04, 5.6, carpetM, cx, 0.03, 0); bx(len, 0.3, 0.3, lightM, cx, 3.2, 0);
    [-2.2, 2.2].forEach((z) => bx(len, 0.03, 0.12, lightM, cx, 0.06, z));
  }
  portal(0, 14.6, 'PINTU PEMAIN', '#c8102e', '#ffffff');   // terowongan utama (Barat), seperti GBK asli
  portal(PI, 6.5, 'AMBULANS • MEDIS', '#f4f4f4', '#d0021b');// pintu akses medis (Timur)
  // pemain Indonesia & Jepang antre di mulut terowongan + wasit & pendamping
  for (let i = 0; i < 9; i++) {
    const x = -48.4 - i * 1.15;
    people.push({ x, y: 0.04, z: -0.95, rot: PI / 2, shirt: i === 0 ? '#e6a61e' : kitA.shirt, pants: kitA.pants, hair: '#15110e', skin: SKINS[i % 5], s: 0.97 + rr() * 0.08 });
    people.push({ x, y: 0.04, z: 0.95, rot: PI / 2, shirt: i === 0 ? '#2fbf71' : kitB.shirt, pants: kitB.pants, hair: '#15110e', skin: SKINS[(i + 2) % 5], s: 0.97 + rr() * 0.08 });
  }
  [-46.9, -48.0, -49.1].forEach((x) => people.push({ x, y: 0.04, z: 0, rot: PI / 2, shirt: '#f2d400', pants: '#101010', hair: '#15110e', skin: SKINS[1] }));
  [[56.5, -2.2], [56.5, 2.2], [54.8, 0]].forEach(([x, z]) => people.push({ x, y: 0.03, z, rot: -PI / 2, shirt: '#f4f4f4', pants: '#1a2a4a', hair: '#15110e', skin: SKINS[3] }));

  spawnPeople(people);

  liveUpdate = (t) => {
    matchStep(t); updateCars(t);
    const sec = Math.floor(t); if (sec !== liveUpdate._s) { liveUpdate._s = sec; drawScore(sec); }
    camAnims.forEach((c) => { c.head.rotation.y = Math.sin(t * 0.4 + c.ph) * c.amp; if (c.op) c.op.rotation.y = c.head.rotation.y * 0.45; });
    jibPivot.rotation.y = Math.sin(t * 0.3) * 0.55; jibPivot.rotation.z = Math.sin(t * 0.45) * 0.07;
  };
  onTheme((t) => {
    glassMat.emissiveIntensity = lerp(0.8, 0.1, t); backMat.emissiveIntensity = lerp(1, 0.15, t);
    headPts.material.opacity = tailPts.material.opacity = lerp(1, 0.0, t);
  });
})();

/* =====================================================================
   KOTA SEKITAR: APARTEMEN, JALAN RAYA, PARKIRAN, LAMPU & LALU LINTAS
   ===================================================================== */
defer(function buildCity() {
  const rr = mulberry32(4242), d = new THREE.Object3D(), DS = THREE.DoubleSide;
  const offs = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -k; return m; };
  const dirOf = (dg) => { const a = (dg * PI) / 180; return [Math.cos(a), -Math.sin(a)]; };

  /* ----- aspal bergaris ----- */
  const asphalt = (vert) => makeCanvas(vert ? 128 : 256, vert ? 256 : 128, (g, w, h) => {
    const A = vert ? w : h, S = vert ? h : w, r = mulberry32(5);
    g.fillStyle = '#2a2e35'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1200; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)'; g.fillRect(r() * w, r() * h, 2, 2); }
    const R = (a, s, wa, ws, c) => { g.fillStyle = c; if (vert) g.fillRect(a, s, wa, ws); else g.fillRect(s, a, ws, wa); };
    R(8, 0, 3, S, '#e8e8e8'); R(A - 11, 0, 3, S, '#e8e8e8');
    R(A / 2 - 5, 0, 3, S, '#e6b800'); R(A / 2 + 2, 0, 3, S, '#e6b800');
    for (let s = 0; s < S; s += 64) { R(A / 4 - 1, s, 2, 32, '#d8d8d8'); R((3 * A) / 4 - 1, s, 2, 32, '#d8d8d8'); }
  });
  const tV = wrapTex(asphalt(true), 1, 12), tH = wrapTex(asphalt(false), 1, 1);
  const roadV = offs(pbr({ map: tV, roughness: 0.88, side: DS }, 0.25), 2), roadH = offs(pbr({ map: tH, roughness: 0.88, side: DS }, 0.25), 2);
  const lampPos = [], lotLamps = [];

  /* ----- jalan lingkar luar + 4 avenue radial ----- */
  const ring2 = new THREE.Mesh(ringGeo(pathE(EA * 2.49, EB * 2.49, 0.05, 240), pathE(EA * 2.63, EB * 2.63, 0.05, 240), 55), roadH);
  ring2.receiveShadow = true; scene.add(ring2);
  for (let i = 0; i < 110; i++) { const p = ellAt(i % 2 ? 2.655 : 2.465, (i / 110) * 360); lampPos.push([p[0], p[2]]); }
  AVE_DEG.forEach((dg) => {
    const [dx, dz] = dirOf(dg), p0 = ellAt(1.5, dg), s0 = p0[0] * dx + p0[2] * dz - 10, s1 = 560, mid = (s0 + s1) / 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(22, s1 - s0).rotateX(-PI / 2), roadV);
    m.position.set(dx * mid, 0.055, dz * mid); m.rotation.y = Math.atan2(dx, dz); scene.add(m);
    for (let s = s0 + 40; s < s1; s += 32) [-1, 1].forEach((sd) => lampPos.push([dx * s - dz * sd * 13, dz * s + dx * sd * 13]));
  });

  /* ----- parkiran ----- */
  const lotTex = makeCanvas(480, 280, (g, w, h) => {
    const r = mulberry32(8); g.fillStyle = '#30343c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)'; g.fillRect(r() * w, r() * h, 2, 2); }
    g.fillStyle = '#9a9ca2'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h);
    g.fillStyle = '#d9d9d9';
    [[-26, -16], [-4, 6], [16, 26]].forEach(([z0, z1]) => {
      const y0 = (z0 + 28) * 5, y1 = (z1 + 28) * 5;
      [y0, (y0 + y1) / 2, y1].forEach((y) => g.fillRect(8, y - 1, w - 16, 2));
      for (let i = 0; i <= 36; i++) g.fillRect(i * 13 + 8, y0, 2, y1 - y0);
    });
  });
  const lotMat = offs(pbr({ map: lotTex, roughness: 0.9 }, 0.25), 3);
  const palette = ['#f2f2f2', '#c9ccd1', '#1a1c20', '#16335f', '#a01822', '#6c7078', '#e8e8e8', '#2f5d3a', '#5dbdea', '#c9ccd1', '#d8a21c'];
  const pcars = [];
  LOTS.forEach((L) => {
    const c = Math.cos(L.rot), s = Math.sin(L.rot), W2 = (lx, lz) => [L.x + lx * c + lz * s, L.z - lx * s + lz * c];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(96, 56).rotateX(-PI / 2), lotMat); m.position.set(L.x, 0.07, L.z); m.rotation.y = L.rot; scene.add(m);
    const p0 = ellAt(1.5, L.deg), ex = L.x - p0[0], ez = L.z - p0[2], len = Math.hypot(ex, ez);
    if (len > 8) { const dm = new THREE.Mesh(new THREE.PlaneGeometry(12, len).rotateX(-PI / 2), roadV); dm.position.set((L.x + p0[0]) / 2, 0.06, (L.z + p0[2]) / 2); dm.rotation.y = Math.atan2(ex, ez); scene.add(dm); }
    [-23.5, -18.5, -1.5, 3.5, 18.5, 23.5].forEach((lz) => { for (let i = 0; i < 36; i++) { if (rr() > 0.9) continue; const p = W2(-48 + 1.3 + i * 2.6, lz); pcars.push({ x: p[0], z: p[1], rot: L.rot + (rr() < 0.5 ? 0 : PI), col: palette[Math.floor(rr() * palette.length)], k: 0.95 + rr() * 0.15 }); } });
    [-36, 0, 36].forEach((lx) => [-10, 11].forEach((lz) => { const p = W2(lx, lz); lotLamps.push(p); }));
  });
  const carGeo = new THREE.BoxGeometry(1.85, 0.6, 4.4).translate(0, 0.6, 0), cabGeo = new THREE.BoxGeometry(1.6, 0.5, 2.3).translate(0, 1.15, -0.3);
  const bodyM = pbr({ color: 0xffffff, roughness: 0.3, metalness: 0.5 }, 1), cabM = pbr({ color: 0x0e141c, roughness: 0.08, metalness: 0.8 }, 1);
  const pb = new THREE.InstancedMesh(carGeo, bodyM, pcars.length), pc = new THREE.InstancedMesh(cabGeo, cabM, pcars.length);
  pcars.forEach((c, i) => { d.position.set(c.x, 0.07, c.z); d.rotation.set(0, c.rot, 0); d.scale.set(c.k, c.k, c.k); d.updateMatrix(); pb.setMatrixAt(i, d.matrix); pc.setMatrixAt(i, d.matrix); pb.setColorAt(i, C(c.col)); });
  pb.frustumCulled = pc.frustumCulled = false;

  /* ----- tiang lampu jalan & parkiran ----- */
  lotLamps.forEach((p) => lampPos.push(p));
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 11, 6).translate(0, 5.5, 0), pbr({ color: 0x4a5160, roughness: 0.5, metalness: 0.7 }), lampPos.length);
  const lp = [];
  lampPos.forEach((p, i) => { d.position.set(p[0], 0, p[1]); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); posts.setMatrixAt(i, d.matrix); lp.push(p[0], 11.2, p[1]); });
  posts.frustumCulled = false; scene.add(posts);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  const lampGlow = new THREE.Points(lg, new THREE.PointsMaterial({ size: 9, map: glowTex, color: 0xffc98a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  scene.add(lampGlow);
  const spillMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffc98a, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), spillGeo = new THREE.PlaneGeometry(46, 46).rotateX(-PI / 2);
  lotLamps.forEach((p) => { const m = new THREE.Mesh(spillGeo, spillMat); m.position.set(p[0], 0.1, p[1]); scene.add(m); });

  /* ----- apartemen: 3 gaya fasad bertekstur (jendela, balkon, AC, noda) ----- */
  const drawWin = (g, style, X, Y, emi, lit, warm, cur, ac, tone) => {
    const glass = (x, y, w, h, mull) => {
      if (emi) { if (lit) { g.fillStyle = warm ? '#ffcf86' : '#eaf2ff'; g.fillRect(x, y, w, h); if (cur) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y, w * 0.4, h); } } return; }
      const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, tone > 0.5 ? '#3f6190' : '#2c4468'); gr.addColorStop(1, '#16233a');
      g.fillStyle = '#d4d4d0'; g.fillRect(x - 3, y - 3, w + 6, h + 6); g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,.17)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.6, y); g.lineTo(x, y + h * 0.6); g.fill();
      if (mull) { g.fillStyle = '#d4d4d0'; g.fillRect(x + w / 2 - 1.5, y, 3, h); }
    };
    if (style === 0) {
      glass(X + 26, Y + 20, 76, 64, true);
      if (!emi) { g.fillStyle = '#b4b4b0'; g.fillRect(X + 12, Y + 96, 104, 9); g.fillStyle = 'rgba(110,135,160,.4)'; g.fillRect(X + 12, Y + 84, 104, 12); g.fillStyle = '#8c9096'; for (let k = 0; k < 11; k++) g.fillRect(X + 13 + k * 10, Y + 84, 2, 12); }
    } else if (style === 1) {
      if (!emi) { g.fillStyle = '#8b9099'; g.fillRect(X, Y + 90, 128, 22); g.fillStyle = '#c9c9c5'; g.fillRect(X, Y + 88, 128, 3); }
      for (let k = 0; k < 4; k++) glass(X + 6 + k * 31, Y + 24, 26, 58, false);
    } else {
      if (!emi) { g.fillStyle = 'rgba(120,125,135,.18)'; for (let k = 0; k < 4; k++) g.fillRect(X + 10 + k * 28, Y, 22, 128); }
      for (let k = 0; k < 4; k++) glass(X + 12 + k * 28, Y + 12, 18, 94, false);
    }
    if (ac && !emi) { g.fillStyle = '#e6e6e3'; g.fillRect(X + 100, Y + 100, 22, 13); g.fillStyle = '#9a9ca0'; for (let k = 0; k < 4; k++) g.fillRect(X + 102, Y + 102 + k * 3, 18, 1); }
  };
  const facade = (style) => {
    const mk2 = (emi) => makeCanvas(512, 512, (g, w, h) => {
      const r = mulberry32(31 + style * 7), rs = mulberry32(99 + style);
      g.fillStyle = emi ? '#000' : '#f4f4f2'; g.fillRect(0, 0, w, h);
      if (!emi) for (let i = 0; i < 6000; i++) { g.fillStyle = rs() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(60,60,60,.06)'; g.fillRect(rs() * w, rs() * h, 3, 3); }
      for (let cx = 0; cx < 4; cx++) for (let cy = 0; cy < 4; cy++) {
        const X = cx * 128, Y = cy * 128, lit = r() > 0.45, warm = r() > 0.5, cur = r() > 0.5, ac = r() > 0.6, tone = r();
        if (!emi) { const gr = g.createLinearGradient(0, Y, 0, Y + 128); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(40,40,40,.12)'); g.fillStyle = gr; g.fillRect(X, Y, 128, 128); }
        drawWin(g, style, X, Y, emi, lit, warm, cur, ac, tone);
      }
    });
    const m = mk2(false), e = mk2(true);
    [m, e].forEach((t) => { wrapTex(t, 1, 1); t.anisotropy = MAX_ANISO; });
    return pbr({ map: m, emissiveMap: e, emissive: 0xffffff, bumpMap: m, bumpScale: 1.4, vertexColors: true, roughness: 0.62, metalness: 0.12 }, 0.35);
  };
  const aptMats = [0, 1, 2].map(facade), geos = [[], [], []], cols = [[], [], []];
  const box = (st, w, h, dd, x, y, z, rot, col, win) => {
    const g = new THREE.BoxGeometry(w, h, dd), uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; if (f === 2 || f === 3 || !win) uv.setXY(k, 0.02, 0.02); else uv.setXY(k, (uv.getX(k) * (f < 2 ? dd : w)) / 14.4, (uv.getY(k) * h) / 13.6); }
    g.translate(0, h / 2, 0).rotateY(rot).translate(x, y, z); geos[st].push(g);
    const cc = C(col); for (let i = 0; i < 24; i++) cols[st].push(cc.r, cc.g, cc.b);
  };
  const aptCols = ['#cfc8bb', '#bfc3c6', '#d6cfc2', '#b9bcb8', '#c9c4b8', '#a9aeb3', '#d8d2c4', '#bcb7ac'];
  [[2.82, 30, 1], [3.14, 38, 1.12]].forEach(([q, N, hk]) => {
    for (let i = 0; i < N; i++) {
      const deg = (i / N) * 360 + (rr() - 0.5) * 3, p = ellAt(q, deg);
      if (AVE_DEG.some((dg) => { const [dx, dz] = dirOf(dg); return p[0] * dx + p[2] * dz > 0 && Math.abs(-p[0] * dz + p[2] * dx) < 32; })) continue;
      const rot = Math.atan2(p[0] / (EA * EA), p[2] / (EB * EB)), c = Math.cos(rot), s = Math.sin(rot), st = Math.floor(rr() * 3);
      const w = 22 + rr() * 10, dd = 14 + rr() * 6, h = (12 + Math.floor(rr() * 18)) * 3.4 * hk, col = aptCols[Math.floor(rr() * aptCols.length)];
      box(st, w, h, dd, p[0], 0, p[2], rot, col, true);
      box(st, w * 0.32, 3.2, dd * 0.45, p[0], h, p[2], rot, '#7d838c', false);
      if (rr() < 0.6) { const ww = w * 0.45, ox = ((w + ww) / 2) * (rr() < 0.5 ? -1 : 1), wh = h * (0.4 + rr() * 0.2); box(st, ww, wh, dd, p[0] + ox * c, 0, p[2] - ox * s, rot, col, true); }
    }
  });
  geos.forEach((list, st) => { if (!list.length) return; const ag = mergeKeep(list); ag.setAttribute('color', new THREE.Float32BufferAttribute(cols[st], 3)); scene.add(new THREE.Mesh(ag, aptMats[st])); });

  /* ----- lalu lintas jalan raya ----- */
  const NR = 8, NA = 12, TN = NR + NA, traffic = [];
  const AVE_S0 = AVE_DEG.map((dg) => { const [dx, dz] = dirOf(dg), p = ellAt(1.58, dg); return p[0] * dx + p[2] * dz; });
  for (let i = 0; i < NR; i++) { const q = i % 2 ? 2.53 : 2.59; traffic.push({ k: 0, q, dir: i % 2 ? 1 : -1, deg: rr() * 360, sp: 8 + rr() * 4, col: palette[Math.floor(rr() * palette.length)] }); }
  for (let a = 0; a < 4; a++) for (let j = 0; j < 3; j++) traffic.push({ k: 1, a, dir: j % 2 ? 1 : -1, s: AVE_S0[a] + rr() * (545 - AVE_S0[a]), sp: 9 + rr() * 5, col: palette[Math.floor(rr() * palette.length)] });
  const tb = new THREE.InstancedMesh(carGeo, bodyM, TN), tc = new THREE.InstancedMesh(cabGeo, cabM, TN);
  traffic.forEach((c, i) => tb.setColorAt(i, C(c.col)));
  tb.frustumCulled = tc.frustumCulled = false;
  const hl = new Float32Array(TN * 6), tl = new Float32Array(TN * 6);
  const mkP = (arr, col, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); p.frustumCulled = false; scene.add(p); return p; };
  const hP = mkP(hl, 0xfff2cf, 4.2), tP = mkP(tl, 0xff2a1a, 3); hP.visible = tP.visible = false;
  let lastT = 0, _trTick = 0;
  const prev = liveUpdate;
  liveUpdate = (t) => {
    prev(t);
    if (state === 'pov') { lastT = t; return; }
    if ((_trTick ^= 1) === 0) return;
    const dt = clamp(t - lastT, 0, 0.1); lastT = t;
    traffic.forEach((c, i) => {
      let x, z, rot;
      if (c.k === 0) {
        const a = EA * c.q, b = EB * c.q, rad = (c.deg * PI) / 180;
        c.deg += ((c.dir * c.sp * dt) / Math.hypot(a * Math.sin(rad), b * Math.cos(rad))) * (180 / PI);
        const p = ep(a, b, 0, c.deg); x = p[0]; z = p[2]; rot = Math.atan2(c.dir * -a * Math.sin(rad), c.dir * -b * Math.cos(rad));
      } else {
        const [dx, dz] = dirOf(AVE_DEG[c.a]); c.s += c.dir * c.sp * dt; const s0 = AVE_S0[c.a]; if (c.s > 545) c.s = s0; if (c.s < s0) c.s = 545;
        const lat = c.dir > 0 ? 5.2 : -5.2; x = dx * c.s - dz * lat; z = dz * c.s + dx * lat; rot = Math.atan2(c.dir * dx, c.dir * dz);
      }
      d.position.set(x, 0.09, z); d.rotation.set(0, rot, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      tb.setMatrixAt(i, d.matrix); tc.setMatrixAt(i, d.matrix);
      const cs = Math.cos(rot), sn = Math.sin(rot);
      [-1, 1].forEach((sx, k) => { const lx = sx * 0.62;
        hl.set([x + lx * cs + 2.2 * sn, 0.75, z - lx * sn + 2.2 * cs], i * 6 + k * 3); tl.set([x + lx * cs - 2.2 * sn, 0.75, z - lx * sn - 2.2 * cs], i * 6 + k * 3); });
    });
    tb.instanceMatrix.needsUpdate = tc.instanceMatrix.needsUpdate = true;
    hP.geometry.attributes.position.needsUpdate = tP.geometry.attributes.position.needsUpdate = true;
  };

  onTheme((t) => {
    aptMats.forEach((m) => { m.emissiveIntensity = lerp(0.75, 0.0, t); });
    lampGlow.material.opacity = lerp(1, 0, t); spillMat.opacity = lerp(0.5, 0, t);
    hP.material.opacity = tP.material.opacity = lerp(1, 0, t);
  });
});

/* =====================================================================
   KAWASAN GBK: STADION MADYA, HALL BUNDAR, TAMAN, BULEVAR POHON & MENARA KACA
   (semua statis & digabung/instanced: ringan di HP maupun PC)
   ===================================================================== */
defer(function buildSurroundings() {
  const DS = THREE.DoubleSide, rr = mulberry32(9090), d = new THREE.Object3D();
  const arcE = (q, y, a0, a1, n) => arcPts(EA * q, EB * q, y, a0, a1, n);
  const dirOf = (dg) => { const a = (dg * PI) / 180; return [Math.cos(a), -Math.sin(a)]; };
  const planarUV = (g, su, sv) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * su, p.getZ(i) * sv); return g; };

  /* ----- taman rumput bergaris (seperti lapangan golf) + kolam + bunker pasir ----- */
  const parkTex = wrapTex(makeCanvas(256, 256, (g, w, h) => {
    const r = mulberry32(33); g.fillStyle = '#3b6a2a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#5f8f3a' : '#55823a'; g.fillRect(i * 16, 28, 16, h - 56); }
    g.fillStyle = 'rgba(20,50,15,.35)'; g.fillRect(0, 0, w, 28); g.fillRect(0, h - 28, w, 28);
    for (let i = 0; i < 1800; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(r() * w, r() * h, 2, 2); }
  }), 1, 1);
  const parkMat = pbr({ map: parkTex, color: 0xffffff, roughness: 1, side: DS }, 0.1);
  const waterMat = pbr({ color: '#3f8fb0', roughness: 0.12, metalness: 0.2 }, 1.1);
  const bunkers = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-PI / 2), pbr({ color: '#e6d9a8', roughness: 1 }, 0.1), PARKS.length * 6);
  let bi = 0;
  PARKS.forEach(([a0, a1]) => {
    scene.add(new THREE.Mesh(ringGeo(arcE(1.62, 0.04, a0, a1, 12), arcE(2.38, 0.04, a0, a1, 12), Math.round((a1 - a0) * 0.8)), parkMat));
    const mid = (a0 + a1) / 2, pw = ellAt(2.0, mid), pond = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-PI / 2), waterMat);
    pond.scale.set(16, 1, 10); pond.position.set(pw[0], 0.07, pw[2]); pond.rotation.y = (mid * PI) / 180; scene.add(pond);
    for (let k = 0; k < 6; k++) {
      const p = ellAt(1.7 + rr() * 0.6, a0 + 2 + rr() * (a1 - a0 - 4));
      d.position.set(p[0], 0.075, p[2]); d.rotation.set(0, rr() * PI, 0); d.scale.set(3 + rr() * 3, 1, 2 + rr() * 2); d.updateMatrix(); bunkers.setMatrixAt(bi++, d.matrix);
    }
  });
  bunkers.instanceMatrix.needsUpdate = true; bunkers.frustumCulled = false; scene.add(bunkers);

  /* ----- kompleks Stadion Madya (lintasan merah, lapangan, tribun beratap putih, tiang lampu) ----- */
  const CX = -20, CZ = 281, cg = new THREE.Group(); cg.position.set(CX, 0, CZ); scene.add(cg);
  const pt = plazaTex.clone(); pt.needsUpdate = true; wrapTex(pt, 22, 14);
  const pave = new THREE.Mesh(new THREE.PlaneGeometry(150, 100).rotateX(-PI / 2), pbr({ map: pt, color: 0xffffff, roughness: 0.92 }, 0.25)); pave.position.set(0, 0.06, -6); cg.add(pave);
  const KF = HQ ? 8 : 6;
  const fieldTex = makeCanvas(128 * KF, 88 * KF, (g, w, h) => {
    const rrect = (x, y, ww, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
    rrect(0, 0, w, h, h / 2); g.fillStyle = '#a8392d'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.72)'; g.lineWidth = Math.max(1, KF * 0.22);
    for (let i = 1; i <= 4; i++) { const o = i * 2.2 * KF; rrect(o, o, w - 2 * o, h - 2 * o, h / 2 - o); g.stroke(); }
    const o = 11 * KF; g.save(); rrect(o, o, w - 2 * o, h - 2 * o, 14 * KF); g.clip();
    for (let i = 0; i < 22; i++) { g.fillStyle = i % 2 ? '#2f8a3a' : '#379443'; g.fillRect((i * w) / 22, 0, w / 22 + 1, h); }
    g.restore();
    g.strokeStyle = 'rgba(245,247,240,.92)'; g.lineWidth = Math.max(1.5, KF * 0.28);
    const px = (w - 96 * KF) / 2, py = (h - 60 * KF) / 2;
    g.strokeRect(px, py, 96 * KF, 60 * KF); g.beginPath(); g.moveTo(w / 2, py); g.lineTo(w / 2, py + 60 * KF); g.stroke();
    g.beginPath(); g.arc(w / 2, h / 2, 8.5 * KF, 0, PI * 2); g.stroke();
    g.strokeRect(px, h / 2 - 18 * KF, 15 * KF, 36 * KF); g.strokeRect(px + 81 * KF, h / 2 - 18 * KF, 15 * KF, 36 * KF);
  });
  const field = new THREE.Mesh(new THREE.PlaneGeometry(128, 88).rotateX(-PI / 2), pbr({ map: fieldTex, alphaTest: 0.4, color: 0xffffff, roughness: 0.92 }, 0.2));
  field.position.y = 0.1; field.receiveShadow = true; cg.add(field);

  const seatTex = wrapTex(makeCanvas(128, 64, (g, w, h) => {
    g.fillStyle = '#b9bec7'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(40,46,58,.5)'; g.fillRect(0, y, w, 2); for (let x = 0; x < w; x += 16) { g.fillStyle = ((x / 16 + y / 16 * 3) % 7 === 0) ? '#c8102e' : 'rgba(255,255,255,.22)'; g.fillRect(x + 2, y + 4, 12, 9); } }
  }), 1, 1);
  const standGeos = [];
  for (let i = 0; i < 8; i++) { const h = 1.0 + i * 0.9; standGeos.push(planarUV(new THREE.BoxGeometry(100, h, 2.2).translate(0, h / 2, -47.1 - i * 2.2), 1 / 2.4, 1 / 0.9)); }
  const stand = new THREE.Mesh(mergeKeep(standGeos), pbr({ map: seatTex, color: 0xffffff, roughness: 0.8 }, 0.2)); cg.add(stand);
  const white = pbr({ color: 0xf4f5f7, roughness: 0.45, metalness: 0.15 }, 0.6), darkM = pbr({ color: 0x3a404c, roughness: 0.7, metalness: 0.4 }, 0.4);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(104, 0.6, 24), [white, white, white, darkM, white, white]); roof.position.set(0, 14.5, -60); roof.rotation.x = 0.08; cg.add(roof);
  const colG = []; for (let i = 0; i < 8; i++) colG.push(new THREE.BoxGeometry(0.8, 14.5, 0.8).translate(-48 + i * (96 / 7), 7.25, -71));
  for (let i = 0; i < 6; i++) colG.push(new THREE.BoxGeometry(0.5, 13.6, 0.5).translate(-48 + i * (96 / 5), 6.8, -49));
  colG.push(new THREE.BoxGeometry(104, 1.2, 0.4).translate(0, 13.4, -48.6));
  cg.add(new THREE.Mesh(mergeKeep(colG), white));
  // tiang lampu sorot
  const MP = [[-58, -50], [58, -50], [-56, 42], [56, 42]];
  const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.55, 30, 6).translate(0, 15, 0), pbr({ color: 0xc7ced9, roughness: 0.4, metalness: 0.8 }, 0.9), 4);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(7, 2.6, 0.8), new THREE.MeshBasicMaterial({ color: 0xfff2d0 }), 4), glowP = [];
  MP.forEach(([x, z], i) => {
    d.position.set(x, 0, z); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); masts.setMatrixAt(i, d.matrix);
    d.position.set(x, 30.6, z); d.rotation.set(0.25, Math.atan2(-x, -z), 0); d.updateMatrix(); heads.setMatrixAt(i, d.matrix); glowP.push(x, 30.6, z);
  });
  masts.frustumCulled = heads.frustumCulled = false; cg.add(masts, heads);
  const gGeo = new THREE.BufferGeometry(); gGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowP, 3));
  const mastGlow = new THREE.Points(gGeo, new THREE.PointsMaterial({ size: 20, map: glowTex, color: 0xfff0d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, fog: false })); cg.add(mastGlow);

  // hall bundar bergaya Istora + dua gedung olahraga beratap datar
  const body = pbr({ color: '#2c4468', roughness: 0.2, metalness: 0.6, emissive: '#1a2f55', emissiveIntensity: 0.8 }, 1.1), concrete = pbr({ color: 0xd8d9d6, roughness: 0.8 }, 0.3), silver = pbr({ color: '#d3d8e0', roughness: 0.35, metalness: 0.55 }, 0.8);
  const dome = new THREE.Group(); dome.position.set(86, 0, -17); cg.add(dome);
  const dm = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; dome.add(m); return m; };
  dm(new THREE.CylinderGeometry(19, 19, 7, 40), body, 3.5); dm(new THREE.CylinderGeometry(19.8, 19.8, 1.4, 40), white, 7.7);
  dm(new THREE.SphereGeometry(30, 40, 8, 0, PI * 2, 0, 0.66), silver, -2.26).scale.set(1, 0.45, 1);
  dm(new THREE.CylinderGeometry(21, 21.6, 0.3, 40), concrete, 0.15);
  const hall = (x, z, w, h, dp) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); cg.add(g);
    const a = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), concrete); a.position.y = h / 2; g.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.8, dp + 1), silver); b.position.y = h + 0.4; g.add(b);
    const c = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.35, dp + 0.2), body); c.position.y = h * 0.55; g.add(c);
  };
  hall(-105, -29, 38, 11, 24); hall(115, 19, 30, 10, 16);
  onTheme((t) => { body.emissiveIntensity = lerp(0.8, 0.1, t); mastGlow.material.opacity = lerp(0.9, 0.1, t); });

  const SH = ['#c8102e', '#f2f2f2', '#1c3f78', '#2a2f3a', '#e8d12a'], ppl = [];
  for (let i = 0; i < 36; i++) { const a = -1.2 + rr() * 2.4 + 0.3, r = 22 + rr() * 6; ppl.push({ x: CX + 86 + Math.cos(a) * r, y: 0.06, z: CZ - 17 + Math.sin(a) * r, rot: a + PI + (rr() - 0.5), shirt: SH[Math.floor(rr() * 5)], pants: '#2a3040', hair: '#15110e', skin: SKINS[i % 5], s: 0.95 + rr() * 0.12 }); }
  spawnPeople(ppl);

  /* ----- bulevar berpohon di 4 jalan radial ----- */
  (function boulevard() {
    const list = [];
    AVE_DEG.forEach((dg) => {
      const [dx, dz] = dirOf(dg);
      for (let s = 190; s < 545; s += 15) [-1, 1].forEach((sd) => {
        const x = dx * s - dz * sd * 17 + (rr() - 0.5) * 1.5, z = dz * s + dx * sd * 17 + (rr() - 0.5) * 1.5, q = Math.hypot(x / EA, z / EB);
        if ((q > 1.38 && q < 1.56) || (q > 2.44 && q < 2.68)) return;
        list.push([x, z, 7 + rr() * 3]);
      });
    });
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.4, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: C('#4b3626'), roughness: 1 }), list.length);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), list.length), cc = new THREE.Color();
    list.forEach(([x, z, H], i) => {
      d.position.set(x, -0.1, z); d.rotation.set(0, rr() * PI, 0); d.scale.set(H * 0.09, H * 0.6, H * 0.09); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix);
      const R = H * (0.3 + rr() * 0.06); d.position.set(x, H * 0.72, z); d.scale.set(R, R * 0.9, R); d.updateMatrix(); crowns.setMatrixAt(i, d.matrix);
      cc.setHSL(0.25 + rr() * 0.05, 0.36, 0.2 + rr() * 0.08).convertSRGBToLinear(); crowns.setColorAt(i, cc);
    });
    trunks.frustumCulled = crowns.frustumCulled = false; crowns.instanceColor.needsUpdate = true; scene.add(trunks, crowns);
  })();

  /* ----- menara kaca Jakarta di latar belakang (satu mesh gabungan) ----- */
  (function towers() {
    const lit = []; { const rl = mulberry32(5); for (let i = 0; i < 128; i++) lit.push(rl() > 0.55 ? (rl() > 0.7 ? 2 : 1) : 0); }
    const mk = (emi) => wrapTex(makeCanvas(256, 256, (g) => {
      g.fillStyle = emi ? '#000' : '#16253a'; g.fillRect(0, 0, 256, 256);
      for (let c = 0; c < 8; c++) for (let f = 0; f < 16; f++) {
        const x = c * 32, y = f * 16;
        if (emi) { if (lit[f * 8 + c]) { g.fillStyle = lit[f * 8 + c] === 1 ? '#ffd596' : '#e9f2ff'; g.fillRect(x + 4, y + 3, 24, 10); } }
        else { const gr = g.createLinearGradient(x, y, x, y + 16); gr.addColorStop(0, '#6f93bf'); gr.addColorStop(1, '#27405f'); g.fillStyle = gr; g.fillRect(x + 1, y + 1, 30, 14); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 1, y + 1, 30, 3); }
      }
    }), 1, 1);
    const mat = pbr({ map: mk(false), emissiveMap: mk(true), emissive: 0xffffff, emissiveIntensity: 0.95, vertexColors: true, roughness: 0.25, metalness: 0.5 }, 0.9);
    const geos = [], cols = [], tops = [], tint = ['#ffffff', '#cfe0f5', '#bfd0e6', '#e9dcc4', '#a9bdd6'].map(C), placed = [];
    const push = (g, col) => { geos.push(g); for (let i = 0; i < g.attributes.position.count; i++) cols.push(col.r, col.g, col.b); };
    const addBox = (w, h, dp, x, y, z, rot, col) => {
      const g = new THREE.BoxGeometry(w, h, dp), uv = g.attributes.uv;
      for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; if (f === 2 || f === 3) uv.setXY(k, 0.02, 0.02); else uv.setXY(k, (uv.getX(k) * (f < 2 ? dp : w)) / 25.6, (uv.getY(k) * h) / 57.6); }
      push(g.translate(0, h / 2, 0).rotateY(rot).translate(x, y, z), col);
    };
    for (let tries = 0; placed.length < 64 && tries < 400; tries++) {
      const deg = rr() * 360, p = ellAt(3.9 + rr() * 0.9, deg);
      if (AVE_DEG.some((dg) => { const [dx, dz] = dirOf(dg); return p[0] * dx + p[2] * dz > 0 && Math.abs(-p[0] * dz + p[2] * dx) < 48; })) continue;
      if (placed.some((o) => Math.hypot(o[0] - p[0], o[1] - p[2]) < 46)) continue;
      placed.push([p[0], p[2]]);
      const w = 24 + rr() * 18, dp = 22 + rr() * 14, h = 70 + rr() * 120, rot = Math.atan2(p[0] / (EA * EA), p[2] / (EB * EB)), col = tint[Math.floor(rr() * tint.length)];
      addBox(w, h, dp, p[0], 0, p[2], rot, col);
      let topY = h;
      if (rr() < 0.7) { addBox(w * 0.7, h * 0.22, dp * 0.7, p[0], h, p[2], rot, col); topY = h * 1.22; }
      if (rr() < 0.4) { push(new THREE.CylinderGeometry(0.5, 1.2, 34, 6).translate(0, 17 + topY, 0).translate(p[0], 0, p[2]), C('#9aa5b8')); topY += 34; }
      tops.push(p[0], topY + 1, p[2]);
    }
    scene.add(new THREE.Mesh(mergeKeep(geos).setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)), mat));
    const avG = new THREE.BufferGeometry(); avG.setAttribute('position', new THREE.Float32BufferAttribute(tops, 3));
    const av = new THREE.Points(avG, new THREE.PointsMaterial({ size: 9, map: glowTex, color: 0xff3a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); av.frustumCulled = false; scene.add(av);
    let nightK = 1; const prev = liveUpdate;
    liveUpdate = (t) => { prev(t); av.material.opacity = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.2))) * (0.25 + 0.75 * nightK); };
    onTheme((t) => { mat.emissiveIntensity = lerp(0.7, 0, t); nightK = 1 - t; });
  })();
});

/* =====================================================================
   KABUT / MIST BERLAPIS
   ===================================================================== */
defer(function buildMist() {
  const tex = makeCanvas(256, 256, (g, w, h) => {
    const r = mulberry32(77);
    for (let i = 0; i < 26; i++) { const x = w * (0.2 + 0.6 * r()), y = h * (0.25 + 0.5 * r()), rad = h * (0.14 + 0.2 * r()); const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  });
  const N = HQ ? 48 : 22, rm = mulberry32(55), list = [], NIGHT = new THREE.Color('#7f95c4'), DAY = new THREE.Color('#ffffff');
  for (let i = 0; i < N; i++) {
    const p = ellAt(1.15 + rm() * 2.3, rm() * 360), size = 150 + rm() * 220;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x9fb2d6, transparent: true, opacity: 0.14, depthWrite: false }));
    sp.scale.set(size, size * 0.3, 1); sp.position.set(p[0], 5 + rm() * 28, p[2]);
    sp.userData = { v: 0.5 + rm() * 1.2, a: rm() * 6.28, o: 0.1 + rm() * 0.08 }; scene.add(sp); list.push(sp);
  }
  let lastT = 0, k = 1;
  const prev = liveUpdate;
  liveUpdate = (t) => {
    prev(t);
    const dt = clamp(t - lastT, 0, 0.1); lastT = t;
    const vis = state !== 'pov' && state !== 'block';
    list.forEach((sp) => {
      sp.visible = vis; if (!vis) return;
      const u = sp.userData; sp.position.x += Math.cos(u.a) * u.v * dt; sp.position.z += Math.sin(u.a) * u.v * dt;
      if (Math.hypot(sp.position.x / EA, sp.position.z / EB) > 3.6) { sp.position.x *= -0.9; sp.position.z *= -0.9; }
      sp.material.opacity = u.o * k;
    });
  };
  onTheme((t) => { k = lerp(1.15, 0.55, t); list.forEach((sp) => sp.material.color.copy(NIGHT).lerp(DAY, t)); });
});

/* =====================================================================
   ATMOSFER DALAM STADION: KABUT, HAZE, BERKAS LAMPU SOROT, PENCAHAYAAN SINEMATIK
   ===================================================================== */
defer(function buildAtmosphere() {
  const ca = new THREE.Color(), cb = new THREE.Color(), ch = new THREE.Color();
  // berkas cahaya lampu sorot (volumetrik palsu)
  const beams = [];
  // lampu sorot nyata (SpotLight) menyinari lapangan & tribun seberang dengan kolam cahaya lembut
  const spots = [];
  floodLights.forEach((l) => {
    const sp = new THREE.SpotLight(0xfff0dc, 1.5, 480, 0.85, 1, 1.1);
    sp.position.copy(l.position); sp.target.position.set(-l.position.x * 0.3, 0, -l.position.z * 0.3);
    scene.add(sp, sp.target); spots.push(sp);
    l.color.set(0xffe9cc);
  });
  ([]).forEach((l) => {
    const p = l.position, tx = -p.x * 0.35, tz = -p.z * 0.35;
    const dir = new THREE.Vector3(tx - p.x, -p.y, tz - p.z), H = dir.length();
    const geo = new THREE.ConeGeometry(H * 0.2, H, 28, 1, true).translate(0, -H / 2, 0);
    const pos = geo.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) { const f = Math.pow(clamp(1 + pos.getY(i) / H, 0, 1), 1.6); col.push(f, f * 0.95, f * 0.86); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize()); m.frustumCulled = false;
    scene.add(m); beams.push(m);
  });
  // haze / kabut tipis yang melayang di dalam mangkuk tribun
  const hz = [], rh = mulberry32(321), N = HQ ? 34 : 16, NIGHTC = new THREE.Color('#8ea6d6'), DAYC = new THREE.Color('#ffffff');
  for (let i = 0; i < N; i++) {
    const a = 64 + rh() * 28, p = ep(a, a + 26, 7 + rh() * 24, rh() * 360), sz = 46 + rh() * 60;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8ea6d6, transparent: true, opacity: 0, depthWrite: false }));
    sp.scale.set(sz, sz * 0.5, 1); sp.position.set(p[0], p[1], p[2]); sp.userData = { a: rh() * 6.28, v: 0.3 + rh() * 0.6, o: 0.05 + rh() * 0.05, cx: p[0], cz: p[2], ph: rh() * 6.28 };
    scene.add(sp); hz.push(sp);
  }
  const prev = liveUpdate;
  liveUpdate = (t) => {
    prev(t);
    const k = clipOpen, tt = theme.t * theme.t * (3 - 2 * theme.t), night = 1 - tt;
    // kabut: makin tebal & berwarna haze saat duduk di tribun
    scene.fog.density = lerp(0.0013, 0.001, tt) * (1 + 3.0 * k);
    ca.set(SKY.night[1]).lerp(cb.set(SKY.day[1]), tt);
    ch.set('#232d44').lerp(cb.set('#c3cfda'), tt);
    scene.fog.color.copy(ca).lerp(ch, 0.62 * k).convertSRGBToLinear();
    // cahaya: langit/bulan dikurangi di bawah atap, lampu sorot diperkuat
    hemi.intensity = lerp(0.36, 0.6, tt) * (1 - 0.32 * k);
    sun.intensity = lerp(0.5, 1.5, tt) * (1 - 0.38 * k);
    const fb = lerp(0.38, 0.05, tt) * (isSmall ? 1.5 : 1) * (1 + 0.6 * k);
    floodLights.forEach((l) => { l.intensity = fb; });
    spots.forEach((sp) => { sp.intensity = night * (0.95 + 0.6 * k) * (isSmall ? 1.3 : 1) + tt * 0.12; });
    hz.forEach((sp) => {
      const u = sp.userData;
      sp.position.x = u.cx + Math.sin(t * 0.05 * u.v + u.ph) * 14; sp.position.z = u.cz + Math.cos(t * 0.045 * u.v + u.ph) * 14;
      sp.material.color.copy(NIGHTC).lerp(DAYC, tt);
      sp.material.opacity = u.o * 0.7 * k * lerp(1, 0.55, tt); sp.visible = k > 0.02;
    });
  };
});

/* =====================================================================
   KABUT LAPANGAN, ASAP FLARE SUPORTER, ASAP TEROWONGAN & ANIMASI LED
   ===================================================================== */
defer(function buildSmoke() {
  const tex = makeCanvas(128, 128, (g, w, h) => {
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
    const r = mulberry32(9);
    for (let i = 0; i < 20; i++) { const x = w * (0.25 + 0.5 * r()), y = h * (0.25 + 0.5 * r()), rad = h * (0.14 + 0.18 * r()), gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    g.globalCompositeOperation = 'destination-in'; const e = g.createRadialGradient(w / 2, h / 2, h * 0.12, w / 2, h / 2, h / 2); e.addColorStop(0, '#fff'); e.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = e; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
  }, true, true);
  const rm = mulberry32(88), mist = [], flares = [], tun = [];
  const mk = (col) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, depthWrite: false, opacity: 0 })); scene.add(sp); return sp; };
  for (let i = 0, N = HQ ? 18 : 9; i < N; i++) {
    const sp = mk(0xc9d4ea), w = 46 + rm() * 50; sp.scale.set(w, w * 0.22, 1); sp.position.set((rm() * 2 - 1) * 52, 1.2 + rm() * 6, (rm() * 2 - 1) * 70);
    sp.userData = { vx: (0.3 + rm() * 0.5) * (rm() < 0.5 ? -1 : 1), o: 0.1 + rm() * 0.08 }; mist.push(sp);
  }
  const spawnFlare = (sp) => {
    const lower = rm() < 0.55, a = lower ? 64 + rm() * 9 : 80 + rm() * 18, deg = rm() < 0.5 ? 40 + rm() * 100 : 220 + rm() * 100, p = ep(a, a + 26, SURF[lower ? 'lower' : 'upper'](a) + 1.4, deg);
    Object.assign(sp.userData, { age: 0, life: 5 + rm() * 4, bx: p[0], by: p[1], bz: p[2], dx: (rm() - 0.5) * 0.8, dz: (rm() - 0.5) * 0.8 });
  };
  for (let i = 0, N = HQ ? 38 : 18; i < N; i++) { const sp = mk(i % 3 ? 0xff3b30 : 0xf2f2f2); sp.userData = {}; spawnFlare(sp); sp.userData.age = rm() * sp.userData.life; flares.push(sp); }
  for (let i = 0, N = HQ ? 14 : 7; i < N; i++) { const sp = mk(0xdfe6f5); sp.userData = { age: (i / N) * 7, life: 7, z: (rm() - 0.5) * 3.2 }; tun.push(sp); }
  let last = 0;
  const prev = liveUpdate;
  liveUpdate = (t) => {
    prev(t);
    const dt = clamp(t - last, 0, 0.1); last = t;
    adScroll.forEach((x) => { x.offset.x = (t * 0.07) % 1; });
    ledScroll.forEach(({ tex: x, speed }) => { x.offset.x = (t * speed) % 1; });
    const dayK = lerp(1, 0.6, theme.t), cp = camera.position;
    const fade = (sp) => clamp((sp.position.distanceTo(cp) - 5) / 15, 0, 1);
    mist.forEach((sp) => {
      const u = sp.userData; sp.position.x += u.vx * dt; if (Math.abs(sp.position.x) > 55) sp.position.x *= -0.95;
      sp.material.opacity = u.o * dayK * fade(sp);
    });
    flares.forEach((sp) => {
      const u = sp.userData; u.age += dt; if (u.age > u.life) spawnFlare(sp);
      const k = u.age / u.life; sp.position.set(u.bx + u.dx * u.age, u.by + u.age * 1.7, u.bz + u.dz * u.age);
      const s = lerp(5, 28, k); sp.scale.set(s, s, 1); sp.material.opacity = Math.sin(PI * k) * 0.36 * dayK * fade(sp);
    });
    tun.forEach((sp) => {
      const u = sp.userData; u.age += dt; if (u.age > u.life) u.age = 0;
      const k = u.age / u.life; sp.position.set(-46.5 + u.age * 1.5, 0.9 + u.age * 0.28, u.z);
      const s = lerp(5, 20, k); sp.scale.set(s, s * 0.7, 1); sp.material.opacity = Math.sin(PI * k) * 0.3 * dayK * fade(sp);
    });
  };
});

/* =====================================================================
   ARMADA HELIKOPTER: polisi, TV, Basarnas — rotor berputar, lampu navigasi/strobo, lampu sorot
   ===================================================================== */
defer(function buildHelis() {
  const DS = THREE.DoubleSide;
  const mat = (c, r = 0.4, m = 0.3) => new THREE.MeshStandardMaterial({ color: C(c), roughness: r, metalness: m });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.05, metalness: 0.9 }), dk = mat('#15181e', 0.6, 0.4);
  const spr = (col, size) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 })); s.scale.set(size, size, 1); return s; };
  function makeHeli(o) {
    const g = new THREE.Group(), add = (geo, m, x, y, z, par = g) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); par.add(me); return me; };
    const top = mat(o.top, 0.35, 0.3), bot = mat(o.bot, 0.4, 0.3), body = (t0, tl) => new THREE.SphereGeometry(1, 22, 10, 0, PI * 2, t0, tl).scale(1.15, 1.2, 3.0);
    add(body(0, PI / 2), top, 0, 0, 0.3); add(body(PI / 2, PI / 2), bot, 0, 0, 0.3);
    add(new THREE.SphereGeometry(1, 14, 10, 0, PI * 2, 0, PI * 0.5).scale(0.97, 0.9, 1.3), glass, 0, 0.22, 2.2);
    add(new THREE.CylinderGeometry(0.3, 0.13, 6.4, 8).rotateX(PI / 2), top, 0, 0.5, -5.3);
    add(new THREE.BoxGeometry(0.1, 1.7, 1.2), bot, 0, 1.3, -8.2); add(new THREE.BoxGeometry(2.2, 0.08, 0.6), bot, 0, 0.5, -7.6);
    const tr = new THREE.Group(); tr.position.set(0.3, 1.2, -8.3); g.add(tr);
    add(new THREE.BoxGeometry(0.05, 1.6, 0.14), dk, 0, 0, 0, tr); add(new THREE.BoxGeometry(0.05, 0.14, 1.6), dk, 0, 0, 0, tr);
    add(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 8), dk, 0, 1.5, 0.3);
    const mr = new THREE.Group(); mr.position.set(0, 1.9, 0.3); g.add(mr);
    add(new THREE.BoxGeometry(12.4, 0.05, 0.38), dk, 0, 0, 0, mr); add(new THREE.BoxGeometry(0.38, 0.05, 12.4), dk, 0, 0, 0, mr);
    add(new THREE.CircleGeometry(6.2, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a2030, transparent: true, opacity: 0.07, side: DS, depthWrite: false, fog: true }), 0, 1.9, 0.3);
    [-1, 1].forEach((sx) => { add(new THREE.CylinderGeometry(0.07, 0.07, 5.0, 6).rotateX(PI / 2), dk, sx * 1.15, -1.5, 0.3); [1.3, -0.7].forEach((z) => add(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 5), dk, sx * 1.1, -1.0, z)); });
    const lab = new THREE.MeshBasicMaterial({ map: makeCanvas(256, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = o.fg; c.font = '800 40px "Sora", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.label, w / 2, h / 2 + 2); }, true, true), transparent: true, toneMapped: false });
    [-1, 1].forEach((sx) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65).rotateY(sx * PI / 2), lab); p.position.set(sx * 1.16, 0.15, 0.3); g.add(p); });
    const beacon = spr(0xff2a1a, 6), strobe = spr(0xffffff, 9), nl = spr(0xff3030, 3.4), nr = spr(0x30ff60, 3.4);
    beacon.position.set(0, -1.3, 0.3); strobe.position.set(0, 2.1, -8.3); nl.position.set(1.25, 0, 0.9); nr.position.set(-1.25, 0, 0.9); g.add(beacon, strobe, nl, nr);
    g.scale.setScalar(1.6); scene.add(g);
    return { g, mr, tr, beacon, strobe, nl, nr };
  }
  const fleet = [
    { top: '#f4f6f9', bot: '#12306b', fg: '#ffffff', label: 'POLISI', R: 235, alt: 108, w: 0.125, ph: 0, spot: true },
  ].map((o) => Object.assign(o, makeHeli(o)));
  const cg = new THREE.ConeGeometry(0.13, 1, 28, 1, true).translate(0, -0.5, 0), cp = cg.attributes.position, cc = [];
  for (let i = 0; i < cp.count; i++) { const f = 0.3 + 0.7 * (1 + cp.getY(i)); cc.push(f, f * 0.96, f * 0.88); }
  cg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  fleet.forEach((f) => {
    if (!f.spot) return;
    f.cm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: DS, fog: false });
    f.cone = new THREE.Mesh(cg, f.cm); f.cone.frustumCulled = false; scene.add(f.cone);
    f.pool = spr(0xfff1d0, 60); scene.add(f.pool);
  });
  const P = new THREE.Vector3(), tg = new THREE.Vector3(), dir = new THREE.Vector3(), dn = new THREE.Vector3(0, -1, 0);
  let last = 0; const prev = liveUpdate;
  liveUpdate = (t) => {
    prev(t);
    const dt = clamp(t - last, 0, 0.1); last = t; const night = 1 - theme.t, lk = lerp(1, 0.5, theme.t);
    fleet.forEach((f, i) => {
      const th = f.ph + f.w * t, sgn = Math.sign(f.w);
      f.g.position.set(Math.sin(th) * f.R * 0.95, f.alt + Math.sin(t * 0.4 + f.ph) * 6, Math.cos(th) * f.R * 1.12);
      f.g.rotation.set(0.07, Math.atan2(Math.cos(th) * 0.95 * f.w * f.R, -Math.sin(th) * 1.12 * f.w * f.R), -sgn * 0.2 + Math.sin(t * 0.7 + i) * 0.02, 'YXZ');
      f.mr.rotation.y += 20 * dt; f.tr.rotation.x += 45 * dt;
      f.beacon.material.opacity = (Math.sin(t * 6 + i) > 0.55 ? 1 : 0.1) * lk; f.strobe.material.opacity = ((t * 0.9 + i * 0.3) % 1 < 0.08 ? 1 : 0) * lk;
      f.nl.material.opacity = f.nr.material.opacity = 0.9 * lk;
      if (f.cone) {
        const k = night; f.cone.visible = f.pool.visible = k > 0.02; if (!f.cone.visible) return;
        P.copy(f.g.position); P.y -= 2.4; tg.set(P.x * 0.55 + Math.sin(t * 0.6 + i) * 28, 0.5, P.z * 0.55 + Math.cos(t * 0.45 + i) * 28);
        dir.subVectors(tg, P); const H = dir.length(); f.cone.position.copy(P); f.cone.quaternion.setFromUnitVectors(dn, dir.normalize()); f.cone.scale.set(H, H, H);
        f.cm.opacity = 0.16 * k; f.pool.position.copy(tg); f.pool.material.opacity = 0.55 * k;
      }
    });
  };
});

/* =====================================================================
   PINTU MASUK, ANTRIAN, PEDESTRIAN BERJALAN & KIOS PLAZA
   ===================================================================== */
(function buildGatesAndPlaza() {
  const DS = THREE.DoubleSide, rg = mulberry32(777), reg = (m) => registerShellMat(m);
  const NG = 12, gates = [];
  const standOf = (deg) => { const d = deg > 320 ? deg - 360 : deg; const s = STANDS.find((x) => d >= x.from && d < x.to); return s ? s.name : ''; };

  /* ----- material & geometri bersama ----- */
  const pillarMat = reg(pbr({ color: 0xf1efe9, roughness: 0.55, metalness: 0.12, side: DS }, 0.5));
  const steelMat = reg(pbr({ color: 0xc7ced9, roughness: 0.3, metalness: 0.85 }, 0.9));
  const redMat = reg(pbr({ color: 0xc8102e, roughness: 0.45, metalness: 0.1 }, 0.5));
  const stepMat = reg(pbr({ color: 0xcfcfca, roughness: 0.9 }, 0.2));
  const canopyMat = reg(pbr({ color: 0xf4f4f0, roughness: 0.4, metalness: 0.35, side: DS }, 0.6));
  const innerTex = makeCanvas(64, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6a4420'); gr.addColorStop(0.5, '#ffcf8a'); gr.addColorStop(1, '#ffb067');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(60,30,10,.35)'; for (let x = 6; x < w; x += 14) g.fillRect(x, 0, 2, h);
  });
  const innerMat = reg(new THREE.MeshStandardMaterial({ map: innerTex, emissiveMap: innerTex, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.9 }));
  const lightStrip = reg(new THREE.MeshBasicMaterial({ color: 0xfff0cc }));
  const tsBody = reg(pbr({ color: 0x232830, roughness: 0.5, metalness: 0.5 }, 0.6));
  const tsLed = reg(new THREE.MeshBasicMaterial({ color: 0x39ff88 }));
  const gBox = new THREE.BoxGeometry(1, 1, 1);
  const spillMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb15e, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const spillGeo = new THREE.PlaneGeometry(40, 40);

  const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.05, 1), redMat, NG * 4);
  const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.05, 1, 8).translate(0, 0.5, 0), steelMat, NG * 4 * 7);
  const _l = new THREE.Matrix4(), _w = new THREE.Matrix4();
  const inst = (mesh, i, gm, x, y, z, sx, sy, sz) => { _l.makeScale(sx, sy, sz).setPosition(x, y, z); _w.multiplyMatrices(gm, _l); mesh.setMatrixAt(i, _w); };
  let ri = 0, pi = 0;
  const glowPts = [];
  const archMats = [0xff5a3c, 0xffb15e, 0xfff0cc].map((c) => new THREE.MeshBasicMaterial({ color: c, fog: false }));
  const finMat = new THREE.MeshBasicMaterial({ color: 0xff3d4f, fog: false });
  const beamGeo = new THREE.CylinderGeometry(0.22, 0.7, 90, 16, 1, true).translate(0, 45, 0);
  (function () { const pos = beamGeo.attributes.position, col = []; for (let i = 0; i < pos.count; i++) { const f = Math.pow(clamp(1 - pos.getY(i) / 90, 0, 1), 1.5); col.push(f, f * 0.78, f * 0.45); } beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); })();
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  onTheme((t) => { beamMat.opacity = lerp(0.04, 0, t); });

  for (let k = 0; k < NG; k++) {
    const deg = 15 + k * 30, t = (deg * PI) / 180, p = ep(105, 131, 0, deg);
    let nx = Math.cos(t) / 105, nz = -Math.sin(t) / 131; const L = Math.hypot(nx, nz); nx /= L; nz /= L;
    const rot = Math.atan2(nx, nz);
    gates.push({ x: p[0], z: p[2], rot, c: Math.cos(rot), sn: Math.sin(rot) });
    const g = new THREE.Group(); g.position.set(p[0], 0, p[2]); g.rotation.y = rot; scene.add(g);
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m; };

    add(gBox, innerMat, 0, 4.2, 1.0, 11.6, 8.4, 0.5);                 // lorong terang
    [-1, 1].forEach((s) => { add(gBox, pillarMat, s * 6.6, 5.3, 1.2, 1.5, 10.6, 1.8); add(gBox, steelMat, s * 5.7, 4.2, 1.9, 0.12, 8.4, 0.12); });
    add(gBox, pillarMat, 0, 9.65, 1.2, 15.6, 1.9, 2.2);               // balok atas
    add(gBox, redMat, 0, 8.55, 2.35, 11.6, 0.3, 0.2);                 // pita merah
    add(gBox, canopyMat, 0, 11.4, 4.6, 19, 0.35, 8.4);                // kanopi
    add(gBox, lightStrip, 0, 11.2, 3.2, 16, 0.08, 0.35); add(gBox, lightStrip, 0, 11.2, 7.4, 16, 0.08, 0.35);
    [-1, 1].forEach((s) => add(new THREE.CylinderGeometry(0.26, 0.32, 11.3, 10), pillarMat, s * 8.9, 5.65, 8.5));
    add(gBox, stepMat, 0, 0.12, 5.6, 17, 0.24, 6); add(gBox, stepMat, 0, 0.3, 3.2, 14.5, 0.6, 2.6);

    // lengkung neon di dalam pintu, bilah LED di pilar & sinar ke langit
    [[5.4, 1.78, 0], [4.7, 1.62, 1], [4.0, 1.46, 2]].forEach(([rad, zz, mi]) => {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.13, 8, 40, PI), archMats[mi]); arch.position.set(0, 2.6, zz); g.add(arch);
      [-1, 1].forEach((sx) => add(new THREE.CylinderGeometry(0.13, 0.13, 2.6, 8), archMats[mi], sx * rad, 1.3, zz));
    });
    [-1, 1].forEach((sx) => {
      add(gBox, finMat, sx * 6.6, 5.3, 2.12, 0.26, 9.6, 0.1);
      const bm = new THREE.Mesh(beamGeo, beamMat); bm.position.set(sx * 8.9, 11.4, 8.5); bm.frustumCulled = false; g.add(bm);
    });

    // papan nama pintu
    const num = k + 1, st = standOf(deg);
    const tex = makeCanvas(768, 112, (c, w, h) => {
      c.fillStyle = '#0b1b3f'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8102e'; c.fillRect(0, 0, 14, h); c.fillRect(w - 14, 0, 14, h);
      c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'left';
      c.font = '800 70px Arial, sans-serif'; c.fillText('PINTU ' + num, 44, h / 2 + 3);
      c.textAlign = 'right'; c.font = '700 32px Arial, sans-serif'; c.fillStyle = '#ffd34d'; c.fillText('GATE ' + num, w - 44, h / 2 - 20);
      c.fillStyle = '#c9d6ee'; c.font = '600 27px Arial, sans-serif'; c.fillText('TRIBUN ' + st.toUpperCase(), w - 44, h / 2 + 24);
    });
    const signM = reg(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.5 }));
    add(new THREE.PlaneGeometry(14.4, 2.1), signM, 0, 11.4, 8.66);
    add(gBox, tsBody, 0, 11.4, 8.58, 14.8, 2.4, 0.16);

    // turnstile
    for (let i = 0; i < 6; i++) { const x = -4.5 + i * 1.8; add(gBox, tsBody, x, 1.1, 2.7, 0.5, 1.0, 1.1); add(gBox, tsLed, x, 1.63, 2.35, 0.3, 0.07, 0.3); }

    // antrian (pagar tali)
    g.updateMatrixWorld(true);
    [-9.1, -3.1, 3.1, 9.1].forEach((lx) => {
      inst(railMesh, ri++, g.matrixWorld, lx, 0.95, 17.75, 1, 1, 16.5);
      for (let j = 0; j < 7; j++) inst(postMesh, pi++, g.matrixWorld, lx, 0.03, 9.5 + j * 2.75, 1, 1.0, 1);
    });

    // cahaya jatuh di plaza + glow
    const sp = new THREE.Mesh(spillGeo, spillMat); sp.rotation.x = -PI / 2; sp.position.set(0, 0.09, 15); g.add(sp);
    const wp = new THREE.Vector3(0, 5, 4).applyMatrix4(g.matrixWorld); glowPts.push(wp.x, wp.y, wp.z);
  }
  railMesh.instanceMatrix.needsUpdate = postMesh.instanceMatrix.needsUpdate = true; railMesh.frustumCulled = postMesh.frustumCulled = false;
  scene.add(railMesh, postMesh);
  const gGeo = new THREE.BufferGeometry(); gGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
  const gateGlow = new THREE.Points(gGeo, new THREE.PointsMaterial({ size: 26, map: glowTex, color: 0xffb867, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false }));
  scene.add(gateGlow);

  /* ----- kios plaza (kopi, sate, merchandise...) ----- */
  const stallTxt = ['KOPI', 'SATE', 'MERCH', 'BAKSO', 'ES TEH', 'JERSEY', 'JAMU', 'MARTABAK', 'SYAL', 'TIKET', 'GORENGAN', 'CENDERA'];
  const awnTex = makeCanvas(128, 32, (c, w, h) => { for (let x = 0; x < w; x += 16) { c.fillStyle = (x / 16) % 2 ? '#f4f1ea' : '#c8102e'; c.fillRect(x, 0, 16, h); } });
  wrapTex(awnTex, 1, 1);
  const awnMat = new THREE.MeshStandardMaterial({ map: awnTex, emissiveMap: awnTex, emissive: 0x442222, roughness: 0.8, side: DS });
  const counterCols = [0x1c3f78, 0x2f5d3a, 0x6d3a1f, 0x24262e];
  const wood = pbr({ color: 0x6d4a2c, roughness: 0.8 }, 0.2), backM = pbr({ color: 0x2a2e38, roughness: 0.7 }, 0.2);
  const stallPeople = [], stallGlow = [];
  for (let k = 0; k < 12; k++) {
    const p = ellAt(1.29, k * 30), rot = Math.atan2(-p[0], -p[2]), c = Math.cos(rot), s = Math.sin(rot);
    const g = new THREE.Group(); g.position.set(p[0], 0, p[2]); g.rotation.y = rot; scene.add(g);
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m; };
    add(gBox, pbr({ color: counterCols[k % 4], roughness: 0.6 }, 0.3), 0, 0.5, 0, 3.4, 1.0, 1.4);
    add(gBox, wood, 0, 1.03, 0.05, 3.5, 0.08, 1.5);
    add(gBox, backM, 0, 1.3, -0.7, 3.6, 2.6, 0.15);
    [-1, 1].forEach((sx) => add(gBox, steelMat, sx * 1.75, 1.3, 0.7, 0.1, 2.6, 0.1));
    const aw = add(gBox, awnMat, 0, 2.65, 0.2, 4.0, 0.1, 2.5); aw.rotation.x = 0.18;
    const lt = makeCanvas(256, 64, (cv, w, h) => { cv.fillStyle = '#10244f'; cv.fillRect(0, 0, w, h); cv.fillStyle = '#ffd34d'; cv.font = '800 40px Arial'; cv.textAlign = 'center'; cv.textBaseline = 'middle'; cv.fillText(stallTxt[k], w / 2, h / 2 + 2); });
    add(new THREE.PlaneGeometry(3.2, 0.5), new THREE.MeshStandardMaterial({ map: lt, emissiveMap: lt, emissive: 0xffffff, emissiveIntensity: 0.8 }), 0, 2.15, 1.42);
    stallGlow.push(p[0], 2.3, p[2]);
    const w2 = (lx, lz) => [p[0] + lx * c + lz * s, p[2] - lx * s + lz * c];
    const v = w2(0, -0.15); stallPeople.push({ x: v[0], z: v[1], rot, shirt: '#c8102e', pants: '#20242e', hair: '#15110e', skin: SKINS[k % 5] });
    const nC = 2 + Math.floor(rg() * 3);
    for (let i = 0; i < nC; i++) { const q = w2(-1.2 + i * 1.0 + (rg() - 0.5) * 0.3, 2.0 + rg() * 0.8); stallPeople.push({ x: q[0], z: q[1], rot: rot + PI + (rg() - 0.5) * 0.4, shirt: ['#c8102e', '#f2f2f2', '#1c3f78', '#2a2f3a', '#e8d12a'][Math.floor(rg() * 5)], pants: '#2a3040', hair: '#15110e', skin: SKINS[Math.floor(rg() * 5)], s: 0.95 + rg() * 0.12 }); }
  }
  spawnPeople(stallPeople);
  const sgG = new THREE.BufferGeometry(); sgG.setAttribute('position', new THREE.Float32BufferAttribute(stallGlow, 3));
  const stallGlowPts = new THREE.Points(sgG, new THREE.PointsMaterial({ size: 10, map: glowTex, color: 0xffbb70, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false }));
  scene.add(stallGlowPts);

  /* ----- PATUNG PEMANAH di plaza depan pintu utama ----- */
  (function archerPlaza() {
    const grp = new THREE.Group(); grp.position.set(STATUE_POS.x, 0.03, STATUE_POS.z); grp.rotation.y = MAIN_GATE.rot; scene.add(grp);
    // tekstur batu prosedural: butiran halus + urat vertikal bekas hujan
    const nz = (seed, base, tone) => makeCanvas(256, 256, (g, w, h) => {
      const r = mulberry32(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { const v = Math.round(tone + (r() - 0.5) * 24); g.fillStyle = `rgba(${v},${v},${v + 2},0.1)`; g.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6); }
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(20,24,20,${0.03 + r() * 0.06})`; g.fillRect(r() * w, r() * h * 0.5, 0.8 + r() * 2.4, 40 + r() * 140); }
    });
    const tS = wrapTex(nz(31, '#8e918d', 130), 1, 1), tB = wrapTex(nz(57, '#2a2c2e', 50), 3, 2);
    const stoneM = pbr({ color: 0xffffff, map: tS, roughness: 0.92, metalness: 0 }, 0.3);
    const basalt = pbr({ color: 0xffffff, map: tB, roughness: 0.78, metalness: 0.05 }, 0.45);
    const plinth = pbr({ color: 0xb8b4aa, roughness: 0.85 }, 0.3);
    const gold = pbr({ color: '#c9a24a', roughness: 0.34, metalness: 0.85 }, 1.2);
    const plaqueTex = makeCanvas(256, 128, (g, w, h) => {
      g.fillStyle = '#2b2415'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9c8446'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#d9c27a'; g.textAlign = 'center'; g.font = '600 12px sans-serif';
      ['RENOVASI STADION UTAMA', 'GELORA BUNG KARNO', 'PRESIDEN REPUBLIK INDONESIA', 'JOKO WIDODO'].forEach((t, i) => g.fillText(t, w / 2, 40 + i * 21));
      g.beginPath(); g.arc(w / 2, 20, 6, 0, PI * 2); g.fill();
    });
    const put = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = SHADOWS; m.receiveShadow = true; parent.add(m); return m; };
    // plaza melingkar + alas bertingkat dari batu basalt hitam seperti aslinya
    [[15, 0.14], [13.2, 0.28], [11.4, 0.42], [10, 0.56], [8.6, 0.7]].forEach(([r, h]) => put(grp, new THREE.CylinderGeometry(r, r + 0.2, h, 56).translate(0, h / 2, 0), plinth, 0, 0, 0));
    put(grp, new THREE.BoxGeometry(8.0, 0.55, 6.6).translate(0, 0.275, 0), basalt, 0, 0.44, 0);
    put(grp, new THREE.BoxGeometry(7.0, 0.3, 5.6).translate(0, 0.15, 0), basalt, 0, 0.99, 0);
    put(grp, new THREE.BoxGeometry(6.3, 4.8, 5.0).translate(0, 2.4, 0), basalt, 0, 1.29, 0);
    put(grp, new THREE.BoxGeometry(7.0, 0.35, 5.7).translate(0, 0.175, 0), basalt, 0, 6.09, 0);
    put(grp, new THREE.BoxGeometry(6.2, 0.22, 4.9).translate(0, 0.11, 0), basalt, 0, 6.44, 0);
    put(grp, new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.4, metalness: 0.6 }), 0, 3.5, 2.52);
    const fig = new THREE.Group(); fig.position.y = 6.66; fig.scale.setScalar(1.5); fig.rotation.y = 0.16; grp.add(fig);
    const up = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z), SG = new THREE.SphereGeometry(1, 20, 14);
    const stoneD = stoneM.clone(); stoneD.side = THREE.DoubleSide;
    const ell = (x, y, z, sx, sy, sz, m = stoneM, rx = 0, rz = 0) => { const o = put(fig, SG, m, x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, 0, rz); return o; };
    const rod = (a, b, r, m = stoneM) => { const d = new THREE.Vector3().subVectors(b, a), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), m); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(up, d.normalize()); o.castShadow = SHADOWS; fig.add(o); return o; };
    // "loft": bentuk mulus dari penampang elips di sepanjang jalur [x,y,z,rx,rz] (otot paha, betis, lengan, badan)
    const loft = (pts, m = stoneD, seg = 22) => {
      const n = pts.length, pos = [], idx = [], P = pts.map((q) => V(q[0], q[1], q[2]));
      for (let i = 0; i < n; i++) {
        const T = new THREE.Vector3().subVectors(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]).normalize();
        const N = new THREE.Vector3().crossVectors(Math.abs(T.z) < 0.9 ? V(0, 0, 1) : V(1, 0, 0), T).normalize(), B = new THREE.Vector3().crossVectors(T, N);
        for (let j = 0; j <= seg; j++) { const a = (j / seg) * PI * 2, c = Math.cos(a) * pts[i][3], s = Math.sin(a) * pts[i][4]; pos.push(P[i].x + N.x * c + B.x * s, P[i].y + N.y * c + B.y * s, P[i].z + N.z * c + B.z * s); }
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const o = new THREE.Mesh(g, m); o.castShadow = SHADOWS; o.receiveShadow = true; fig.add(o);
      [0, n - 1].forEach((k) => { const r = (pts[k][3] + pts[k][4]) / 2; ell(P[k].x, P[k].y, P[k].z, r, r, r, m); });
      return o;
    };
    // badan (dada bidang, pinggang ramping), leher
    loft([[0, 3.0, 0.02, 0.72, 0.42], [0, 3.45, 0.02, 0.7, 0.42], [0, 3.95, 0.03, 0.9, 0.5], [0.02, 4.45, 0.05, 1.08, 0.56], [0.04, 4.85, 0.05, 1.02, 0.5], [0.07, 5.1, 0.05, 0.42, 0.36], [0.1, 5.4, 0.06, 0.27, 0.27]], stoneD, 30);
    ell(-0.46, 4.5, 0.36, 0.5, 0.36, 0.22); ell(0.5, 4.5, 0.36, 0.5, 0.36, 0.22);
    for (let i = 0; i < 3; i++) { ell(-0.2, 3.8 - i * 0.27, 0.4, 0.2, 0.12, 0.08); ell(0.22, 3.8 - i * 0.27, 0.4, 0.2, 0.12, 0.08); }
    ell(-1.02, 4.85, 0.05, 0.4, 0.4, 0.38); ell(1.02, 4.85, 0.05, 0.4, 0.4, 0.38);
    // kaki kuda-kuda: paha, lutut, betis berotot, telapak
    loft([[-0.5, 3.15, 0.1, 0.52, 0.5], [-1.1, 2.45, 0.22, 0.56, 0.52], [-1.75, 1.75, 0.35, 0.38, 0.36], [-2.0, 1.1, 0.33, 0.4, 0.36], [-2.25, 0.3, 0.3, 0.2, 0.2]]);
    loft([[0.5, 3.15, 0, 0.5, 0.48], [0.95, 2.4, -0.02, 0.54, 0.5], [1.35, 1.7, -0.05, 0.36, 0.34], [1.6, 1.05, -0.07, 0.38, 0.34], [1.95, 0.3, -0.1, 0.2, 0.2]]);
    ell(-2.42, 0.15, 0.42, 0.52, 0.15, 0.3); ell(2.1, 0.15, 0.03, 0.5, 0.15, 0.28);
    // lengan busur (lurus) & lengan penarik (siku ke belakang)
    loft([[1.0, 4.85, 0.05, 0.36, 0.34], [1.55, 4.93, 0.08, 0.35, 0.33], [2.0, 4.95, 0.1, 0.27, 0.26], [2.4, 4.95, 0.11, 0.26, 0.24], [2.85, 4.95, 0.12, 0.15, 0.15]]);
    loft([[-1.0, 4.85, 0.05, 0.34, 0.32], [-1.45, 4.95, -0.02, 0.3, 0.3], [-1.78, 5.0, -0.05, 0.24, 0.24], [-1.0, 5.2, 0.15, 0.23, 0.22], [-0.3, 5.35, 0.3, 0.14, 0.14]]);
    ell(2.98, 4.95, 0.12, 0.2, 0.2, 0.2); ell(-0.25, 5.35, 0.3, 0.18, 0.18, 0.18);
    // kepala, ikat kepala emas, sanggul & sayap emas di belakang
    ell(0.1, 5.72, 0.08, 0.31, 0.4, 0.33); ell(0.1, 5.5, 0.12, 0.22, 0.22, 0.24); put(fig, new THREE.BoxGeometry(0.09, 0.28, 0.12), stoneM, 0.1, 5.68, 0.4).rotation.x = -0.25;
    ell(0.1, 5.95, -0.06, 0.37, 0.28, 0.38); ell(0.1, 6.2, -0.28, 0.2, 0.2, 0.2);
    const hb = put(fig, new THREE.TorusGeometry(0.34, 0.045, 8, 28), gold, 0.1, 5.98, 0.04); hb.rotation.x = PI / 2 - 0.1;
    const fsh = new THREE.Shape(); fsh.moveTo(0, 0); fsh.quadraticCurveTo(0.2, 0.7, 0, 1.5); fsh.quadraticCurveTo(-0.2, 0.7, 0, 0);
    const fgeo = new THREE.ExtrudeGeometry(fsh, { depth: 0.03, bevelEnabled: false });
    for (let i = 0; i < 6; i++) { const w = put(fig, fgeo, gold, -0.1, 5.95, -0.42); w.rotation.set(-0.35, 0.15, 0.15 + i * 0.22); w.scale.setScalar(1.05 + i * 0.1); }
    // busur, tali & anak panah
    const R = 3.6, arc = 1.4, bow = put(fig, new THREE.TorusGeometry(R, 0.09, 8, 48, arc), stoneM, 2.98 - R, 4.95, 0.12); bow.rotation.z = -arc / 2;
    const tx = 2.98 - R + R * Math.cos(arc / 2), ty = R * Math.sin(arc / 2);
    rod(V(tx, 4.95 + ty, 0.12), V(-0.25, 5.35, 0.3), 0.018); rod(V(tx, 4.95 - ty, 0.12), V(-0.25, 5.35, 0.3), 0.018);
    rod(V(-0.25, 5.35, 0.3), V(3.2, 4.97, 0.14), 0.035); put(fig, new THREE.ConeGeometry(0.1, 0.35, 8), gold, 3.38, 4.96, 0.14).rotation.z = -PI / 2;
    // ikat pinggang, kain (jarik) dengan lipatan, selendang dada & kain berkibar
    put(fig, new THREE.CylinderGeometry(0.86, 0.9, 0.3, 28), gold, 0, 3.25, 0.02).scale.z = 0.65;
    { const kg = new THREE.CylinderGeometry(0.82, 1.2, 1.7, 44, 6, true), kp = kg.attributes.position;
      for (let i = 0; i < kp.count; i++) { const x = kp.getX(i), y = kp.getY(i), z = kp.getZ(i), k = (0.85 - y) / 1.7, f = 1 + 0.07 * Math.sin(Math.atan2(z, x) * 7) * k; kp.setXYZ(i, x * f, y, z * f); }
      kg.computeVertexNormals(); put(fig, kg, stoneD, 0, 2.4, 0.04).scale.z = 0.72; }
    loft([[0.78, 4.95, 0.42, 0.13, 0.05], [0.32, 4.3, 0.6, 0.14, 0.05], [-0.1, 3.7, 0.62, 0.14, 0.05], [-0.42, 3.25, 0.52, 0.14, 0.05]], stoneD, 8);
    { const cg = new THREE.PlaneGeometry(1, 1, 10, 18), cp = cg.attributes.position;
      for (let i = 0; i < cp.count; i++) { const u = cp.getX(i), t = cp.getY(i) + 0.5, wv = Math.sin(t * 6 + u * 3) * 0.12 * t;
        cp.setXYZ(i, -1.0 - t * 1.9 + wv, 4.95 - t * 3.4 + Math.sin(t * 5 + u * 2) * 0.08, -0.45 - t * 0.55 + u * (0.6 + t * 1.0)); }
      cg.computeVertexNormals(); const cl = new THREE.Mesh(cg, stoneD); cl.castShadow = SHADOWS; fig.add(cl); }
    // cahaya sorot hangat dari lantai plaza (tanpa kilau kartun)
    const sl = [-1, 1].map((sx) => { const l = new THREE.SpotLight(0xffd9a8, 3.4, 90, 0.5, 0.7, 1.1); l.position.set(sx * 12, 0.6, 15); l.target.position.set(0, 12, 0); grp.add(l, l.target); return l; });
    const sp = new THREE.Mesh(spillGeo, spillMat); sp.rotation.x = -PI / 2; sp.position.y = 0.06; sp.scale.setScalar(1.1); grp.add(sp);
    onTheme((t) => { sl.forEach((l) => { l.intensity = lerp(3.4, 0, t); }); });
    const bl = new THREE.MeshBasicMaterial({ color: 0xffcf8a, fog: false });
    for (let i = 0; i < 16; i++) { const an = (i / 16) * PI * 2, o = put(grp, new THREE.CylinderGeometry(0.16, 0.2, 0.7, 10), bl, Math.sin(an) * 14.2, 0.45, Math.cos(an) * 14.2); o.castShadow = false; }
  })();

  /* ----- PAGAR BESI KELILING STADION, PAGAR BARIKADE JALUR GERBANG & TENDA PUTIH PANITIA ----- */
  (function fencesAndTents() {
    const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const fenceGeo = mergeKeep((() => { const L = [bx(3.1, 0.07, 0.07, 0, 2.12, 0), bx(3.1, 0.07, 0.07, 0, 1.15, 0), bx(3.1, 0.09, 0.07, 0, 0.22, 0), bx(0.11, 2.35, 0.11, -1.5, 1.17, 0), bx(0.11, 2.35, 0.11, 1.5, 1.17, 0), bx(0.16, 0.16, 0.16, -1.5, 2.4, 0), bx(0.16, 0.16, 0.16, 1.5, 2.4, 0)]; for (let i = 0; i < 15; i++) L.push(bx(0.03, 2.0, 0.03, -1.4 + i * 0.2, 1.12, 0)); return L; })());
    const barGeo = mergeKeep((() => { const L = [bx(2.4, 0.05, 0.05, 0, 1.05, 0), bx(2.4, 0.05, 0.05, 0, 0.25, 0), bx(0.05, 1.1, 0.05, -1.15, 0.55, 0), bx(0.05, 1.1, 0.05, 1.15, 0.55, 0), bx(0.06, 0.06, 0.7, -1.15, 0.03, 0), bx(0.06, 0.06, 0.7, 1.15, 0.03, 0)]; for (let i = 0; i < 9; i++) L.push(bx(0.025, 0.8, 0.025, -0.95 + i * 0.2375, 0.65, 0)); return L; })());
    const fenceMat = pbr({ color: 0x14171c, roughness: 0.45, metalness: 0.75 }, 0.8), barMat = pbr({ color: 0xb3b9c2, roughness: 0.38, metalness: 0.85 }, 0.9);
    const fenceL = [], barL = [], o3 = new THREE.Object3D();
    // pagar besi hitam mengelilingi stadion; terbuka di tiap gerbang
    { const a = EA * 1.09, b = EB * 1.09, ds = 1.273;
      for (let dg = 0; dg < 360; dg += ds) {
        const gd = (((dg + ds / 2 - 15) % 30) + 30) % 30; if (Math.min(gd, 30 - gd) < 6.3) continue;
        const p0 = ep(a, b, 0, dg), p1 = ep(a, b, 0, dg + ds), dx = p1[0] - p0[0], dz = p1[2] - p0[2];
        o3.position.set((p0[0] + p1[0]) / 2, 0.03, (p0[2] + p1[2]) / 2); o3.rotation.set(0, Math.atan2(-dz, dx), 0); o3.scale.set(Math.hypot(dx, dz) / 3.1, 1, 1); o3.updateMatrix(); fenceL.push(o3.matrix.clone());
      } }
    // barikade perak sepanjang jalur masuk tiap gerbang
    gates.forEach((G) => [-1, 1].forEach((sd) => { const lx = sd * 9.4; for (let zz = 6; zz < 24; zz += 2.4) { o3.position.set(G.x + lx * G.c + (zz + 1.2) * G.sn, 0.03, G.z - lx * G.sn + (zz + 1.2) * G.c); o3.rotation.set(0, Math.atan2(-G.c, G.sn), 0); o3.scale.set(1, 1, 1); o3.updateMatrix(); barL.push(o3.matrix.clone()); } }));
    const mkI = (geo, mat, list, cast) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((mx, i) => m.setMatrixAt(i, mx)); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
    mkI(fenceGeo, fenceMat, fenceL, SHADOWS); mkI(barGeo, barMat, barL, false);
    // tenda putih (kanopi pop-up) berderet di plaza antar-gerbang
    const tentL = [], tentC = [];
    { const a = EA * 1.17, b = EB * 1.17, reds = ['#c8102e', '#f4f4f2', '#f4f4f2', '#f4f4f2', '#1c3f78'];
      for (let k = 0; k < 12; k++) [-3.6, 3.6].forEach((off, j) => {
        const dg = k * 30 + off, p = ep(a, b, 0, dg), q2 = ep(a, b, 0, dg + 0.8);
        if (Math.hypot(p[0] - STATUE_POS.x, p[2] - STATUE_POS.z) < 24) return;
        o3.position.set(p[0], 0.03, p[2]); o3.rotation.set(0, Math.atan2(-(q2[2] - p[2]), q2[0] - p[0]), 0); o3.scale.set(1, 1, 1); o3.updateMatrix();
        tentL.push(o3.matrix.clone()); tentC.push(reds[(k * 2 + j) % reds.length]);
      }); }
    const roofGeo = new THREE.ConeGeometry(2.3, 1.15, 4).rotateY(PI / 4).translate(0, 2.925, 0);
    const valGeo = new THREE.CylinderGeometry(2.3, 2.3, 0.45, 4, 1, true).rotateY(PI / 4).translate(0, 2.125, 0);
    const poleGeo = mergeKeep([[-1.45, -1.45], [1.45, -1.45], [-1.45, 1.45], [1.45, 1.45]].map(([x, z]) => new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6).translate(x, 1.2, z)));
    const tabGeo = bx(2.3, 0.9, 0.7, 0, 0.45, -1.0);
    const roofM = pbr({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide }, 0.12), poleM = pbr({ color: 0xd8dade, roughness: 0.4, metalness: 0.7 }, 0.6), tabM = pbr({ color: 0xffffff, roughness: 0.9 }, 0.1);
    const roof = mkI(roofGeo, roofM, tentL, SHADOWS), val = mkI(valGeo, roofM, tentL, false), tab = mkI(tabGeo, tabM, tentL, false); mkI(poleGeo, poleM, tentL, false);
    tentC.forEach((c, i) => { const col = C(c); roof.setColorAt(i, col); val.setColorAt(i, col); tab.setColorAt(i, C(i % 2 ? '#f4f4f2' : '#c8102e')); });
    [roof, val, tab].forEach((m) => { if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  })();

  /* ----- PEJALAN KAKI ANIMATIF (ayun kaki & tangan, bendera, rombongan) ----- */
  const NW = HQ ? 360 : 210, W = [];
  const shirtPal = ['#c8102e', '#c8102e', '#c8102e', '#c8102e', '#f2f2f2', '#f2f2f2', '#1c3f78', '#0f1115', '#e8d12a', '#2f8f5e', '#7a1b22', '#4a6fa5'];
  const pantPal = ['#20242e', '#2a3040', '#3a4152', '#1d2230', '#4a3c30', '#d9d3c6'];
  const mkBase = () => ({ s: 0.92 + rg() * 0.16, ph: rg() * 6.28, shirt: shirtPal[Math.floor(rg() * shirtPal.length)], pants: pantPal[Math.floor(rg() * pantPal.length)], skin: SKINS[Math.floor(rg() * 5)], hair: ['#15110e', '#231a14', '#0c0c0e', '#3a2a1c'][Math.floor(rg() * 4)], flag: -1, bare: rg() < 0.4 });
  const nLane = Math.floor(NW * 0.55);
  while (W.length < nLane) {
    const laneC = [-6.1, 0, 6.1][Math.floor(rg() * 3)], gi0 = Math.floor(rg() * NG), mainG = gi0 === MAIN_GATE_K;
    W.push(Object.assign(mkBase(), { kind: 0, gi: gi0, lx: laneC + (rg() - 0.5) * 4, zmax: (mainG ? 20 : 24) + rg() * (mainG ? 4 : 16), out: rg() < 0.4, u: rg(), speed: 0.95 + rg() * 0.7 }));
  }
  while (W.length < NW) {
    const n = 1 + Math.floor(rg() * 3), dir = rg() < 0.5 ? 1 : -1, sp = 1.0 + rg() * 0.7, q = 1.22 + rg() * 0.12, d0 = rg() * 360;
    for (let i = 0; i < n && W.length < NW; i++) W.push(Object.assign(mkBase(), { kind: 1, dir, speed: sp * (0.97 + rg() * 0.06), q: q + (rg() - 0.5) * 0.02 + i * 0.008, deg: d0 + i * 0.45 }));
  }
  let nFlag = 0; W.forEach((w) => { if (rg() < 0.24) w.flag = nFlag++; });

  const cyl = (a, b, h, sg = 8) => new THREE.CylinderGeometry(a, b, h, sg);
  const mk = (geo, n) => { const m = new THREE.InstancedMesh(geo, peopleMat, n); m.frustumCulled = false; m.castShadow = false; scene.add(m); return m; };
  const mLegs = mk(cyl(0.085, 0.065, 0.86).translate(0, -0.43, 0), NW * 2), mArms = mk(cyl(0.05, 0.042, 0.6).translate(0, -0.3, 0), NW * 2);
  const mTorso = mk(cyl(0.18, 0.21, 0.62, 10).translate(0, 1.17, 0), NW), mHead = mk(new THREE.SphereGeometry(0.115, 12, 10).translate(0, 1.6, 0), NW);
  const mHair = mk(new THREE.SphereGeometry(0.122, 12, 8, 0, PI * 2, 0, PI * 0.55).translate(0, 1.62, 0), NW);
  const fTex = makeCanvas(64, 44, (c, w, h) => { c.fillStyle = '#d8142a'; c.fillRect(0, 0, w, h / 2); c.fillStyle = '#f4f4f4'; c.fillRect(0, h / 2, w, h / 2); });
  const mPole = new THREE.InstancedMesh(cyl(0.012, 0.012, 1.0, 5).translate(0, 0.5, 0), pbr({ color: 0xd9d2b0, roughness: 0.5 }), Math.max(nFlag, 1));
  const mFlag = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.36).translate(0.275, 0, 0), new THREE.MeshStandardMaterial({ map: fTex, side: DS, roughness: 0.85 }), Math.max(nFlag, 1));
  mPole.frustumCulled = mFlag.frustumCulled = false; mPole.count = mFlag.count = nFlag; scene.add(mPole, mFlag);
  W.forEach((w, i) => {
    mLegs.setColorAt(i * 2, C(w.pants)); mLegs.setColorAt(i * 2 + 1, C(w.pants));
    const ac = w.bare ? C(w.skin) : C(w.shirt); mArms.setColorAt(i * 2, ac); mArms.setColorAt(i * 2 + 1, ac);
    mTorso.setColorAt(i, C(w.shirt)); mHead.setColorAt(i, C(w.skin)); mHair.setColorAt(i, C(w.hair));
  });
  [mLegs, mArms, mTorso, mHead, mHair].forEach((m) => { m.instanceColor.needsUpdate = true; });

  const qv = new THREE.Quaternion(), upv = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  const body = new THREE.Matrix4(), loc = new THREE.Matrix4(), tm = new THREE.Matrix4();
  const put = (mesh, idx, ox, oy, oz, rx, ry = 0) => { loc.makeRotationX(rx); if (ry) loc.premultiply(_l.makeRotationY(ry)); loc.setPosition(ox, oy, oz); tm.multiplyMatrices(body, loc); mesh.setMatrixAt(idx, tm); };
  let lastT = 0;
  const prevUpdate = liveUpdate;
  liveUpdate = (t) => {
    prevUpdate(t);
    const dt = clamp(t - lastT, 0, 0.1); lastT = t;
    if (state === 'pov' || state === 'block') return;
    W.forEach((w, i) => {
      let x, z, face, vis = 1;
      if (w.kind === 0) {
        const dist = w.zmax - 3; w.u = (w.u + (dt * w.speed) / dist) % 1;
        const zz = w.out ? 3 + w.u * dist : w.zmax - w.u * dist, G = gates[w.gi];
        const sprd = zz < 9.5 ? lerp(0.7, 1, clamp((zz - 3) / 6.5, 0, 1)) : 1 + 0.6 * clamp((zz - 26) / 12, 0, 1);
        const lx = w.lx * sprd + Math.sin(t * 0.7 + w.ph) * 0.2;
        x = G.x + lx * G.c + zz * G.sn; z = G.z - lx * G.sn + zz * G.c; face = G.rot + (w.out ? 0 : PI);
        vis = clamp((zz - 3) / 2.5, 0, 1) * clamp((w.zmax - zz) / 4, 0, 1);
      } else {
        const a = EA * w.q, b = EB * w.q, rad = (w.deg * PI) / 180;
        w.deg += ((w.dir * w.speed * dt) / Math.hypot(a * Math.sin(rad), b * Math.cos(rad))) * (180 / PI);
        const pp = ep(a, b, 0, w.deg); x = pp[0]; z = pp[2]; if (Math.hypot(x - STATUE_POS.x, z - STATUE_POS.z) < 11) vis = 0;
        face = Math.atan2(w.dir * -a * Math.sin(rad), w.dir * -b * Math.cos(rad));
      }
      const ph = t * w.speed * 3.4 + w.ph, ang = Math.sin(ph) * 0.6 * Math.min(1, w.speed / 1.3);
      const sc = w.s * vis + 1e-4;
      pv.set(x, Math.abs(Math.sin(ph)) * 0.04 * w.s * vis + 0.03, z); qv.setFromAxisAngle(upv, face); sv.setScalar(sc); body.compose(pv, qv, sv);
      put(mLegs, i * 2, -0.1, 0.86, 0, ang); put(mLegs, i * 2 + 1, 0.1, 0.86, 0, -ang);
      put(mArms, i * 2, -0.25, 1.46, 0, -ang * 0.9);
      put(mArms, i * 2 + 1, 0.25, 1.46, 0, w.flag >= 0 ? -2.5 + Math.sin(ph * 0.5) * 0.15 : ang * 0.9);
      put(mTorso, i, 0, 0, 0, 0); put(mHead, i, 0, 0, 0, 0); put(mHair, i, 0, 0, 0, 0);
      if (w.flag >= 0) { put(mPole, w.flag, 0.26, 1.8, 0.3, 0); put(mFlag, w.flag, 0.26, 2.6, 0.3, Math.sin(t * 6 + w.ph) * 0.06, Math.sin(t * 5 + w.ph) * 0.35); }
    });
    [mLegs, mArms, mTorso, mHead, mHair, mPole, mFlag].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  };

  onTheme((t) => {
    innerMat.emissiveIntensity = lerp(0.95, 0.4, t);
    spillMat.opacity = lerp(0.6, 0.0, t);
    gateGlow.material.opacity = lerp(0.8, 0.12, t);
    stallGlowPts.material.opacity = lerp(0.8, 0.1, t);
    awnMat.emissiveIntensity = lerp(1, 0.2, t);
    peopleMat.emissive.setRGB(lerp(0.05, 0, t), lerp(0.06, 0, t), lerp(0.09, 0, t));
  });
})();

/* =====================================================================
   KURSI, KARAKTER PENONTON REALISTIS & BLOK
   ===================================================================== */
const seatGroups = {};
const seatObjects = new Map();
const crowdAnim = [];
const blockMeshes = [];
const blockPickables = [];
const blockLabelSprites = [];

const seatMatFreeZ = {};
const SEAT_RED = C('#cc1f2a');
Object.entries(ZONES).forEach(([k, z]) => { seatMatFreeZ[k] = pbr({ color: '#cc1f2a', roughness: 0.46, metalness: 0.03, side: THREE.DoubleSide }, 0.45); });
const seatMatWhite = pbr({ color: '#cfd2d8', roughness: 0.55, metalness: 0.03, side: THREE.DoubleSide }, 0.45);
const SEAT_WHITE = C('#cfd2d8');
// pola putih-merah diagonal seperti tribun asli GBK
function seatIsWhite(b, r, s) { return ((s + r * 2 + b.num * 3) % 16) < 6; }
const seatMatSold = pbr({ color: 0x2b313d, roughness: 0.78, side: THREE.DoubleSide });
const seatMatPicked = pbr({ color: 0xffc93c, emissive: 0x7a5200, roughness: 0.32, side: THREE.DoubleSide });
function roundedShape(w, h, r) {
  const sh = new THREE.Shape(), x = -w / 2, y = -h / 2;
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r);
  sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h); sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
  sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return sh;
}
function bendGeo(g, fn) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = fn(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, v[0], v[1], v[2]); } g.computeVertexNormals(); return g; }
const EX = { bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 2, curveSegments: 4 };
// dudukan bucket cekung dengan tepi depan melengkung (kursi plastik GBK)
const seatBaseGeo = (function () {
  const g = new THREE.ExtrudeGeometry(roundedShape(0.7, 0.62, 0.13), Object.assign({ depth: 0.04 }, EX));
  g.translate(0, 0, -0.02).rotateX(-PI / 2).translate(0, 0, 0.33);
  return bendGeo(g, (x, y, z) => [x, y + x * x * 0.55 + Math.max(0, z - 0.5) * 0.3, z]);
})();
// sandaran melengkung ke depan, sedikit meruncing di atas
const seatBackGeo = (function () {
  const g = new THREE.ExtrudeGeometry(roundedShape(0.7, 0.68, 0.16), Object.assign({ depth: 0.045 }, EX));
  g.translate(0, 0, -0.022);
  return bendGeo(g, (x, y, z) => [x * (1 - 0.1 * ((y + 0.34) / 0.68)), y, z + x * x * 0.85]);
})();
const EXL = { bevelEnabled: false, curveSegments: 2 };
const seatBaseLow = (function () {
  const g = new THREE.ExtrudeGeometry(roundedShape(0.7, 0.62, 0.13), Object.assign({ depth: 0.04 }, EXL));
  g.translate(0, 0, -0.02).rotateX(-PI / 2).translate(0, 0, 0.33);
  return bendGeo(g, (x, y, z) => [x, y + x * x * 0.55 + Math.max(0, z - 0.5) * 0.3, z]);
})();
const seatBackLow = (function () {
  const g = new THREE.ExtrudeGeometry(roundedShape(0.7, 0.68, 0.16), Object.assign({ depth: 0.045 }, EXL));
  g.translate(0, 0, -0.022);
  return bendGeo(g, (x, y, z) => [x * (1 - 0.1 * ((y + 0.34) / 0.68)), y, z + x * x * 0.85]);
})();
const seatArmGeo = new THREE.BoxGeometry(0.06, 0.06, 0.56);
const torsoGeo = new THREE.CylinderGeometry(0.17, 0.21, 0.54, 10);
const headGeo = new THREE.SphereGeometry(0.125, 12, 10);
const hairGeo = new THREE.SphereGeometry(0.133, 12, 8, 0, PI * 2, 0, PI * 0.55);
const armGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.46, 6).translate(0, 0.23, 0);
const legGeo = new THREE.CylinderGeometry(0.075, 0.07, 0.5, 6).rotateX(PI / 2).translate(0, 0, 0.27);
const shirtMats = [0xa4181f, 0xe2e2e2, 0x1c3f78, 0x2a2f3a, 0x7e1b22, 0x3a4c5e, 0xc8a02c, 0x1f6b4d, 0xf2f2f2, 0x8f1c24].map((c) => pbr({ color: c, roughness: 0.92 }, 0.1));
const skinMats = [0xc08a64, 0xa87550, 0x8b5a3c, 0xd2a07a, 0x6e4430].map((c) => pbr({ color: c, roughness: 0.7 }, 0.15));
const hairMats = [0x15110e, 0x231a14, 0x0c0c0e, 0x3a2a1c].map((c) => pbr({ color: c, roughness: 0.85 }, 0.1));
const pantsMat = pbr({ color: 0x20242e, roughness: 0.9 }, 0.1);

function makeLabel(text, color = '#ffffff') {
  const tex = makeCanvas(192, 72, (g, w, h) => {
    g.fillStyle = 'rgba(8,13,24,0.88)'; g.fillRect(4, 4, w - 8, h - 8);
    g.strokeStyle = 'rgba(255,96,110,0.75)'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = color; g.font = '800 30px "Sora", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2);
  }, true, true);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(7.5, 2.8, 1); return s;
}

/* ---- kursi lipat instanced untuk seluruh stadion ---- */
const FOLD = -1.45;
const seatInstMat = pbr({ color: 0xffffff, roughness: 0.52, metalness: 0.04, side: THREE.DoubleSide }, 0.4);
const TOTAL_SEATS = blocks.reduce((n, b) => n + totalSeats(b), 0);
const foldedBase = new THREE.InstancedMesh(seatBaseLow, seatInstMat, TOTAL_SEATS);
const foldedBack = new THREE.InstancedMesh(seatBackLow, seatInstMat, TOTAL_SEATS);
const seatRange = {};
const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
(function buildFolded() {
  const o = new THREE.Object3D(), bs = new THREE.Object3D(), bk = new THREE.Object3D(); o.add(bs, bk);
  bs.position.set(0, 0.45, -0.3); bs.rotation.x = FOLD; bk.position.set(0, 0.78, -0.28); bk.rotation.x = -0.12;
  let si = 0;
  blocks.forEach((b) => {
    const T = TIERS[b.tier], col = new THREE.Color();
    seatRange[b.num] = { start: si, n: T.rows * T.seats };
    for (let r = 1; r <= T.rows; r++) for (let s = 1; s <= T.seats; s++) {
      const pos = seatWorld(b, r, s); o.position.set(pos.x, pos.y, pos.z); o.rotation.y = pos.rot;
      const key = seatKey(b, r, s), blocked = BLOCKED.has(key);
      bs.rotation.x = !blocked && isSold(b, r, s) ? 0 : FOLD; o.updateMatrixWorld(true);   // kursi terisi: dudukan turun
      if (blocked) { foldedBase.setMatrixAt(si, _zeroM); foldedBack.setMatrixAt(si, _zeroM); } else { foldedBase.setMatrixAt(si, bs.matrixWorld); foldedBack.setMatrixAt(si, bk.matrixWorld); }
      col.copy(seatIsWhite(b, r, s) ? SEAT_WHITE : SEAT_RED).multiplyScalar(0.9 + 0.18 * Math.abs(Math.sin(si * 12.9898))); foldedBase.setColorAt(si, col); foldedBack.setColorAt(si, col); si++;
    }
  });
  [foldedBase, foldedBack].forEach((m) => { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.frustumCulled = false; m.receiveShadow = true; scene.add(m); });
})();
const _bakBase = foldedBase.instanceMatrix.array.slice(), _bakBack = foldedBack.instanceMatrix.array.slice();
function setBlockInstancesVisible(b, vis) {
  const r = seatRange[b.num], s0 = r.start * 16, e0 = (r.start + r.n) * 16;
  [[foldedBase, _bakBase], [foldedBack, _bakBack]].forEach(([m, bak]) => {
    if (vis) m.instanceMatrix.array.set(bak.subarray(s0, e0), s0); else m.instanceMatrix.array.fill(0, s0, e0);
    m.instanceMatrix.needsUpdate = true;
  });
}

/* =====================================================================
   PENONTON BERKERANGKA (RIG) — gerak dihitung di GPU (vertex shader)
   Tiap bagian tubuh punya "tulang": badan, lengan atas/bawah, paha, betis.
   Pose: duduk di bangku (kaki menapak lantai) -> berdiri -> tepuk tangan /
   memotret dengan HP (layar menyala + flash) / angkat tangan, plus "ombak".
   ===================================================================== */
const RIG_BONE = { TORSO: 0, ARM_L_UP: 1, ARM_L_LO: 2, ARM_R_UP: 3, ARM_R_LO: 4, LEG_L_UP: 5, LEG_L_LO: 6, LEG_R_UP: 7, LEG_R_LO: 8, SCREEN: 10, FLASH: 11, PHONE: 12 };
function mergeRig(list) {
  const pos = [], nor = [], bn = [], idx = []; let off = 0;
  list.forEach(([g, bone]) => {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); bn.push(bone); }
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx.push(a[i] + off); } else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  });
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  m.setAttribute('aBone', new THREE.Float32BufferAttribute(bn, 1));
  m.setIndex(idx); return m;
}
/* Pose istirahat = berdiri tegak, tangan di sisi badan. Semua pose lain dibentuk oleh rotasi tulang di shader. */
function personRigGeos(hs, lod) {
  const ck = 'rig|' + hs + '|' + lod; if (_pgCache[ck]) return _pgCache[ck];
  const hi = lod > 0, SG = hi ? (HQ ? 10 : 8) : 4, OPEN = !hi, BW = hi ? (HQ ? 14 : 10) : 5, BH = hi ? (HQ ? 10 : 8) : 3;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const limb = (a, b, r1, r2, seg = SG) => {
    const d = new THREE.Vector3().subVectors(b, a), L = Math.max(d.length(), 1e-3);
    const g = new THREE.CylinderGeometry(r2, r1, L, seg, 1, OPEN);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())));
    return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  };
  const ball = (x, y, z, r, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, BW, BH).scale(sx, sy, sz).translate(x, y, z);
  const box = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const O = { pants: [], shirt: [], skin: [], hair: [] };
  const add = (ch, g, bone) => O[ch].push([g, bone]);
  const B = RIG_BONE, HIP = 0.93, LT = 0.5, HCy = HIP + LT + 0.2;

  // kaki: paha (celana), betis (celana), sepatu
  [-1, 1].forEach((sx) => {
    const th = sx < 0 ? B.LEG_L_UP : B.LEG_R_UP, sh = sx < 0 ? B.LEG_L_LO : B.LEG_R_LO;
    const h0 = V(sx * 0.1, HIP, 0), k0 = V(sx * 0.1, 0.5, 0), a0 = V(sx * 0.1, 0.07, 0);
    add('pants', limb(h0, k0, 0.09, 0.072), th);
    add('pants', limb(k0, a0, 0.07, 0.052), sh);
    if (hi) { add('pants', ball(k0.x, k0.y, k0.z, 0.072), sh); add('pants', ball(sx * 0.1, 0.085, 0.0, 0.058, 1, 0.55, 1.1), sh); add('hair', ball(sx * 0.1, 0.043, 0.05, 0.07, 0.8, 0.62, 1.75), sh); }
    else add('hair', box(sx * 0.1, 0.035, 0.05, 0.11, 0.07, 0.25), sh);
  });
  add('pants', ball(0, HIP, 0, 0.155, 1.15, 0.66, 0.95), B.TORSO);

  // badan
  const tg = new THREE.CylinderGeometry(0.15, 0.14, LT, hi ? 14 : 7, 1, OPEN).scale(1.32, 1, 0.8).translate(0, HIP + LT / 2, 0);
  add('shirt', tg, B.TORSO);
  if (hi) { add('shirt', ball(0, HIP + 0.4, 0.0, 0.16, 1.32, 0.62, 0.8), B.TORSO); add('shirt', limb(V(0, HIP + LT - 0.02, 0), V(0, HIP + LT + 0.04, 0), 0.088, 0.072), B.TORSO); }

  // lengan: bahu & lengan baju pendek (kaos), siku, lengan bawah, tangan
  [-1, 1].forEach((sx) => {
    const up = sx < 0 ? B.ARM_L_UP : B.ARM_R_UP, lo = sx < 0 ? B.ARM_L_LO : B.ARM_R_LO;
    const S = V(sx * 0.235, HIP + LT - 0.05, 0), M = V(sx * 0.235, S.y - 0.14, 0), E = V(sx * 0.235, 1.12, 0), W = V(sx * 0.235, 0.86, 0);
    if (hi) add('shirt', ball(S.x, S.y, S.z, 0.082), B.TORSO);
    add('shirt', limb(S, M, 0.066, 0.06), up);
    add('skin', limb(M, E, 0.05, 0.045), up);
    if (hi) add('skin', ball(E.x, E.y, E.z, 0.046), lo);
    add('skin', limb(E, W, 0.045, 0.036), lo);
    if (hi) { add('skin', ball(W.x, W.y - 0.045, 0.004, 0.04, 0.78, 1.4, 1.05), lo); add('skin', ball(W.x - sx * 0.03, W.y - 0.03, 0.03, 0.015, 0.8, 1.6, 0.8), lo); }
    else add('skin', ball(W.x, W.y - 0.03, 0, 0.042, 0.85, 1.15, 1), lo);
  });

  // kepala
  const HC = V(0, HCy, 0);
  add('skin', ball(HC.x, HC.y, HC.z, 0.105, 0.93, 1.12, 1.0), B.TORSO);
  if (hi) {
    add('skin', limb(V(0, HIP + LT, 0), V(0, HCy - 0.07, 0), 0.05, 0.043, 8), B.TORSO);
    add('skin', ball(0, HC.y - 0.05, 0.016, 0.082, 0.95, 0.9, 0.96), B.TORSO);                      // rahang
    add('skin', ball(0, HC.y - 0.015, 0.1, 0.019, 0.85, 1.1, 1.0), B.TORSO);                        // hidung
    add('skin', ball(-0.098, HC.y, -0.01, 0.022, 0.5, 1, 1), B.TORSO); add('skin', ball(0.098, HC.y, -0.01, 0.022, 0.5, 1, 1), B.TORSO);
    add('hair', ball(-0.036, HC.y + 0.012, 0.094, 0.0105, 1, 1, 0.6), B.TORSO); add('hair', ball(0.036, HC.y + 0.012, 0.094, 0.0105, 1, 1, 0.6), B.TORSO);   // mata
    add('hair', box(-0.036, HC.y + 0.032, 0.096, 0.03, 0.006, 0.01), B.TORSO); add('hair', box(0.036, HC.y + 0.032, 0.096, 0.03, 0.006, 0.01), B.TORSO);      // alis
  } else add('skin', limb(V(0, HIP + LT, 0), V(0, HCy - 0.07, 0), 0.05, 0.043, 5), B.TORSO);
  if (hs === 2) {
    add('shirt', new THREE.SphereGeometry(0.124, BW + 4, BH, PI / 2 + 0.75, PI * 2 - 1.5, 0, PI).scale(0.95, 1.17, 1.09).translate(HC.x, HC.y + 0.002, HC.z - 0.02), B.TORSO);
    add('shirt', limb(V(0, HIP + LT + 0.1, -0.03), V(0, HIP + LT - 0.08, 0), 0.115, 0.2), B.TORSO);
  } else {
    add('hair', new THREE.SphereGeometry(0.114, BW + 2, BH, 0, PI * 2, 0, PI * 0.58).scale(0.95, 1.14, 1.05).rotateX(-0.3).translate(HC.x, HC.y + 0.012, HC.z - 0.02), B.TORSO);
    if (hs === 1) add('hair', limb(V(0, HC.y + 0.03, -0.1), V(0, HC.y - 0.21, -0.12), 0.1, 0.075), B.TORSO);
  }

  // HP (hanya muncul saat memotret): bodi, layar menghadap wajah, lensa + lampu flash menghadap lapangan (hanya LOD dekat)
  if (hi) {
    add('hair', box(0.235, 0.8, 0, 0.074, 0.15, 0.01), B.PHONE);
    add('hair', box(0.235, 0.8, 0.0056, 0.064, 0.138, 0.0022), B.SCREEN);
    add('hair', new THREE.SphereGeometry(0.012, 8, 6).translate(0.255, 0.745, -0.0085), B.FLASH);
  }

  const out = {}; Object.keys(O).forEach((k) => { out[k] = mergeRig(O[k]); });
  _pgCache[ck] = out; return out;
}

const RIG_VS = `
uniform float uT;
attribute vec4 aAn;      // x,y,z = acak per orang; w = karakter (0 duduk, 1 heboh, 2 tepuk, 3 foto) + acak
attribute float aBone;
varying float vGlow;
vec3 rigPos; mat3 rigRot;
float rgH(float x) { return fract(sin(x * 12.9898 + 78.233) * 43758.5453); }
mat3 rgX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rgY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rgZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void rigSolve() {
  float bone = aBone;
  vec3 p = position;
  vec3 ip = vec3(0.0);
  #ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  #endif
  // ---- siklus perilaku: duduk -> bangkit -> beraksi -> duduk lagi (acak per orang & per siklus)
  float t = uT + aAn.z * 173.0;
  float L = 14.0 + aAn.y * 16.0;
  float n = floor(t / L), c = fract(t / L);
  float mode = floor(aAn.w);
  float k1 = rgH(aAn.x * 91.7 + n * 7.13), k2 = rgH(aAn.x * 13.3 + n * 3.71 + 1.7), k3 = rgH(aAn.y * 57.1 + n * 1.93 + 4.2);
  float k4 = rgH(aAn.x * 5.5 + n * 11.7 + 9.1), k5 = rgH(aAn.z * 31.0 + n * 5.3 + 2.2);
  float sp = mode < 0.5 ? 0.3 : (mode < 1.5 ? 0.85 : (mode < 2.5 ? 0.7 : 0.6));
  float stand = step(k1, sp);
  float s0 = 0.08 + 0.4 * k2, s1 = min(s0 + 0.22 + 0.35 * k3, 0.96);
  float win = smoothstep(s0, s0 + 0.05, c) * (1.0 - smoothstep(s1 - 0.05, s1, c));
  float st = stand * win;
  float act = win * step(k5, mix(0.55, 0.9, stand));
  float wC = 0.0, wP = 0.0, wH = 0.0;
  if (mode < 0.5)      { wC = k4 < 0.7 ? 1.0 : 0.0; wP = 1.0 - wC; }
  else if (mode < 1.5) { wH = k4 < 0.6 ? 1.0 : 0.0; wC = (k4 >= 0.6 && k4 < 0.9) ? 1.0 : 0.0; wP = k4 >= 0.9 ? 1.0 : 0.0; }
  else if (mode < 2.5) { wC = k4 < 0.75 ? 1.0 : 0.0; wH = (k4 >= 0.75 && k4 < 0.9) ? 1.0 : 0.0; wP = k4 >= 0.9 ? 1.0 : 0.0; }
  else                 { wP = k4 < 0.7 ? 1.0 : 0.0; wC = (k4 >= 0.7 && k4 < 0.9) ? 1.0 : 0.0; wH = k4 >= 0.9 ? 1.0 : 0.0; }
  wC *= act; wP *= act; wH *= act;
  // ---- "ombak" stadion: periodik, semua yang dilewati puncak ombak berdiri & angkat tangan
  float wc = fract(uT / 75.0);
  float wOn = smoothstep(0.0, 0.03, wc) * (1.0 - smoothstep(0.22, 0.25, wc));
  float wv = wOn * smoothstep(0.25, 0.8, pow(max(0.0, sin(atan(ip.z, ip.x) * 3.0 - uT * 1.2)), 3.0));
  st = max(st, wv); wH = max(wH, wv); wC *= (1.0 - wv); wP *= (1.0 - wv);

  // ---- sudut sendi
  float cl = 0.5 + 0.5 * sin(uT * (9.0 + aAn.y * 2.5) + aAn.x * 20.0); cl = cl * cl * (3.0 - 2.0 * cl);
  float wR = max(1.0 - wC - wP - wH, 0.0);
  vec3 restA = mix(vec3(-0.18, 0.48, 0.78), vec3(0.1, 0.05, 0.2), st);                   // (abduksi, angkat depan, tekuk siku)
  vec3 clapA = mix(vec3(0.15, 0.38, 1.95), vec3(-0.72, 0.41, 1.51), cl);
  vec3 photoA = vec3(-0.46, 1.53, 1.21);
  vec3 cheerA = vec3(2.8 + 0.12 * sin(uT * 7.0 + aAn.x * 30.0), 0.1, 0.15);
  vec3 A = (restA * wR + clapA * wC + photoA * wP + cheerA * wH) / (wR + wC + wP + wH);
  float bell = 4.0 * st * (1.0 - st);
  float lean = mix(0.06, 0.0, st) + 0.38 * bell + 0.1 * wC - 0.12 * wH + 0.012 * sin(uT * 1.3 + aAn.x * 30.0);
  float yaw = sin(uT * 0.45 + aAn.x * 20.0) * 0.12 * (1.0 - wP * 0.7);
  mat3 Rt = rgY(yaw) * rgX(lean);
  vec3 T = vec3(0.0, -0.37 * (1.0 - st) + 0.03 * bell, mix(-0.07, 0.37, st));       // pinggul: duduk (di kursi) <-> berdiri (di depan kursi)
  float thA = -1.40 * (1.0 - st), shA = 1.40 * (1.0 - st);
  vec3 HIPP = vec3(0.0, 0.93, 0.0);

  float b = bone > 9.5 ? 4.0 : bone;
  float glow = 0.0;
  if (bone > 9.5) {   // HP: muncul hanya saat memotret
    float pk = smoothstep(0.25, 0.7, wP);
    float fl = pow(max(0.0, sin(uT * (0.6 + aAn.x * 0.8) + aAn.y * 60.0)), 80.0);
    if (bone > 10.5 && bone < 11.5) { vec3 LN = vec3(0.255, 0.745, -0.0085); p = LN + (p - LN) * (1.0 + 4.0 * fl); glow = fl * 9.0 * pk; }
    else if (bone < 10.5) glow = 0.9 * pk;
    vec3 WR = vec3(0.235, 0.86, 0.0);
    p = WR + (p - WR) * pk;
  }
  vGlow = glow;

  if (b < 0.5) {
    rigRot = Rt; rigPos = T + HIPP + Rt * (p - HIPP);
  } else if (b < 4.5) {
    float sx = b < 2.5 ? -1.0 : 1.0;
    vec3 S = vec3(sx * 0.235, 1.38, 0.0), E = vec3(sx * 0.235, 1.12, 0.0);
    mat3 Ru = Rt * rgX(-A.y) * rgZ(A.x * sx);
    vec3 S2 = T + HIPP + Rt * (S - HIPP);
    if (mod(b, 2.0) > 0.5) { rigRot = Ru; rigPos = S2 + Ru * (p - S); }
    else { mat3 Rf = Ru * rgX(-A.z); rigRot = Rf; rigPos = S2 + Ru * (E - S) + Rf * (p - E); }
  } else {
    float sx = b < 6.5 ? -1.0 : 1.0;
    vec3 Hj = vec3(sx * 0.1, 0.93, 0.0), K = vec3(sx * 0.1, 0.5, 0.0);
    mat3 Rth = rgY(sx * 0.07 * (1.0 - st)) * rgX(thA);
    vec3 H2 = T + Hj;
    if (mod(b, 2.0) > 0.5) { rigRot = Rth; rigPos = H2 + Rth * (p - Hj); }
    else { mat3 Rs = Rth * rgX(shA); rigRot = Rs; rigPos = H2 + Rth * (K - Hj) + Rs * (p - K); }
  }
}
`;
function rigShader(sh) {
  sh.uniforms.uT = windTime;
  sh.vertexShader = RIG_VS + sh.vertexShader
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  rigSolve();\n  objectNormal = rigRot * objectNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = rigPos;');
  sh.fragmentShader = 'varying float vGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(0.78, 0.9, 1.0) * vGlow;');
}
const rigMat = (rough) => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: 0, side: THREE.DoubleSide }); m.onBeforeCompile = rigShader; return m; };
const rigMats = { pants: rigMat(0.92), shirt: rigMat(0.86), skin: rigMat(0.56), hair: rigMat(0.48) };
const RIG_PARTS = ['pants', 'shirt', 'skin', 'hair'];

/* ---- PENONTON: orang sungguhan di setiap bangku terisi ----
   LOD rendah untuk seluruh stadion, LOD tinggi (detail wajah, tangan, sepatu) hanya untuk blok aktif + blok di sampingnya. */
const crowd = { low: {}, hi: null, near: [] };
(function buildCrowd() {
  const col = (hex) => C(hex);
  const SHIRTS = ['#c8102e', '#c8102e', '#c8102e', '#a4181f', '#d6212f', '#8f1c24', '#e0202f', '#f2f2f2', '#e6e9ee', '#f2f2f2', '#1d2026', '#1c3f78', '#5a6470', '#d9b72b', '#1f6b4d', '#2d5fa8'].map(col);
  const PANTS = ['#2b3a55', '#1b1d22', '#7d6b52', '#333844', '#46505f', '#22303f'].map(col);
  const HAIRS = ['#15110e', '#231a14', '#0c0c0e', '#3a2a1c', '#1a1a1c'].map(col);
  const SKIN_C = SKINS.map(col);
  const POSES = ['sit', 'cheer', 'clap', 'phone'];
  const pick = (arr, r) => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
  const combos = {};
  blocks.forEach((b) => {
    const T = TIERS[b.tier]; b.crowd = [];
    for (let r = 1; r <= T.rows; r++) for (let s = 1; s <= T.seats; s++) {
      const key = seatKey(b, r, s); if (BLOCKED.has(key) || !isSold(b, r, s)) continue;
      const h = (k) => hash01(k + key), pos = seatWorld(b, r, s), pr = h('pose'), hr = h('hair'), kid = h('kid') < 0.07;
      const pose = pr < 0.56 ? 'sit' : pr < 0.62 ? 'cheer' : pr < 0.8 ? 'clap' : 'phone', hs = hr < 0.58 ? 0 : hr < 0.78 ? 1 : 2;
      const sh = pick(SHIRTS, h('shirt')).clone().multiplyScalar(0.86 + 0.24 * h('br'));
      const mode = pose === 'sit' ? 0 : pose === 'cheer' ? 1 : pose === 'clap' ? 2 : 3;
      b.crowd.push({ x: pos.x, y: pos.y, z: pos.z, rot: pos.rot + (h('yaw') - 0.5) * 0.5, s: (kid ? 0.8 : 0.95 + 0.1 * h('sz')), pose, hs, an: [h('a1'), h('a2'), h('a3'), mode + 0.99 * h('a4')], shirt: sh, pants: pick(PANTS, h('pants')), skin: pick(SKIN_C, h('skin')), hair: pick(HAIRS, h('hc')) });
    }
    b.crowdRange = {};
    b.crowd.forEach((p) => {
      const k = String(p.hs), c = combos[k] || (combos[k] = { hs: p.hs, items: [] });
      const rg = b.crowdRange[k] || (b.crowdRange[k] = [c.items.length, c.items.length]); c.items.push(p); rg[1] = c.items.length;
    });
  });
  const d = new THREE.Object3D();
  Object.entries(combos).forEach(([k, c]) => {
    const g = personRigGeos(c.hs, 0), n = c.items.length, an = new Float32Array(n * 4);
    const parts = RIG_PARTS.map((nm) => new THREE.InstancedMesh(g[nm].clone(), rigMats[nm], n));
    c.items.forEach((p, i) => {
      d.position.set(p.x, p.y, p.z); d.rotation.set(0, p.rot, 0); d.scale.setScalar(p.s); d.updateMatrix();
      parts.forEach((m) => m.setMatrixAt(i, d.matrix)); an.set(p.an, i * 4);
      parts[0].setColorAt(i, p.pants); parts[1].setColorAt(i, p.shirt); parts[2].setColorAt(i, p.skin); parts[3].setColorAt(i, p.hair);
    });
    parts.forEach((m) => { m.geometry.setAttribute('aAn', new THREE.InstancedBufferAttribute(an, 4)); m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; scene.add(m); });
    crowd.low[k] = { parts, bak: parts[0].instanceMatrix.array.slice() };
  });
})();
function crowdHideLow(b, hide) {
  Object.entries(b.crowdRange).forEach(([k, [a, e]]) => {
    const L = crowd.low[k]; if (!L) return;
    L.parts.forEach((m) => { const arr = m.instanceMatrix.array; if (hide) arr.fill(0, a * 16, e * 16); else arr.set(L.bak.subarray(a * 16, e * 16), a * 16); m.instanceMatrix.needsUpdate = true; });
  });
}
function crowdEnsureHi() {
  if (crowd.hi) return crowd.hi;
  const CAP = 1500, hi = {}, white = new THREE.Color(1, 1, 1);
  [0, 1, 2].forEach((hs) => {
    const g = personRigGeos(hs, 1), an = new Float32Array(CAP * 4), parts = RIG_PARTS.map((nm) => {
      const m = new THREE.InstancedMesh(g[nm].clone(), rigMats[nm], CAP); m.setColorAt(0, white); m.count = 0; m.visible = false;
      const at = new THREE.InstancedBufferAttribute(an, 4); at.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('aAn', at);
      m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; scene.add(m); return m;
    });
    hi[String(hs)] = { parts, n: 0, an };
  });
  crowd.hi = hi; return hi;
}
const _cd = new THREE.Object3D();
function crowdSetNear(list) {
  crowd.near.forEach((nb) => crowdHideLow(nb, false)); crowd.near = list;
  if (!list.length && !crowd.hi) return;
  const hi = crowdEnsureHi(); Object.values(hi).forEach((c) => { c.n = 0; });
  list.forEach((nb) => {
    crowdHideLow(nb, true);
    nb.crowd.forEach((p) => {
      const c = hi[String(p.hs)]; if (!c || c.n >= 1500) return;
      _cd.position.set(p.x, p.y, p.z); _cd.rotation.set(0, p.rot, 0); _cd.scale.setScalar(p.s); _cd.updateMatrix();
      c.parts.forEach((m) => m.setMatrixAt(c.n, _cd.matrix)); c.an.set(p.an, c.n * 4);
      c.parts[0].setColorAt(c.n, p.pants); c.parts[1].setColorAt(c.n, p.shirt); c.parts[2].setColorAt(c.n, p.skin); c.parts[3].setColorAt(c.n, p.hair); c.n++;
    });
  });
  Object.values(hi).forEach((c) => c.parts.forEach((m) => { m.count = c.n; m.visible = c.n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.geometry.attributes.aAn.needsUpdate = true; }));
  renderer.shadowMap.needsUpdate = true;
}
function crowdNeighbors(b) {
  const dd = (a, c) => { const x = (((a - c) % 360) + 360) % 360; return x > 180 ? 360 - x : x; };
  return [b].concat(blocks.filter((o) => o !== b && o.tier === b.tier && Math.min(dd(o.d0, b.d1), dd(o.d1, b.d0)) < 2.6));
}

/* ---- penanda blok ---- */
(function buildMarkers() {
  blocks.forEach((b) => {
    const T = TIERS[b.tier];
    const pMid = ep(T.a + T.da * 0.5, T.b + T.db * 0.5, T.h + T.dh * 0.55, (b.d0 + b.d1) / 2);
    const bMesh = new THREE.Mesh(
      new THREE.BoxGeometry(8, 2.5, 8),
      new THREE.MeshBasicMaterial({ color: C(b.zone.color), transparent: true, opacity: 0.2, depthWrite: false })
    );
    bMesh.position.set(pMid[0], pMid[1] + 0.5, pMid[2]); bMesh.lookAt(0, pMid[1], 0);
    bMesh.userData.block = b; scene.add(bMesh);
    blockMeshes.push(bMesh); blockPickables.push(bMesh);
    const lbl = makeLabel(String(b.num));
    lbl.position.set(pMid[0], pMid[1] + 4.2, pMid[2]); scene.add(lbl);
    blockLabelSprites.push(lbl);
  });
})();

/* ---- kursi detail (dibuat saat blok dibuka), terbuka dengan animasi ---- */
let openAnim = null, seatedBlock = null;
function buildBlockGroup(b) {
  const T = TIERS[b.tier], group = new THREE.Group(), rnd = mulberry32(b.num * 37), freeMat = seatMatFreeZ[b.zoneKey];
  group.userData.seats = [];
  for (let r = 1; r <= T.rows; r++) {
    for (let s = 1; s <= T.seats; s++) {
      const pos = seatWorld(b, r, s), key = seatKey(b, r, s), sold = isSold(b, r, s);
      if (BLOCKED.has(key)) { const ob = new THREE.Group(); ob.userData = { block: b, row: r, seatNum: s, key, sold: true }; group.add(ob); seatObjects.set(key, ob); continue; }
      const obj = new THREE.Group();
      obj.position.set(pos.x, pos.y, pos.z); obj.rotation.y = pos.rot;
      obj.userData = { block: b, row: r, seatNum: s, key, sold, freeMat: seatIsWhite(b, r, s) ? seatMatWhite : freeMat };
      const freeM = seatIsWhite(b, r, s) ? seatMatWhite : freeMat, mat = sold ? seatMatSold : freeM;
      const base = new THREE.Mesh(seatBaseGeo, mat); base.position.set(0, 0.45, -0.3); base.rotation.x = sold ? 0 : FOLD;
      const back = new THREE.Mesh(seatBackGeo, mat); back.position.set(0, 0.78, -0.28); back.rotation.x = -0.12;
      base.userData.seat = back.userData.seat = obj; obj.userData.base = base;
      obj.add(base, back);
      const armL = new THREE.Mesh(seatArmGeo, mat); armL.position.set(-0.4, 0.62, 0.02);
      const armR = armL.clone(); armR.position.x = 0.4;
      obj.add(armL, armR);
      [base, back, armL, armR].forEach((m) => { m.receiveShadow = true; m.castShadow = HQ; });
      let person = null;
      if (false) {
        person = new THREE.Group();
        const shirt = shirtMats[Math.floor(rnd() * shirtMats.length)], skin = skinMats[Math.floor(rnd() * skinMats.length)];
        const torso = new THREE.Mesh(torsoGeo, shirt); torso.position.set(0, 0.8, 0.02);
        const head = new THREE.Mesh(headGeo, skin); head.position.set(0, 1.19, 0.05);
        const hair = new THREE.Mesh(hairGeo, hairMats[Math.floor(rnd() * hairMats.length)]); hair.position.set(0, 1.205, 0.04);
        const thigh = new THREE.Mesh(legGeo, pantsMat); thigh.position.set(-0.1, 0.55, 0);
        const thigh2 = thigh.clone(); thigh2.position.x = 0.1;
        person.add(torso, head, hair, thigh, thigh2);
        const cheer = rnd() > 0.82;
        [-1, 1].forEach((sx) => {
          const arm = new THREE.Mesh(armGeo, shirt);
          arm.position.set(sx * 0.21, 0.98, 0.03);
          if (cheer) arm.rotation.z = -sx * 0.35; else arm.rotation.x = PI * 0.7;
          person.add(arm);
        });
        person.scale.setScalar(0.001); person.visible = false;
        obj.add(person);
        crowdAnim.push({ person, baseY: 0, phase: rnd() * PI * 2, speed: 1.4 + rnd() * 1.2 });
      }
      group.userData.seats.push({ base, row: r, person, sold });
      group.add(obj); seatObjects.set(key, obj);
    }
  }
  return group;
}
function ensureBlock(b) {
  if (!seatGroups[b.num]) { const g = buildBlockGroup(b); g.visible = false; scene.add(g); seatGroups[b.num] = g; }
  return seatGroups[b.num];
}
function showBlockSeats(b) {
  if (seatedBlock && (!b || seatedBlock.num !== b.num)) {
    seatGroups[seatedBlock.num].visible = false; setBlockInstancesVisible(seatedBlock, true); crowdSetNear([]); seatedBlock = null; openAnim = null;
  }
  if (b && !seatedBlock) {
    const g = ensureBlock(b); g.visible = true; setBlockInstancesVisible(b, false); seatedBlock = b;
    crowdSetNear(crowdNeighbors(b));
    g.userData.seats.forEach((s) => { s.base.rotation.x = s.sold ? 0 : FOLD; if (s.person) { s.person.scale.setScalar(0.001); s.person.visible = false; } });
  }
}
const seatAnims = [];
function animateSeat(obj, open) {
  const base = obj.userData.base; if (!base) return;
  for (let i = seatAnims.length - 1; i >= 0; i--) if (seatAnims[i].base === base) seatAnims.splice(i, 1);
  seatAnims.push({ base, from: base.rotation.x, to: open ? 0 : FOLD, t0: performance.now() / 1000 });
}
function updateOpenAnim() {
  if (!seatAnims.length) return;
  const now = performance.now() / 1000;
  for (let i = seatAnims.length - 1; i >= 0; i--) {
    const a = seatAnims[i], k = clamp((now - a.t0) / 0.6, 0, 1), e = k * k * (3 - 2 * k);
    a.base.rotation.x = lerp(a.from, a.to, e);
    if (k >= 1) seatAnims.splice(i, 1);
  }
}

/* =====================================================================
   KAMERA, DIRECTIONAL CLIPPING & RAYCASTER
   ===================================================================== */
/* ---- INTRO SINEMATIK: pandangan udara tinggi di atas stadion, turun pelan ke orbit ---- */
let heliBlend = 1, introT0 = null;
const _hp = new THREE.Vector3(), _hl = new THREE.Vector3(), _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
function introPose(t, P, L) {
  if (introT0 === null) introT0 = t;
  const u = t - introT0, e = clamp(u / 14, 0, 1), k = e * e * (3 - 2 * e);
  const ang = Math.atan2(MAIN_GATE.sn, MAIN_GATE.c) + 0.55 + u * 0.045;   // dari udara di atas sisi pintu utama, berputar pelan
  const R = lerp(330, 290, k), h = lerp(430, 250, k);                      // tinggi: di atas semua gedung, tidak terhalang apartemen
  P.set(Math.sin(ang) * R, h, Math.cos(ang) * R);
  L.set(0, 4, 0);
  return orbitFov() + lerp(6, 0, k);
}

/* ---- Cinematic Batman: kamera terbang ke patung di atap, mengitari, lalu melihat lapangan dari balik bahunya ---- */
let BAT = null, cineOn = false, cineT0 = 0, cineW = 0, cineU = 0, cineShot = -1, cineIgnoreUp = false, _cinF = 40;
const CINE_LEN = 18, _cinP = new THREE.Vector3(), _cinL = new THREE.Vector3(), _cinA = new THREE.Vector3(), _cinB = new THREE.Vector3();
const cineCaps = ['Sang penjaga Senayan', 'Berjaga dari atap GBK', 'Matanya tertuju ke lapangan'];
const ease3 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const easeMid = (x) => lerp(clamp(x, 0, 1), ease3(x), 0.6);
function startCine() {
  if (!BAT || cineOn || state === 'pov' || $('dashboard').classList.contains('hidden')) return;
  cineOn = true; cineT0 = clock.getElapsedTime(); cineShot = -1; $('tooltip').classList.add('hidden');
  document.body.classList.add('cine-on');
}
function stopCine() { cineOn = false; document.body.classList.remove('cine-on'); }
function cineStep(t) {
  cineW = clamp(cineW + (cineOn ? FDT / 1.6 : -FDT / 1.6), 0, 1);
  if (cineW <= 0 || !BAT) return 0;
  if (cineOn) { cineU = Math.min(t - cineT0, CINE_LEN); if (t - cineT0 >= CINE_LEN) stopCine(); }
  const u = cineU, shot = u < 6 ? 0 : u < 12 ? 1 : 2;
  if (shot !== cineShot) {
    cineShot = shot; const cap = $('cine-cap'); cap.textContent = cineCaps[shot];
    cap.classList.remove('show'); void cap.offsetWidth; cap.classList.add('show');
  }
  BAT.updateMatrixWorld();
  const W = (x, y, z, out) => BAT.localToWorld(out.set(x, y, z));
  const lookC0 = W(0, 4.5, 50, _cinB.clone());
  let fov;
  if (shot === 0) {            // dolly-in dari sisi lapangan, menatap wajahnya
    const k = easeMid(u / 6);
    W(lerp(5, 2.8, k), lerp(3.5, 3.6, k), lerp(24, 12, k), _cinP); W(0, 4.5, 0, _cinL); fov = lerp(38, 34, k);
  } else if (shot === 1) {     // orbit mengelilingi dari depan ke belakang
    const kk = (u - 6) / 6, th = lerp(0.229, 2.6, kk), R = lerp(12.3, 9.5, kk);
    W(Math.sin(th) * R, lerp(3.6, 6.5, easeMid(kk)), Math.cos(th) * R, _cinP);
    W(0, 4.5, 0, _cinL); _cinL.lerp(lookC0, ease3((kk - 0.55) / 0.45)); fov = lerp(34, 46, easeMid(kk));
  } else {                     // over-the-shoulder: ikut memandang lapangan
    const k = easeMid((u - 12) / 6);
    W(lerp(4.9, 1.4, k), lerp(6.5, 5.7, k), lerp(-8.1, -3.4, k), _cinP);
    _cinL.copy(lookC0).lerp(_cinA.set(0, 2, 0), ease3((u - 12) / 6)); fov = lerp(46, 52, k);
  }
  _cinF = fov;
  return ease3(cineW);
}

let camYaw = 0.65, camPitch = 0.56, camDist = 470;
let targetYaw = 0.65, targetPitch = 0.56, targetDist = 470;
const camTarget = new THREE.Vector3(0, 8, 0), targetGoal = new THREE.Vector3(0, 8, 0);
let povYaw = 0, povPitch = -0.14, povFov = 58;
let isDragging = false, pointerDownX = 0, pointerDownY = 0, lastX = 0, lastY = 0;
const raycaster = new THREE.Raycaster(), mouse = new THREE.Vector2();
const _clipNormal = new THREE.Vector3();

let clipOpen = 0;
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _look = new THREE.Vector3();
let povBlend = 1; const povFrom = new THREE.Vector3(), povFromLook = new THREE.Vector3();
function updateShellClipping() {
  const want = state === 'block' || state === 'pov' ? 1 : 0;
  clipOpen = lerp(clipOpen, want, kLerp(0.06)); // dipakai untuk meredupkan sedikit saat di dalam tribun
  shellClipPlane.constant = 1e6;                 // dinding & atap stadion tetap utuh
}
function setFov(f, k) { const nf = lerp(camera.fov, f, k); if (Math.abs(nf - camera.fov) > 0.005) { camera.fov = nf; camera.updateProjectionMatrix(); } }
// FOV orbit menyesuaikan rasio layar: di HP portrait stadion tetap muat penuh
function orbitFov() { const asp = innerWidth / innerHeight; return clamp((2 * Math.atan(Math.tan((20 * PI) / 180) / asp) * 180) / PI, 40, 74); }
// di HP (layout portrait) pusat stadion digeser ke atas supaya tidak tertutup panel bawah
let viewOffKey = '', vOx = 0, vOy = 0, panelCollapsed = false, _prT = 0, _prW = -1;
function syncViewOffset() {
  const dash = !dashEl.classList.contains('hidden') && state !== 'pov';
  let tx = 0, ty = 0;
  if (dash) {
    if (innerWidth > 960) { if (!panelCollapsed) { const nw = performance.now(); if (nw - _prT > 200 || _prW < 0) { _prT = nw; _prW = document.querySelector('.side-panel').getBoundingClientRect().right; } tx = -(_prW + 14) / 2; } }
    else if (innerWidth <= 960 && innerHeight >= 520) ty = innerHeight * (panelCollapsed ? 0.03 : 0.12);
  }
  const force = viewOffKey === ''; viewOffKey = '-';
  if (!force && Math.abs(tx - vOx) < 0.4 && Math.abs(ty - vOy) < 0.4 && vOx === tx && vOy === ty) return;
  const k = force ? 1 : kLerp(0.12); vOx = lerp(vOx, tx, k); vOy = lerp(vOy, ty, k);
  if (Math.abs(vOx - tx) < 0.4) vOx = tx; if (Math.abs(vOy - ty) < 0.4) vOy = ty;
  if (vOx === 0 && vOy === 0) camera.clearViewOffset(); else camera.setViewOffset(innerWidth, innerHeight, vOx, vOy, innerWidth, innerHeight);
  camera.updateProjectionMatrix();
}
function setPanel(open) {
  panelCollapsed = !open;
  $('dashboard').classList.toggle('panel-collapsed', panelCollapsed);
  $('panel-open').classList.toggle('hidden', open || $('dashboard').classList.contains('hidden') || state === 'pov');
}

function updateCamera() {
  syncViewOffset();
  const wantNear = state === 'pov' ? 0.12 : state === 'block' ? 0.5 : 1.5;   // near lebih besar di tampilan jauh: presisi depth lebih baik, tidak ada z-fighting
  if (camera.near !== wantNear) { camera.near = wantNear; camera.updateProjectionMatrix(); }
  if (state === 'pov' && selectedSeat) {
    const pos = seatWorld(selectedSeat.block, selectedSeat.row, selectedSeat.seatNum);
    povBlend = Math.min(1, povBlend + FDT / 0.95);
    const e = povBlend * povBlend * (3 - 2 * povBlend);
    const ang = pos.rot + povYaw;
    _v1.set(pos.x, pos.y + 1.55, pos.z);
    _v2.set(pos.x + Math.sin(ang) * 40, pos.y + 1.55 + Math.sin(povPitch) * 40, pos.z + Math.cos(ang) * 40);
    camera.position.copy(povFrom).lerp(_v1, e);      // terbang mulus dari tampilan blok ke kursi
    camera.lookAt(_look.copy(povFromLook).lerp(_v2, e));
    setFov(povFov, kLerp(0.14));
    updateShellClipping();
    return;
  }
  const splashOn = dashEl.classList.contains('hidden');
  heliBlend = clamp(heliBlend + (splashOn ? FDT / 1.2 : -FDT / 2.0), 0, 1);
  const he = heliBlend * heliBlend * (3 - 2 * heliBlend);
  const hFov = introPose(clock.getElapsedTime(), _hp, _hl);
  const cw = cineStep(clock.getElapsedTime());
  setFov(lerp(lerp(orbitFov(), hFov, he), _cinF, cw), kLerp(0.1));
  const kc = kLerp(0.12);
  camYaw = lerp(camYaw, targetYaw, kc); camPitch = lerp(camPitch, targetPitch, kc);
  camDist = lerp(camDist, targetDist, kc); camTarget.lerp(targetGoal, kc);
  camera.position.set(
    camTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
    camTarget.y + Math.sin(camPitch) * camDist,
    camTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist
  );
  _look.copy(camTarget);
  if (he > 0.001) { camera.position.lerp(_hp, he); _look.lerp(_hl, he); }
  if (cw > 0.001) { camera.position.lerp(_cinP, cw); _look.lerp(_cinL, cw); }
  camera.lookAt(_look);
  updateShellClipping();
}

const seatPickCache = {};
function seatPickables(b) {
  if (!seatPickCache[b.num]) { const arr = []; seatGroups[b.num].traverse((o) => { if (o.isMesh && o.userData.seat) arr.push(o); }); seatPickCache[b.num] = arr; }
  return seatPickCache[b.num];
}
const pointers = new Map();
let pinchD = 1, pinched = false, hoverEvt = null;
const pdist = () => { const p = [...pointers.values()]; return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1; };

canvas.addEventListener('pointerdown', (e) => {
  if (cineOn) { stopCine(); cineIgnoreUp = true; }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  if (pointers.size === 2) { pinched = true; isDragging = false; pinchD = pdist(); return; }
  if (pointers.size === 1) { pinched = false; isDragging = true; pointerDownX = lastX = e.clientX; pointerDownY = lastY = e.clientY; }
});
addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size >= 2) {
    const d = pdist(), k = pinchD / d;
    if (state === 'pov') povFov = clamp(povFov * k, 28, 84); else targetDist = clamp(targetDist * k, 16, 800);
    pinchD = d; return;
  }
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  if (isDragging) {
    if (state === 'pov') { povYaw -= dx * 0.0045; povPitch = clamp(povPitch - dy * 0.004, -0.55, 0.45); }
    else { targetYaw -= dx * 0.006; targetPitch = clamp(targetPitch + dy * 0.005, 0.12, 1.38); }
    return;
  }
  if (e.pointerType === 'touch') return;
  hoverEvt = e; // diproses sekali per frame di animate()
});
function doHover(e) {
  if (state === 'pov' || $('dashboard').classList.contains('hidden')) return;
  mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = -(e.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  const tt = $('tooltip');
  if (state === 'block' && activeBlock) {
    const hits = raycaster.intersectObjects(seatPickables(activeBlock), false);
    if (hits.length) {
      const s = hits[0].object.userData.seat.userData;
      tt.innerHTML = `<b>Block ${s.block.num} • Row ${s.row} • Seat ${s.seatNum}</b><span class="tp">${rupiah(s.block.zone.price)}</span><br><small>${s.sold ? 'Sudah terjual' : 'Tersedia — klik untuk pilih'}</small>`;
      tt.style.left = e.clientX + 14 + 'px'; tt.style.top = e.clientY + 14 + 'px'; tt.classList.remove('hidden'); return;
    }
  } else {
    const hits = raycaster.intersectObjects(blockPickables.filter((m) => m.visible), false);
    if (hits.length) {
      const b = hits[0].object.userData.block;
      tt.innerHTML = `<b>Block ${b.num} • ${b.zone.name}</b><span class="tp">${rupiah(b.zone.price)}</span><br><small>${freeSeats(b)} kursi tersedia</small>`;
      tt.style.left = e.clientX + 14 + 'px'; tt.style.top = e.clientY + 14 + 'px'; tt.classList.remove('hidden'); return;
    }
  }
  tt.classList.add('hidden');
}
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size === 1) { const p = [...pointers.values()][0]; lastX = p.x; lastY = p.y; isDragging = true; return; }
  if (pointers.size > 0) return;
  if (!isDragging) { pinched = false; return; }
  isDragging = false;
  if (pinched) { pinched = false; return; }
  if (e.type === 'pointercancel') return;
  if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 6) return;
  if (cineIgnoreUp) { cineIgnoreUp = false; return; }
  if (state === 'pov' || $('dashboard').classList.contains('hidden')) return;
  mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = -(e.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  if (state === 'block' && activeBlock) {
    const hits = raycaster.intersectObjects(seatPickables(activeBlock), false);
    if (hits.length) { const s = hits[0].object.userData.seat.userData; if (!s.sold) selectSeat(s.block, s.row, s.seatNum); }
    return;
  }
  const hits = raycaster.intersectObjects(blockPickables.filter((m) => m.visible), false);
  if (hits.length) openBlock(hits[0].object.userData.block);
}
addEventListener('pointerup', endPointer);
addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (cineOn) stopCine();
  if (state === 'pov') povFov = clamp(povFov + e.deltaY * 0.03, 28, 84);
  else targetDist = clamp(targetDist + e.deltaY * 0.18, 16, 800);
}, { passive: false });

/* =====================================================================
   UI FLOW & TIKET
   ===================================================================== */
function updateSteps() {
  if (updateSteps._st !== state) { updateSteps._st = state; if (state !== 'pov') setPanel(true); else $('panel-open').classList.add('hidden'); }
  const s1 = $('step-stand'), s2 = $('step-block'), s3 = $('step-seat'), s4 = $('step-buy');
  [s1, s2, s3, s4].forEach((el) => el.classList.remove('active', 'current'));
  if (state === 'overview') s1.classList.add('current');
  else if (state === 'zone') { s1.classList.add('active'); s2.classList.add('current'); }
  else if (state === 'block') { s1.classList.add('active'); s2.classList.add('active'); s3.classList.add('current'); }
  else if (state === 'pov') { s1.classList.add('active'); s2.classList.add('active'); s3.classList.add('active'); s4.classList.add('current'); }
}

function renderOverview() {
  state = 'overview'; activeZone = null; activeBlock = null;
  $('panel-title').textContent = 'Pilih Tribun';
  $('panel-sub').textContent = 'Klik blok di stadion atau pilih dari daftar.';
  $('panel-step').textContent = 'Step 1 dari 3';
  $('sec-badge').innerHTML = '<b>GBK</b><span><i>Stadion Utama</i><small>Pilih tribun untuk mulai</small></span>';
  $('reset-btn').classList.add('hidden');
  $('crumbs').innerHTML = '<button class="current">Stadion</button>';
  blockMeshes.forEach((m) => { m.visible = true; });
  blockLabelSprites.forEach((s) => { s.visible = true; });
  showBlockSeats(null);
  targetGoal.set(0, 8, 0); targetDist = 470; targetPitch = 0.56;
  const list = document.createElement('div'); list.className = 'zone-list';
  Object.values(ZONES).forEach((z) => {
    const st = zoneStats(z.key), btn = document.createElement('button');
    btn.className = 'zone-card'; btn.style.setProperty('--c', z.color);
    btn.innerHTML = `<span class="zone-bar"></span><span><b>${z.name}</b><small>${z.standName} • ${st.free} kursi tersedia</small></span><span class="zp">${rupiahShort(z.price)}<small>${z.cat}</small></span>`;
    btn.onclick = () => openZone(z.key); list.appendChild(btn);
  });
  const info = document.createElement('div'); info.className = 'venue-info';
  info.innerHTML = `<div class="cat-legend">${Object.values(CAT).map((c) => `<span><i style="background:${c[0]}"></i>${c[2]}</span>`).join('')}</div><p><b>77.200</b> kapasitas resmi<br><b>105 × 68 m</b> ukuran lapangan • lintasan lari merah</p>`;
  $('panel-body').innerHTML = ''; $('panel-body').appendChild(list); $('panel-body').appendChild(info); updateSteps();
}

function openZone(zoneKey) {
  state = 'zone'; activeZone = ZONES[zoneKey]; activeBlock = null;
  $('panel-title').textContent = activeZone.name;
  $('panel-sub').textContent = 'Pilih nomor blok untuk melihat kursi.';
  $('panel-step').textContent = 'Step 2 dari 3';
  $('sec-badge').innerHTML = `<b>${activeZone.standName.slice(0, 3).toUpperCase()}</b><span><i>${activeZone.name}</i><small>${rupiah(activeZone.price)}</small></span>`;
  $('reset-btn').classList.remove('hidden');
  $('crumbs').innerHTML = `<button onclick="renderOverview()">Stadion</button><i>/</i><button class="current">${activeZone.name}</button>`;
  blockMeshes.forEach((m) => { m.visible = m.userData.block.zoneKey === zoneKey; });
  blockLabelSprites.forEach((s, i) => { s.visible = blocks[i].zoneKey === zoneKey; });
  showBlockSeats(null);
  const b0 = zoneBlocks[zoneKey][0], T = TIERS[b0.tier];
  const mid = (b0.d0 + zoneBlocks[zoneKey][zoneBlocks[zoneKey].length - 1].d1) / 2;
  const p = ep(T.a + T.da * 0.5, T.b + T.db * 0.5, T.h + T.dh * 0.5, mid);
  targetGoal.set(p[0] * 0.35, p[1], p[2] * 0.35); targetYaw = Math.atan2(p[0], p[2]); targetPitch = 0.55; targetDist = 190;
  const st = zoneStats(zoneKey);
  $('panel-body').innerHTML = `<button class="link-back" onclick="renderOverview()">← Semua Tribun</button><div class="zone-hero"><small>${activeZone.cat}</small><h4>${activeZone.name}</h4><div class="price">${rupiah(activeZone.price)}</div><div class="avail">Tersisa <b>${st.free}</b> dari ${st.total} kursi</div></div><h4 class="panel-h4">Pilih Blok</h4><div class="block-grid" id="block-grid"></div>`;
  const grid = $('block-grid');
  zoneBlocks[zoneKey].forEach((b) => {
    const c = document.createElement('button'); c.className = 'block-chip';
    c.innerHTML = `<b>${b.num}</b><small>${freeSeats(b)} kosong</small>`;
    c.onclick = () => openBlock(b); grid.appendChild(c);
  });
  updateSteps();
}

function openBlock(b) {
  state = 'block'; activeBlock = b; activeZone = b.zone;
  $('panel-title').textContent = `Block ${b.num}`;
  $('panel-sub').textContent = `${b.zone.name} • Klik kursi merah yang tersedia: kursi terbuka, kamera zoom ke pandangan.`;
  $('panel-step').textContent = 'Step 3 dari 3';
  $('sec-badge').innerHTML = `<b>${b.num}</b><span><i>${b.zone.name}</i><small>${freeSeats(b)} kursi kosong</small></span>`;
  $('reset-btn').classList.remove('hidden');
  $('crumbs').innerHTML = `<button onclick="renderOverview()">Stadion</button><i>/</i><button onclick="openZone('${b.zoneKey}')">${b.zone.name}</button><i>/</i><button class="current">Block ${b.num}</button>`;
  blockMeshes.forEach((m) => { m.visible = false; });
  blockLabelSprites.forEach((s) => { s.visible = false; });
  showBlockSeats(b);

  const T = TIERS[b.tier];
  const p = ep(T.a + T.da * 0.55, T.b + T.db * 0.55, T.h + T.dh * 0.55, (b.d0 + b.d1) / 2);
  targetGoal.set(p[0], p[1] + 1.8, p[2]);
  targetYaw = Math.atan2(-p[0], -p[2]);
  targetPitch = 0.25;
  targetDist = 25;
  renderSeatPanel(); updateSteps();
}

function renderSeatPanel() {
  const b = activeBlock, sel = selectedSeat && selectedSeat.block.num === b.num ? selectedSeat : null;
  $('panel-body').innerHTML = `<button class="link-back" onclick="openZone('${b.zoneKey}')">← Kembali ke ${b.zone.name}</button><div class="legend"><span><i class="dot free" style="background:#cc1f2a"></i>Tersedia</span><span><i class="dot sold"></i>Terjual</span><span><i class="dot picked"></i>Dipilih</span></div>${sel ? `<div class="seat-summary"><small>Kursi Terpilih</small><h5>Block ${b.num}, Row ${sel.row}, Seat ${sel.seatNum}</h5><div class="btns"><button class="btn-secondary" onclick="enterPOV()">Lihat POV</button><button class="btn-primary btn-gold" onclick="openOrderModal()">Beli ${rupiahShort(sel.price)}</button></div></div>` : `<p class="muted">Klik salah satu kursi merah di layar 3D. Kursi akan terbuka dan kamera otomatis zoom ke pandangan dari bangku itu.</p>`}`;
}

function selectSeat(b, row, seatNum) {
  if (selectedSeat) {
    const oldObj = seatObjects.get(seatKey(selectedSeat.block, selectedSeat.row, selectedSeat.seatNum));
    if (oldObj && !oldObj.userData.sold) { oldObj.children.forEach((m, i) => { if (i < 4) m.material = oldObj.userData.freeMat || seatMatFreeZ[oldObj.userData.block.zoneKey]; }); animateSeat(oldObj, false); }
  }
  selectedSeat = { block: b, row, seatNum, price: b.zone.price };
  const newObj = seatObjects.get(seatKey(b, row, seatNum));
  if (newObj) { newObj.children.forEach((m, i) => { if (i < 4) m.material = seatMatPicked; }); animateSeat(newObj, true); }
  renderSeatPanel();
  // otomatis zoom ke bangku lalu masuk ke pandangan (POV)
  const sp = seatWorld(b, row, seatNum), sel = selectedSeat;
  targetGoal.set(sp.x, sp.y + 0.9, sp.z); targetYaw = Math.atan2(-sp.x, -sp.z); targetPitch = 0.3; targetDist = 7;
  clearTimeout(selectSeat._t);
  selectSeat._t = setTimeout(() => { if (selectedSeat === sel && state === 'block') enterPOV(); }, 750);
}

window.enterPOV = function enterPOV() {
  if (!selectedSeat) return;
  state = 'pov'; povYaw = 0; povPitch = -0.14; povFov = innerWidth / innerHeight < 1 ? 78 : 58;
  povBlend = 0; povFrom.copy(camera.position); povFromLook.copy(camTarget);
  $('dashboard').classList.add('pov-mode'); $('pov-ui').classList.remove('hidden'); $('tooltip').classList.add('hidden');
  $('pov-hint').textContent = matchMedia('(pointer:coarse)').matches ? 'Geser untuk menengok • Cubit untuk zoom' : 'Seret untuk menengok • Scroll untuk zoom';
  $('modal-seat-label').textContent = `Block ${selectedSeat.block.num}, Row ${selectedSeat.row}, Seat ${selectedSeat.seatNum}`;
  $('buy-now-btn').textContent = `Beli • ${rupiah(selectedSeat.price)}`;
  $('pov-chips').innerHTML = `<span>Tribun <b>${selectedSeat.block.zone.name}</b></span><span>Jarak Lapangan <b>~${selectedSeat.block.tier === 'lower' ? 28 : 44}m</b></span>`;
  updateSteps();
};
function exitPOV() {
  if (!selectedSeat) return renderOverview();
  $('dashboard').classList.remove('pov-mode'); $('pov-ui').classList.add('hidden'); openBlock(selectedSeat.block);
}
window.openOrderModal = function openOrderModal() {
  if (!selectedSeat) return;
  $('order-body').classList.remove('hidden'); $('order-success').classList.add('hidden');
  $('order-seat-info').textContent = `Block ${selectedSeat.block.num} • Row ${selectedSeat.row} • Seat ${selectedSeat.seatNum}`;
  $('order-price-info').textContent = rupiah(selectedSeat.price);
  $('order-modal').classList.remove('hidden');
};
// Pembayaran dilakukan di situs resmi GBK (ganti URL ini jika pertandingan memakai platform tiket lain)
const GBK_TICKET_URL = 'https://gbk.id';
$('order-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!selectedSeat) return;
  const info = `Indonesia vs Japan • Block ${selectedSeat.block.num}, Row ${selectedSeat.row}, Seat ${selectedSeat.seatNum} • ${selectedSeat.block.zone.name} • ${rupiah(selectedSeat.price)}`;
  try { navigator.clipboard.writeText(info); } catch (err) {}
  window.open(GBK_TICKET_URL, '_blank', 'noopener');
  $('order-modal').classList.add('hidden');
});

$('close-view-btn').onclick = exitPOV;
$('another-seat-btn').onclick = exitPOV;
$('buy-now-btn').onclick = () => openOrderModal();
$('close-order-btn').onclick = () => $('order-modal').classList.add('hidden');
$('done-order-btn').onclick = () => { $('order-modal').classList.add('hidden'); exitPOV(); };
$('reset-btn').onclick = renderOverview;
$('cine-btn').onclick = startCine;
$('cine-stop').onclick = stopCine;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && cineOn) stopCine(); });
$('panel-hide').onclick = () => setPanel(false);
$('panel-open').onclick = () => setPanel(true);
document.querySelectorAll('.theme-toggle').forEach((btn) => btn.addEventListener('click', () => setTheme(theme.target < 0.5)));

setTheme((() => { try { return localStorage.getItem(THEME_KEY) === 'day'; } catch (e) { return false; } })(), true);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; viewOffKey = ''; camera.updateProjectionMatrix(); clearTimeout(addEventListener._rs); addEventListener._rs = setTimeout(applyQuality, 80); });
applyQuality();
document.querySelectorAll('.quality-toggle').forEach((btn) => btn.addEventListener('click', () => { Q.mode = Q.mode === 'ultra' ? 'hd' : 'ultra'; Q.scale = 1; Q.locked = true; applyQuality(); }));

const enterBtn = $('enter-btn');
requestAnimationFrame(() => requestAnimationFrame(() => {
  enterBtn.disabled = false; enterBtn.textContent = 'Masuk Stadion';
  (function next() { const f = _deferQ.shift(); if (!f) { applyTheme(theme.t); renderer.shadowMap.needsUpdate = true; try { renderer.compile(scene, camera); } catch (e) {} return; } try { f(); } catch (e) { console.warn(e); } setTimeout(next, 40); })();
}));
enterBtn.addEventListener('click', () => {
  $('splash-screen').classList.add('fade-out');
  setTimeout(() => $('splash-screen').classList.add('hidden'), 800);
  $('dashboard').classList.remove('hidden'); renderOverview();
});

/* ---- Patung pahlawan berjubah di atap stadion (hiburan): siluet hitam, telinga runcing, jubah berkibar ---- */
(function buildRoofHero() {
  const tRoof = 0.75, a = 66 + 45.4 * tRoof, b = 92 + 45.4 * tRoof, h = 40.8 + 3.6 * tRoof + 0.06, deg = MAIN_GATE_DEG;
  const p = ep(a, b, h, deg);
  const nx = p[0] / (a * a), nz = p[2] / (b * b);
  const hero = new THREE.Group(); hero.position.set(p[0], p[1], p[2]); hero.rotation.y = Math.atan2(nx, nz) + PI;   /* menghadap ke dalam: ke arah lapangan */ hero.scale.setScalar(1.25); scene.add(hero);
  const suit = registerShellMat(pbr({ color: 0x15171d, roughness: 0.55, metalness: 0.25 }, 0.5));
  const armor = registerShellMat(pbr({ color: 0x2b303b, roughness: 0.5, metalness: 0.35 }, 0.6));
  const belt = registerShellMat(pbr({ color: 0xd9b21c, roughness: 0.4, metalness: 0.7 }, 0.8));
  const skin = registerShellMat(pbr({ color: 0xd2a07a, roughness: 0.7 }, 0.2));
  const eyeM = registerShellMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const capeM = registerShellMat(pbr({ color: 0x0c0d12, roughness: 0.8, metalness: 0.1, side: THREE.DoubleSide }, 0.3));
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); hero.add(m); return m; };
  const seg = (A, B, r1, r2, mat) => {
    const d = new THREE.Vector3().subVectors(B, A), m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 10), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); hero.add(m); return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // kaki (berdiri gagah, kaki terbuka) + sepatu bot
  [-1, 1].forEach((s) => {
    seg(V(s * 0.3, 2.45, 0), V(s * 0.5, 0.95, 0.05), 0.27, 0.2, suit);
    seg(V(s * 0.5, 0.95, 0.05), V(s * 0.55, 0.25, 0.05), 0.2, 0.22, armor);
    add(new THREE.BoxGeometry(0.42, 0.28, 0.85), armor, s * 0.55, 0.14, 0.22);
  });
  // badan, sabuk, bahu
  add(new THREE.CylinderGeometry(0.62, 0.45, 1.9, 14), suit, 0, 3.3, 0).scale.set(1.2, 1, 0.7);
  add(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 14), belt, 0, 2.5, 0).scale.set(1.15, 1, 0.75);
  add(new THREE.SphereGeometry(0.3, 12, 10), armor, -0.83, 4.1, 0); add(new THREE.SphereGeometry(0.3, 12, 10), armor, 0.83, 4.1, 0);
  // tangan berkacak pinggang
  [-1, 1].forEach((s) => {
    seg(V(s * 0.83, 4.05, 0), V(s * 1.3, 3.3, -0.05), 0.24, 0.2, suit);
    seg(V(s * 1.3, 3.3, -0.05), V(s * 0.75, 2.6, 0.2), 0.2, 0.17, armor);
    add(new THREE.SphereGeometry(0.19, 10, 8), armor, s * 0.75, 2.58, 0.22);
  });
  // kepala (pivot di leher, menunduk sedikit memandang lapangan): tudung hitam, telinga runcing, rahang, mata putih menyala
  const headG = new THREE.Group(); headG.position.set(0, 4.4, 0); headG.rotation.x = 0.26; hero.add(headG);
  const addH = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y - 4.4, z); m.rotation.set(rx, ry, rz); headG.add(m); return m; };
  addH(new THREE.SphereGeometry(0.46, 18, 14), suit, 0, 4.78, 0.02);
  addH(new THREE.ConeGeometry(0.15, 0.62, 4), suit, -0.25, 5.4, 0.0, 0, PI / 4, 0.12); addH(new THREE.ConeGeometry(0.15, 0.62, 4), suit, 0.25, 5.4, 0.0, 0, PI / 4, -0.12);
  addH(new THREE.SphereGeometry(0.3, 12, 10), skin, 0, 4.58, 0.2).scale.set(1, 0.7, 0.8);
  addH(new THREE.PlaneGeometry(0.2, 0.08), eyeM, -0.16, 4.86, 0.45, 0, 0, 0.18); addH(new THREE.PlaneGeometry(0.2, 0.08), eyeM, 0.16, 4.86, 0.45, 0, 0, -0.18);
  // jubah berkibar
  const NI = 8, NJ = 12, cg = new THREE.PlaneGeometry(1, 1, NI, NJ), cape = new THREE.Mesh(cg, capeM); hero.add(cape);
  const cp = cg.attributes.position, base = cp.array.slice();
  const flap = (t) => {
    for (let j = 0; j <= NJ; j++) for (let i = 0; i <= NI; i++) {
      const k = (j * (NI + 1) + i) * 3, u = i / NI - 0.5, v = j / NJ, w = 1.7 + 1.5 * v;
      cp.array[k] = u * w;
      cp.array[k + 1] = 4.2 - v * 3.7;
      cp.array[k + 2] = -0.4 - v * 0.35 - 0.3 * v * v - Math.sin(t * 2.4 + v * 5.0 + u * 2.2) * 0.38 * v;
    }
    cp.needsUpdate = true; cg.computeVertexNormals();
  };
  flap(0);
  const prev = liveUpdate; let lastF = -1;
  BAT = hero;
  liveUpdate = (t) => {
    prev(t);
    headG.rotation.y = Math.sin(t * 0.35) * 0.16; headG.rotation.x = 0.26 + Math.sin(t * 0.5) * 0.03;   // menyapu pandangan pelan ke sekitar lapangan
    if (t - lastF > 0.05) { lastF = t; flap(t); }
  };
})();

const clock = new THREE.Clock();
let _lastNow = performance.now(), _frame = 0, _shWas = false, _lastDraw = 0;
const FRAME_MS = 1000 / 60 - 1.2;
function animate(ts) {
  requestAnimationFrame(animate);
  const now = performance.now();
  const gap = now - _lastDraw;
  if (gap < FRAME_MS) return;                                  // lewati frame ekstra di layar refresh-rate tinggi
  _lastDraw = gap > 100 ? now : now - (gap % (1000 / 60));
  FDT = clamp((now - _lastNow) / 1000, 0.001, 0.05); _lastNow = now; _frame++;
  const t = clock.getElapsedTime();
  windTime.value = t;
  const themeMoving = Math.abs(theme.t - theme.target) > 0.002;
  if (themeMoving) { theme.t = lerp(theme.t, theme.target, kLerp(0.08)); applyTheme(theme.t); }
  CLOUDS.forEach((cl, i) => { cl.position.x += (0.02 + (i % 3) * 0.008) * FDT * 60; if (cl.position.x > 1600) cl.position.x = -1600; });
  if (state === 'block' || state === 'pov') {
    for (let i = 0; i < crowdAnim.length; i += 3) {
      const c = crowdAnim[i];
      c.person.position.y = Math.sin(t * c.speed + c.phase) * 0.04;
    }
  }
  if (dashEl.classList.contains('hidden')) targetYaw += 0.108 * FDT;
  if (hoverEvt && _frame % 3 === 0) { const he = hoverEvt; hoverEvt = null; doHover(he); }
  perfGovernor(); liveUpdate(t); updateOpenAnim();
  updateCamera();
  // sedikit lebih redup saat berada di dalam tribun / POV
  renderer.toneMappingExposure = baseExposure * (1 - 0.1 * clipOpen);
  const clipMoving = Math.abs(clipOpen - (state === 'block' || state === 'pov' ? 1 : 0)) > 0.003;
  const shMoving = themeMoving || clipMoving;
  if (SHADOWS && ((shMoving && _frame % 3 === 0) || (_shWas && !shMoving) || (pointers.size === 0 && _frame % (isSmall ? 1800 : 900) === 0))) renderer.shadowMap.needsUpdate = true;
  _shWas = shMoving;
  renderer.render(scene, camera);
}
animate();
