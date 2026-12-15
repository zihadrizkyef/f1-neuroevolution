# Arsitektur AI

Dokumen ini menjelaskan bagaimana mobil-mobil "melihat" trek, mengambil
keputusan, dan bagaimana keputusan itu diseleksi dari generasi ke generasi.
Semua angka sumber ada di `js/config.js`; dokumen ini menjelaskan **mengapa**
angkanya begitu dan **cara mengubahnya dengan aman**.

Ringkas: **sensor → MLP 5→12→2 → gas/setir → fisika → jarak (+ shaping) → evolusi.**
Fitness bisa ditambah bonus gas dalam (aktif, `W_GAS=0.01`), bonus kecepatan,
penalti slip/tepi, dan bonus checkpoint (blok `FIT`). Suku selain gas punya
**bobot 0**: 20 seed × 300 generasi belum menunjukkan kombinasi yang mengalahkan
jarak murni. Lihat bagian "Fitness ber-shaping".

## Alur data

```
                   ┌──────────────────────────────────────────────┐
                   │              RA.Sensors.read(car)            │
                   │  offset · heading · speed · curvature ·       │
                   │  slip · [lookNear]                            │
                   └───────────────────┬──────────────────────────┘
                                       │ Float32Array(NIN), [-1..1]
                                       ▼
                   ┌──────────────────────────────────────────────┐
                   │        RA.Brain.forward(brain, x)            │
                   │        5 → 12 tanh → 2 tanh                  │
                   └───────────────────┬──────────────────────────┘
                                       │ out[0], out[1]
                                       ▼
   out[0] ≥ 0 → gas              RA.Car.step(car)             out[1] → setir
   out[0] < 0 → rem        (bicycle model + friction circle)   (±maxSteer)
                                       │
                                       ▼
                     posisi, kecepatan, slip, keluar aspal?
                                       │
                                       ▼
              RA.Sim.stepCar: nearestIdx → dist, checkpoint, lap
                                       │
                                       ▼
        gen selesai → RA.Sim.evolve: fitness = dist + FIT → populasi berikutnya
```

Pemisahan tanggung jawab:

| Modul | Tahu apa | Tidak tahu |
|---|---|---|
| `js/config.js` | semua angka, `SENSOR_SPEC`, topologi | cara menghitung sensor |
| `js/sensors.js` | geometri trek + rumus sensor | fisika, otak, evolusi |
| `js/brain.js` | bobot MLP | sensor, mobil |
| `js/car.js` | fisika, aktuator | sensor mana yang aktif |
| `js/sim.js` | progres, checkpoint, seleksi | sensor, gambar |

`car.js` hanya memanggil `RA.Brain.forward(car.brain, RA.Sensors.read(car))`.
Menambah sensor tidak menyentuh fisika.

## Sensor

### Kontrak

```js
RA.Sensors.read(car) → Float32Array(NIN)
```

- Murni membaca `car.x`, `car.y`, `car.psi`, `car.spd`, `car.idx` dan `cl[]`.
  Tidak pernah mengubah state.
- Buffer hasil **dipakai ulang** setiap langkah. `Brain.forward` membacanya
  seketika, jadi jangan menyimpan referensinya.
- Urutan nilai = urutan `ACTIVE_SENSORS` (turunan `SENSOR_SPEC` yang `on: true`).
- Saat load, modul mencocokkan spec dengan implementasi dan melempar error bila
  ada id tanpa implementasi, jumlah nilai berbeda, atau total ≠ `NIN`.

### Katalog

| id | Aktif | Nilai | Arti | Rumus |
|---|---|---|---|---|
| `offset` | ✅ | 1 | simpangan lateral dari garis tengah | `cross(t, car−cl[i]) / (TRACK_W/2)` |
| `heading` | ✅ | 1 | selisih arah hidung vs arah trek | `atan2(cross(t,h), dot(t,h)) / (π/2)` |
| `speed` | ✅ | 1 | kecepatan / kecepatan puncak | `|v| / V_REF` |
| `curvature` | ✅ | 1 | arah + tajam tikungan di depan | `bend(t_now, t_ahead)` (pembagi π) |
| `slip` | ✅ | 1 | sudut slip lateral bertanda | `atan2(vy, vx) / slipNorm` |
| `lookNear` | ⬜ opsional | 1 | arah titik trek 14 titik di depan | `atan2(cross(h,d), dot(h,d)) / (π/2)` |
| `cornerDist` | ⬜ opsional | 1 | arah + jarak tikungan ≥30° berikutnya | `sign(bend) · (1 − j/cornerScan)` |
| `trackName` | ⬜ opsional | 1 | identitas sirkuit (`TRACK_ID`) | `clamp(TRACK_ID / 8, −1, 1)` (konstan) |
| `cornerNo` | ⬜ opsional | 1 | nomor belokan terdekat, 1…K | `2·no/K − 1` |

