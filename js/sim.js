// ───────────────────────────── simulasi & evolusi ─────────────────────────────
// State balapan global (RA.Sim.state), timer checkpoint/lap, satu langkah
// simulasi, dan seleksi generasi.
//
// Baseline fitness = jarak tempuh (titik garis tengah) ditambah reward shaping
// kecil dari blok FIT (js/config.js): bonus kecepatan saat maju, penalti slip,
// penalti tepi, dan bonus checkpoint. Semua suku memakai satuan poin yang sama,
// jadi fitness tidak bisa didominasi salah satu komponen. Mati karena keluar
// aspal tidak dihukum; episode berhenti karena mobil tidak bisa lagi maju.
(function (RA) {
"use strict";

const {
  N_CP, POP, MAX_STEPS, STALL_STEPS, COLORS, NAMES, KMH, START_V,
  SIGMAS, SIGMAS_AFTER, SIGMAS_ADAPT, MUT_RATE, XOVER, MIGRATE, IMMIGRANT,
  RESTART_GENS, RESTART_N
} = RA.CFG;
const { cl, N, CP, LEN, nearestIdx } = RA.Track;

const state = {
  cars: [],
  gen: 1,
  stepCount: 0,
  progressMark: 0,                       // jarak terjauh generasi berjalan
  stallSteps: 0,                         // langkah tanpa kemajuan jarak

  bestEver: -Infinity,                   // jarak terbaik (HUD & sparkline)
  bestScore: -Infinity,                  // skor terbaik global (sekarang = jarak)
  champBrain: null,                      // otak juara (disalin tanpa mutasi setelah ada lap)
  champFit: -Infinity,
  champSlot: 0,                          // slot start asal juara (penting: start beda per slot)
  champStarted: false,                   // sudah pernah masuk mode juara?
  champWarmup: 0,                        // 1 gen uji juara di semua slot
  noImprove: 0,                          // generasi berturut tanpa rekor fitness
  lastGen: [],                           // snapshot hasil generasi terakhir (debug/headless)

  bestSector: new Float64Array(N_CP).fill(Infinity), // rekor waktu sektor (langkah)
  bestLap: Infinity,                     // rekor lap penuh (langkah)
  bestLapName: '',                       // mobil yang memegang rekor lap
  bestLapColor: '#fff',
  lastLap: Infinity,                     // lap terakhir yang baru selesai
  lastLapName: '',
  lastLapColor: '#fff',
  lapFlash: 0,                           // kilau HUD saat rekor lap dipecahkan
  cpFlash: new Float32Array(N_CP),       // kilau saat rekor sektor dipecahkan

  // Populasi generasi berikutnya: otak terbaik tiap garis + juara.
  nextBrains: new Array(POP).fill(null),           // populasi yang dijalankan berikutnya
  slotBest: new Float64Array(POP).fill(-Infinity), // fitness terbaik tiap garis (= jarak)
  bestBrains: new Array(POP).fill(null),           // otak terbaik tiap garis
  slotStall: new Int32Array(POP),                  // generasi tanpa kemajuan per garis
  // elit per slot yang SUDAH terbukti menyelesaikan lap. Posisi start tiap slot
  // berbeda, jadi otak juara belum tentu berhasil di slot lain; elit ini
  // beradaptasi dengan spawn slotnya sendiri.
  slotElite: new Array(POP).fill(null),
  slotEliteFit: new Float64Array(POP).fill(-Infinity),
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
      psi: ang, vx: START_V, vy: 0, r: 0, slip: 0, spd: START_V,
      brain: brains[i], color: COLORS[i], name: NAMES[i],
      slot: i,            // index tetap untuk rekor lap per mobil di state
      idx: base, dist: 0, alive: true,
      marks: [null, null],
      cpPtr: 0,           // checkpoint berikutnya (index di CP[])
      lastCpStep: 0,      // langkah saat checkpoint terakhir dilewati
      lapStartStep: -1,   // langkah saat melintasi start/finish (awal lap)
      bestLap: Infinity,  // lap tercepat mobil ini pada generasi berjalan
      laps: 0,            // jumlah lap selesai pada generasi berjalan
      stepsAlive: 0,      // langkah selama mobil masih di aspal (statistik)
      fit: 0,             // fitness ber-shaping (jarak + FIT), dipilih evolve()
      score: 0
    });
  }
  return out;
}

