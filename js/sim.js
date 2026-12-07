// ───────────────────────────── simulasi & evolusi ─────────────────────────────
// State balapan global (RA.Sim.state), timer checkpoint, satu langkah simulasi,
// dan seleksi generasi. Tiap mobil punya otak + garis keturunannya sendiri.
(function (RA) {
"use strict";

const {
  N_CP, CP_BONUS, LAP_BONUS, POP, MAX_STEPS, COLORS, NAMES,
  SIGMAS, MUT_RATE, LAP_SCORE_W
} = RA.CFG;
const { clamp } = RA.util;
const { cl, N, CP, nearestIdx } = RA.Track;

const state = {
  cars: [],
  gen: 1,
  stepCount: 0,
  bestEver: -Infinity,                   // jarak terbaik (HUD & sparkline)
  bestScore: -Infinity,                  // skor terbaik global
  bestSector: new Float64Array(N_CP).fill(Infinity), // rekor waktu sektor (langkah)
  bestLap: Infinity,                     // rekor lap penuh (langkah)
  bestLapName: '',                       // mobil yang memegang rekor lap
  bestLapColor: '#fff',
  lastLap: Infinity,                     // lap terakhir yang baru selesai
  lastLapName: '',
  lastLapColor: '#fff',
  lapFlash: 0,                           // kilau HUD saat rekor lap dipecahkan
  cpFlash: new Float32Array(N_CP),       // kilau saat rekor sektor dipecahkan
  slotBest: new Float64Array(POP).fill(-Infinity), // fitness terbaik tiap mobil
  bestBrains: new Array(POP).fill(null),           // otak terbaik tiap mobil
  slotStall: new Int32Array(POP),                  // generasi tanpa kemajuan per mobil
  carBestLap: new Float64Array(POP).fill(Infinity),// rekor lap tiap mobil (lintas generasi)
  carLastLap: new Float64Array(POP).fill(Infinity),// lap terakhir tiap mobil
  carLapFlash: new Float32Array(POP),              // kilau kartu saat rekor mobil dipecahkan
  hist: []                               // jarak maksimum per generasi
};

function makeCars(brains) {
  const out = [];
  for (let i = 0; i < POP; i++) {
    // semua mobil start sedikit di belakang garis start, berurutan
    const base = (N - 4 - i * 4 + N) % N;
    const p = cl[base], q = cl[(base + 1) % N];
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    const lat = (i % 2 === 0 ? -1 : 1) * 9;
    const nx = Math.cos(ang + Math.PI / 2), ny = Math.sin(ang + Math.PI / 2);
    out.push({
      x: p.x + nx * lat, y: p.y + ny * lat,
      psi: ang, vx: 0, vy: 0, r: 0, slip: 0, spd: 0,
      brain: brains[i], color: COLORS[i], name: NAMES[i],
      slot: i,            // index tetap untuk rekor lap per mobil di state
      idx: base, dist: 0, alive: true,
      sensors: null, marks: [null, null],
      cpPtr: 0,           // checkpoint berikutnya (index di CP[])
      lastCpStep: 0,      // langkah saat checkpoint terakhir dilewati
      lapStartStep: -1,   // langkah saat melintasi start/finish (awal lap)
      bestLap: Infinity,  // lap tercepat mobil ini pada generasi berjalan
      laps: 0,            // jumlah lap selesai pada generasi berjalan
      bonus: 0, score: 0
    });
  }
  return out;
}

function resetRace(brains) {
  state.cars = makeCars(brains);
  state.stepCount = 0;
}

// ── checkpoint sebagai timer: bonus kalau sektor/lap lebih cepat dari rekor ──
function bonusGain(prev, t, maxBonus) {
  if (t >= prev) return 0;                       // tidak lebih cepat → tidak dapat apa-apa
  if (!isFinite(prev)) return maxBonus * .5;     // rekor pertama (belum ada pembanding)
  const gain = (prev - t) / prev;                // 0..1, makin besar makin cepat
  return maxBonus * (.35 + .65 * clamp(gain / .20, 0, 1));
}

// skor live (HUD & juara sesaat): jarak + bonus kecepatan + bonus best lap
function lapFitOf(car) {
  return isFinite(car.bestLap)
    ? LAP_SCORE_W * clamp(1 - car.bestLap / MAX_STEPS, 0, 1)
    : 0;
}

function scoreOf(car) {
  return car.dist + car.bonus + lapFitOf(car);
}

// fitness stabil antar-generasi untuk memilih otak tiap mobil. Bonus rekor
// bergantung era (rekor makin cepat → bonus makin kecil), jadi tidak dipakai
// saat membandingkan generasi; best lap tetap masuk lewat lapFitOf.
function fitnessOf(car) {
  return car.dist + lapFitOf(car);
}

function crossCp(car) {
  const S = state;
  const k = car.cpPtr;
  const secT = S.stepCount - car.lastCpStep;     // waktu sejak checkpoint sebelumnya
  car.lastCpStep = S.stepCount;

  if (k === 0) {
    // garis start/finish: tutup lap sebelumnya, mulai timer lap baru
    if (car.lapStartStep >= 0) {
      const lapT = S.stepCount - car.lapStartStep;
      car.bonus += bonusGain(S.bestLap, lapT, LAP_BONUS);
      car.laps++;
      if (lapT < car.bestLap) car.bestLap = lapT;

      // rekor + lap terakhir per mobil (dipakai kartu HUD masing-masing)
      S.carLastLap[car.slot] = lapT;
      if (lapT < S.carBestLap[car.slot]) {
        S.carBestLap[car.slot] = lapT;
        S.carLapFlash[car.slot] = 90;
      }

      // lap terakhir (HUD) selalu diperbarui
      S.lastLap = lapT;
      S.lastLapName = car.name;
      S.lastLapColor = car.color;

      if (lapT < S.bestLap) {
        S.bestLap = lapT;
        S.bestLapName = car.name;
        S.bestLapColor = car.color;
        S.cpFlash[0] = 60;
        S.lapFlash = 90;
      }
    }
    car.lapStartStep = S.stepCount;
  } else {
    car.bonus += bonusGain(S.bestSector[k], secT, CP_BONUS);
    if (secT < S.bestSector[k]) { S.bestSector[k] = secT; S.cpFlash[k] = 45; }
  }
  car.score = scoreOf(car);
}

// fisika mobil + progres sepanjang garis tengah + checkpoint
function stepCar(car) {
  RA.Car.step(car);
  if (!car.alive) return;

  const oldIdx = car.idx;
  const ni = nearestIdx(car);
  let d = ni - oldIdx;
  if (d > N / 2) d -= N;
  if (d < -N / 2) d += N;
  car.dist += d;
  car.idx = ni;

  // checkpoint yang terlewati ke depan → catat waktu sektor
  if (d > 0) {
    for (let s = 1; s <= d; s++) {
      if ((oldIdx + s) % N === CP[car.cpPtr]) {
        crossCp(car);
        car.cpPtr = (car.cpPtr + 1) % N_CP;
      }
    }
  }
  car.score = scoreOf(car);
}

function simStep() {
  const S = state;
  let alive = 0;
  for (const c of S.cars) {
    if (c.alive) { stepCar(c); if (c.alive) alive++; }
  }
  S.stepCount++;
  if (alive === 0 || S.stepCount >= MAX_STEPS) evolve();
}

// ───────────────────────────── evolusi ─────────────────────────────
function evolve() {
  const S = state;
  for (const c of S.cars) c.score = scoreOf(c);

  // tiap mobil dinilai sendiri: simpan otak terbaiknya sendiri
  let maxDist = -Infinity;
  for (let i = 0; i < POP; i++) {
    const c = S.cars[i];
    if (c.dist > maxDist) maxDist = c.dist;

    const fit = fitnessOf(c);
    if (fit > S.slotBest[i] + 1e-6) {
      S.slotBest[i] = fit;
      S.bestBrains[i] = Float32Array.from(c.brain);
      S.slotStall[i] = 0;
    } else {
      S.slotStall[i]++;
    }
    if (c.score > S.bestScore) S.bestScore = c.score;
  }

  if (maxDist > S.bestEver) S.bestEver = maxDist;

  S.hist.push(Math.max(0, maxDist));
  if (S.hist.length > 240) S.hist.shift();

  S.gen++;
  if (S.gen % 5 === 0) RA.Storage.save();

  // generasi berikutnya: tiap mobil mulai dari otaknya sendiri lalu mutasi.
  // Makin lama tak maju, makin besar langkah mutasinya (maks 3×).
  const brains = [];
  for (let i = 0; i < POP; i++) {
    const boost = Math.min(3, 1 + S.slotStall[i] / 40);
    const base = S.bestBrains[i] || S.cars[i].brain;   // fallback bila belum tersimpan
    const b = Float32Array.from(base);
    brains.push(RA.Brain.mutate(b, MUT_RATE, SIGMAS[i] * boost));
  }
  resetRace(brains);
}

// ───────────────────────────── reset rekor ─────────────────────────────
function clearRecords() {
  const S = state;
  S.bestScore = -Infinity;
  S.bestLap = Infinity;
  S.bestLapName = '';
  S.bestLapColor = '#fff';
  S.lastLap = Infinity;
  S.lastLapName = '';
  S.lastLapColor = '#fff';
  S.lapFlash = 0;
  S.bestSector.fill(Infinity);
  S.cpFlash.fill(0);
  S.carBestLap.fill(Infinity);
  S.carLastLap.fill(Infinity);
  S.carLapFlash.fill(0);
}

// reset penuh dari tombol Reset (localStorage dihapus oleh main.js)
function resetTraining() {
  const S = state;
  S.gen = 1;
  S.bestEver = -Infinity;
  S.hist.length = 0;
  S.slotBest.fill(-Infinity);
  S.bestBrains.fill(null);
  S.slotStall.fill(0);
  clearRecords();
}

RA.Sim = { state, makeCars, resetRace, crossCp, simStep, evolve, scoreOf, fitnessOf, clearRecords, resetTraining };

})(window.RA = window.RA || {});