Keterangan:

- `t` = arah trek lokal di `car.idx`, `h` = arah hidung mobil,
  `d` = `cl[(idx + ahead) % N] − posisi mobil`.
- `curvature` = sudut antara arah trek sekarang dan arah trek di `idx + curvAhead`
  (default 18 titik, ≈170 px). Pembaginya **π, bukan `ANG_NORM`**, supaya belokan
  >90° (hairpin) tidak jenuh; ±1 berarti belokan ±180° dalam jendela itu.
- `slip` memakai kecepatan **body** (`car.vx`/`car.vy`), bukan dunia; `slipNorm =
  π/6` (30° → 1) karena sudut slip nyata hanya beberapa derajat. Di bawah
  0,05 px/langkah nilainya dipaksa 0 agar noise `atan2` tidak masuk ke otak.
- Arah trek dihitung dari beda tengah `cl[i−3] … cl[i+3]`, bukan satu segmen,
  supaya stabil terhadap noise grid.
- `V_REF = 100 · PX_PER_M · DT` = kecepatan puncak F1 di skala ini (±360 km/j).
- `ANG_NORM = π/2`: sudut 90° dipetakan ke 1. Cukup resolusi untuk sudut kecil
  dan tidak pernah melampaui ±1.
- `trackName` = identitas trek. Dengan satu sirkuit nilainya konstan, sehingga
  **tidak membawa informasi baru** bagi MLP (setara bias). Nilainya dipakai
  sebagai fondasi bila latihan multi-trek ditambahkan; dua trek akan memberi
  dua nilai berbeda yang bisa dibedakan otak.
- `cornerNo` memakai daftar `RA.Track.CORNERS` yang dihitung sekali saat load:
  arah trek dibandingkan pada jendela ±`cornerDetectWin` titik; perubahan
  ≥ `cornerNoAng` (20°) ditandai, deteksi berurutan dalam `cornerMerge` titik
  digabung, lalu belokan dinomori 1…K dari garis start. Sensor mencari nomor
  belokan terdekat memakai jarak cyclic (`min(d, N−d)`), jadi tidak ada lompatan
  di seberang start/finish. Nilainya diskrit (1…K), bukan sudut; informasi sudut
  dan jarak tetap dari `curvature` / `cornerDist`.

### Normalisasi & tanda

Semua nilai berada di kira-kira `[-1, 1]`, kecuali `speed` di `[0, 1]`.
Tanda mengikuti layar (sumbu y ke bawah): **positif = ke kanan arah balap**.
`offset` dan `lookNear` memakai konvensi tanda yang sama, jadi setir positif
selalu berarti "belok kanan" baik untuk koreksi posisi maupun target di depan.

Input yang skalanya tidak seragam membuat mutasi kecil berperilaku sangat
berbeda per bobot; karena itu semua sensor dinormalisasi di dalam modul, bukan
di otak.

### Hasil ablasi (20 seed × 300 generasi)

Protokol: `node tools/headless.js 300 <seed>` dengan `SENSORS=<daftar>`.
"Bisa lap" = minimal satu mobil menyelesaikan satu lap kapan pun selama 300
generasi. Jarak dan kecepatan dirata-ratakan di 20 seed (seed gagal dihitung
nol untuk kecepatan).

| Sensor | Bisa lap | Rata-rata jarak terbaik | Catatan |
|---|---|---|---|
| tanpa sensor | 0/20 | 0,20 lap | baseline, tidak mungkin lap |
| `offset` | 18/20 | 1,40 lap | sudah cukup untuk sebagian besar seed |
| `offset,heading` | 17/20 | 1,44 lap | tidak lebih baik dari offset saja |
| `offset,heading,speed` | **20/20** | **1,75 lap** | baseline 3 sensor |
| + `curvature` | 15/20 | 1,61 lap | **lebih cepat saat berhasil** (112,9 km/j, sampai 2,4 lap) tapi 5 seed macet di hairpin ±0,25–0,52 lap |
| + `slip` (π/6) | 20/20 | 1,72 lap | tidak menambah kecepatan (95,4 vs 97,7 km/j) |
| + `lookNear` | 15/20 | 1,64 lap | lebih cepat saat berhasil (~110–143 km/j), tapi lebih rapuh |
| + `lookNear,lookFar` | 1/5 | ≤0,43 lap | ditolak, lihat di bawah |

