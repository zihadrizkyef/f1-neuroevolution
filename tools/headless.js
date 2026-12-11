// ───────────────────────────── harness headless (Node) ─────────────────────────────
// Alat bantu offline: memuat js/*.js dengan stub DOM/canvas, lalu menjalankan
// banyak generasi tanpa browser. Hanya untuk mengukur evolusi, bukan bagian
// aplikasi.
//
//   node tools/headless.js [generasi] [seed]
//
// Stub canvas: grid occupancy dihitung sebagai "sel yang berjarak <= TRACK_W/2
// dari polyline garis tengah", cukup setara dengan stroke kanvas di browser.
"use strict";

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

// seed deterministik supaya hasil bisa dibandingkan antar-perubahan
let seed = Number(process.argv[3] || 12345) >>> 0;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

// ── stub browser ──
class Path2DStub {
  constructor() { this.pts = []; }
  moveTo(x, y) { this.pts.push([x, y]); }
  lineTo(x, y) { this.pts.push([x, y]); }
  closePath() {}
  arc() {}
}

function makeCtx() {
  return {
    lineJoin: 'round', lineCap: 'round', lineWidth: 1, strokeStyle: '#000',
    fillStyle: '#000', font: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, arc() {}, fill() {}, stroke() {},
    fillRect() {}, clearRect() {}, strokeRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    translate() {}, rotate() {}, scale() {}, setTransform() {},
    fillText() {}, strokeText() {}, measureText() { return { width: 0 }; },
    drawImage() {}, putImageData() {}, createPattern() { return {}; },
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
  };
}

const document = {
  createElement(tag) {
    if (tag !== 'canvas') return {};
    return { width: 0, height: 0, getContext: () => makeCtx(), style: {} };
  },
  getElementById() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {}
};

const localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; }
};

global.window = global;
global.document = document;
global.localStorage = localStorage;
global.Path2D = Path2DStub;
global.requestAnimationFrame = () => {};

// ── muat modul dengan urutan yang sama seperti index.html ──
function load(name) {
  const code = fs.readFileSync(path.join(ROOT, 'js', name + '.js'), 'utf8');
  vm.runInThisContext(code, { filename: 'js/' + name + '.js' });
}

load('config');

