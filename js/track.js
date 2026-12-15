// ───────────────────────────── lintasan ─────────────────────────────
// Geometri trek, checkpoint, dan query spasial (isTrack / nearestIdx).
(function (RA) {
"use strict";

const { W, H, TRACK_W, CELL, GW, GH, TRACK_STR, N_CP, SENSOR_TUNE } = RA.CFG;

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

// Belokan: titik di mana arah trek berubah ≥ cornerNoAng dalam jendela
// cornerDetectWin. Deteksi yang berurutan (gap ≤ cornerMerge) digabung jadi
// satu belokan dengan sudut terkuat, lalu dinomori 1..K dari start/finish.
// Dipakai sensor `cornerNo`; tidak memengaruhi fisika/checkpoint.
const CORNERS = (function detectCorners() {
  const win = SENSOR_TUNE.cornerDetectWin;
  const merge = SENSOR_TUNE.cornerMerge;
  const lim = SENSOR_TUNE.cornerNoAng;

  // arah trek lokal di i dari bedah titik cl[i−win] … cl[i+win].
  const tangent = i => {
    const a = cl[(i - win + N) % N], b = cl[(i + win) % N];
    return Math.atan2(b.y - a.y, b.x - a.x);
  };

  const hits = [];
  for (let i = 0; i < N; i++) {
    const diff = tangent(i + win) - tangent(i);
    const ang = Math.atan2(Math.sin(diff), Math.cos(diff)); // bungkus ke [-π, π]
    if (Math.abs(ang) >= lim) hits.push({ idx: i, ang });
  }

  const found = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    let peak = run[0];
    for (const h of run) if (Math.abs(h.ang) > Math.abs(peak.ang)) peak = h;
    found.push({ idx: peak.idx, dir: Math.sign(peak.ang), ang: peak.ang });
    run = [];
  };
  for (const h of hits) {
    if (run.length && h.idx - run[run.length - 1].idx > merge) flush();
    run.push(h);
  }
  flush();

  // Belokan yang melintasi start/finish (hits di ujung dan awal) diduplikasi;
  // buang yang lebih lemah supaya tiap belokan hanya punya satu nomor.
  if (found.length > 1) {
    const a = found[0], b = found[found.length - 1];
    if (a.idx + N - b.idx <= merge) {
      if (Math.abs(a.ang) >= Math.abs(b.ang)) found.pop();
      else found.shift();
    }
  }

  found.sort((a, b) => a.idx - b.idx);
  found.forEach((c, k) => { c.no = k + 1; });
  return found;
})();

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

RA.Track = { cl, N, LEN, PT_PX, CP, CORNERS, trackPath, grid, isTrack, nearestIdx };

})(window.RA = window.RA || {});
