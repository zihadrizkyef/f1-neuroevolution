// ───────────────────────────── konfigurasi & util ─────────────────────────────
// Semua angka "tuning" dikumpulkan di sini supaya modul lain tidak menyimpan
// konstanta sendiri. Dimuat paling awal.
//
// SENSOR: daftar input otak hidup di SENSOR_SPEC (di bawah). `NIN` dihitung
// dari daftar itu, bukan ditulis manual, sehingga jumlah input dan implementasi
// di js/sensors.js tidak mungkin berbeda. Fitness seleksi = jarak tempuh +
// reward/penalti kecil (blok FIT); semua dalam satuan poin garis tengah.
(function (RA) {
"use strict";

const W = 960, H = 640;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

// ── lintasan ──
const TRACK_W = 44;                       // lebar aspal (px)
const CELL = 4;                           // ukuran sel grid occupancy (px)
const GW = W / CELL, GH = H / CELL;

// Geometri sirkuit hasil tracing gambar (garis tengah, koordinat px kanvas)
const TRACK_STR = "305.3,266.3 314.2,269.9 323,273.6 331.7,277.2 340.5,280.9 349.3,284.6 358.1,288.2 366.9,291.9 375.8,295.4 384.6,299 393.5,302.4 402.4,305.7 411.4,309 420.4,312.1 429.4,315.1 438.5,318 447.6,320.7 456.8,323.3 466,325.8 475.2,328.1 484.5,330.4 493.8,332.5 503.1,334.6 512.4,336.7 521.7,338.7 530.9,340.9 540.2,343.1 549.4,345.5 558.6,348 567.7,350.7 576.8,353.6 585.8,356.7 594.8,360 603.7,363.4 612.5,367 621.3,370.7 630,374.4 638.8,378.2 647.5,382 656.2,385.8 665,389.5 673.8,393.2 682.6,396.7 691.5,400.2 700.4,403.5 709.4,406.8 718.4,410 727.4,413.1 736.4,416.2 745.4,419.3 754.4,422.5 763.4,425.6 772.3,428.9 781.2,432.2 790.1,435.7 798.9,439.4 807.6,443.2 816.2,447.3 824.6,451.9 832.2,457.5 838.8,464.4 843.6,472.6 846,481.7 846,491.2 843.5,500.3 838.8,508.6 832.2,515.4 824,520.1 814.9,522.8 805.4,523.4 795.9,522.7 786.5,521.1 777.3,518.8 768.1,516 759.1,512.9 750.3,509.4 741.6,505.6 733,501.5 724.5,497.1 716.1,492.6 707.8,487.9 699.6,483.1 691.4,478.2 683.2,473.4 675,468.5 666.8,463.6 658.6,458.8 650.3,454.1 642,449.5 633.6,445.1 625,440.8 616.4,436.7 607.7,432.9 598.9,429.2 590,425.8 581.1,422.6 572,419.6 562.9,416.8 553.8,414.1 544.6,411.5 535.4,409 526.2,406.5 517,404 507.9,401.4 498.7,398.9 489.5,396.3 480.3,393.7 471.2,391.1 462,388.5 452.8,386 443.6,383.6 434.4,381.3 425,379.4 415.6,378.4 406.1,379 397.1,382.1 389.3,387.5 383.5,395 380,403.8 378.9,413.2 380.5,422.5 384.9,430.9 391.4,437.9 399.3,443.1 408,447 417,450.2 426.1,453 435.2,455.8 444.3,458.5 453.5,461.2 462.6,463.8 471.8,466.4 480.9,469.1 490.1,471.7 499.2,474.4 508.4,477.1 517.5,479.8 526.6,482.7 535.6,485.6 544.7,488.7 553.6,491.9 562.5,495.4 571.2,499.2 579.8,503.4 588.1,508 596.2,513 604,518.4 611.6,524.2 619,530.2 626.4,536.2 633.9,542.1 641.6,547.7 649.5,553 657.7,557.9 666.2,562.2 674.9,566 683.8,569.3 692.9,572.2 702.1,574.7 711.4,576.9 720.7,578.8 730.1,580.4 739.5,581.7 749,582.8 758.5,583.6 768,584.2 777.5,584.4 787.1,584.4 796.6,584 806.1,583.2 815.5,581.9 824.8,580 834.1,577.6 843.1,574.5 851.8,570.8 860.2,566.3 868.2,561.1 875.7,555.3 882.6,548.7 888.9,541.6 894.4,533.8 899.1,525.5 902.9,516.8 905.9,507.7 908,498.5 909.2,489 909.3,479.5 908.4,470 906.6,460.7 903.8,451.6 900,442.8 895.4,434.5 889.9,426.8 883.6,419.6 876.8,413 869.4,407 861.6,401.5 853.5,396.5 845.2,391.8 836.7,387.5 828.1,383.4 819.5,379.4 810.9,375.3 802.3,371.1 793.9,366.6 785.7,361.7 777.8,356.4 770.2,350.7 763.1,344.4 756.4,337.6 750.2,330.4 744.5,322.7 739.3,314.8 734.4,306.6 729.8,298.3 725.4,289.8 721,281.3 716.7,272.8 712.3,264.4 707.7,256.1 702.9,247.8 697.8,239.8 692.4,231.9 686.8,224.3 680.8,216.9 674.4,209.7 667.8,202.9 660.9,196.4 653.7,190.1 646.2,184.2 638.5,178.6 630.6,173.3 622.4,168.4 614,163.9 605.5,159.8 596.7,156 587.8,152.8 578.7,150 569.4,147.7 560.1,145.8 550.6,144.5 541.2,143.6 531.6,143.1 522.1,143 512.6,143.1 503.1,143.4 493.5,143.7 484,144 474.5,144.1 465,144.1 455.5,143.7 446,142.9 436.5,141.8 427.1,140.2 417.8,138.2 408.6,135.7 399.5,132.9 390.5,129.8 381.6,126.3 372.9,122.6 364.2,118.7 355.6,114.6 347,110.4 338.5,106.2 329.9,102 321.4,97.8 312.8,93.7 304.1,89.8 295.3,86.2 286.3,83 277.2,80.3 267.9,78.3 258.4,77 248.9,76.5 239.4,77.2 230,78.8 220.9,81.3 211.9,84.5 203.1,88.2 194.4,92.2 185.9,96.3 177.3,100.4 168.6,104.3 159.8,108 150.9,111.3 141.8,114.3 132.7,116.9 123.4,119.2 114.1,121.3 104.9,123.5 95.8,126.3 87.3,130.6 80.1,136.8 74.8,144.7 72,153.7 71.3,163.2 72.9,172.5 77.3,180.9 89.4,191.7 98,195.9 106.9,199.4 115.9,202.5 124.9,205.4 134,208.3 143.1,211.1 152.2,213.8 161.3,216.6 170.5,219.3 179.6,222 188.7,224.8 197.8,227.5 206.9,230.4 216,233.3 225.1,236.2 234.1,239.3 243.1,242.4 252.1,245.6 261,248.9 269.9,252.2 278.8,255.7 287.7,259.1 296.5,262.7";

// Identitas sirkuit. `TRACK_NAME` dipakai sebagai label, `TRACK_ID` sebagai
// nilai numerik sensor `trackName` (konstan selama hanya ada satu trek).
const TRACK_NAME = 'Sirkuit Utama';
const TRACK_ID = 0;
const TRACK_ID_NORM = clamp(TRACK_ID / 8, -1, 1);   // 0 → 0; id 1 → 0,125; ...

// ── checkpoint ──
// Checkpoint hanya penanda kemajuan dan waktu lap (HUD). Tidak ada poin yang
// dibayarkan saat melewatinya.
const N_CP = 12;                          // jumlah checkpoint per lap (termasuk start/finish)

// ── otak ──
// Topologi dan jumlah input ada di blok "otak" setelah fisika, karena
// normalisasi kecepatan butuh PX_PER_M/DT.

// ── fisika kendaraan ──
// Spesifikasi mengikuti F1 (massa 800 kg, 0-100 km/j 2,4 s, top 360 km/j, rem 5 g,
// grip lateral 5 g). Satu langkah simulasi = 1/60 detik.
const CAR_SCALE = 0.62;                   // ukuran mobil relatif lintasan
const START_V = .45;                      // rolling start (px/langkah) ≈ 42 km/j
const SKID_BRAKE = .3;                    // rem > 30% ikut bekas ban; .5 terlalu jarang (data gen 1462)
const PX_PER_M = 2.3;                     // skala: mobil 13 px ≈ 5,6 m
const DT = 1 / 60;
const A2 = a => a * PX_PER_M * DT * DT;   // m/s² → px/langkah²
const KMH = 3.6 / (PX_PER_M * DT);        // px/langkah → km/j

const PH = {
  lf: 1.8 * PX_PER_M, lr: 1.8 * PX_PER_M, L: 3.6 * PX_PER_M,
  m: 1, G0: 1, h: 0.30 * PX_PER_M,        // CG 30 cm
  Iz: 1.5 * PX_PER_M * PX_PER_M,          // I/m ≈ 1,5 m² (px², momen per satuan massa)
  Cf: 0.16, Cr: 0.16,
  mu: A2(5 * 9.81),                       // ~5 g lateral
  engine: A2(11.6),                       // akselerasi 0-100 km/j dalam 2,4 s
  brakeF: A2(4.8 * 9.81),                 // ~4,8 g pengereman
  drag: A2(11.6) / Math.pow(100 * PX_PER_M * DT, 2),  // top speed 360 km/j
  roll: 0.00005,
  maxSteer: 0.42                          // sudut setir maks (rad)
};

// ── sensor (input otak) ──
// SENSOR_SPEC adalah katalog sensor: urutan entri = urutan nilai di vektor
// input, dan entri dengan `on: true` yang dikirim ke otak. Setiap entri wajib
// punya implementasi ber-id sama di js/sensors.js; modul itu menolak jalan
// kalau jumlah nilainya tidak cocok. Menambah sensor = tambah entri di sini +
// implementasinya, lalu bump SAVE_KEY (bentuk bobot berubah).
//
// Semua nilai dinormalisasi ke kira-kira [-1, 1]. Tanda mengikuti layar
// (sumbu y ke bawah): positif = ke kanan arah balap.
//
// Kenapa lookNear mati: 20 seed × 300 gen menunjukkan 3 sensor = 20/20 seed
// bisa lap (rata-rata 1,75 lap), sedangkan menambah lookNear jadi 15/20
// (rata-rata 1,64 lap) walau lap tercepatnya naik ~110→~120 km/j. Dengan hanya
// 4 evaluasi/generasi, satu input tambahan menambah risiko macet di hairpin
// tanpa memperbaiki rata-rata. Nyalakan lewat SENSORS=... kalau menguji ulang.
const SENSOR_SPEC = [
  { id: 'offset',    n: 1, on: true },   // simpangan lateral dari garis tengah
  { id: 'heading',   n: 1, on: true },   // selisih arah mobil vs arah trek
  { id: 'speed',     n: 1, on: true },   // kecepatan / kecepatan puncak
  { id: 'curvature', n: 1, on: true },   // arah + tajam tikungan di depan (uji ablasi)
  { id: 'slip',      n: 1, on: true },   // sudut slip lateral bertanda (uji ablasi)
  { id: 'lookNear',  n: 1, on: false },  // arah titik trek di depan (uji: tidak stabil)
  { id: 'cornerDist', n: 1, on: false }, // jarak + arah ke tikungan tajam berikutnya (uji ablasi)
  { id: 'trackName',  n: 1, on: false }, // identitas trek (konstan bila hanya 1 sirkuit)
  { id: 'cornerNo',   n: 1, on: false }  // nomor belokan terdekat, 1..K → (-1, 1]
];

const ACTIVE_SENSORS = SENSOR_SPEC.filter(s => s.on);

const SENSOR_TUNE = {
  lookNear: 14,             // jarak pandang (titik garis tengah, ≈14 × 9,5 px)
  tangent: 3,               // setengah jendela titik untuk arah trek lokal
  curvAhead: 18,            // curvature: beda arah trek di titik ini vs sekarang
  cornerScan: 60,           // cornerDist: jangkauan pindai (titik, ≈570 px)
  cornerAng: Math.PI / 6,   // cornerDist: belokan ≥30° dianggap tikungan
  slipNorm: Math.PI / 6,    // slip: sudut 30° dipetakan ke 1 (slip nyata hanya beberapa derajat)
  cornerNoAng: Math.PI / 9, // cornerNo: belokan ≥20° dihitung (cornerDist tetap 30°)
  cornerDetectWin: 10,      // cornerNo: setengah jendela pembanding arah trek (≈95 px)
  cornerMerge: 12           // cornerNo: deteksi berurutan dalam jarak ini = 1 belokan
};

const V_REF = 100 * PX_PER_M * DT;   // kecepatan puncak ≈ 360 km/j (normalisasi)
const ANG_NORM = Math.PI / 2;        // sudut → [-1,1]; 90° dipetakan ke 1

// ── otak: MLP 3→12→2 ──
// NIN dihitung dari sensor aktif, jangan ditulis manual: jumlah input otak
// harus selalu sama dengan jumlah nilai sensor yang diisi js/sensors.js.
// Out[0] = gas/rem bertanda (+ gas, − rem), out[1] = setir.
const NIN = ACTIVE_SENSORS.reduce((sum, s) => sum + s.n, 0);
const NHID = 12, NOUT = 2;
// 3*12 + 12 + 12*2 + 2 = 74 bobot
const NW = NIN * NHID + NHID + NHID * NOUT + NOUT;

// ── populasi ──
// 16 mobil: 20 seed × 300 gen → 19/20 seed lap, 121 km/j (POP 4: 13/20, 105 km/j).
const POP = 16;
const MAX_STEPS = 5200;
// generasi juga berakhir kalau tidak ada mobil yang maju sama sekali selama
// sekian langkah (mis. mobil berputar-putar di tempat).
const STALL_STEPS = 420;

const COLORS = ['#ef4444', '#38bdf8', '#fbbf24', '#a78bfa', '#34d399', '#fb7185', '#e879f9', '#f97316',
                '#22d3ee', '#a3e635', '#f472b6', '#60a5fa', '#facc15', '#c084fc', '#2dd4bf', '#fdba74'];
const NAMES = ['Merah', 'Biru', 'Kuning', 'Ungu', 'Hijau', 'Merah Muda', 'Magenta', 'Oranye',
               'Sian', 'Lime', 'Pink', 'Biru Muda', 'Emas', 'Lavender', 'Toska', 'Peach'];

// ── evolusi: fase penemuan + fase juara ──
// Struktur evolusi tidak berubah; hanya skor seleksinya sekarang jarak tempuh.
// Nilai per slot sama dengan default harness headless untuk POP=16 (yang diukur).
const SIGMAS = Array.from({ length: POP }, (_, i) => +(.10 + i * .04).toFixed(2));       // mutasi saat mencari lap pertama
const SIGMAS_AFTER = Array.from({ length: POP }, (_, i) => (i ? +(.01 * i).toFixed(2) : 0));
const SIGMAS_ADAPT = Array.from({ length: POP }, (_, i) => (i ? +(.08 + .01 * i).toFixed(2) : 0));
const MUT_RATE = .38;                      // peluang tiap bobot ikut termutasi
const XOVER = .35;                         // peluang anak penjelajah = kawin silang dua elit
const MIGRATE = .35;                       // peluang anak mulai dari otak juara
const IMMIGRANT = .05;                     // peluang slot penjelajah diisi otak acak
const RESTART_GENS = 80;
const RESTART_N = 2;

// ── reward shaping (fitness) ──
// Semua bobot dinyatakan dalam POIN GARIS TENGAH, bukan "per frame" seperti
// angka blueprint. 1 lap ≈ N = 322 poin; baseline jarak terbaik ≈ 1,75 lap.
//
//   bonus_kecepatan = W_SPEED * v * d          (hanya saat d > 0 / maju)
//   bonus_gas       = W_GAS   * gas+ * v * d * straight   (hanya saat d > 0)
//   penalti_slip    = W_SLIP  * |heading| * v  (per langkah; 0 saat diam)
//   penalti_tepi    = W_EDGE  * (|offset|-EDGE_T0)+ * v
//   bonus_checkpoint = W_CP    per checkpoint  (12 per lap)
//
// v = sensor kecepatan 0..1, heading/offset = ±1 (lihat js/sensors.js).
// gas = car.act.gas 0..1 (throttle hasil otak); gas+ = (gas-GAS_T0)+/(1-GAS_T0),
// jadi 0 sampai GAS_T0 dan 1 pada gas penuh. straight = (1-|curvature|/GAS_CURV_T0)+
// membatasi bonus ke trek lurus: tanpa ini otak belajar gas mentok di hairpin dan
// 3/5 seed macet (diukur). Sama seperti bonus kecepatan, bonus gas digerbang d > 0
// dan dikalikan v: mobil yang injak gas mentok sambil diam tidak bisa farming.
//
// HASIL UKUR shaping lama 20 seed × 300 gen (lihat docs/AI-ARCHITECTURE.md):
// tidak ada yang mengalahkan jarak murni. Baseline 20/20 seed lap, rata-rata
// 1,75 lap, 97,7 km/j. Slip 0,1 → 20/20, 1,73 lap, 96,0 km/j; slip 0,1 + CP 2
// → 20/20, 1,74 lap, 96,7 km/j; kecepatan 0,15/tepi 0,15 → 17/20 seed (macet
// di hairpin). Suku-suku itu tetap 0.
//
// Bonus gas diaktifkan dengan bobot kecil 0,01 (5 seed × 300 gen): 5/5 seed lap,
// rata-rata 2,10 lap / 117,7 km/j vs baseline 5/5, 2,17 lap / 121,8 km/j.
// Tanpa gerbang lurus, W_GAS=0,03 hanya 2/5 seed lap; W_GAS=0,1 dengan gerbang
// 4/5. Jadi W_GAS sengaja kecil dan hanya dibayar di trek lurus.
const FIT = {
  W_SPEED: 0,
  W_GAS: 0.01,            // bonus injak gas dalam (di atas GAS_T0) — diukur 5 seed
  GAS_T0: 0.7,            // gas > 70% baru dihargai
  GAS_CURV_T0: 0.2,       // bonus hanya di trek lurus (|curvature| < ~36°)
  W_SLIP: 0,
  W_EDGE: 0,
  EDGE_T0: 0.7,           // penalti tepi baru aktif setelah 70% menuju tepi
  W_CP: 0
};

// Curriculum learning (tips F1 di blueprint): bonus kecepatan dikecilkan di
// awal supaya otak belajar mengerem dulu, lalu dinaikkan bertahap. Skala HARUS
// monoton naik: fitness yang disimpan (slotBest/champFit) dibandingkan lintas
// generasi, jadi skala yang turun akan mengunci evolusi.
const CURRICULUM = {
  on: false,              // nyalakan hanya bila baseline macet (ukur headless)
  steps: [
    { gen: 50,        speedScale: .3 },
    { gen: 100,       speedScale: .7 },
    { gen: Infinity,  speedScale: 1 }
  ]
};

// v11: fitness ber-shaping (jarak + bonus/penalti). Skala fitness berubah,
// jadi slotBest/champFit v10 tidak dibandingkan lagi.
// v14: bonus gas aktif → skala fitness berubah lagi; save v13 (skala jarak murni)
// tidak dibandingkan dengan slotBest/champFit baru.
const SAVE_KEY = 'racing-ai-brain-v14';

RA.CFG = {
  W, H,
  TRACK_W, CELL, GW, GH, TRACK_STR, TRACK_NAME, TRACK_ID, TRACK_ID_NORM,
  N_CP,
  SENSOR_SPEC, ACTIVE_SENSORS, SENSOR_TUNE, V_REF, ANG_NORM,
  NIN, NHID, NOUT, NW,
  CAR_SCALE, START_V, SKID_BRAKE, PX_PER_M, DT, A2, KMH, PH,
  POP, MAX_STEPS, STALL_STEPS, COLORS, NAMES,
  SIGMAS, SIGMAS_AFTER, SIGMAS_ADAPT, MUT_RATE, XOVER, MIGRATE, IMMIGRANT,
  RESTART_GENS, RESTART_N, FIT, CURRICULUM,
  SAVE_KEY
};
RA.util = { clamp, gauss };

})(window.RA = window.RA || {});