Kesimpulan yang dipakai:

1. `offset` adalah sensor paling penting: tanpa itu otak tidak punya sinyal
   error sama sekali.
2. `speed` bukan sekadar pelengkap: ia menaikkan keberhasilan dari 17/20 ke
   20/20 dengan menstabilkan keputusan gas/rem.
3. `heading` sendiri tidak menambah keberhasilan, tetapi murah dan memberi
   informasi fase (mobil sedang berbelok atau lurus) yang dipakai bersama
   `offset`; dipertahankan karena tidak merugikan di 20 seed.
4. Setiap input tambahan harus membayar dirinya sendiri. Dengan hanya 4
   evaluasi per generasi, satu dimensi yang berkorelasi lebih sering
   memperlambat konvergensi daripada menambah kemampuan.
5. `curvature` dan `slip` sudah diukur; saat ini keduanya **dinyalakan** untuk
   uji di browser, padahal masing-masing tidak mengalahkan baseline 3 sensor:
   `curvature` memperlihatkan pola seperti `lookNear` — saat berhasil mobilnya
   jauh lebih cepat (rata-rata 112,9 km/j, terbaik 136,6, sampai 2,4 lap), tetapi
   5/20 seed macet di hairpin ±0,25–0,52 lap; `slip` netral (20/20 lap, 95,4 vs
   97,7 km/j). Matikan kembali bila uji browser tidak menunjukkan perbaikan.

Sweep tuning (seeds 1–5, pembanding `curvAhead = 18` yang lolos 4/5):
`curvAhead = 12` → 3/5, `curvAhead = 24` → 2/5. Untuk `slip`, `slipNorm = π/6`
(20/20 seed penuh) mengalahkan π/4 (19/20) dan π/2 (4/5 seed). Angka lengkap
bisa direproduksi dengan `CURV_AHEAD`/`SLIP_NORM` di harness.

## Otak

MLP sederhana dengan bobot flat (`Float32Array`):

```
NIN → NHID (tanh) → NOUT (tanh)
 5  →  12          →  2
NW = NIN·NHID + NHID + NHID·NOUT + NOUT = 5·12 + 12 + 24 + 2 = 98
```

- `out[0]` = gas/rem **bertanda** (`+` gas, `−` rem). Satu sinyal, bukan dua
  output terpisah — dua output terpisah saling meniadakan dan membuat sebagian
  besar otak acak diam di tempat.
- `out[1]` = setir (`+` kanan, `−` kiri), diskalakan `maxSteer / (1 + .05·v²)`.
- Bobot disimpan penuh (tanpa pembulatan) di `localStorage`.

## Evolusi (ringkas)

Dua fase, diimplementasikan di `js/sim.js`:

1. **Penemuan** (belum ada lap): 4 garis independen, tiap garis menyimpan otak
   terbaiknya sendiri; mutasi makin besar bila garis mandek; restart berkala
   membuang garis terlemah.
2. **Juara** (sudah ada lap): satu slot menjalankan otak juara tanpa mutasi di
   slot asalnya; slot lain memakai elit slot atau juara dengan mutasi kecil;
   generasi genap menjalankan elit apa adanya.

Fitness = jarak tempuh (`car.dist`, satuan titik garis tengah; 1 lap ≈ `N`)
ditambah reward shaping dari blok `FIT`. BonusGas aktif dengan bobot kecil;
suku lain tetap 0 karena belum menang di pengukuran.

## Fitness ber-shaping

Blueprint F1 (speed/slip/edge/checkpoint) diterjemahkan ke satuan poin garis
tengah, bukan "per frame". `js/sim.js` menambah `car.fit` tiap langkah:

```
car.fit += d                                                  // basis: progres
         + W_SPEED · v · max(0, d)                            // hanya saat maju
         + W_GAS   · gas+ · straight · v · max(0, d)          // gas dalam, trek lurus
         − W_SLIP  · |heading| · v                            // per langkah
         − W_EDGE  · max(0, |offset| − EDGE_T0) · v           // per langkah
         + W_CP    (saat melewati checkpoint; 12×/lap)
```

