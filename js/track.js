// ───────────────────────────── lintasan ─────────────────────────────
// Geometri trek, checkpoint, dan query spasial (isTrack / nearestIdx).
(function (RA) {
"use strict";

const {
  W, H, TRACK_W, CELL, GW, GH, TRACK_STR, N_CP,
  CORNER_K, CORNER_ANG, CORNER_PEAK, CORNER_GAP, EXIT_AFTER
} = RA.CFG;

// garis tengah, urut searah balap; cl[0] = garis start/finish
const cl = TRACK_STR.split(' ').map(s => {
  const [x, y] = s.split(',').map(Number);
  return { x, y };
});
const N = cl.length;

// panjang lintasan & jarak rata-rata antar titik (dipakai konversi kecepatan)
let LEN = 0;
for (let i = 0; i < N; i++) {
  const a = cl[i], b = cl[(i + 1) % N];
  LEN += Math.hypot(b.x - a.x, b.y - a.y);
}
const PT_PX = LEN / N;

// checkpoint dipilih merata; CP[0] = start/finish
const CP = [];
for (let k = 0; k < N_CP; k++) CP.push(Math.round(k * N / N_CP) % N);

// Tikungan: kelengkungan di titik i = |perubahan arah| antara segmen i-K dan i
// (rad). Daerah di atas CORNER_ANG membentuk satu tikungan; daerah yang
// berdekatan digabung, yang puncaknya terlalu landai dibuang. Tiap tikungan
// punya satu titik keluar (EXIT_AFTER titik setelah daerahnya berakhir).
// Dihitung sekali saat load; tidak bergantung pada kanvas.
const CORNERS = (function () {
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const hd = i => {
    const a = cl[(i % N + N) % N], b = cl[((i + 1) % N + N) % N];
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const curv = [];
  for (let i = 0; i < N; i++) curv.push(Math.abs(wrap(hd(i) - hd(i - CORNER_K))));
  const base = curv.findIndex(v => v <= CORNER_ANG);
  if (base < 0) return [];
  let regs = [], cur = null;
  for (let k = 0; k < N; k++) {
    const i = (base + k) % N;
    if (curv[i] > CORNER_ANG) {
      if (!cur) cur = { start: k, end: k, peak: curv[i] };
      cur.end = k;
      if (curv[i] > cur.peak) cur.peak = curv[i];
    } else if (cur) { regs.push(cur); cur = null; }
  }
  if (cur) regs.push(cur);
  const merged = [];
  for (const r of regs) {
    const m = merged[merged.length - 1];
    if (m && r.start - m.end <= CORNER_GAP) { m.end = r.end; m.peak = Math.max(m.peak, r.peak); }
    else merged.push({ start: r.start, end: r.end, peak: r.peak });
  }
  const out = merged.filter(r => r.peak >= CORNER_PEAK).map(r => ({
    start: (base + r.start) % N, end: (base + r.end) % N,
    exit: (base + r.end + EXIT_AFTER) % N, peak: r.peak
  }));
  return out.sort((a, b) => a.exit - b.exit);
})();
// titik keluar tikungan, urut naik; EXITS[0] adalah yang pertama setelah start
const EXITS = CORNERS.map(c => c.exit);

const trackPath = new Path2D();
trackPath.moveTo(cl[0].x, cl[0].y);
for (let i = 1; i < N; i++) trackPath.lineTo(cl[i].x, cl[i].y);
trackPath.closePath();

// grid occupancy: 1 = aspal
const grid = new Uint8Array(GW * GH);
(function buildGrid() {
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const o = off.getContext('2d');
  o.lineJoin = 'round'; o.lineCap = 'round';
  o.lineWidth = TRACK_W; o.strokeStyle = '#000';
  o.stroke(trackPath);
  const d = o.getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y += CELL) {
    for (let x = 0; x < W; x += CELL) {
      if (d[((y * W + x) << 2) + 3] > 128) grid[(y / CELL) * GW + (x / CELL)] = 1;
    }
  }
})();

function isTrack(x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  return grid[(y / CELL | 0) * GW + (x / CELL | 0)] === 1;
}

// index garis tengah terdekat di jendela ±8 titik (progres hanya boleh geser lokal)
function nearestIdx(car) {
  let bestI = car.idx, bestD = Infinity;
  for (let k = -8; k <= 8; k++) {
    const i = (car.idx + k + N) % N;
    const dx = cl[i].x - car.x, dy = cl[i].y - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  return bestI;
}

RA.Track = { cl, N, LEN, PT_PX, CP, CORNERS, EXITS, trackPath, grid, isTrack, nearestIdx };

})(window.RA = window.RA || {});
