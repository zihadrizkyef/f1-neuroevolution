// ───────────────────────────── konfigurasi & util ─────────────────────────────
// Semua angka "tuning" dikumpulkan di sini supaya modul lain tidak menyimpan
// konstanta sendiri. Dimuat paling awal.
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

// ── checkpoint & reward ──
const N_CP = 12;                          // jumlah checkpoint per lap (termasuk start/finish)
// Reward tetap (bukan rekor) supaya sinyalnya padat: tiap mobil yang bertahan
// sampai checkpoint langsung dapat poin, bukan hanya mobil tercepat sepanjang masa.
const CP_REWARD = 10;                     // poin tiap checkpoint yang dilewati
const LAP_REWARD = 150;                   // poin tiap lap selesai (tampilan HUD)
const LAP_FIT_BONUS = 480;                // bonus fitness tiap lap (≈1,5 lap jarak)
// Penalti & bonus halus untuk seleksi (tidak semua ditampilkan di HUD):
// keluar aspal dihukum tetap dan lap yang lebih cepat dibayar lebih besar.
// Semua hanya berlaku saat mobil benar-benar maju, jadi mobil yang diam tidak
// dapat apa pun.
//
// Tidak ada reward "dekat garis tengah". Balapan bukan soal menjaga tengah
// jalan: mobil bebas memakai seluruh lebar aspal dan mencari sendiri jalur
// yang paling cepat menyelesaikan lap (apex di tepi dalam, bukan titik tengah).
// Garis tengah hanya dipakai sebagai geometri trek (progres, checkpoint,
// sensor offset di js/car.js), bukan sebagai target yang dibayar.
const CRASH_PEN = 40;                     // penalti tetap saat keluar aspal
// Tabrakan antar mobil. Hanya mobil yang menabrak DARI BELAKANG yang dihukum;
// mobil di depan tidak ikut berhenti/kehilangan poin. Tiap benturan dipotong
// sekali, bukan tiap langkah (ada jeda HIT_CD), supaya dua mobil yang saling
// menempel tidak dihukum ratusan kali. Penaltinya tetap dan kecil (30 < jarak
// satu sektor) jadi lebih baik menabrak lalu tetap maju daripada berhenti —
// sama seperti penalti keluar aspal.
const CAR_HIT_R = 8;                      // radius tumbukan mobil (px)
const CAR_HIT_PEN = 30;                   // poin per tabrakan (HUD + seleksi)
const HIT_CD = 45;                        // jeda langkah antar-tabrakan mobil yang sama
const HIT_GRACE = 45;                     // tabrakan tidak dihitung saat lepas start
// Kapan penalti tabrakan dihitung. 'always' membuat fase penemuan berisik:
// mobil start berdesakan dan dihukum karena berkerumun, bukan karena salah
// menyetir (20 seed × 400 gen: generasi berlap 224 → 137). 'champ' menahannya
// sampai ada mobil yang benar-benar lap, saat balapan sudah berbentuk.
// Satu percobaan menambah sensor lawan (jarak & arah mobil terdekat) supaya
// menghindar bisa dipelajari: hasilnya justru lebih buruk (generasi berlap
// 224 → 114–155, kecepatan lap 85,6 → 71,7–82,9 km/j), jadi mobil tetap tidak
// "melihat" lawan dan penalti ini murni hukuman hasil akhir, bukan sensor.
const HIT_GATE = 'champ';
// Mobil yang merayap dihukum. Kalau kecepatan tetap di bawah SLOW_KMH selama
// SLOW_STEPS langkah (60 langkah = 1 detik), dipotong SLOW_PEN. Dihitung per
// episode 1 detik, bukan per langkah, jadi besarnya sebanding penalti kejadian
// lain dan mobil yang cuma melambat sesaat di tikungan — masih di
// atas 30 km/j — tidak dihukum. Mobil diam/macet kehilangan poin terus sampai
// balapan berakhir, jadi "diam tapi aman" tidak pernah lebih untung.
const SLOW_KMH = 30;                      // ambang kecepatan lambat
const SLOW_STEPS = 60;                    // 60 langkah = 1 detik
const SLOW_PEN = 20;                      // poin per detik di bawah ambang
// Kapan hukuman lambat aktif. 'always' memperlambat pencarian lap pertama
// dengan parah (20 seed × 400 gen: generasi berlap 224 → 168, kecepatan lap
// 25 gen terakhir 85,6 → 60,4 km/j) karena fase penemuan memang butuh merangkak
// untuk mencoba; mobil hanya belajar ngebut lalu keluar aspal. Setelah fase
// juara (ada mobil yang benar-benar lap) aturan ini aktif dan tidak lagi
// mengganggu penemuan. Sama polanya dengan SEC_GATE.
const SLOW_GATE = 'champ';
// Pace = km/j rata-rata sepanjang umur mobil; hanya positif, jadi mobil pelan
// tidak dihukum, tetapi mobil cepat dapat lebih. Sempat dicoba .25 (dan .40);
// di 40 seed × 400 generasi PACE_W .40 merusak (hanya 13/20 seed bisa lap di
// uji 20 seed pertama) dan .25 tidak konsisten antar-set seed, jadi .10
// dipertahankan. Yang menaikkan kecepatan terukur adalah bonus kecepatan
// sektor + slot mutasi yang tidak lagi terbuang (SIGMAS_AFTER[0]).
const PACE_W = .10;                       // poin per km/j rata-rata (dorong lebih cepat)
// Zigzag: akumulasi |perubahan setir| × kecepatan maju, dengan setir yang
// dihaluskan dulu (low-pass). Setir mentah bergetar tiap langkah karena sensor
// jarak berundak; menghukum getaran itu justru memperlambat pencarian lap.
// Setelah dihaluskan, yang tersisa adalah osilasi jalur yang terlihat: mobil
// membelok kiri-kanan bergantian. Ditimbang kecepatan supaya penalti sebanding
// jarak tempuh — mobil diam tidak menumpuk penalti, dan mobil yang menempuh
// jarak lebih jauh tetap mendapat kemajuan lebih besar.
// Diukur 2026-12-08, 8 seed × 500 generasi: osilasi setir pemimpin 25 generasi
// terakhir 0,48 → 0,33; kecepatan lap ~102 → ~103 km/j; generasi berlap
// 183 → 168 (pencarian lap pertama sedikit lebih lambat, variasi antar-seed
// besar seperti biasa). Bobot > 1 mulai memotong kecepatan dan lap.
const ZIG_W = .6;                         // bobot penalti osilasi setir (zigzag)
// Lap cepat: bonus lap diskalakan terhadap kecepatan rata-rata lap itu. Lap
// secepat LAP_REF_KMH dibayar penuh (LAP_REWARD di HUD, LAP_FIT_BONUS untuk
// seleksi), lap yang lebih cepat dibayar lebih, yang lebih lambat kurang.
// Pengalinya dibatasi .75..LAP_SPEED_CAP supaya menyelesaikan lap tetap selalu
// lebih untung daripada tidak menyelesaikannya. Ini yang membuat mobil mengejar
// waktu lap, bukan sekadar jumlah lap, tanpa kembali ke bonus berbasis rekor.
const LAP_REF_KMH = 100;                  // km/j acuan untuk bonus lap penuh
const LAP_SPEED_CAP = 2;                  // batas atas pengali bonus lap