- `v` = sensor `speed` (0..1), `heading`/`offset` = ±1, `d` = perubahan index
  garis tengah pada langkah itu. Semua suku memakai satuan poin yang sama.
- `gas = car.act.gas` (0..1, throttle hasil otak); `gas+ = max(0,
  (gas−GAS_T0)/(1−GAS_T0))` dengan `GAS_T0 = 0.7`, jadi 0 sampai 70% dan 1 pada
  gas penuh. `straight = max(0, 1 − |curvature|/GAS_CURV_T0)` dengan
  `GAS_CURV_T0 = 0.2` (≈36°); `curvature` diambil dari `IMPL.curvature` lewat
  `RA.Sensors.measure`, bukan dihitung ulang di `sim.js`.
- **Penalti dikalikan `v`**: mobil yang berhenti tidak mendapat fitness lebih
  baik daripada mobil yang maju lalu keluar aspal — jebakan yang sudah
  tercatat. Bonus kecepatan digerbang `d > 0` supaya berputar di tempat tidak
  bisa farming.
- `RA.Sensors.measure(car)` dihitung dari `IMPL` sensor yang sama; `sim.js`
  tidak menduplikasi rumus normalisasi.
- `CURRICULUM` hanya bisa **menaikkan** `W_SPEED` secara monoton. Skala yang
  turun akan membuat `slotBest`/`champFit` lama lebih tinggi dari yang bisa
  dicapai, dan evolusi terkunci.

Hasil ukur (20 seed × 300 gen, `W_SPEED`/`W_EDGE` = 0 kecuali disebut):

| Konfigurasi | Bisa lap | Rata-rata jarak | Km/j lap 25 gen terakhir |
|---|---|---|---|
| tanpa shaping (default) | 20/20 | **1,75 lap** | **97,7** |
| `W_SLIP=0.1` | 20/20 | 1,73 lap | 96,0 |
| `W_SLIP=0.1, W_CP=2` | 20/20 | 1,74 lap | 96,7 |
| `W_SPEED=0.15, W_SLIP=0.2, W_EDGE=0.15, W_CP=4` | 17/20 | 1,75 lap | 98,3 |
| `W_EDGE=0.15` sendirian | 19/20 | — | — |

Keempat suku di atas belum ada yang mengalahkan jarak murni; bobotnya 0. Penalti
tepi paling meragukan: mobil sudah mati saat menyentuh tepi, jadi hukumannya
tumpang tindih dengan aturan episode.

Bonus gas diukur terpisah (5 seed × 300 gen, bukan 20 seed seperti tabel di atas,
jadi angkanya tidak langsung sebanding):

| Konfigurasi | Bisa lap | Rata-rata jarak | Km/j lap 25 gen terakhir |
|---|---|---|---|
| baseline (5 seed) | 5/5 | 2,17 lap | 121,8 |
| `W_GAS=0.01`, `GAS_CURV_T0=0.2` (aktif) | 5/5 | 2,10 lap | 117,7 |
| `W_GAS=0.03`, `GAS_CURV_T0=0` | 2/5 | — | — |
| `W_GAS=0.1`, `GAS_CURV_T0=0.2` | 4/5 | 1,74 lap | — |

Bonus gas tanpa gerbang memberi dorongan gas penuh juga di hairpin, yang membuat
beberapa seed macet. Karena itu `W_GAS` sengaja kecil dan digerbang `straight`;
bobot ini mengubah skala fitness, jadi `SAVE_KEY` di-bump ke `v14`.

Detail aturan evolusi ada di `AGENTS.md`; dokumen ini tidak menduplikasinya.

## Menambah sensor

Checklist:

1. Tambah entri di `SENSOR_SPEC` (`js/config.js`):
   `{ id: 'nama', n: 1, on: true }`. Urutan entri menentukan urutan input.
2. Implementasikan di `IMPL` (`js/sensors.js`) dengan bentuk
   `{ n: 1, read(ctx, car, out, o) { out[o] = ...; } }`.
   - Pakai `ctx.tx/ty` (arah trek), `ctx.hx/hy` (arah hidung), `bearing()`.
   - Normalisasi ke `[-1, 1]` di dalam sensor, bukan di otak.
   - Jangan mengubah state mobil.
3. Bump `SAVE_KEY` (`js/config.js`) karena panjang bobot berubah.
4. Ukur minimal 20 seed × 300 generasi, bandingkan dengan default sebelum
   menjadikannya `on: true`. Sensor yang tidak menang → `on: false` dan
   catat hasilnya di tabel ablasi.

