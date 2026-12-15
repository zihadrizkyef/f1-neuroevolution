// ───────────────────────────── sensor (input otak) ─────────────────────────────
// Mengubah keadaan mobil + geometri trek menjadi vektor input otak.
//
// Kontrak modul:
//   RA.Sensors.read(car) → Float32Array(NIN)
//   - tidak mengubah state mobil; hanya membaca x/y/psi/spd/idx dan cl[].
//   - buffer hasil DIPAKAI ULANG tiap langkah (Brain.forward membacanya
//     seketika), jadi jangan menyimpan referensinya.
//   - urutan nilai = urutan entri RA.CFG.ACTIVE_SENSORS (turunan SENSOR_SPEC).
//     Modul menolak jalan kalau daftar itu tidak cocok dengan implementasi.
//
//   RA.Sensors.measure(car) → { offset, heading, speed01, curvature }
//   - telemetri untuk penilaian fitness di js/sim.js, BUKAN input otak.
//     Nilainya dihitung dari IMPL yang sama supaya normalisasi tidak
//     diduplikasi di sim.js; objeknya dipakai ulang, jangan disimpan.
//
// Menambah sensor: (1) entri baru di SENSOR_SPEC (js/config.js),
// (2) implementasi ber-id sama di IMPL, (3) bump SAVE_KEY, (4) ukur headless.
(function (RA) {
"use strict";

const { ACTIVE_SENSORS, SENSOR_TUNE, NIN, TRACK_W, V_REF, ANG_NORM, TRACK_ID_NORM } = RA.CFG;
const { cl, N, CORNERS } = RA.Track;
const { clamp } = RA.util;

const HALF_W = TRACK_W / 2;
const TAN = SENSOR_TUNE.tangent;

// Satu buffer: Sim.simStep memproses mobil bergantian dan Brain.forward
// langsung menyalin nilainya, jadi tidak ada mobil yang membaca milik mobil lain.
const buf = new Float32Array(NIN);

// data geometri yang sama untuk semua sensor pada satu langkah
const ctx = { tx: 0, ty: 0, hx: 0, hy: 0 };

// arah trek lokal di index i. Beda tengah ±TAN titik dipakai supaya arahnya
// stabil (satu segmen saja terlalu sensitif terhadap noise grid).
function trackDir(i) {
  const a = cl[(i - TAN + N) % N], b = cl[(i + TAN) % N];
  const dx = b.x - a.x, dy = b.y - a.y;
  const m = Math.hypot(dx, dy) || 1;
  ctx.tx = dx / m;
  ctx.ty = dy / m;
}

// Sudut bertanda dari vektor acuan (rx,ry) ke target (vx,vy), dipetakan ke
// [-1,1]. Positif = target di kanan arah acuan pada layar (sumbu y ke bawah).
function bearing(rx, ry, vx, vy) {
  const cross = rx * vy - ry * vx;
  const dot = rx * vx + ry * vy;
  return clamp(Math.atan2(cross, dot) / ANG_NORM, -1, 1);
}

// arah titik garis tengah `ahead` titik di depan, relatif hidung mobil.
// Ini sinyal pure-pursuit: 0 = titik target lurus di depan.
function lookBearing(car, ahead) {
  const p = cl[(car.idx + ahead) % N];
  return bearing(ctx.hx, ctx.hy, p.x - car.x, p.y - car.y);
}

// Sudut bertanda antara dua arah, dipetakan dengan pembagi π (180° = 1).
// Dipakai curvature: belokan >90° (hairpin) tidak boleh jenuh seperti `bearing`.
function bend(rx, ry, vx, vy) {
  return Math.atan2(rx * vy - ry * vx, rx * vx + ry * vy) / Math.PI;
}

const IMPL = {
  // Simpangan lateral dari garis tengah; ±1 = menyentuh tepi aspal.
  offset: {
    n: 1,
    read(c, car, out, o) {
      const p = cl[car.idx];
      const dx = car.x - p.x, dy = car.y - p.y;
      out[o] = clamp((c.tx * dy - c.ty * dx) / HALF_W, -1, 1);
    }
  },

  // Selisih arah hidung mobil vs arah trek; 0 = sejajar.
  heading: {
    n: 1,
    read(c, car, out, o) {
      out[o] = bearing(c.tx, c.ty, c.hx, c.hy);
    }
  },

  // Kecepatan terhadap kecepatan puncak; 1 = ±360 km/j.
  speed: {
    n: 1,
    read(c, car, out, o) {
      out[o] = clamp(car.spd / V_REF, 0, 1);
    }
  },

  // Arah + tajam tikungan `curvAhead` titik di depan: sudut antara arah trek
  // sekarang dan arah trek di sana. Positif = tikungan ke kanan, ±1 = belokan
  // ±180°. Otak bisa mengerem sebelum masuk, bukan setelah keluar aspal.
  curvature: {
    n: 1,
    read(c, car, out, o) {
      const j = car.idx + SENSOR_TUNE.curvAhead;
      const a = cl[(j - TAN + N) % N], b = cl[(j + TAN) % N];
      const dx = b.x - a.x, dy = b.y - a.y;
      const m = Math.hypot(dx, dy) || 1;
      out[o] = clamp(bend(c.tx, c.ty, dx / m, dy / m), -1, 1);
    }
  },

  // Sudut slip lateral bertanda: arah gerak badan vs arah hidung mobil.
  // Positif = badan meluncur ke kanan. Nol saat hampir diam supaya noise
  // `atan2` tidak masuk ke otak sebagai sinyal.
  slip: {
    n: 1,
    read(c, car, out, o) {
      const m = Math.hypot(car.vx, car.vy);
      out[o] = m < .05 ? 0 : clamp(Math.atan2(car.vy, car.vx) / SENSOR_TUNE.slipNorm, -1, 1);
    }
  },

  // Jarak ke tikungan tajam berikutnya: pindai ke depan sampai arah trek
  // berbeda ≥ cornerAng dari arah sekarang. Nilai = tanda arah × (1 − j/scan),
  // jadi ±1 = tikungan sudah di depan mata, 0 = lurus sejauh jangkauan.
  cornerDist: {
    n: 1,
    read(c, car, out, o) {
      const scan = SENSOR_TUNE.cornerScan, lim = SENSOR_TUNE.cornerAng / Math.PI;
      out[o] = 0;
      for (let j = 2; j <= scan; j += 2) {
        const k = car.idx + j;
        const a = cl[(k - TAN + N) % N], b = cl[(k + TAN) % N];
        const dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1;
        const t = bend(c.tx, c.ty, dx / m, dy / m);
        if (Math.abs(t) >= lim) { out[o] = Math.sign(t) * (1 - j / scan); break; }
      }
    }
  },

  // Antisipasi: arah titik trek ~14 titik di depan, relatif hidung mobil.
  lookNear: {
    n: 1,
    read(c, car, out, o) {
      out[o] = lookBearing(car, SENSOR_TUNE.lookNear);
    }
  },

  // Identitas sirkuit (TRACK_ID ternormalisasi). Konstan untuk satu trek,
  // jadi tidak memberi informasi baru sampai ada latihan multi-trek.
  trackName: {
    n: 1,
    read(c, car, out, o) {
      out[o] = TRACK_ID_NORM;
    }
  },

  // Nomor belokan terdekat (1..K) dipetakan ke (-1, 1]: K=8 → no 1 = -0,75,
  // no 8 = +1. Membantu otak membedakan tikungan; sudut/kecepatan tetap dibaca
  // curvature/speed. Jarak cyclic memakai N supaya tidak ada diskontinuitas
  // di seberang garis start.
  cornerNo: {
    n: 1,
    read(c, car, out, o) {
      const K = CORNERS.length;
      if (!K) { out[o] = 0; return; }
      const at = car.idx | 0;
      let best = CORNERS[0], bestD = Infinity;
      for (let k = 0; k < K; k++) {
        const d0 = Math.abs(CORNERS[k].idx - at);
        const d = Math.min(d0, N - d0);
        if (d < bestD) { bestD = d; best = CORNERS[k]; }
      }
      out[o] = (best.no / K) * 2 - 1;
    }
  }
};

// Cocokkan sensor aktif ↔ IMPL sekarang juga, jangan tunggu perilaku aneh di
// tengah balapan. Kesalahan di sini berarti konfigurasi, bukan fisika.
const layout = ACTIVE_SENSORS.map(spec => {
  const impl = IMPL[spec.id];
  if (!impl) {
    throw new Error('RA.Sensors: sensor "' + spec.id + '" tidak punya implementasi');
  }
  if (impl.n !== spec.n) {
    throw new Error('RA.Sensors: sensor "' + spec.id + '" menghasilkan ' + impl.n +
                    ' nilai, SENSOR_SPEC menulis ' + spec.n);
  }
  return spec;
});
const total = layout.reduce((sum, s) => sum + s.n, 0);
if (total !== NIN) {
  throw new Error('RA.Sensors: total nilai sensor ' + total + ' ≠ NIN ' + NIN);
}

function read(car) {
  trackDir(car.idx | 0);
  ctx.hx = Math.cos(car.psi);
  ctx.hy = Math.sin(car.psi);

  let o = 0;
  for (let k = 0; k < layout.length; k++) {
    const s = IMPL[layout[k].id];
    s.read(ctx, car, buf, o);
    o += s.n;
  }
  return buf;
}

// Telemetri penilaian (bukan input otak). Selalu menghitung ketiga nilai walau
// SENSOR_SPEC mematikan salah satunya: fitness tidak boleh bergantung pada
// sensor mana yang dikirim ke otak.
const tele = { offset: 0, heading: 0, speed01: 0, curvature: 0 };

function measure(car) {
  trackDir(car.idx | 0);
  ctx.hx = Math.cos(car.psi);
  ctx.hy = Math.sin(car.psi);
  IMPL.offset.read(ctx, car, tele, 'offset');
  IMPL.heading.read(ctx, car, tele, 'heading');
  IMPL.speed.read(ctx, car, tele, 'speed01');
  IMPL.curvature.read(ctx, car, tele, 'curvature');
  return tele;
}

RA.Sensors = { read, measure, telemetry: tele, NIN, layout, buffer: buf };

})(window.RA = window.RA || {});
