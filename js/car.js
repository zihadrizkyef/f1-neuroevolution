// ───────────────────────────── mobil: sensor & fisika ─────────────────────────────
// Satu mobil: baca sensor → otak → gaya ban (bicycle model + friction circle)
// → integrasi posisi → bekas ban → deteksi keluar aspal.
(function (RA) {
"use strict";

const { NIN, SENSE_ANG, SENSE_LEN, SENSE_EXTRA, SIDE_ANG, SIDE_LEN, PREVIEW_K, PREVIEW_ANG,
  LEAD_AT, CAR_SCALE, PH, TRACK_W } = RA.CFG;
const USE_SIDE = SENSE_EXTRA === 'side' || SENSE_EXTRA === 'both';
const USE_PREVIEW = SENSE_EXTRA === 'preview' || SENSE_EXTRA === 'both';
// Selisih kecepatan mobil di depan dihitung Sim (hanya simulasi yang tahu mobil
// lain) dan dititipkan di car.leadSpd; di sini cukup membacanya.
const USE_LEAD = SENSE_EXTRA === 'lead';
const PREVIEW_AT = USE_SIDE ? 12 : 10;
const { clamp } = RA.util;
const { isTrack, cl, N } = RA.Track;

// Titik sampel sepanjang sinar: rapat di dekat mobil (resolusi 4 px) dan lebih
// jarang di kejauhan (10 px). Sinar perlu jauh supaya otak melihat belokan
// berikutnya dan bisa mengerem lebih awal, tetapi menambah panjang sinar tanpa
// mengubah kerapatan akan mengalikan biaya tiap langkah. Dihitung sekali saat
// load.
const SAMPLES = (() => {
  const out = [];
  for (let d = 4; d <= SENSE_LEN; d += d < 120 ? 4 : 10) out.push(d);
  return out;
})();

// sensor: 5 jarak dinding + kecepatan maju, slip, laju putar
function sense(car) {
  const s = new Float32Array(NIN);
  for (let i = 0; i < SENSE_ANG.length; i++) {
    const a = car.psi + SENSE_ANG[i];
    const dx = Math.cos(a), dy = Math.sin(a);
    let hit = SENSE_LEN;
    for (let k = 0; k < SAMPLES.length; k++) {
      const d = SAMPLES[k];
      if (!isTrack(car.x + dx * d, car.y + dy * d)) { hit = d; break; }
    }
    s[i] = 1 - hit / SENSE_LEN;
  }
  s[5] = clamp(car.vx / 4, -1, 1);        // kecepatan maju
  s[6] = clamp(car.vy / 1.5, -1, 1);      // kecepatan samping (slip)
  s[7] = clamp(car.r / .05, -1, 1);       // laju putar

  // posisi mobil terhadap garis tengah: offset tegak lurus + selisih arah.
  // Ini semacam "proprioception" supaya otak tahu di mana ia di lebar aspal;
  // tidak ada reward yang memaksa mobil kembali ke titik tengah.
  const idx = car.idx;
  const a = cl[idx], b = cl[(idx + 1) % N];
  const tan = Math.atan2(b.y - a.y, b.x - a.x);
  const dx = car.x - a.x, dy = car.y - a.y;
  s[8] = clamp((dx * Math.sin(tan) - dy * Math.cos(tan)) / (TRACK_W * .5), -1, 1);
  let herr = tan - car.psi;
  while (herr > Math.PI) herr -= 2 * Math.PI;
  while (herr < -Math.PI) herr += 2 * Math.PI;
  s[9] = clamp(herr / .8, -1, 1);

  // input tambahan eksperimen (SENSE_EXTRA); tidak aktif pada default
  if (USE_LEAD) {
    // selisih kecepatan mobil di depan (sudah dinormalisasi Sim ke -1..1);
    // 0 = tidak ada mobil di depan ATAU kecepatannya sama dengan kita.
    s[LEAD_AT] = car.leadSpd || 0;
  }
  if (USE_SIDE) {
    for (let i = 0; i < SIDE_ANG.length; i++) {
      const a2 = car.psi + SIDE_ANG[i];
      const sx = Math.cos(a2), sy = Math.sin(a2);
      let hit = SIDE_LEN;
      for (let d = 2; d <= SIDE_LEN; d += 2) {
        if (!isTrack(car.x + sx * d, car.y + sy * d)) { hit = d; break; }
      }
      s[10 + i] = 1 - hit / SIDE_LEN;
    }
  }
  if (USE_PREVIEW) {
    for (let i = 0; i < PREVIEW_K.length; i++) {
      const p = cl[(idx + PREVIEW_K[i]) % N], q = cl[(idx + PREVIEW_K[i] + 1) % N];
      let da = Math.atan2(q.y - p.y, q.x - p.x) - tan;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      s[PREVIEW_AT + i] = clamp(da / PREVIEW_ANG, -1, 1);
    }
  }
  return s;
}

// sink gambar bekas ban; dipasang main.js → Render.skid
const Car = { sense, step, onSkid: null };
RA.Car = Car;

function step(car) {
  const inp = sense(car);
  car.sensors = inp;
  const out = RA.Brain.forward(car.brain, inp);

  // out[0] bertanda: positif gas, negatif rem. Satu sinyal tidak bisa saling
  // meniadakan seperti dua output gas/rem terpisah.
  const drive = out[0];                  // -1..1
  const throttle = drive > 0 ? drive : 0;   // 0..1
  const brake = drive < 0 ? -drive : 0;     // 0..1
  const steer = out[1];                 // -1..1

  // Zigzag: akumulasi perubahan setir SETELAH dihaluskan, ditimbang kecepatan
  // maju supaya besarannya sebanding jarak tempuh (bukan waktu). Low-pass
  // membuang getaran setir frekuensi tinggi akibat sensor berundak; yang
  // tersisa osilasi kiri-kanan yang terlihat. Mobil yang diam tidak menumpuk
  // penalti karena menyentak setir di tempat.
  car.steerLP += (steer - car.steerLP) * .12;
  car.zig += Math.abs(car.steerLP - car.lastLP) * car.vx;
  car.lastLP = car.steerLP;

  const spd = Math.hypot(car.vx, car.vy);
  const delta = steer * PH.maxSteer / (1 + .05 * spd * spd);
  car.act = { gas: throttle, brake, steer, delta };

  // ── gaya longitudinal (mobil hanya bisa maju; tidak ada gigi mundur)
  let Flong = throttle * PH.engine;
  if (car.vx > .02) Flong -= brake * PH.brakeF;      // rem hanya memperlambat

  // rem membebani roda depan, gas membebani roda belakang
  let FxF = 0, FxR = 0;
  if (Flong < 0) { FxF = Flong * .55; FxR = Flong * .45; }
  else FxR = Flong;

  // perpindahan beban memanjang
  const FzF = .5 * PH.m * PH.G0 - PH.m * Flong * PH.h / PH.L;
  const FzR = PH.m * PH.G0 - FzF;

  const capF = PH.mu * FzF, capR = PH.mu * FzR;
  // brake-by-wire F1: gaya rem per as dibatasi grip as itu (biar tidak ngunci total)
  FxF = clamp(FxF, -capF * .95, capF * .95);
  const capFyF = Math.sqrt(Math.max(0, capF * capF - FxF * FxF));
  const capFyR = Math.sqrt(Math.max(0, capR * capR - FxR * FxR));

  // slip angle (sudut antara arah roda dan arah gerak)
  const vxs = (Math.abs(car.vx) < .15 ? .15 : Math.abs(car.vx)) * (car.vx < 0 ? -1 : 1);
  const aF = Math.atan2(car.vy + PH.lf * car.r, vxs) - delta;
  const aR = Math.atan2(car.vy - PH.lr * car.r, vxs);

  const gripScale = Math.min(1, spd / .3);
  const FyF = clamp(-PH.Cf * aF, -capFyF, capFyF) * gripScale;
  const FyR = clamp(-PH.Cr * aR, -capFyR, capFyR) * gripScale;

  const resLong = PH.drag * car.vx * Math.abs(car.vx) + PH.roll * car.vx;
  const Fx = FxR + FxF - FyF * Math.sin(delta) - resLong;
  const Fy = FyF * Math.cos(delta) + FyR;

  const ax = Fx / PH.m + car.vy * car.r;
  const ay = Fy / PH.m - car.vx * car.r;
  const rdot = (PH.lf * FyF * Math.cos(delta) - PH.lr * FyR) / PH.Iz;

  const cs = Math.cos(car.psi), sn = Math.sin(car.psi);
  const vX = car.vx * cs - car.vy * sn;
  const vY = car.vx * sn + car.vy * cs;

  car.vx += ax; car.vy += ay; car.r += rdot;
  if (car.vx < 0) car.vx = 0;             // kunci arah: tidak bisa bergerak mundur
  if (spd < .25) { car.vy *= .88; car.r *= .9; }
  car.psi += car.r;
  car.x += vX; car.y += vY;
  car.spd = Math.hypot(car.vx, car.vy);
  car.slip = Math.abs(Math.atan2(car.vy, Math.abs(car.vx) + .001));

  // ── bekas ban saat kehilangan traksi
  if (car.slip > .10 && car.spd > .15) {
    const c = Math.cos(car.psi), s = Math.sin(car.psi);
    for (let i = 0; i < 2; i++) {
      const lx = -6 * CAR_SCALE, ly = (i ? 4.5 : -4.5) * CAR_SCALE;
      const wx = car.x + lx * c - ly * s, wy = car.y + lx * s + ly * c;
      const p = car.marks[i];
      if (p) Car.onSkid(p.x, p.y, wx, wy);
      car.marks[i] = { x: wx, y: wy };
    }
  } else {
    car.marks[0] = car.marks[1] = null;
  }

  // ── keluar aspal → mati
  const body = [[11, 0], [-11, 0], [7, 5.5], [7, -5.5], [-7, 5.5], [-7, -5.5]];
  for (const [lx, ly] of body) {
    const bx = lx * CAR_SCALE, by = ly * CAR_SCALE;
    if (!isTrack(car.x + bx * cs - by * sn, car.y + bx * sn + by * cs)) {
      car.alive = false;
      return;
    }
  }
}

})(window.RA = window.RA || {});