Contoh sensor baru (jarak ke dinding terdekat kiri/kanan) sengaja **tidak**
disertakan karena belum diukur; menambahkannya tanpa data akan mengulang
kesalahan `lookFar`. `curvature` dan `slip` sekarang jadi contoh lengkap:
implementasi ada di `IMPL`, entri `SENSOR_SPEC`, plus baris hasil di tabel
ablasi dan tabel hasil negatif.

`trackName` dan `cornerNo` mengikuti checklist yang sama sampai titik 2 saja:
entri + implementasi sudah ada, tetapi keduanya sengaja **`on: false`**. Kalau
dua-duanya dinyalakan, NIN naik 5 → 7 dan NW 98 → 122; wajib bump `SAVE_KEY`
bersamaan dengan pengaktifan. Jalankan dulu:

```
SENSORS=offset,heading,speed,curvature,slip,trackName,cornerNo node tools/headless.js 300 <seed>
```

(di PowerShell: `$env:SENSORS='...'; node ...`) lalu bandingkan dengan baseline
`node tools/headless.js 300 <seed>` pada ≥20 seed.

Hasil awal (belum 20 seed, jadi belum cukup untuk keputusan final):

| Konfigurasi | Seed | Jarak terbaik (lap) | Seed bisa lap |
|---|---|---|---|
| baseline 5 sensor | 1–3 | 2,11 / 2,03 / 2,30 | 3/3 |
| + `trackName` + `cornerNo` | 1–5 | 2,09 / 2,22 / 1,89 / 0,43 / 2,24 | 4/5 (seed 4 macet total) |

Kombinasi tujuh input **lebih buruk** pada sampel ini: satu seed tidak pernah
lap dan yang lain bangun lap lebih lambat (gen 158/258 vs baseline 78–114).
Sesuai pola ablasi sebelumnya, menambah input saat hanya ada 4 evaluasi/generasi
memperbesar ruang pencarian tanpa informasi yang bisa dipakai. Karena itu
keduanya tetap mati; belum diukur mana dari keduanya yang paling merugikan.

## Hasil negatif yang tercatat

Jangan mengulang percobaan ini tanpa alasan baru:

| Percobaan | Hasil |
|---|---|
| Lookahead jauh (20–38 titik) bersama lookahead dekat | 1/5 seed lap; 4/5 macet di hairpin idx ±118. Dua horizon memberi sinyal yang saling bertabrakan dan menambah dimensi. |
| Dua lookahead tanpa `offset` | Tidak diuji; `offset` terbukti pondasi termurah. |
| Sensor lawan / posisi mobil lain | Tidak relevan: tidak ada tabrakan, dan di versi sebelumnya input ini merusak pembelajaran. |
| Lidar / raycast ke tepi aspal | Belum diuji di versi ini. Di trek selebar konstan dengan garis tengah diketahui, informasinya tumpang tindih dengan `offset`+`heading`; hanya berguna bila garis tengah dicabut agar otak bisa digeneralisasi. |
| Posisi absolut `x,y` atau indeks checkpoint | Membocorkan jawaban dan overfit ke satu `TRACK_STR`. |
| Penalti waktu / penalti keluar aspal yang diskalakan sisa jarak | Membuat mobil yang diam lebih baik daripada mobil yang maju lalu keluar. Berbeda dengan shaping per langkah di atas yang dikalikan kecepatan (nol saat diam) dan tetap berada di bawah jarak. |
| Reward shaping dense (speed/slip/edge/checkpoint) dengan bobot besar | 17/20 seed lap (macet di hairpin) pada kombinasi penuh. Dalam satuan poin, bobot besar mendominasi jarak dan merusak fase penemuan. |
| `curvature` (arah + tajam tikungan 18 titik ke depan) | 15/20 seed lap, 1,61 lap. Saat berhasil mobilnya **jauh lebih cepat** (112,9 km/j, terbaik 136,6, sampai 2,4 lap), tetapi 5 seed macet di hairpin ±0,25–0,52 lap. Sweep `curvAhead` 12/24 lebih buruk (3/5, 2/5). Informasi tikungan tidak mengatasi local optimum eksplorasi. |
| `slip` bertanda (sudut slip lateral) | 20/20 seed lap tetapi di bawah baseline: 1,72 lap / 95,4 km/j (baseline 1,75 / 97,7). `slipNorm` π/4 → 19/20, π/2 → 4/5 seed. |
| `curvature` menggantikan `heading` (`offset,speed,curvature`) | 19/20 seed lap, 1,48 lap / 84,2 km/j. Membuang `heading` tidak dibayar oleh `curvature`. |