// Kecepatan sektor: selain lap, tiap checkpoint yang dilewati juga membayar
// bonus kecepatan sektor yang baru ditempuh. Satu sektor punya jarak tetap,
// jadi waktu sektor langsung berarti kecepatan: sektor cepat dibayar lebih.
// Bedanya dengan bonus lap, hadiahnya datang per sektor (bukan menunggu lap
// penuh), sehingga tiap sektor yang lebih cepat langsung dibayar. Bonus baru
// aktif setelah fase juara (lihat SEC_GATE) supaya fase penemuan lap tidak
// dikejar ngebut. Bonusnya bertingkat di atas SEC_BASE_KMH: sektor lambat tidak
// dapat apa pun (tidak ada hadiah gratis yang mendilusi sinyal kecepatan).
const SEC_REWARD = 18;                    // poin HUD tiap sektor pada kecepatan referensi
// 30% poin sektor masuk fitness. Diukur 40 seed × 400 generasi: bonus ini
// sendirian praktis netral (hampir identik baseline) — sinyal kecepatannya
// melengkapi HUD, tetapi supaya benar-benar terpakai evolusi butuh variasi
// mutasi di slot yang tadinya sigma 0 (lihat SIGMAS_AFTER). Jangan naikkan
// bobot ini tanpa mengukur: reward per kejadian yang terlalu besar bisa
// mengunci slotBest/champFit pada sektor yang kebetulan cepat.
const SEC_W = .3;                         // bobot fitness poin kecepatan sektor
const SEC_BASE_KMH = 80;                  // di bawah ini bonus sektor = 0
const SEC_REF_KMH = 30;                   // kenaikan km/j untuk bonus penuh (1×)
const SEC_CAP = 2;                        // batas atas pengali bonus sektor
// Kapan bonus kecepatan sektor aktif. 'lap' = hanya setelah mobil itu sendiri
// menyelesaikan lap (fase penemuan tetap bersih), 'champ' = setelah balapan
// punya juara yang bisa lap, 'always' = sejak checkpoint pertama. Diukur 20
// seed × 400 generasi: 'always' memperlambat penemuan lap (lap pertama 132 →
// 177, seed yang bisa lap 18/20 → 17/20, generasi berlap 241 → 190), 'champ'
// setara baseline. Jangan set 'always'. Gate 'lap' nyaris tidak aktif karena
// mobil biasanya baru menyelesaikan satu lap per generasi.
const SEC_GATE = 'champ';

