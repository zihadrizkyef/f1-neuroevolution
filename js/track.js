// ───────────────────────────── lintasan ─────────────────────────────
// Geometri trek, checkpoint, dan query spasial (isTrack / nearestIdx).
(function (RA) {
"use strict";

const { W, H, TRACK_W, CELL, GW, GH, TRACK_STR, N_CP } = RA.CFG;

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

RA.Track = { cl, N, LEN, PT_PX, CP, trackPath, grid, isTrack, nearestIdx };

})(window.RA = window.RA || {});