## Cara mengukur

```bash
node tools/headless.js 300 1
SENSORS=offset,heading,speed,lookNear node tools/headless.js 300 1
SENSORS=offset,heading,speed,curvature node tools/headless.js 300 1
CURV_AHEAD=24 SENSORS=offset,heading,speed,curvature node tools/headless.js 300 1
SLIP_NORM=0.7854 SENSORS=offset,heading,speed,slip node tools/headless.js 300 1
W_SLIP=0.1 W_CP=2 node tools/headless.js 300 1          # reward shaping
W_GAS=0.1 node tools/headless.js 300 1                  # bonus gas (bobot default 0.01)
GAS_CURV_T0=0 node tools/headless.js 300 1              # gas juga di tikungan (uji)
CURRICULUM=on node tools/headless.js 300 1              # jadwal bonus kecepatan
SENSORS=none node tools/headless.js 300 1        # baseline tanpa sensor
LOOK_NEAR=11 node tools/headless.js 300 1        # ubah jarak pandang
TRACE=250 node tools/headless.js 300 1           # hasil tiap mobil per generasi
```

Output yang dipakai untuk membandingkan: **jumlah seed yang bisa lap**,
jarak terbaik, generasi lap pertama, dan kecepatan lap 25 generasi terakhir.
Jangan menyimpulkan dari satu seed: varians antar-seed besar (lihat tabel
ablasi).

## Batasan yang diketahui

- **Local optimum di hairpin** (idx ±118, sekitar 380,410): sebagian seed
  berhenti di ±0,4 lap tanpa pernah menemukan cara melewatinya. Ini masalah
  eksplorasi evolusi, bukan sensor; restart/sigma sudah diuji dan tidak
  memperbaiki rata-rata.
- **Tidak ada generalisasi trek.** Sensor memakai garis tengah (`cl`), jadi
  otak terikat pada `TRACK_STR` ini. Mengganti sirkuit berarti mengukur ulang
  dan menaikkan `SAVE_KEY`.
- **`startSlot` memengaruhi hasil.** Otak yang bagus di satu slot belum tentu
  bagus di slot lain karena posisi/lateral start berbeda; `champSlot` dan
  `slotElite` menyimpan konteks itu.
- **4 evaluasi per generasi** adalah batas keras. Semua keputusan arsitektur
  (jumlah sensor, satu lookahead, NHID 12) mengikuti batas ini.

## Ablasi cornering (20 seed × 300 gen, default 5 sensor)

Tujuan: mendorong mobil memakai racing line (rem sebelum tikungan, luar–dalam–luar).

| Varian | Seed lap | Jarak terbaik (lap) | Lap 25 gen terakhir (km/j) |
|---|---|---|---|
| A baseline (5 sensor, fit = jarak) | 13/20 | 1,42 | 104,6 |
| B `W_SPEED=0.1` | 12/20 | 1,30 | 107,2 |
| B `W_SPEED=0.2` | 9/20 | 1,10 | 108,6 |
| B `W_SPEED=0.5` | 4/20 | 0,68 | 102,0 |
| C + `cornerDist` | 11/20 | 1,27 | 109,6 |
| D tanpa `offset` | 0/20 | 0,24 | — |
| E `cornerDist` + `W_SPEED=0.1` | 9/20 | 1,04 | 107,2 |

Kesimpulan: bonus kecepatan dan `cornerDist` sedikit menaikkan km/j pada seed
yang berhasil, tetapi mengurangi jumlah seed yang bisa lap. Membuang `offset`
merusak total. `cornerDist` (jarak + arah tikungan ≥30° dalam 60 titik) tetap
`on: false`. Dengan 4 evaluasi/generasi, hambatan utamanya adalah kapasitas
pencarian, bukan kurangnya informasi.

## Ukuran populasi (20 seed × 300 gen)

| POP | Seed lap | Jarak terbaik | Lap 25 gen terakhir |
|---|---|---|---|
| 4 | 13/20 | 1,42 lap | 104,6 km/j |
| **16** (default) | **19/20** | **2,10 lap** | **121,4 km/j** |

Lebih banyak evaluasi per generasi adalah perbaikan terbesar sejauh ini;
cocok dengan kesimpulan ablasi cornering bahwa hambatannya kapasitas pencarian.
