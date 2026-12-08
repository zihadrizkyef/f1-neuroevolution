// ───────────────────────────── simulasi & evolusi ─────────────────────────────
// State balapan global (RA.Sim.state), timer checkpoint, satu langkah simulasi,
// dan seleksi generasi. Tiap mobil punya garis keturunan, ditambah satu juara
// global yang selalu diturunkan tanpa mutasi setelah ada lap.
(function (RA) {
"use strict";

const {
  N_CP, CP_REWARD, LAP_REWARD, LAP_FIT_BONUS, LAP_REF_KMH, LAP_SPEED_CAP,
  SEC_REWARD, SEC_W, SEC_BASE_KMH, SEC_REF_KMH, SEC_CAP, SEC_GATE,
  CRASH_PEN, PACE_W, ZIG_W, P1_REWARD, POS_W,
  EXIT_REWARD, EXIT_W, EXIT_BASE_KMH, EXIT_REF_KMH, EXIT_CAP, EXIT_GATE,
  CAR_HIT_R, CAR_HIT_PEN, HIT_CD, HIT_GRACE, HIT_GATE,
  SLOW_KMH, SLOW_STEPS, SLOW_PEN, SLOW_GATE,
  POP, MAX_STEPS, STALL_STEPS, COLORS, NAMES, KMH, START_V,
  LEAD_RANGE, LEAD_SIDE, LEAD_SPD_REF, LEAD_GATE,
  SIGMAS, SIGMAS_AFTER, SIGMAS_ADAPT, MUT_RATE, XOVER, MIGRATE, IMMIGRANT,
  RESTART_GENS, RESTART_N
} = RA.CFG;
const { clamp } = RA.util;
const { cl, N, LEN, PT_PX, CP, EXITS, nearestIdx } = RA.Track;

// Panjang tiap sektor (px) dari checkpoint sebelumnya ke checkpoint ini, searah
// balap. Dipakai untuk mengubah waktu sektor menjadi km/j, karena sektor punya
// jarak tetap: waktu singkat = sektor cepat.
const SEC_PX = (function () {
  const out = [];
  for (let k = 0; k < N_CP; k++) {
    const from = CP[(k - 1 + N_CP) % N_CP], to = CP[k];
    let sum = 0, i = from;
    for (let guard = 0; guard <= N; guard++) {
      if (i === to) break;
      const a = cl[i], b = cl[(i + 1) % N];
      sum += Math.hypot(b.x - a.x, b.y - a.y);
      i = (i + 1) % N;
    }
    out.push(sum);
  }
  return out;
})();

const state = {
  cars: [],
  gen: 1,
  stepCount: 0,
  progressMark: 0,                       // jarak terjauh generasi berjalan
  stallSteps: 0,                         // langkah tanpa kemajuan jarak

  bestEver: -Infinity,                   // jarak terbaik (HUD & sparkline)
  bestScore: -Infinity,                  // skor terbaik global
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
  slotBest: new Float64Array(POP).fill(-Infinity), // fitness terbaik tiap garis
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
      sensors: null, marks: [null, null],
      cpPtr: 0,           // checkpoint berikutnya (index di CP[])
      lastCpStep: 0,      // langkah saat checkpoint terakhir dilewati
      lapStartStep: -1,   // langkah saat melintasi start/finish (awal lap)
      bestLap: Infinity,  // lap tercepat mobil ini pada generasi berjalan
      laps: 0,            // jumlah lap selesai pada generasi berjalan
      stepsAlive: 0,      // langkah selama mobil masih di aspal (hitung pace)
      zig: 0,             // akumulasi osilasi setir × kecepatan (penalti zigzag)
      steerLP: 0,         // setir yang dihaluskan (low-pass)
      lastLP: 0,          // nilai low-pass langkah sebelumnya (dasar Δsetir)
      pen: 0,             // penalti yang sudah dikenakan (keluar aspal)
      hitPts: 0,          // penalti tabrakan mobil lain pada generasi berjalan
      hitCD: 0,           // jeda sebelum mobil ini bisa ditabrak lagi
      hitFlash: 0,        // kilau HUD/kanvas sesaat setelah tabrakan
      slowSteps: 0,       // langkah berturut-turut di bawah SLOW_KMH
      slowPts: 0,         // penalti "terlalu lambat" pada generasi berjalan
      slowFlash: 0,       // kilau HUD sesaat setelah hukuman lambat
      posPts: 0,          // poin memimpin (P1) saat checkpoint pada generasi berjalan
      secPts: 0,          // poin bonus kecepatan sektor pada generasi berjalan
      exitPtr: 0,         // titik keluar tikungan berikutnya (index di EXITS[])
      exitPts: 0,         // poin kecepatan keluar tikungan pada generasi berjalan
      exitN: 0,           // jumlah keluar tikungan yang tercatat (statistik)
      exitSum: 0,         // jumlah km/j saat keluar tikungan (statistik)
      leadSpd: 0,         // selisih kecepatan mobil di depan (input sensor 'lead')
      leadRef: null,      // mobil yang sedang di depan kita (indikator di kanvas)
      bonus: 0, score: 0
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

// ── reward & punishment ──
// Skor HUD = kemajuan + poin checkpoint/lap/kecepatan sektor/keluar tikungan/posisi − penalti
// keluar aspal − penalti zigzag. Fitness seleksi menambahkan bonus lap besar,
// poin kecepatan sektor, dan pace supaya mobil yang menyelesaikan lap selalu
// menang atas yang nyaris, dan mobil yang cepat menang atas yang lambat, tanpa
// memberi hadiah kepada mobil yang diam.
function scoreOf(car) {
  return car.dist + car.bonus - car.pen - car.hitPts - car.slowPts - ZIG_W * car.zig;
}

// kecepatan rata-rata sebuah lap (langkah → km/j). 0 bila belum ada lap.
function lapKmh(lapT) {
  return isFinite(lapT) && lapT > 0 ? (LEN / lapT) * KMH : 0;
}

// pengali bonus lap: makin cepat lap, makin besar. Batas .75 menjamin lap
// lambat tetap lebih untung daripada tidak menyelesaikan lap; batas atas
// LAP_SPEED_CAP mencegah satu lap super cepat mendominasi seleksi.
function speedFactor(kmh) {
  return clamp(kmh / LAP_REF_KMH, .75, LAP_SPEED_CAP);
}

function lapSpeedFactor(lapT) {
  if (!isFinite(lapT) || lapT <= 0) return 0;
  return speedFactor(lapKmh(lapT));
}

// km/j rata-rata sektor yang baru ditempuh, dari panjang sektor tetap.
function sectorKmh(k, secT) {
  return secT > 0 ? (SEC_PX[k] / secT) * KMH : 0;
}

// pengali bonus sektor: 0 di bawah SEC_BASE_KMH, lalu naik linear sampai
// SEC_CAP. Sektor yang lambat tidak dibayar supaya bonus benar-benar milik
// kecepatan, bukan sekadar "berhasil melewati checkpoint".
function sectorFactor(k, secT) {
  return clamp((sectorKmh(k, secT) - SEC_BASE_KMH) / SEC_REF_KMH, 0, SEC_CAP);
}

function lapKmhOf(car) {
  return lapKmh(car.bestLap);
}

// P1 = jarak tempuh terjauh saat ini (termasuk mobil yang sudah keluar, supaya
// pemimpin tidak "hilang" dan target tetap bisa dikejar).
function isLeader(car) {
  for (const o of state.cars) {
    if (o !== car && o.dist > car.dist + 1e-9) return false;
  }
  return true;
}

function fitnessOf(car) {
  // pace = kecepatan rata-rata sepanjang umur mobil (px/langkah → km/j).
  // Positif saja: mobil pelan tidak dihukum, tetapi yang cepat dapat lebih.
  const pace = car.stepsAlive > 0
    ? (car.dist * PT_PX / car.stepsAlive) * KMH
    : 0;
  const crash = car.alive ? 0 : CRASH_PEN;
  // bonus lap ikut skala kecepatan lap tercepat: menyelesaikan lap tetap
  // berharga, tetapi lap yang lebih cepat dibayar lebih besar.
  const lapFactor = car.laps > 0 ? lapSpeedFactor(car.bestLap) : 0;
  return car.dist
       + LAP_FIT_BONUS * car.laps * lapFactor
       + SEC_W * car.secPts
       + EXIT_W * car.exitPts
       + POS_W * car.posPts
       + PACE_W * pace - crash - car.hitPts - car.slowPts
       - ZIG_W * car.zig;
}

// Mobil melewati titik keluar tikungan ke depan: catat kecepatan (statistik
// selalu, hadiah hanya bila EXIT_GATE terbuka). Sekali per tikungan per lap
// karena exitPtr hanya maju lewat crossing ke depan, seperti cpPtr.
function crossExit(car) {
  const kmh = car.spd * KMH;
  car.exitN++;
  car.exitSum += kmh;
  const on = EXIT_GATE === 'always' ? true
           : EXIT_GATE === 'champ' ? state.champStarted
           : car.laps > 0;
  if (on) {
    const pts = EXIT_REWARD * clamp((kmh - EXIT_BASE_KMH) / EXIT_REF_KMH, 0, EXIT_CAP);
    car.exitPts += pts;
    car.bonus += Math.round(pts);
  }
}

function crossCp(car) {
  const S = state;
  const k = car.cpPtr;
  const secT = S.stepCount - car.lastCpStep;     // waktu sejak checkpoint sebelumnya
  car.lastCpStep = S.stepCount;

  // Bonus kecepatan sektor: sektor punya jarak tetap, jadi waktu tempuh
  // langsung mencerminkan kecepatan. Kapan aktif diatur SEC_GATE supaya fase
  // penemuan (belajar menyusuri trek) tidak ditekan ngebut sebelum bisa lap.
  // Lewati sektor semu saat start/finish belum pernah dilewati.
  const secOn = SEC_GATE === 'always' ? true
              : SEC_GATE === 'champ' ? state.champStarted
              : car.laps > 0;
  if (secOn && (k !== 0 || car.lapStartStep >= 0)) {
    const pts = SEC_REWARD * sectorFactor(k, secT);
    car.secPts += pts;
    car.bonus += Math.round(pts);
  }

  if (k === 0) {
    // garis start/finish: tutup lap sebelumnya, mulai timer lap baru
    if (car.lapStartStep >= 0) {
      const lapT = S.stepCount - car.lapStartStep;
      // hadiah lap ikut kecepatan: lap cepat dibayar lebih (batas .75..2×).
      car.bonus += Math.round(LAP_REWARD * lapSpeedFactor(lapT));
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
    car.bonus += CP_REWARD;                    // hadiah tetap tiap checkpoint
    if (secT < S.bestSector[k]) { S.bestSector[k] = secT; S.cpFlash[k] = 45; }
  }
  // Bonus posisi: mobil yang memimpin (P1) saat melewati checkpoint dibayar.
  // Per kejadian, bukan per langkah, jadi tidak bisa dipanen dengan osilasi.
  if (isLeader(car)) {
    car.posPts += P1_REWARD;
    car.bonus += P1_REWARD;
  }
  car.score = scoreOf(car);
}

// fisika mobil + progres sepanjang garis tengah + checkpoint
function stepCar(car) {
  car.stepsAlive++;
  RA.Car.step(car);
  if (!car.alive) {
    car.pen = CRASH_PEN;                  // penalti tetap; jangan sampai menghukum kemajuan
    car.score = scoreOf(car);
    return;
  }

  // Hukuman terlalu lambat: satu detik berturut-turut di bawah SLOW_KMH
  // dipotong SLOW_PEN. Per episode 1 detik (bukan per langkah) supaya
  // besarnya sebanding dengan penalti kejadian lain dan mobil yang hanya
  // melambat sesaat di tikungan tidak dihukum. Timer direset begitu mobil
  // kembali di atas ambang, jadi yang dihukum adalah merayap terus-menerus.
  // SLOW_GATE = 'champ' menahannya sampai ada mobil yang benar-benar lap:
  // fase penemuan justru butuh merangkak untuk mencoba, dan hukuman ini di
  // sana hanya mendorong mobil ngebut lalu keluar aspal.
  const slowOn = SLOW_GATE === 'always' ? true
               : SLOW_GATE === 'champ' ? state.champStarted
               : car.laps > 0;
  if (slowOn && car.spd * KMH < SLOW_KMH) {
    if (++car.slowSteps >= SLOW_STEPS) {
      car.slowSteps = 0;
      car.slowPts += SLOW_PEN;
      car.slowFlash = 45;
    }
  } else {
    car.slowSteps = 0;
  }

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
      if (EXITS.length && (oldIdx + s) % N === EXITS[car.exitPtr]) {
        crossExit(car);
        car.exitPtr = (car.exitPtr + 1) % EXITS.length;
      }
    }
  }
  car.score = scoreOf(car);
}

// Mobil a menabrak dari belakang bila mobil b berada di depan hidungnya.
// Hanya mobil di belakang yang dihukum: mobil yang ada di depan tidak ikut
// menanggung kesalahan orang yang menempel/menyalip. Kontak murni samping
// (tidak ada yang benar-benar di depan) tidak dihukum.
function rearEnds(a, b) {
  const cs = Math.cos(a.psi), sn = Math.sin(a.psi);
  const dx = b.x - a.x, dy = b.y - a.y;
  const fwd = dx * cs + dy * sn;
  const side = -dx * sn + dy * cs;
  return fwd > 0 && Math.abs(side) < 2 * CAR_HIT_R;
}

// Tabrakan antar mobil. Dicek per pasangan setelah semua mobil bergerak, dan
// dihitung SATU kali per benturan: tanpa jeda HIT_CD, dua mobil yang menempel
// akan dihukum tiap langkah (ratusan kali per detik) sehingga fitness hancur.
// HIT_GRACE melewati detik-detik pertama setelah start, saat grid start masih
// rapat.
function collideCars() {
  const S = state;
  if (S.stepCount < HIT_GRACE) return;
  // HIT_GATE = 'champ' menahan penalti sampai balapan punya mobil yang bisa
  // lap: di fase penemuan mobil berkerumun di grid start sehingga yang dihukum
  // bukan kesalahan menyetir, melainkan keberadaan mobil lain.
  if (HIT_GATE === 'champ' && !S.champStarted) return;
  const rr = (2 * CAR_HIT_R) * (2 * CAR_HIT_R);
  for (let i = 0; i < POP; i++) {
    const a = S.cars[i];
    if (!a.alive || a.hitCD > 0) continue;
    for (let j = i + 1; j < POP; j++) {
      const b = S.cars[j];
      if (!b.alive || b.hitCD > 0) continue;
      const dx = a.x - b.x, dy = a.y - b.y;
      if (dx * dx + dy * dy > rr) continue;
      const aHit = rearEnds(a, b), bHit = rearEnds(b, a);
      if (!aHit && !bHit) continue;         // cuma bersenggolan samping
      if (aHit) { a.hitPts += CAR_HIT_PEN; a.hitFlash = 30; a.hitCD = HIT_CD; }
      if (bHit) { b.hitPts += CAR_HIT_PEN; b.hitFlash = 30; b.hitCD = HIT_CD; }
    }
  }
}

// Sensor "mobil di depan". Car.step tidak boleh tahu soal mobil lain, jadi
// pencariannya dilakukan di sini sebelum mobil bergerak: tiap mobil mencari
// mobil terdekat yang ada di depan hidungnya dalam kerucut sempit.
// car.leadRef selalu diisi (dipakai indikator di kanvas), sedangkan car.leadSpd
// — selisih kecepatan yang masuk ke otak — hanya diisi bila SENSE_EXTRA =
// 'lead' dan LEAD_GATE terbuka. Positif = mobil depan lebih cepat, negatif =
// mobil depan lebih lambat (perlu mengerem), 0 = jalan kosong atau sama.
function senseLead(car) {
  const cs = Math.cos(car.psi), sn = Math.sin(car.psi);
  let best = Infinity, lead = null;
  for (const o of state.cars) {
    if (o === car || !o.alive) continue;       // mobil yang sudah keluar = jalan kosong
    const dx = o.x - car.x, dy = o.y - car.y;
    const fwd = dx * cs + dy * sn;
    if (fwd <= 0 || fwd > LEAD_RANGE) continue;
    const side = -dx * sn + dy * cs;
    if (Math.abs(side) > LEAD_SIDE) continue;  // bukan di jalur kita
    if (fwd < best) { best = fwd; lead = o; }
  }
  car.leadRef = lead;
  const on = LEAD_GATE === 'always' ? true
           : LEAD_GATE === 'champ' ? state.champStarted
           : false;
  car.leadSpd = lead && on ? clamp((lead.spd - car.spd) / LEAD_SPD_REF, -1, 1) : 0;
}

function simStep() {
  const S = state;
  let alive = 0, maxDist = -Infinity;
  for (const c of S.cars) if (c.alive) senseLead(c);
  for (const c of S.cars) {
    if (c.alive) { stepCar(c); if (c.alive) alive++; }
    if (c.dist > maxDist) maxDist = c.dist;
  }
  collideCars();
  for (const c of S.cars) if (c.hitCD > 0) c.hitCD--;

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
    dist: c.dist, laps: c.laps, fit: fitnessOf(c), pen: c.pen, steps: c.stepsAlive,
    lapT: c.bestLap, lapKmh: lapKmhOf(c), posPts: c.posPts, secPts: c.secPts,
    exitPts: c.exitPts, exitN: c.exitN, exitSum: c.exitSum,
    hits: c.hitPts, slow: c.slowPts, zig: c.zig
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

  // Fase penemuan: sebelum ada mobil yang menyelesaikan satu lap, keempat garis
  // menjelajah sendiri-sendiri (terbukti paling cepat menemukan lap utuh).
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