// override eksperimen lewat env (mis. MUT_RATE=0.08 SIGMAS=.05,.08,.12,.18)
if (process.env.MUT_RATE) global.RA.CFG.MUT_RATE = Number(process.env.MUT_RATE);
if (process.env.SIGMAS) global.RA.CFG.SIGMAS = process.env.SIGMAS.split(',').map(Number);
if (process.env.SIGMAS_AFTER) global.RA.CFG.SIGMAS_AFTER = process.env.SIGMAS_AFTER.split(',').map(Number);
if (process.env.IMMIGRANT) global.RA.CFG.IMMIGRANT = Number(process.env.IMMIGRANT);
if (process.env.MAX_STEPS) global.RA.CFG.MAX_STEPS = Number(process.env.MAX_STEPS);
if (process.env.START_V) global.RA.CFG.START_V = Number(process.env.START_V);
if (process.env.XOVER) global.RA.CFG.XOVER = Number(process.env.XOVER);
if (process.env.RESTART_GENS) global.RA.CFG.RESTART_GENS = Number(process.env.RESTART_GENS);
if (process.env.RESTART_N) global.RA.CFG.RESTART_N = Number(process.env.RESTART_N);
if (process.env.MIGRATE) global.RA.CFG.MIGRATE = Number(process.env.MIGRATE);
if (process.env.MU_G) global.RA.CFG.PH.mu = global.RA.CFG.A2(Number(process.env.MU_G) * 9.81);
if (process.env.POP) {
  const C = global.RA.CFG;
  const n = Number(process.env.POP);
  const palette = ['#ef4444', '#38bdf8', '#fbbf24', '#a78bfa', '#34d399', '#fb7185', '#e879f9', '#f97316'];
  const names = ['Merah', 'Biru', 'Kuning', 'Ungu', 'Hijau', 'Merah Muda', 'Magenta', 'Oranye'];
  C.POP = n;
  C.COLORS = palette.slice(0, n);
  C.NAMES = names.slice(0, n);
  if (process.env.SIGMAS) {
    C.SIGMAS = process.env.SIGMAS.split(',').map(Number);
  } else {
    C.SIGMAS = Array.from({ length: n }, (_, i) => +(.10 + i * .04).toFixed(2));
  }
  if (process.env.SIGMAS_AFTER) {
    C.SIGMAS_AFTER = process.env.SIGMAS_AFTER.split(',').map(Number);
  } else {
    C.SIGMAS_AFTER = Array.from({ length: n }, (_, i) => (i ? +(.01 * i).toFixed(2) : 0));
  }
  C.SIGMAS_ADAPT = Array.from({ length: n }, (_, i) => (i ? +(.08 + .01 * i).toFixed(2) : 0));
  while (C.COLORS.length < n) C.COLORS.push('#94a3b8');
  while (C.NAMES.length < n) C.NAMES.push('Mobil ' + (C.NAMES.length + 1));
}
if (process.env.TRACK_W) global.RA.CFG.TRACK_W = Number(process.env.TRACK_W);
if (process.env.NHID) {
  const C = global.RA.CFG;
  C.NHID = Number(process.env.NHID);
  C.NW = C.NIN * C.NHID + C.NHID + C.NHID * C.NOUT + C.NOUT;
}
// Pilih sensor aktif (urutan mengikuti SENSOR_SPEC), mis. SENSORS=offset,heading
// atau SENSORS=offset,heading,speed,lookNear untuk menguji sensor opsional.
// NIN/NW dihitung ulang supaya bobot tetap konsisten.
if (process.env.SENSORS) {
  const C = global.RA.CFG;
  const pick = process.env.SENSORS.split(',').map(s => s.trim()).filter(Boolean);
  C.SENSOR_SPEC.forEach(s => { s.on = pick.includes(s.id); });
  C.ACTIVE_SENSORS = C.SENSOR_SPEC.filter(s => s.on);
  C.NIN = C.ACTIVE_SENSORS.reduce((sum, s) => sum + s.n, 0);
  C.NW = C.NIN * C.NHID + C.NHID + C.NHID * C.NOUT + C.NOUT;
}
// Jarak pandang lookahead (titik garis tengah)
if (process.env.LOOK_NEAR) global.RA.CFG.SENSOR_TUNE.lookNear = Number(process.env.LOOK_NEAR);
// Tuning sensor opsional: horizon curvature dan skala normalisasi slip.
if (process.env.CURV_AHEAD) global.RA.CFG.SENSOR_TUNE.curvAhead = Number(process.env.CURV_AHEAD);
if (process.env.SLIP_NORM) global.RA.CFG.SENSOR_TUNE.slipNorm = Number(process.env.SLIP_NORM);
// Bobot reward shaping (js/config.js). Contoh:
//   W_SLIP=0.2 W_CP=4 node tools/headless.js 300 1
//   W_GAS=0.1 GAS_T0=0.7 node tools/headless.js 300 1   (bonus injak gas dalam)
//   GAS_CURV_T0=0 node tools/headless.js 300 1   (bonus gas juga di tikungan)
//   W_SPEED=0 W_GAS=0 W_SLIP=0 W_EDGE=0 W_CP=0 node tools/headless.js 300 1   (baseline)
for (const k of ['W_SPEED', 'W_GAS', 'GAS_T0', 'GAS_CURV_T0', 'W_SLIP', 'W_EDGE', 'W_CP']) {
  if (process.env[k] !== undefined) global.RA.CFG.FIT[k] = Number(process.env[k]);
}
if (process.env.CURRICULUM) {
  global.RA.CFG.CURRICULUM.on = process.env.CURRICULUM !== 'off';
}

for (const name of ['track', 'sensors', 'brain', 'car', 'sim', 'storage']) load(name);

const RA = global.RA;
const { TRACK_W, CELL, GW, GH, POP, DT, KMH } = RA.CFG;
const N = RA.Track.N;

// Grid occupancy dihitung ulang: jarak tiap sel ke polyline garis tengah.
(function buildGrid() {
  const pts = RA.Track.cl;
  const grid = RA.Track.grid;
  const r = TRACK_W / 2;
  const segs = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    return { ax: a.x, ay: a.y, dx, dy, len2: dx * dx + dy * dy || 1 };
  });
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
      let hit = 0;
      for (const s of segs) {
        let t = ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / s.len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = s.ax + t * s.dx - x, py = s.ay + t * s.dy - y;
        if (px * px + py * py <= r * r) { hit = 1; break; }
      }
      grid[gy * GW + gx] = hit;
    }
  }
})();

// sim.js memanggil Storage.save() tiap 5 generasi; jangan sentuh disk
RA.Storage.save = () => {};
RA.Storage.updateNote = () => {};
RA.Car.onSkid = () => {};

// ── jalankan ──
const targetGen = Number(process.argv[2] || 100);
const S = RA.Sim.state;

RA.Sim.resetRace(Array.from({ length: POP }, RA.Brain.random));

const gens = [];
let cur = { spdSum: 0, spdN: 0 };

