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
if (process.env.CP_REWARD) global.RA.CFG.CP_REWARD = Number(process.env.CP_REWARD);
if (process.env.LAP_REWARD) global.RA.CFG.LAP_REWARD = Number(process.env.LAP_REWARD);
if (process.env.LAP_FIT_BONUS) global.RA.CFG.LAP_FIT_BONUS = Number(process.env.LAP_FIT_BONUS);
if (process.env.LAP_REF_KMH) global.RA.CFG.LAP_REF_KMH = Number(process.env.LAP_REF_KMH);
if (process.env.LAP_SPEED_CAP) global.RA.CFG.LAP_SPEED_CAP = Number(process.env.LAP_SPEED_CAP);
if (process.env.CRASH_PEN) global.RA.CFG.CRASH_PEN = Number(process.env.CRASH_PEN);
if (process.env.CAR_HIT_PEN) global.RA.CFG.CAR_HIT_PEN = Number(process.env.CAR_HIT_PEN);
if (process.env.CAR_HIT_R) global.RA.CFG.CAR_HIT_R = Number(process.env.CAR_HIT_R);
if (process.env.HIT_CD) global.RA.CFG.HIT_CD = Number(process.env.HIT_CD);
if (process.env.HIT_GRACE) global.RA.CFG.HIT_GRACE = Number(process.env.HIT_GRACE);
if (process.env.HIT_GATE) global.RA.CFG.HIT_GATE = process.env.HIT_GATE;
if (process.env.SLOW_KMH) global.RA.CFG.SLOW_KMH = Number(process.env.SLOW_KMH);
if (process.env.SLOW_STEPS) global.RA.CFG.SLOW_STEPS = Number(process.env.SLOW_STEPS);
if (process.env.SLOW_PEN) global.RA.CFG.SLOW_PEN = Number(process.env.SLOW_PEN);
if (process.env.SLOW_GATE) global.RA.CFG.SLOW_GATE = process.env.SLOW_GATE;
if (process.env.PACE_W) global.RA.CFG.PACE_W = Number(process.env.PACE_W);
if (process.env.SEC_REWARD) global.RA.CFG.SEC_REWARD = Number(process.env.SEC_REWARD);
if (process.env.SEC_W) global.RA.CFG.SEC_W = Number(process.env.SEC_W);
if (process.env.SEC_BASE_KMH) global.RA.CFG.SEC_BASE_KMH = Number(process.env.SEC_BASE_KMH);
if (process.env.SEC_REF_KMH) global.RA.CFG.SEC_REF_KMH = Number(process.env.SEC_REF_KMH);
if (process.env.SEC_CAP) global.RA.CFG.SEC_CAP = Number(process.env.SEC_CAP);
if (process.env.SEC_GATE) global.RA.CFG.SEC_GATE = process.env.SEC_GATE;
for (const k of ['CORNER_K', 'CORNER_ANG', 'CORNER_PEAK', 'CORNER_GAP', 'EXIT_AFTER', 'EXIT_REWARD',
                 'EXIT_W', 'EXIT_BASE_KMH', 'EXIT_REF_KMH', 'EXIT_CAP']) {
  if (process.env[k]) global.RA.CFG[k] = Number(process.env[k]);
}
if (process.env.EXIT_GATE) global.RA.CFG.EXIT_GATE = process.env.EXIT_GATE;
if (process.env.ZIG_W) global.RA.CFG.ZIG_W = Number(process.env.ZIG_W);
if (process.env.P1_REWARD) global.RA.CFG.P1_REWARD = Number(process.env.P1_REWARD);
if (process.env.POS_W) global.RA.CFG.POS_W = Number(process.env.POS_W);
if (process.env.IMMIGRANT) global.RA.CFG.IMMIGRANT = Number(process.env.IMMIGRANT);
if (process.env.MAX_STEPS) global.RA.CFG.MAX_STEPS = Number(process.env.MAX_STEPS);
if (process.env.START_V) global.RA.CFG.START_V = Number(process.env.START_V);
if (process.env.SENSE_LEN) global.RA.CFG.SENSE_LEN = Number(process.env.SENSE_LEN);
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
}
if (process.env.TRACK_W) global.RA.CFG.TRACK_W = Number(process.env.TRACK_W);
if (process.env.NHID) {
  const C = global.RA.CFG;
  C.NHID = Number(process.env.NHID);
  C.NW = C.NIN * C.NHID + C.NHID + C.NHID * C.NOUT + C.NOUT;
}
if (process.env.SENSE_EXTRA) {
  // none | lead | side | preview | both. Jumlah input tambahan harus sama dengan
  // EXTRA_N di js/config.js, kalau tidak NW dan layout bobot jadi meleset.
  const C = global.RA.CFG;
  const extra = { none: 0, lead: 1, side: 2, preview: 2, both: 4 };
  C.SENSE_EXTRA = process.env.SENSE_EXTRA;
  C.NIN = 10 + (extra[C.SENSE_EXTRA] || 0);
  C.NW = C.NIN * C.NHID + C.NHID + C.NHID * C.NOUT + C.NOUT;
}
if (process.env.LEAD_RANGE) global.RA.CFG.LEAD_RANGE = Number(process.env.LEAD_RANGE);
if (process.env.LEAD_SIDE) global.RA.CFG.LEAD_SIDE = Number(process.env.LEAD_SIDE);
if (process.env.LEAD_SPD_REF) global.RA.CFG.LEAD_SPD_REF = Number(process.env.LEAD_SPD_REF);
if (process.env.LEAD_GATE) global.RA.CFG.LEAD_GATE = process.env.LEAD_GATE;
if (process.env.PREVIEW_ANG) global.RA.CFG.PREVIEW_ANG = Number(process.env.PREVIEW_ANG);
if (process.env.SIDE_LEN) global.RA.CFG.SIDE_LEN = Number(process.env.SIDE_LEN);
if (process.env.NIN) {
  const C = global.RA.CFG;
  C.NIN = Number(process.env.NIN);
  C.NW = C.NIN * C.NHID + C.NHID + C.NHID * C.NOUT + C.NOUT;
}