// ── posisi balap (mengejar P1) ──
// P1 = jarak terjauh di antara mobil. Tiap kali mobil melewati checkpoint
// dalam keadaan memimpin, ia dapat P1_REWARD. Dihitung per kejadian (seperti
// checkpoint biasa), bukan per langkah, supaya tidak bisa dipanen oleh mobil
// yang berputar/osilasi peringkat. Untuk mendapatkannya mobil harus benar-
// benar menyalip pemimpin sebelum checkpoint berikutnya. Mobil yang diam atau
// keluar aspal tidak mendapat poin posisi.
const P1_REWARD = 12;                     // poin per checkpoint yang dilewati sebagai P1
// Bobot seleksi kecil: reward posisi penuh tetap tampil di HUD, tetapi hanya
// 10% masuk fitness. Bobot besar membuat slotBest/champFit terkunci oleh
// generasi yang kebetulan banyak memimpin checkpoint, sehingga otak yang lebih
// cepat tidak pernah menggantikannya. Diukur 20 seed × 400 generasi: POS_W .1
// setara baseline (generasi berlap 284 vs 287, lap tercepat 101,0 vs 101,9 km/j),
// sedangkan POS_W 1 (300 generasi) menurunkan generasi berlap 191 → 153.
const POS_W = .1;                         // bobot reward posisi pada fitness seleksi