function resetRace(brains) {
  state.nextBrains = brains;
  state.cars = makeCars(brains);
  state.stepCount = 0;
  state.progressMark = 0;
  state.stallSteps = 0;
}

// ── skor ──
// Skor HUD dan fitness seleksi sengaja identik supaya apa yang terlihat = apa
// yang dipilih evolusi. Basisnya jarak tempuh; FIT menambah/mengurangi sedikit.
function scoreOf(car) {
  return car.fit;
}

function fitnessOf(car) {
  return car.fit;
}

// Skala bonus kecepatan dari curriculum. Dibaca saat dipanggil (bukan
// didestrukturisasi saat load) supaya jadwal per generasi dan override env
// headless benar-benar berlaku. Skala hanya boleh naik (lihat config.js).
function speedScale() {
  const cur = RA.CFG.CURRICULUM;
  if (!cur || !cur.on) return 1;
  for (const s of cur.steps) if (state.gen <= s.gen) return s.speedScale;
  return 1;
}

// kecepatan rata-rata sebuah lap (langkah → km/j). 0 bila belum ada lap.
// Hanya statistik/HUD, bukan bagian dari skor.
function lapKmh(lapT) {
  return isFinite(lapT) && lapT > 0 ? (LEN / lapT) * KMH : 0;
}