const t0 = Date.now();
while (S.gen <= targetGen) {
  const genBefore = S.gen;
  const prevStep = S.stepCount;
  RA.Sim.simStep();

  if (S.gen === genBefore) {
    for (const c of S.cars) {
      if (!c.alive) continue;
      cur.spdSum += c.spd;
      cur.spdN++;
    }
  } else {
    // statistik generasi yang barusan selesai (S.lastGen diisi evolve)
    const last = S.lastGen;
    const dists = last.map(s => s.dist);
    const laps = last.map(s => s.laps);
    const lapKmh = Math.max(...last.map(s => s.lapKmh || 0));
    gens.push({
      gen: genBefore,
      slots: last,
      maxDist: Math.max(...dists),
      maxFit: Math.max(...last.map(s => s.fit)),
      laps: Math.max(...laps),
      lapCars: laps.filter(v => v > 0).length,
      fullCars: laps.filter(v => v >= 1).length,
      lapKmh,
      stepCount: prevStep + 1,
      kmh: cur.spdN ? (cur.spdSum / cur.spdN) * KMH : 0
    });
    if (process.env.TRACE) {
      const lo = Number(process.env.TRACE) || 0;
      if (genBefore >= lo) {
        console.log('gen ' + genBefore + ' | ' + last.map((s, i) =>
          '#' + i + ' d=' + s.dist.toFixed(0) +
          ' lap=' + s.laps +
          ' kmh=' + (s.lapKmh || 0).toFixed(0) +
          ' fit=' + s.fit.toFixed(0) +
          ' alive=' + (s.alive ? 1 : 0)
        ).join(' | '));
      }
    }
    cur = { spdSum: 0, spdN: 0 };
  }
}

const elapsed = (Date.now() - t0) / 1000;
const best = gens.reduce((m, g) => Math.max(m, g.maxDist), 0);
const lapGens = gens.filter(g => g.laps > 0).length;
const allCarsLap = gens.filter(g => g.fullCars === POP).length;
const timedOut = gens.filter(g => g.stepCount >= RA.CFG.MAX_STEPS).length;
const avgKmh = gens.reduce((a, g) => a + g.kmh, 0) / gens.length;

// rata-rata km/j lap tercepat, hanya dari generasi yang benar-benar punya lap
function tailLapSpeed(list) {
  const withLap = list.filter(g => g.lapKmh > 0);
  if (!withLap.length) return 0;
  return withLap.reduce((a, g) => a + g.lapKmh, 0) / withLap.length;
}

console.log('=== headless Racing AI ===');
console.log('gen:', targetGen, '| seed:', process.argv[3] || 12345, '| waktu:', elapsed.toFixed(1) + ' s');
console.log('jarak terbaik :', (best / N).toFixed(2), 'lap (', best.toFixed(0), 'titik )');
const firstLap = gens.find(g => g.laps > 0);
console.log('lap pertama   :', firstLap ? 'gen ' + firstLap.gen : '—');
console.log('gen ada lap   :', lapGens + '/' + gens.length,
            '| semua mobil lap:', allCarsLap + '/' + gens.length);
console.log('gen mentok ' + RA.CFG.MAX_STEPS + ' step:', timedOut + '/' + gens.length);
console.log('kecepatan rata-rata :', avgKmh.toFixed(1), 'km/j');
const bestLapKmh = isFinite(S.bestLap) ? (RA.Track.LEN / S.bestLap) * KMH : 0;
console.log('lap tercepat  :', isFinite(S.bestLap)
  ? S.bestLap + ' step (' + bestLapKmh.toFixed(0) + ' km/j)'
  : '—');
const tailLapKmh = tailLapSpeed(gens.slice(-25));
console.log('lap tercepat 25 gen terakhir (rata-rata):', tailLapKmh.toFixed(1), 'km/j');
console.log('slotBest per mobil  :', Array.from(S.slotBest, v => isFinite(v) ? (v / N).toFixed(2) : '—').join(' '));
const tail = gens.slice(-25);
const visAvg = tail.reduce((a, g) => a + g.maxDist, 0) / tail.length / N;
const fitAvg = tail.reduce((a, g) => a + g.maxFit, 0) / tail.length;
const tailCarLaps = Array.from({ length: POP }, (_, i) => {
  const v = tail.reduce((a, g) => a + (g.slots[i] ? g.slots[i].laps : 0), 0) / tail.length;
  return v.toFixed(2);
});
console.log('tampilan 25 gen terakhir (rata-rata jarak terjauh):', visAvg.toFixed(2), 'lap');
console.log('skor 25 gen terakhir (rata-rata, poin):', fitAvg.toFixed(0));
console.log('lap rata-rata per mobil (25 gen terakhir):', tailCarLaps.join(' '));

console.log('\ngen | jarak (lap) | lap | km/j | lap km/j | step');
const show = new Set([1, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, targetGen]);
for (const g of gens) {
  if (!show.has(g.gen)) continue;
  console.log(
    String(g.gen).padStart(3),
    '|', (g.maxDist / N).toFixed(2).padStart(6),
    '|', String(g.laps).padStart(3),
    '|', g.kmh.toFixed(0).padStart(4),
    '|', (g.lapKmh > 0 ? g.lapKmh.toFixed(0) : '—').padStart(8),
    '|', g.stepCount
  );
}