// ── kecepatan keluar tikungan ──
// Tikungan dideteksi sekali dari garis tengah (lihat `CORNERS` di js/track.js):
// perubahan arah > CORNER_ANG rad dalam CORNER_K titik dianggap tikungan, dan
// titik keluarnya = EXIT_AFTER titik setelah tikungan itu selesai. Tiap kali
// mobil melewati titik keluar ke depan (sekali per tikungan per lap, pola yang
// sama dengan checkpoint) ia dibayar menurut km/j saat itu. Tujuannya mengajari
// mobil mengerem sebelum tikungan lalu gas lebih awal di tikungan berikutnya.
// EXIT_W = 0 mematikan reward ini (perilaku identik dengan sebelum fitur ada).
// Diukur 2026-12-08 (20 seed × 400 gen, seed 1–20 dan 21–40 terpisah): kecepatan
// keluar tikungan 95,1 → 99,7 (seed 1–20) dan 83,9 → 87,5 km/j (21–40), selisih
// berpasangan +4,4 ± 0,8 km/j (32/37 seed naik); lap tercepat 25 gen terakhir
// +1,9 ± 1,1 km/j; seed yang bisa lap, generasi berlap, dan lap/mobil tetap
// setara. Pembayaran per tikungan dengan ambang 80 km/j (bukan 60) dan bobot
// besar karena variasi antar-mobil kecil: W .3–1 dengan 15 poin/ambang 60 praktis
// tidak bergerak (exit +0,7 km/j). Naik bertahap sampai W 20 lalu jenuh
// (W 50: generasi 4 mobil lap 126 → 124).
const CORNER_K = 3;                       // jendela perubahan arah (titik)
const CORNER_ANG = .12;                   // rad: ambang kelengkungan sebuah tikungan
const CORNER_PEAK = .15;                  // rad: tikungan dengan puncak di bawah ini diabaikan
const CORNER_GAP = 3;                     // tikungan yang berjarak <= ini digabung
const EXIT_AFTER = 2;                     // titik di luar tikungan tempat kecepatan diukur
const EXIT_REWARD = 40;                   // poin HUD tiap tikungan pada kecepatan referensi
const EXIT_W = 10;                        // bobot fitness poin keluar tikungan
const EXIT_BASE_KMH = 80;                 // di bawah ini bonus = 0
const EXIT_REF_KMH = 20;                  // kenaikan km/j untuk bonus penuh (1×)
const EXIT_CAP = 2;                       // batas atas pengali
// Sama seperti SEC_GATE: 'champ' = baru aktif setelah ada mobil yang lap.
// 'always' (W 1) hanya satu titik data: lap/mobil 0,81 → 0,75; jangan dipakai.
const EXIT_GATE = 'champ';

// ── otak: MLP 10→12→2 ──
// In = 5 jarak dinding + kecepatan/slip/putaran + offset & arah trek.
// Out[0] = gas/rem bertanda (+ gas, − rem), out[1] = setir. Satu output bertanda
// lebih mudah dicari daripada dua output gas/rem terpisah yang saling meniadakan.
//
// Input tambahan eksperimen (default 'none' = topologi 10 input apa adanya):
//   'lead'    = selisih kecepatan mobil terdekat di depan (1 input, index 10)
//   'side'    = 2 sinar ±90° berjangkauan pendek (index 10-11)
//   'preview' = 2 input arah trek ke depan (index 10-11)
//   'both'    = side + preview (index 10-13)
// Varian bersifat saling eksklusif supaya index input tidak bertabrakan.
// Mengubah pilihan ini mengubah NIN/NW, jadi SAVE_KEY wajib di-bump.
const SENSE_EXTRA = 'none';
const EXTRA_N = { none: 0, lead: 1, side: 2, preview: 2, both: 4 };
const NIN = 10 + (EXTRA_N[SENSE_EXTRA] || 0), NHID = 12, NOUT = 2;
// 10*12 + 12 + 12*2 + 2 = 158 bobot
const NW = NIN * NHID + NHID + NHID * NOUT + NOUT;

// ── fisika kendaraan ──
// Spesifikasi mengikuti F1 (massa 800 kg, 0-100 km/j 2,4 s, top 360 km/j, rem 5 g,
// grip lateral 5 g). Satu langkah simulasi = 1/60 detik.
const CAR_SCALE = 0.62;                   // ukuran mobil relatif lintasan
const START_V = .45;                      // rolling start (px/langkah) ≈ 42 km/j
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