// Checkpoint lewat: catat waktu sektor, tutup lap di start/finish, dan bayar
// bonus progres. Bonus checkpoint mencegah mobil berputar di tempat untuk
// farming bonus kecepatan (blueprint bagian 4).
function crossCp(car) {
  const S = state;
  const k = car.cpPtr;
  const secT = S.stepCount - car.lastCpStep;     // waktu sejak checkpoint sebelumnya
  car.lastCpStep = S.stepCount;

  if (k === 0) {
    // garis start/finish: tutup lap sebelumnya, mulai timer lap baru
    if (car.lapStartStep >= 0) {
      const lapT = S.stepCount - car.lapStartStep;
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
    if (secT < S.bestSector[k]) { S.bestSector[k] = secT; S.cpFlash[k] = 45; }
  }
  car.fit += RA.CFG.FIT.W_CP;               // bonus progres (bukan penalti)
  car.score = scoreOf(car);
}

// fisika mobil + progres sepanjang garis tengah + checkpoint
function stepCar(car) {
  car.stepsAlive++;
  RA.Car.step(car);
  if (!car.alive) {
    car.score = scoreOf(car);
    return;
  }

  const oldIdx = car.idx;
  const ni = nearestIdx(car);
  let d = ni - oldIdx;
  if (d > N / 2) d -= N;
  if (d < -N / 2) d += N;
  car.dist += d;
  car.idx = ni;

  // checkpoint yang terlewati ke depan → catat waktu sektor + bonus progres
  if (d > 0) {
    for (let s = 1; s <= d; s++) {
      if ((oldIdx + s) % N === CP[car.cpPtr]) {
        crossCp(car);
        car.cpPtr = (car.cpPtr + 1) % N_CP;
      }
    }
  }

  // basis skor: kemajuan nyata sepanjang garis tengah (satuan poin)
  car.fit += d;

  // ── reward shaping (semua suku dalam satuan poin garis tengah) ──
  // Bonus kecepatan hanya dibayar saat mobil benar-benar maju (d > 0), jadi
  // berputar di tempat tidak bisa farming. Penalti dikalikan v sehingga nol
  // saat mobil diam — mobil yang berhenti tidak boleh mengalahkan mobil yang
  // maju lalu keluar aspal.
  const F = RA.CFG.FIT;
  const m = RA.Sensors.measure(car);
  const v = m.speed01;
  const edge = Math.max(0, Math.abs(m.offset) - F.EDGE_T0);
  const advance = d > 0 ? d : 0;
  car.fit += F.W_SPEED * speedScale() * v * advance
           - F.W_SLIP * Math.abs(m.heading) * v
           - F.W_EDGE * edge * v;

  // Bonus injak gas dalam: gas+ = (gas-GAS_T0)+/(1-GAS_T0), jadi nol sampai
  // 70% dan 1 pada gas penuh. `straight` mematikan bonus saat tikungan di depan,
  // supaya otak tidak belajar gas mentok sampai keluar aspal. Digerbang advance
  // dan dikalikan v seperti bonus kecepatan, supaya gas mentok di tempat tidak
  // menghasilkan poin.
  const gasOver = F.GAS_T0 < 1
    ? Math.max(0, (car.act.gas - F.GAS_T0) / (1 - F.GAS_T0))
    : 0;
  const straight = F.GAS_CURV_T0 > 0
    ? Math.max(0, 1 - Math.abs(m.curvature) / F.GAS_CURV_T0)
    : 1;
  car.fit += F.W_GAS * gasOver * straight * v * advance;
  car.score = scoreOf(car);
}

function simStep() {
  const S = state;
  let alive = 0, maxDist = -Infinity;
  for (const c of S.cars) {
    if (c.alive) { stepCar(c); if (c.alive) alive++; }
    if (c.dist > maxDist) maxDist = c.dist;
  }

  // akhir generasi: semua mati, kehabisan langkah, atau macet (tidak ada mobil
  // yang menambah jarak selama STALL_STEPS). Kasus terakhir mencegah mobil yang
  // berputar di tempat menghabiskan 5200 langkah penuh.
  if (maxDist > S.progressMark) { S.progressMark = maxDist; S.stallSteps = 0; }
  else S.stallSteps++;

  S.stepCount++;
  if (alive === 0 || S.stepCount >= MAX_STEPS || S.stallSteps >= STALL_STEPS) evolve();
}

// ───────────────────────────── evolusi: penemuan + juara ─────────────────────────────
function evolve() {
  const S = state;
  let maxDist = -Infinity;

  for (const c of S.cars) {
    c.score = scoreOf(c);
    if (c.dist > maxDist) maxDist = c.dist;
    if (c.score > S.bestScore) S.bestScore = c.score;
  }
  // snapshot untuk debug/headless (mobil lama akan diganti resetRace)
  S.lastGen = S.cars.map(c => ({
    dist: c.dist, laps: c.laps, fit: fitnessOf(c), steps: c.stepsAlive,
    lapT: c.bestLap, lapKmh: lapKmh(c.bestLap), alive: c.alive
  }));

  // tiap garis mencatat otaknya sendiri; juara mencatat yang terbaik semesta
  let improved = false;
  for (let i = 0; i < POP; i++) {
    const c = S.cars[i];
    const fit = fitnessOf(c);
    if (fit > S.slotBest[i] + 1e-6) {
      S.slotBest[i] = fit;
      S.bestBrains[i] = Float32Array.from(c.brain);
      S.slotStall[i] = 0;
    } else {
      S.slotStall[i]++;
    }
    // elit slot hanya diambil dari mobil yang benar-benar menyelesaikan lap
    if (c.laps > 0 && fit > S.slotEliteFit[i] + 1e-6) {
      S.slotEliteFit[i] = fit;
      S.slotElite[i] = Float32Array.from(c.brain);
    }
    if (fit > S.champFit + 1e-6) {
      S.champFit = fit;
      S.champBrain = Float32Array.from(c.brain);
      S.champSlot = c.slot;
      improved = true;
    }
  }
  if (improved) S.noImprove = 0; else S.noImprove++;

  // Mode juara baru aktif setelah ada mobil yang BENAR-BENAR menyelesaikan lap
  // pada generasi ini. Jangan memakai bestEver lama dari save: otak tersimpan
  // bisa saja sudah tidak sanggup lap lagi.
  if (!S.champStarted && S.cars.some(c => c.laps > 0)) {
    S.champStarted = true;
    S.champWarmup = 1;
  }

  if (maxDist > S.bestEver) S.bestEver = maxDist;
  S.hist.push(Math.max(0, maxDist));
  if (S.hist.length > 240) S.hist.shift();

  S.gen++;

  // Fase penemuan: sebelum ada mobil yang menyelesaikan satu lap, semua garis
  // menjelajah sendiri-sendiri.
  const champMode = S.champStarted && S.champBrain;
  const brains = [];

  // Penemuan macet: buang garis terlemah dan mulai ulang dari otak acak.
  // Garis terbaik tetap hidup, jadi kemajuan yang sudah ada tidak hilang.
  const restart = new Set();
  if (!champMode && RESTART_N > 0 && S.noImprove >= RESTART_GENS) {
    const order = Array.from({ length: POP }, (_, i) => i)
      .sort((a, b) => S.slotBest[a] - S.slotBest[b]);
    for (const i of order.slice(0, Math.min(RESTART_N, POP - 1))) {
      restart.add(i);
      S.bestBrains[i] = null;
      S.slotBest[i] = -Infinity;
      S.slotStall[i] = 0;
    }
    S.noImprove = 0;
  }

  for (let i = 0; i < POP; i++) {
    if (champMode && i === S.champSlot) {
      // juara selalu tampil tanpa mutasi DI SLOT YANG SAMA dengan saat ia
      // mencetak rekor: posisi start tiap slot berbeda, jadi memindahkan otak
      // ke slot lain bisa membuatnya gagal padahal otaknya sama.
      brains.push(Float32Array.from(S.champBrain));
      continue;
    }

    if (champMode) {
      // Elit slot = otak yang sudah terbukti lap DI SLOT INI. Selama slot belum
      // punya elit, pinjam elit slot yang lateral start-nya sama (i ± 2) atau
      // juara. Setelah punya elit sendiri, cukup mutasi kecil.
      const elite = S.slotElite[i] || S.slotElite[i ^ 2] || null;
      const base = elite || S.champBrain;

      // Tiap generasi genap: jalankan elit APA ADANYA di semua slot. Ini (a)
      // menjamin mobil yang sudah bisa lap tetap tampil, dan (b) menguji elit
      // pinjaman di slot yang belum punya elit — kalau cocok, slot itu langsung
      // mengunci elitnya sendiri. Generasi ganjil tetap bereksplorasi.
      if (S.champWarmup > 0 || (S.gen & 1) === 0) {
        brains.push(Float32Array.from(base));
        continue;
      }

      const sigma = (elite ? SIGMAS_AFTER[i] : SIGMAS_ADAPT[i])
                  * Math.min(2, 1 + S.noImprove / 60);
      if (Math.random() < IMMIGRANT) {
        brains.push(RA.Brain.random());
      } else {
        brains.push(RA.Brain.mutate(Float32Array.from(base), MUT_RATE, sigma));
      }
      continue;
    }

    if (restart.has(i)) { brains.push(RA.Brain.random()); continue; }

    // fase penemuan: mulai dari otak terbaik garis ini, sesekali menumpang juara
    // atau kawin silang dengan garis lain. Makin lama mandek, mutasi makin besar.
    const boost = Math.min(2, 1 + S.slotStall[i] / 30);
    let base = S.bestBrains[i] || S.cars[i].brain;
    if (Math.random() < MIGRATE && S.champBrain) {
      base = S.champBrain;
    } else if (Math.random() < XOVER) {
      let donor = -1;
      for (let k = 0; k < POP; k++) {
        if (k === i || !S.bestBrains[k]) continue;
        if (donor < 0 || S.slotBest[k] > S.slotBest[donor]) donor = k;
      }
      if (donor >= 0) base = RA.Brain.crossover(base, S.bestBrains[donor]);
    }

    if (Math.random() < IMMIGRANT) {
      brains.push(RA.Brain.random());
    } else {
      brains.push(RA.Brain.mutate(Float32Array.from(base), MUT_RATE, SIGMAS[i] * boost));
    }
  }

  if (S.champWarmup > 0) S.champWarmup--;
  resetRace(brains);
  if (S.gen % 5 === 0) RA.Storage.save();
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
  S.champBrain = null;
  S.champFit = -Infinity;
  S.champSlot = 0;
  S.champStarted = false;
  S.champWarmup = 0;
  S.noImprove = 0;
  S.hist.length = 0;
  S.slotBest.fill(-Infinity);
  S.bestBrains.fill(null);
  S.slotStall.fill(0);
  S.slotElite.fill(null);
  S.slotEliteFit.fill(-Infinity);
  S.nextBrains.fill(null);
  clearRecords();
}

RA.Sim = { state, makeCars, resetRace, crossCp, simStep, evolve, scoreOf, fitnessOf, clearRecords, resetTraining };

})(window.RA = window.RA || {});