for (const name of ['track', 'brain', 'car', 'sim', 'storage']) load(name);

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
    const leadIdx = dists.indexOf(Math.max(...dists));
    const lead = last[leadIdx];
    gens.push({
      gen: genBefore,
      slots: last,
      maxDist: Math.max(...dists),
      laps: Math.max(...laps),
      lapCars: laps.filter(v => v > 0).length,
      fullCars: laps.filter(v => v >= 1).length,
      lapKmh,
      stepCount: prevStep + 1,
      kmh: cur.spdN ? (cur.spdSum / cur.spdN) * KMH : 0,
      leadZig: lead.dist > 1 ? (lead.zig || 0) / lead.dist : 0
    });
    if (process.env.TRACE) {
      const lo = Number(process.env.TRACE) || 0;
      if (genBefore >= lo) {
        console.log('gen ' + genBefore + ' | ' + last.map((s, i) =>
          '#' + i + ' d=' + s.dist.toFixed(0) +
          ' lap=' + s.laps +
          ' kmh=' + (s.lapKmh || 0).toFixed(0) +
          ' fit=' + s.fit.toFixed(0) +
          ' sec=' + (s.secPts || 0).toFixed(0) +
          ' alive=' + (s.pen ? 0 : 1)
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
const tailCarLaps = Array.from({ length: POP }, (_, i) => {
  const v = tail.reduce((a, g) => a + (g.slots[i] ? g.slots[i].laps : 0), 0) / tail.length;
  return v.toFixed(2);
});
console.log('tampilan 25 gen terakhir (rata-rata jarak terjauh):', visAvg.toFixed(2), 'lap');
console.log('lap rata-rata per mobil (25 gen terakhir):', tailCarLaps.join(' '));
const tailPos = tail.reduce((a, g) => a + g.slots.reduce((b, s) => b + (s.posPts || 0), 0) / POP, 0) / tail.length;
console.log('reward posisi 25 gen terakhir (rata-rata per mobil):', tailPos.toFixed(1), 'poin');
const tailSec = tail.reduce((a, g) => a + g.slots.reduce((b, s) => b + (s.secPts || 0), 0) / POP, 0) / tail.length;
console.log('poin kecepatan sektor 25 gen terakhir (rata-rata per mobil):', tailSec.toFixed(1), 'poin');
const tailExit = tail.reduce((a, g) => a + g.slots.reduce((b, s) => b + (s.exitPts || 0), 0) / POP, 0) / tail.length;
console.log('poin keluar tikungan 25 gen terakhir (rata-rata per mobil):', tailExit.toFixed(1), 'poin');
let exN = 0, exS = 0;
for (const g of tail) for (const s of g.slots) { exN += s.exitN || 0; exS += s.exitSum || 0; }
console.log('kecepatan keluar tikungan 25 gen terakhir (rata-rata, semua mobil):', (exN ? exS / exN : 0).toFixed(1),
            'km/j | tikungan:', RA.Track.CORNERS.length, '| titik keluar:', RA.Track.EXITS.join(','));
const tailHit = tail.reduce((a, g) => a + g.slots.reduce((b, s) => b + (s.hits || 0), 0) / POP, 0) / tail.length;
console.log('penalti tabrakan 25 gen terakhir (rata-rata per mobil):', tailHit.toFixed(1), 'poin');
const tailSlow = tail.reduce((a, g) => a + g.slots.reduce((b, s) => b + (s.slow || 0), 0) / POP, 0) / tail.length;
console.log('penalti lambat 25 gen terakhir (rata-rata per mobil):', tailSlow.toFixed(1), 'poin');
// zigzag = osilasi setir (sudah dihaluskan) per satuan jarak; penalti per lap
// = zig × ZIG_W × N. Makin kecil, makin mulus jalur mobil.
const tailZig = tail.reduce((a, g) => a + g.slots.reduce(
  (b, s) => b + (s.dist > 1 ? (s.zig || 0) / s.dist : 0), 0) / POP, 0) / tail.length;
console.log('zigzag 25 gen terakhir (Δsetir halus per jarak):', tailZig.toFixed(4),
            '| penalti ~' + (tailZig * RA.CFG.ZIG_W * N).toFixed(1), 'poin/lap');
const leadZigAvg = tail.reduce((a, g) => a + (g.leadZig || 0), 0) / tail.length;
console.log('zigzag pemimpin 25 gen terakhir:', leadZigAvg.toFixed(4));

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