// ── populasi & sensor ──
const POP = 4;
const MAX_STEPS = 5200;
// generasi juga berakhir kalau tidak ada mobil yang maju sama sekali selama
// sekian langkah (mis. mobil berputar-putar di tempat). Tanpa ini satu generasi
// yang macet tetap memakan MAX_STEPS penuh dan latihan terasa sangat lambat.
const STALL_STEPS = 420;
const SENSE_ANG = [-1.05, -.52, 0, .52, 1.05];
// Jangkauan sinar sensor (px). 220 px ≈ 2,5 detik perjalanan pada 110 km/j,
// sedangkan jarak pengereman dari 110 km/j hanya ~20 px — jadi otak punya
// waktu memutuskan mengerem sebelum masuk belokan. Nilai sensor dinormalisasi
// 1 - hit/SENSE_LEN. Diukur 2026-12-08, 20 seed × 400 gen: 220 px praktis
// setara 155 px (generasi berlap 224 vs 217, kecepatan lap 25 gen terakhir
// 85,6 vs 85,7 km/j), sedangkan 260 px mulai memperlambat pencarian lap. Jangan
// memperpanjang tanpa mengukur ulang: input yang makin jauh membuat sinyal
// "tikungan dekat" makin kecil relatif terhadap noise.
const SENSE_LEN = 220;
// Sensor mobil di depan (hanya aktif bila SENSE_EXTRA = 'lead'): simulasi mencari
// mobil lain terdekat yang berada di depan hidung dalam kerucut sempit, lalu
// mengirim SELISIH kecepatannya terhadap kecepatan mobil ini. Tujuannya supaya
// otak bisa belajar menyesuaikan kecepatan pada mobil di depan (pelan bila yang
// di depan pelan, ikut menyalip bila yang di depan cepat). Catatan: sensor lawan
// versi jarak + arah (NIN 10→12) sudah diukur merusak evolusi (lihat AGENTS.md),
// karena input itu ramai saat mobil berkerumun di grid start.
const LEAD_AT = 10;                       // index input di vektor sensor
const LEAD_RANGE = 120;                   // px: jangkauan pandang ke depan
const LEAD_SIDE = 18;                     // px: setengah lebar kerucut pandang
const LEAD_SPD_REF = .5;                  // px/langkah (≈47 km/j) untuk nilai ±1
// Kapan sensor mobil depan aktif. 'champ' (default) = input 0 sampai ada mobil
// yang benar-benar menyelesaikan lap; 'always' = aktif sejak start.
// Sama alasannya dengan SEC_GATE/HIT_GATE: di fase penemuan mobil berkerumun di
// grid start sehingga input ini ramai dan otak belajar menghindari lawan, bukan
// menyusuri trek.
const LEAD_GATE = 'champ';
const SIDE_ANG = [-Math.PI / 2, Math.PI / 2];
const SIDE_LEN = 40;
const PREVIEW_K = [8, 20];                // titik garis tengah di depan (~9,5 px/titik)
const PREVIEW_ANG = 1.2;                  // sudut (rad) yang dinormalisasi ke ±1
const COLORS = ['#ef4444', '#38bdf8', '#fbbf24', '#a78bfa'];
const NAMES = ['Merah', 'Biru', 'Kuning', 'Ungu'];

// ── evolusi: fase penemuan + fase juara ──
// Sebelum ada lap: keempat garis menjelajah sendiri-sendiri. Setelah ada lap:
// satu mobil selalu menjalankan juara tanpa mutasi, mobil lain memakai elit slot
// (otak yang sudah terbukti lap dengan spawn slot itu) atau mutasi kecil.
// Dulu keempat mobil selalu dimutasi sehingga otak terbaik tidak pernah diuji
// ulang dan tampilan jauh lebih buruk dari best-ever.
const SIGMAS = [.18, .28, .38, .50];       // besar mutasi saat masih mencari lap pertama
// Setelah ada lap: mutasi kecil dari elit supaya mobil lain ikut bisa lap.
// Slot 0 JANGAN 0: generasi ganjil menjalankan anak mutasi untuk tiap slot
// selain juara, jadi sigma 0 hanya mengevaluasi salinan identik dengan generasi
// genap — 25% evaluasi terbuang sehingga garis itu tidak pernah mencari varian
// yang lebih cepat. Diukur 40 seed × 400 generasi: .05 pada slot 0 menaikkan
// kecepatan lap 25 gen terakhir 98,3 → 101,1 km/j (rata-rata semua seed
// 83,6 → 85,9), tampilan 1,52 → 1,57 lap, tanpa mengurangi seed yang bisa lap
// (34/40) maupun generasi berlap (207/400). Membesarkan slot lain (mis.
// .05,.04,.08,.10) hasilnya sama.
const SIGMAS_AFTER = [.05, .02, .04, .08];
// Sigma untuk slot yang belum punya elit lap: cukup untuk beradaptasi dengan
// posisi start slotnya, tetapi tidak sebesar fase penemuan.
const SIGMAS_ADAPT = [0, .10, .12, .16];
const MUT_RATE = .38;                      // peluang tiap bobot ikut termutasi
const XOVER = .35;                         // peluang anak penjelajah = kawin silang dua elit
const MIGRATE = .35;                       // peluang anak mulai dari otak juara
const IMMIGRANT = .05;                     // peluang slot penjelajah diisi otak acak
// Restart fase penemuan: kalau belum ada lap dan fitness juara tidak naik
// selama RESTART_GENS generasi, RESTART_N garis terlemah dibuang dan diganti
// otak acak (garis terbaik tetap hidup). Tanpa ini sebagian seed terkunci
// selamanya di hairpin (~0,25 atau ~0,4 lap). Diukur 2026-12-08, 40 seed ×
// 400 gen: seed yang bisa lap 32 → 35, generasi berlap 197 → 199, kecepatan lap
// 25 gen terakhir (rata-rata semua seed) 79,6 → 85,8 km/j. 60 dan 100 generasi
// tidak konsisten antar-set seed; RESTART_N 3 tidak lebih baik.
const RESTART_GENS = 80;
const RESTART_N = 2;

// v6: bonus kecepatan sektor ditambahkan, jadi skala fitness berubah (semua
// fitness baru lebih tinggi). Save v5 tidak dimuat agar slotBest/champFit lama
// tidak membajak seleksi dengan satuan yang berbeda.
// v7: sensor lebih panjang (SENSE_LEN 155 → 220) serta penalti tabrakan mobil
// dan terlalu lambat. Arti tiap input sensor berubah, jadi bobot lama tidak
// berlaku lagi.
// v8: reward kecepatan keluar tikungan (EXIT_*) masuk fitness, skala fitness naik.
const SAVE_KEY = 'racing-ai-brain-v8';

RA.CFG = {
  W, H,
  TRACK_W, CELL, GW, GH, TRACK_STR,
  N_CP, CP_REWARD, LAP_REWARD, LAP_FIT_BONUS, LAP_REF_KMH, LAP_SPEED_CAP,
  SEC_REWARD, SEC_W, SEC_BASE_KMH, SEC_REF_KMH, SEC_CAP, SEC_GATE,
  CRASH_PEN, PACE_W, ZIG_W, P1_REWARD, POS_W,
  CORNER_K, CORNER_ANG, CORNER_PEAK, CORNER_GAP, EXIT_AFTER,
  EXIT_REWARD, EXIT_W, EXIT_BASE_KMH, EXIT_REF_KMH, EXIT_CAP, EXIT_GATE,
  CAR_HIT_R, CAR_HIT_PEN, HIT_CD, HIT_GRACE, HIT_GATE,
  SLOW_KMH, SLOW_STEPS, SLOW_PEN, SLOW_GATE,
  NIN, NHID, NOUT, NW,
  CAR_SCALE, START_V, PX_PER_M, DT, A2, KMH, PH,
  POP, MAX_STEPS, STALL_STEPS, SENSE_ANG, SENSE_LEN, SENSE_EXTRA, LEAD_AT, LEAD_RANGE, LEAD_SIDE, LEAD_SPD_REF, LEAD_GATE,
  SIDE_ANG, SIDE_LEN, PREVIEW_K, PREVIEW_ANG, COLORS, NAMES,
  SIGMAS, SIGMAS_AFTER, SIGMAS_ADAPT, MUT_RATE, XOVER, MIGRATE, IMMIGRANT,
  RESTART_GENS, RESTART_N,
  SAVE_KEY
};
RA.util = { clamp, gauss };

})(window.RA = window.RA || {});
