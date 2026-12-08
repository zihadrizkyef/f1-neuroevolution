# AGENTS.md — Racing AI

Panduan kerja untuk agent di repo ini. Baca dulu sebelum mengubah kode.

## Ringkasan

Demo satu halaman: **4 mobil F1 otonom belajar menyusuri sirkuit** dengan evolusi
(penjelajahan per mobil + juara elit yang tidak pernah dihapus). Tidak ada server wajib,
build step, dependency, atau test
framework. Aplikasi dipecah per tanggung jawab di folder `js/`, tetapi semuanya tetap
**classic script** (`<script src>`, bukan ES module) supaya halaman tetap bisa dibuka
langsung dengan double-click `index.html`. `track-from-svg.py` hanya alat bantu offline
untuk mengubah gambar SVG sirkuit menjadi daftar koordinat.

## Menjalankan

- Buka `index.html` langsung di browser (double-click / `start index.html`), atau
- `python -m http.server 8000` lalu buka `http://127.0.0.1:8000/`.

Tidak perlu instalasi apa pun. Progres latihan disimpan di `localStorage`
(key `racing-ai-brain-v3`: populasi berikutnya, otak juara, dan elit tiap slot);
tombol **Reset** menghapusnya.

## Struktur file

| File | Isi |
|---|---|
| `index.html` | Markup HUD/kontrol/teks penjelasan + urutan `<script>`. Tidak ada logika. |
| `css/style.css` | Seluruh style halaman. |
| `js/config.js` | Semua konstanta (kanvas, lintasan, checkpoint, topologi otak, fisika, populasi, penalti tabrakan/lambat, `SAVE_KEY`) + `clamp`/`gauss`. Dimuat pertama. |
| `js/track.js` | Parse `TRACK_STR` → `cl`, `N`, `LEN`/`PT_PX`, `CP`, `CORNERS`/`EXITS` (tikungan terdeteksi + titik keluar), `trackPath`, grid occupancy, `isTrack`, `nearestIdx`. |
| `js/brain.js` | MLP 10→12→2: `random`, `forward`, `mutate`, `crossover`. |
| `js/car.js` | Sensor mobil (sinar 220 px), fisika (bicycle model + friction circle), bekas ban, deteksi keluar aspal. |
| `js/sim.js` | State balapan (`RA.Sim.state`), timer checkpoint/lap, reward/fitness, rekor lap **per mobil**, `stepCar`, `simStep`, tabrakan mobil (`collideCars`), penalti lambat, `evolve` (juara + elit slot), reset rekor. |
| `js/storage.js` | Serialisasi populasi + juara + elit slot + rekor ke `localStorage` (`save`, `load`, `applySaved`, `clear`, `updateNote`). |
| `js/render.js` | Semua gambar kanvas + sparkline: `init`, `render`, `skid`, `clearMarks`, `spark`. |
| `js/main.js` | Render loop, kartu HUD **per mobil**, tombol kontrol (termasuk kecepatan 1–100×), bootstrap (muat otak tersimpan / mulai baru). |
| `tools/headless.js` | Alat bantu Node: jalankan ratusan generasi tanpa browser (stub DOM/canvas) untuk mengukur evolusi. |
| `track-from-svg.py` | Offline: parse path SVG → resample → relax → tulis `track_data.json`. **Tidak** dipakai saat runtime. |
| `track_data.json` | Artefak sementara dari script Python (tidak ada di repo sampai script dijalankan). Tidak dibaca oleh aplikasi. |
| `design/hud-redesign.html` | Mockup statis layout HUD per mobil (referensi desain, tidak dimuat aplikasi). |

## Arsitektur modul

Setiap file JS adalah IIFE yang mendaftarkan API ke satu namespace global:

```js
(function (RA) {
"use strict";
const { /* konstanta */ } = RA.CFG;
// ...implementasi privat...
RA.NamaModul = { /* API publik */ };
})(window.RA = window.RA || {});
```

Dependensi (urutan load di `index.html` **wajib** seperti ini):

```
config ─→ track ─→ brain ─→ car ─→ sim ─→ storage
                    ↑        │      │        │
                    └────────┴──────┴────────┴──→ render (butuh Sim.state)
                                                        │
                                                      main (merangkai semua)
```

- `config.js` tidak boleh bergantung pada modul lain.
- `track.js` hanya bergantung pada `RA.CFG`, `RA.util`.
- `car.js` memakai `RA.Track.isTrack`, `RA.Brain.forward`, dan `RA.Car.onSkid`
  (diisi `main.js` dengan `RA.Render.skid`) — jadi `car.js` tidak mengimpor render.
- `sim.js` memanggil `RA.Car.step`, dan `RA.Storage.save()` setiap 5 generasi
  (dipanggil saat runtime, bukan saat load, jadi urutan `sim` sebelum `storage` aman).
- `render.js` membaca `RA.Sim.state`, `RA.Track`, `RA.CFG`.
- `main.js` satu-satunya tempat yang menyentuh DOM, `requestAnimationFrame`, dan
  `localStorage` secara langsung (lewat `RA.Storage`).

**State bersama** hanya ada di `RA.Sim.state` (mobil, generasi, rekor sektor/lap,
histor, penanda kemajuan generasi `progressMark`/`stallSteps`, populasi berikutnya
`nextBrains`, garis keturunan tiap mobil `bestBrains[i]`/`slotBest[i]`/`slotStall[i]`,
juara global `champBrain`/`champFit`/`champSlot`/`champStarted`/`champWarmup`, elit per
slot `slotElite[i]`/`slotEliteFit[i]`, dan rekor lap per mobil
`carBestLap[i]`, `carLastLap[i]`, `carLapFlash[i]`). Penalti per mobil (`hitPts`,
`slowPts`, `hitCD`, `hitFlash`, `slowSteps`) hidup di objek mobil generasi berjalan,
bukan di `state`. Jangan menyimpan salinan state di modul lain; baca/tulis langsung ke
objek itu agar HUD, render, dan evolusi selalu sinkron.

## Aturan penting

### Commit & push setiap perubahan
- **Selalu commit dan push** setelah satu perubahan selesai dan sudah diverifikasi
  (untuk evolusi/fisika: ukur `tools/headless.js` di ≥5 seed dulu). Jangan biarkan
  pekerjaan yang sudah jalan menumpuk di working tree.
- Urutannya: `git status` → `git add -A` → `git commit -m "<ringkasan>"` → `git push`.
  Push ke remote branch yang sedang dipakai.
- Pesan commit menjelaskan **apa** dan **kenapa** (mis. "Scale lap reward by lap speed
  so cars chase faster laps"), bukan sekadar "update".
- Jangan commit artefak sementara (`track_data.json`) atau hasil eksperimen yang belum
  diuji. Pisahkan perubahan yang tidak berkaitan ke commit sendiri.
- Jangan force-push atau menulis ulang riwayat branch bersama.

### Modular tanpa build
- Tetap **classic script**: jangan memakai `import`/`export`, bundler, framework,
  CDN, atau `type="module"`. ES module gagal dibuka via `file://` karena CORS.
- Jangan menambah dependency runtime. Semua harus jalan dengan membuka `index.html`.
- Fungsi privat tetap di dalam IIFE; yang diekspor hanya lewat objek `RA.*`.
- Gaya kode: `const`/`let`, fungsi biasa, komentar berbahasa Indonesia, tanpa
  semicolon opsional yang berlebihan. Ikuti gaya yang ada.
- Jika menambah modul baru: daftarkan di tabel atas, tambahkan `<script>` pada urutan
  yang benar di `index.html`, dan pastikan tidak menciptakan siklus dependensi saat load.

### Lintasan adalah sumber kebenaran
- `TRACK_STR` (kini di `js/config.js`) adalah daftar `"x,y"` dipisah spasi, koordinat
  px kanvas, **berurutan searah balap** (mobil hanya maju mengikuti urutan ini).
  `cl[0]` = titik start/finish; garis start digambar di `cl[0]` dan `CP[0]` selalu index 0.
- `N` ≈ 322 titik, spasi ~9,5 px. Progres diukur dengan `nearestIdx` (jendela ±8 titik)
  di `js/track.js`; `d > 0` dianggap maju; lompatan > `N/2` dikoreksi sebagai mundur.
- Lebar aspal `TRACK_W = 44`; grid occupancy memakai `CELL = 4`. Trek yang lebih sempit
  dari ~8 px bisa berlubang di grid.
- **Jangan mengubah `W`/`H`** tanpa meregenerasi `TRACK_STR`; koordinat terikat ke 960×640.

### Alur mengganti sirkuit
1. Jalankan `python track-from-svg.py` (butuh `%USERPROFILE%\Downloads\drawing.svg`).
2. Salin `pts` dari `track_data.json` ke `TRACK_STR` di `js/config.js` sebagai
   `"x,y x,y ..."` (1 desimal).
3. **Rotasi array** agar titik start pilihan script (`start`) menjadi elemen pertama,
   karena aplikasi menganggap `cl[0]` sebagai start/finish.
4. Sesuaikan `TX, TY` di script jika SVG-nya beda (transform grup hardcoded), dan pastikan
   script hanya mengambil `<path d="...">` pertama.

### Otak & checkpoint kompatibilitas
- Topologi ada di `js/config.js`: **10→12→2** (`NIN/NHID/NOUT/NW`), `NW = 158`. Layout
  bobot di `forward()` (`js/brain.js`) harus cocok dengan
  `NW = NIN*NHID + NHID + NHID*NOUT + NOUT`.
- `NIN = 10`: 5 sinar jarak dinding, kecepatan maju, slip samping, laju putar, offset
  mobil dari garis tengah, dan selisih arah mobil vs tangen trek (dua terakhir dari
  `cl[car.idx]`, lihat `sense()` di `js/car.js`).
  Sinar sensor memakai `SENSE_LEN = 220` px (dulu 155) supaya mobil "melihat" tikungan
  berikutnya cukup awal untuk mengerem; titik sampel rapat 4 px sampai 120 px lalu 10 px
  (`SAMPLES` di `js/car.js`) agar biaya per langkah tidak ikut membesar. 220 px terukur
  setara 155 px (20 seed × 400 gen: generasi berlap 224 vs 217, kecepatan lap 25 gen
  terakhir 85,6 vs 85,7 km/j), 260 px mulai memperlambat pencarian lap. Sensor **tidak**
  membaca mobil lawan (lihat penalti tabrakan di bawah).
- `NOUT = 2`: `out[0]` = gas/rem **bertanda** (+ gas, − rem), `out[1]` = setir. Jangan
  kembali ke dua output gas & rem terpisah — waktu keduanya sekitar nol hasilnya saling
  meniadakan dan hampir semua otak acak hanya diam di tempat.
- Kalau topologi diubah **atau skala fitness berubah**: bump nilai `SAVE_KEY` (sekarang
  `racing-ai-brain-v8`; v4 = penalti zigzag, v5 = reward garis tengah dihapus,
  v6 = bonus kecepatan sektor, v7 = sensor lebih panjang + penalti tabrakan/lambat,
  v8 = reward kecepatan keluar tikungan) supaya
  save lama tidak dimuat. `load()` juga
  menolak otak dengan panjang `NW` berbeda dan format `brains` harus berisi `POP` array.
  Bump karena skala fitness penting: `slotBest`/`champFit`/`slotEliteFit` tersimpan dalam
  satuan fitness, jadi nilai lama yang lebih tinggi akan mengunci evolusi selamanya.
- Checkpoint = `N_CP = 12` dan dipilih merata di `js/track.js`:
  `CP[k] = round(k*N/12) % N`. Mengubah `N_CP` mengubah pembagian sektor; pastikan trek
  cukup panjang agar tiap sektor > 1 langkah.
- Rekor `bestSector`/`bestLap` masih dicatat untuk kilau HUD, tetapi **bukan lagi
  sumber bonus reward**. Rekor ikut tersimpan di localStorage dan **di-reset** oleh
  tombol Reset lewat `Sim.resetTraining()` + `Storage.clear()`.
- `N_CP = 12` checkpoint. Reward tetap per kejadian: `CP_REWARD = 10` tiap checkpoint,
  `LAP_REWARD = 150` tiap lap **dikalikan pengali kecepatan lap** (`lapSpeedFactor`,
  .75–2×, lihat `fitnessOf`/`crossCp`) supaya lap cepat dibayar lebih. Jangan kembali
  ke bonus berbasis rekor: hanya mobil tercepat sepanjang masa yang dapat poin, sinyal
  untuk mobil lain jadi nol.
- **Bonus kecepatan sektor** (`SEC_*` di `js/config.js`, `sectorFactor`/`crossCp`):
  tiap checkpoint yang dilewati (kecuali start/finish pertama) membayar bonus menurut
  kecepatan rata-rata sektor itu. Sektor punya jarak tetap, jadi waktu tempuh langsung
  berarti kecepatan; bonusnya bertingkat `clamp((km/j - SEC_BASE_KMH) / SEC_REF_KMH,
  0, SEC_CAP)` — di bawah 80 km/j dapat 0, 110 km/j penuh (18 poin), 140 km/j 2× (36).
  `SEC_W = .3` masuk fitness sebagai `SEC_W * car.secPts`. Bonus ini **hanya aktif
  setelah `state.champStarted`** (`SEC_GATE = 'champ'`): kalau dibayar sejak checkpoint
  pertama, fase penemuan lap melambat parah (20 seed × 400 gen: lap pertama 132 → 177,
  seed yang bisa lap 18/20 → 17/20, generasi berlap 241 → 190). Jangan set `'always'`.
  Jangan pula mengandalkan gate `'lap'` (hanya mobil yang sudah lap): sinyalnya nyaris
  tidak aktif karena mobil biasanya baru menyelesaikan 1 lap per generasi.
- **Reward kecepatan keluar tikungan** (`CORNER_*`/`EXIT_*` di `js/config.js`,
  `CORNERS`/`EXITS` di `js/track.js`, `crossExit` di `js/sim.js`). Tikungan dideteksi
  sekali dari `cl`: |perubahan arah| antara segmen `i-3` dan `i` > `CORNER_ANG = .12` rad,
  daerah berjarak <= 3 titik digabung, puncak < `.15` rad dibuang -> **10 tikungan**
  (titik keluar 76,128,149,160,200,215,244,257,280,303 = `end + EXIT_AFTER(2)`).
  Tiap kali mobil melewati titik keluar ke depan (`car.exitPtr`, sekali per tikungan
  per lap, pola cpPtr) ia dibayar `EXIT_REWARD(40) * clamp((km/j - 80)/20, 0, 2)`;
  `EXIT_W = 10` masuk fitness (`EXIT_W * exitPts`), sedangkan HUD memuatnya lewat `bonus`.
  `EXIT_GATE = 'champ'` wajib seperti `SEC_GATE`. Statistik km/j keluar (`exitN`/`exitSum`)
  selalu dicatat walau reward mati. `EXIT_W = 0` = perilaku lama persis (diverifikasi
  seed 1 identik). Diukur 2026-12-08, 20 seed × 400 gen, dua set terpisah, vs baseline:
  kecepatan keluar tikungan 95,1 -> 99,7 km/j (seed 1-20) dan 83,9 -> 87,5 (21-40),
  selisih berpasangan +4,4 ± 0,8 km/j (32/37 seed naik); lap tercepat 25 gen terakhir
  92,7 -> 94,6 dan 78,8 -> 80,3 (+1,9 ± 1,1 km/j); seed yang bisa lap 18/20 dan 17/20
  (tetap), generasi berlap 237,2 -> 236,8 dan 161,3 -> 164,0, lap/mobil setara.
  Parameter lemah tidak bergerak: W .3-1 dengan 15 poin/ambang 60 km/j hanya +0,7 km/j
  keluar; bayaran harus punya ambang tinggi (80) dan bobot besar karena selisih antar-mobil
  kecil. Penskalaan: W 3/8/20/50 (ambang 80, 40 poin) keluar 97,4/99,6/100,9/101,1 km/j,
  jenuh di atas W 20 dan 4-mobil-lap mulai turun di W 50 (126 -> 124). `'always'`
  (W 1) hanya satu titik data: lap/mobil 0,81 -> 0,75, jangan dipakai. Efeknya moderat
  karena kecepatan lap dibatasi plateau fisika.
- **P1 = jarak terjauh** (`isLeader` di `js/sim.js`). Tiap checkpoint yang dilewati saat
  memimpin memberi `P1_REWARD = 12` poin (`car.posPts`, ikut `scoreOf`), jadi mobil
  didorong menyalip pemimpin. Seleksi hanya memakai `POS_W = .1 × posPts`; **jangan
  naikkan `POS_W`** tanpa mengukur 20 seed: bobot penuh mengunci `slotBest`/`champFit`
  pada generasi yang kebetulan banyak memimpin checkpoint (20 seed × 300 gen: generasi
  berlap 191 → 153; POS_W .1 pada 400 gen setara baseline). P1 memakai `dist`, bukan
  skor, supaya penalti mobil lain tidak menciptakan poin gratis.
- **Tabrakan mobil lain** (`CAR_HIT_*`/`HIT_*` di `js/config.js`, `collideCars()` di
  `js/sim.js`): pasangan mobil yang jarak pusatnya < `2*CAR_HIT_R` dianggap benturan,
  dan **hanya mobil yang menabrak dari belakang** yang dihukum (`rearEnds()`: mobil lain
  ada di depan hidungnya). Mobil di depan tidak kehilangan poin — pemain yang menempel
  yang harus mengerem. Dihitung sekali per benturan dengan jeda `HIT_CD = 45` langkah
  (tanpa jeda dua mobil yang menempel dihukum tiap langkah dan fitness hancur).
  `HIT_GATE = 'champ'` menahan penalti sampai ada mobil yang benar-benar lap: di fase
  penemuan mobil berkerumun di grid start sehingga yang dihukum bukan kesalahan menyetir
  (20 seed × 400 gen: `'always'` menurunkan generasi berlap 224 → 137). Mobil **tidak**
  punya sensor lawan; percobaan menambah 2 input jarak/arah mobil terdekat (NIN 10→12)
  justru merusak pembelajaran (generasi berlap 224 → 114–155, kecepatan lap 85,6 → 71,7–
  82,9 km/j) karena input itu ramai di grid start. Jangan tambahkan sensor lawan tanpa
  mengukur ulang.
- **Terlalu lambat** (`SLOW_*`): kecepatan di bawah `SLOW_KMH = 30` selama `SLOW_STEPS = 60`
  langkah (1 detik) memotong `SLOW_PEN = 20` per episode (timer reset begitu mobil kembali
  di atas ambang, jadi yang dihukum adalah merayap terus-menerus, bukan melambat sesaat di
  tikungan). `SLOW_GATE = 'champ'` wajib: `'always'` membuat mobil belajar ngebut sebelum
  bisa menyusuri trek (20 seed × 400 gen: generasi berlap 224 → 149 pada penalti 10 poin,
  168 pada 20 poin; kecepatan lap 85,6 → 62,4 km/j).
- Skor HUD `scoreOf(car) = dist + bonus - pen - hitPts - slowPts - ZIG_W*zig` (`pen` =
  penalti keluar aspal; `bonus` termasuk checkpoint, lap, kecepatan sektor, keluar tikungan, dan P1;
  `hitPts` = penalti tabrakan, `slowPts` = penalti terlalu lambat) dipakai kartu dan
  penanda pemimpin. Seleksi memakai `fitnessOf(car) =
  dist + LAP_FIT_BONUS*laps*lapFactor + SEC_W*secPts + EXIT_W*exitPts + POS_W*posPts
  + PACE_W*pace - crash - hitPts - slowPts - ZIG_W*zig`:
  - **Tidak ada reward "dekat garis tengah"** (v5 menghapus `LINE_W`/`car.line`). Balapan
    bukan tentang menjaga tengah jalan: mobil bebas memakai seluruh lebar aspal, dan
    jalur tercepat (apex di tepi dalam) harus ditemukan sendiri oleh evolusi. Garis tengah
    hanya geometri trek: progres, checkpoint, dan sensor offset `s[8]` di `js/car.js`.
    Diukur 2026-12-08, 8 seed × 400 gen, LINE_W .35 vs 0: hasil praktis setara (lap
    pertama 33–264 vs 33–303, lap tercepat 25 gen ~100 vs ~95 km/j, 1 vs 2 seed tanpa
    lap). Jangan menambahkan kembali reward "mendekati tengah" untuk mengejar
    kecepatan — yang mendorong kecepatan adalah `lapFactor`, `SEC_W`, dan `PACE_W`.
  - `LAP_FIT_BONUS = 480` ≈ 1,5 lap jarak; ini yang membuat menyelesaikan lap jauh
    lebih berharga daripada nyaris menyelesaikannya. **Jangan kecilkan** tanpa mengukur.
  - `lapFactor = clamp(km/j lap tercepat generasi berjalan / LAP_REF_KMH, .75, LAP_SPEED_CAP)`
    dengan `LAP_REF_KMH = 100` dan `LAP_SPEED_CAP = 2`. Ini yang membuat mobil
    **mengejar waktu lap**, bukan hanya jumlah lap: lap 120 km/j dibayar 1,2×, lap
    80 km/j dibayar 0,8×. Batas bawah .75 menjamin lap lambat (≥75 km/j) masih lebih
    untung daripada tidak menyelesaikan lap; jangan hapus batas itu. Jangan ganti
    dengan bonus "pecahkan rekor" — sinyal jadi nol untuk mobil lain.
  - `PACE_W = .10` × km/j rata-rata, hanya positif (mobil pelan tidak dihukum).
    Sempat dicoba `.25` dan `.40`: `.40` merusak (20 seed × 400 gen: hanya 13/20 seed
    bisa lap) dan `.25` tidak konsisten antar-set seed (menang di seed 1–20, kalah di
    seed 21–40), jadi pertahankan `.10`.
  - `EXIT_W * exitPts` = poin kecepatan keluar tikungan (lihat bagiannya di atas).
  - `SEC_W * secPts` = poin kecepatan sektor (lihat bagian bonus kecepatan sektor).
    Akumulasi per checkpoint, jadi tidak bisa dipanen dengan berputar di tempat:
    checkpoint hanya dibayar sekali per lap dan harus dilewati ke depan.
  - Kecepatan menuju plateau fisika: grip ~5 g dan radius tikungan membatasi lap
    sekitar 100–125 km/j (beberapa seed menemukan jalur lebih cepat, mis. 146 km/j).
    Karena itu reward kecepatan biasanya memindahkan mobil yang lambat ke dekat plateau,
    bukan menaikkan rekor terus-menerus; jangan menyimpulkan reward gagal hanya karena
    lap tercepat tidak naik drastis.
  - `zig` = akumulasi `|Δsetir| × vx` untuk setir yang **sudah dihaluskan** (low-pass .12
    di `js/car.js`), jadi hanya osilasi jalur yang terlihat yang dihitung; getaran setir
    tiap langkah akibat sensor berundak tidak. Ditimbang `vx` supaya penalti sebanding
    jarak: mobil diam tidak menumpuk penalti, mobil pelan tidak diuntungkan, dan mobil
    yang menempuh jarak lebih jauh tetap mendapat kemajuan lebih besar. `ZIG_W = .6`.
    Diukur 2026-12-08, 8 seed × 500 gen: osilasi setir pemimpin (25 gen terakhir)
    0,48 → 0,33; lap tercepat 25 gen ~102 → ~103 km/j; generasi berlap 183 → 168.
    Bobot >1 mulai memotong kecepatan/lap. **Jangan** mengganti dengan |Δsetir| mentah:
    uji 0,05–0,1 menghukum chatter sensor, membuat lap pertama jauh lebih lambat dan
    beberapa seed berhenti lap.
  - `crash = CRASH_PEN = 40` tetap saat mobil keluar aspal; **jangan** menskalakan
    penalti dengan sisa jarak atau menambah penalti waktu. Keduanya pernah membuat
    evolusi lebih memilih mobil yang diam/berhenti cepat daripada mobil yang maju.
  - `bestEver` tetap hanya jarak (HUD & sparkline).

### Fisika
- Satuan: langkah = `1/60` detik; `PX_PER_M = 2.3`; konversi `A2` (m/s² → px/langkah²) dan
  `KMH`. Konstanta kendaraan ada di objek `PH` (`js/config.js`); komentar menyebut
  spesifikasi F1.
- Loop simulasi memakai `DT` tetap; tombol kecepatan hanya mengalikan **jumlah langkah per
  frame** (`speed` di `js/main.js`), bukan `dt`. Pilihan kecepatan di `index.html` adalah
  `1×/4×/10×/25×/50×/100×`; 100× berarti 100 `simStep` per frame. Jangan mengubah `DT`
  per frame.
- **Tetap jalan di background.** Chrome menghentikan `requestAnimationFrame` di tab
  tersembunyi, jadi `main.js` membuat Web Worker kecil dari Blob (jalan juga via
  `file://`) yang hanya mengirim detak ~60×/detik. Saat `document.hidden`, `bgBeat()`
  menjalankan `tick()` (simulasi tanpa gambar) sebanyak frame menurut waktu nyata, jadi
  laju latihan sama dengan saat tab terlihat. `loop()` (rAF) melewati simulasi saat
  tersembunyi agar tidak dobel. Simulasi jangan dipindah ke dalam worker: modul `RA.*`
  adalah classic script di main thread.
- `Car.step` hanya mengurus fisika + sensor + bekas ban + `alive`. Progres lintasan dan
  checkpoint ditangani `Sim.stepCar` setelah mobil masih hidup — jangan pindahkan cek
  `alive` ke luar urutan ini.
- **Tidak ada gigi mundur.** Gaya rem hanya aktif saat `vx > .02`, dan `vx` dikunci `>= 0`
  setelah integrasi. Jangan menambahkan gaya negatif yang membuat mobil bergerak mundur;
  setengah negatif `out[0]` tetap "rem" (memperlambat), bukan reverse.
- Mobil mati jika salah satu dari 6 titik body keluar aspal (`isTrack`). `CAR_SCALE`
  memengaruhi hitbox sekaligus gambar; naikkan hati-hati agar mobil tidak langsung mati.
- Tabrakan mobil dicek di `simStep()` setelah semua mobil bergerak (`collideCars`), bukan
  di `Car.step`: `Car.step` tidak boleh tahu soal mobil lain. Radius `CAR_HIT_R = 8`
  (pusat ke pusat 16 px) cukup untuk menyentuh hidung-ke-ekor, dan `hitFlash` (30 langkah)
  memicu cincin merah di kanvas + status `Tabrak −N` pada kartu.
- Mobil start dengan **rolling start** `START_V = .45` px/langkah (≈42 km/j). Ini bukan
  kosmetik: dari keadaan diam, sebagian besar otak acak tidak pernah belajar menambah
  gas dan hanya merangkak. Jangan set 0 tanpa mengukur ulang headless.
- Satu generasi berakhir saat semua mobil mati, `MAX_STEPS = 5200` langkah, **atau**
  tidak ada mobil yang menambah jarak selama `STALL_STEPS = 420` langkah. Pemeriksaan
  macet ini penting: mobil yang berputar di tempat tidak boleh memakai 5.200 langkah penuh
  karena membuat satu generasi terasa sangat lama. Penandanya `state.progressMark` dan
  `state.stallSteps`, direset di `resetRace`.

### Evolusi (dua fase)
- `POP = 4`. `COLORS`/`NAMES`/`SIGMAS`/`SIGMAS_AFTER`/`SIGMAS_ADAPT` harus sepanjang
  `POP` (headless mengisi default bila `POP` dioverride).
- **Fase penemuan** (belum ada mobil yang menyelesaikan lap pada generasi berjalan):
  keempat mobil menjelajah sendiri-sendiri. `evolve()` menyimpan
  `bestBrains[i]`/`slotBest[i]` bila fit naik dan menaikkan `slotStall[i]` bila tidak.
  Anak = `mutate(base, MUT_RATE, SIGMAS[i] * boost)` dengan
  `boost = min(2, 1 + slotStall[i]/30)`; `base` bisa berganti ke `champBrain` dengan
  peluang `MIGRATE = .35`, atau hasil `crossover()` dua elit dengan `XOVER = .35`.
  Fase ini sengaja mempertahankan 4 garis independen: menguncupkan populasi ke satu
  juara sejak awal membuat pencarian lap pertama jauh lebih lambat.
  **Restart penemuan**: bila belum ada lap dan `noImprove >= RESTART_GENS = 80`,
  `RESTART_N = 2` garis dengan `slotBest` terendah dibuang (otak acak, `slotBest`
  di-reset). Ini membebaskan seed yang terkunci di hairpin (40 seed × 400 gen:
  seed yang bisa lap 32 → 35). Hanya berlaku di fase penemuan, tidak menyentuh juara.
- **Fase juara** (`state.champStarted`, di-set saat `car.laps > 0`):
  - `champBrain` = otak dengan fitness terbaik lintas generasi. Ia dijalankan **tanpa
    mutasi di `champSlot`**, yaitu slot start asal tempat ia mencetak rekor. Jangan
    memindahkannya ke slot 0: posisi/lateral start tiap slot berbeda, dan otak yang
    bagus di satu slot bisa langsung keluar aspal di slot lain.
  - Slot lain memakai `slotElite[i] || slotElite[i ^ 2] || champBrain` sebagai base
    (`i ^ 2` = slot dengan lateral start sama). `slotElite[i]` hanya diisi oleh mobil
    yang benar-benar `laps > 0` di slot itu, jadi slot mengunci otak yang terbukti
    bekerja dengan spawn-nya sendiri.
  - **Generasi genap** (dan satu generasi `champWarmup` tepat setelah fase juara
    dimulai): semua base dijalankan apa adanya. Ini menjamin mobil yang sudah bisa lap
    tetap tampil dan sekaligus menguji elit pinjaman di slot yang belum punya elit.
    **Generasi ganjil**: mutasi kecil dari base — `SIGMAS_AFTER[i]` bila slot sudah
    punya elit, `SIGMAS_ADAPT[i]` bila belum — dengan boost `min(2, 1 + noImprove/60)`.
    Peluang `IMMIGRANT = .05` mengganti satu anak dengan otak acak. `SIGMAS_AFTER[0]`
    tidak boleh 0: slot 0 bukan juara, jadi sigma 0 membuat generasi ganjil
    mengevaluasi salinan identik dengan generasi genap (25% evaluasi terbuang).
    Diukur 2026-12-08, 40 seed × 400 gen: `.05` di slot 0 menaikkan kecepatan lap
    25 gen terakhir 98,3 → 101,1 km/j (rata-rata semua seed 83,6 → 85,9), tampilan
    1,52 → 1,57 lap, seed yang bisa lap tetap 34/40 dan generasi berlap 207/400.
    Membesarkan slot lain tidak menambah apa-apa.
- Jangan kembalikan ke "semua mobil selalu mutasi dari elit sendiri" (tanpa juara):
  hasilnya best-ever 2–3 lap tetapi tampilan sehari-hari 0.2–0.8 lap karena otak
  terbaik tidak pernah diuji ulang. Jangan juga menguncupkan ke 1 juara + mutasi sejak
  generasi 1: lap pertama jadi sangat lambat/seed-dependent.
- Jangan mengubah `SIGMAS`/`SIGMAS_AFTER`/`SIGMAS_ADAPT`/`MUT_RATE` tanpa menguji
  `tools/headless.js` banyak seed. Pengukuran 2026-12-07 (600 gen, 8 seed) dengan
  konfigurasi sekarang: lap pertama gen 51–394; 18–56% generasi punya 4 mobil lap;
  rata-rata lap per mobil pada 25 gen terakhir ≥0,56 di semua seed.
- `crossover()` di `js/brain.js` tetap campuran acak per bobot, bukan potong satu titik;
  hanya bahan awal mutasi.
- `Storage.save()` dipanggil tiap 5 generasi **setelah** populasi berikutnya dibentuk,
  dan juga dari `main.js` saat `pagehide`/`beforeunload`/tab disembunyikan, jadi refresh
  tidak membuang generasi yang sedang berjalan.
  Isi: rekor (`gen`, `best`, `bestScore`, `bestLap`, `sectors`, `carBest`), `hist`,
  `brains` (= `nextBrains`, yaitu populasi yang sedang/akan berjalan), `bestBrains`,
  `slotBest`, `slotElite`, `slotEliteFit`, `champ`, `champFit`, `champSlot`,
  `champStarted`.
- **Bobot disimpan presisi penuh (`Array.from(b)`), jangan dibulatkan.** Dulu ditulis
  `+v.toFixed(4)`; selisih maksimum 5e-5 itu cukup untuk membalik otak juara dari 1 lap
  (387 px) menjadi keluar di tikungan pertama (129 px) setelah reload — inilah penyebab
  "Ctrl+R lalu bot bodoh lagi". Float32 → double → JSON → `Float32Array.from` eksak,
  jadi hasil reload identik dengan sebelum refresh (diuji `tools/headless`-style di
  beberapa seed). Ukuran save ±28–34 KB, jauh di bawah kuota localStorage.

### UI & render
- Bahasa antarmuka **Indonesia**. Jika mengubah aturan reward atau angka bonus, perbarui
  juga teks blok `.reward` dan `.note` di `index.html` agar dokumentasi di layar tidak
  menyesatkan.
- ID elemen yang dipakai `js/main.js`: `c`, `spark`, `hGen`, `hLap` (dengan `statLap`),
  `hAlive`, `huds`, `bPause`, `bSense`, `bReset`, `saveNote`, tombol `.spd`.
  Jaga sinkronisasi saat mengubah markup.
- HUD per mobil **dibangun dinamis** oleh `main.js` ke dalam `#huds` dari
  `COLORS`/`NAMES` (`POP` kartu `.car-card`, nilai dicari lewat `[data-f=...]`).
  Jangan menduplikasi markup kartu di `index.html`; ubah `POP` atau daftar `data-f`
  di `main.js` bila menambah metrik.
- Tiap kartu menampilkan `Lap Terbaik` (`state.carBestLap[i]`), `Lap Sekarang`
  (stopwatch `stepCount - car.lapStartStep`), `Lap Terakhir` (`state.carLastLap[i]`),
  `Jarak`, `Reward` (`Sim.scoreOf(car)` = jarak + checkpoint/lap/kecepatan sektor/keluar tikungan/posisi
  − penalti keluar aspal − tabrakan − terlalu lambat − penalti zigzag), `Sektor`
  (`car.cpPtr`), dan `Km/j`. Kartu diberi class `.lead` untuk
  pemimpin skor live, `.dead` saat mobil keluar, `.hit` (merah) dan `.slow` (kuning)
  sesaat setelah kena hukuman tabrakan/terlalu lambat, dan `.flash` saat rekor lap mobil
  itu dipecahkan (`state.carLapFlash[i] > 0`). Status mobil mati menampilkan
  `Keluar −40`, tabrakan menampilkan `Tabrak −N`, terlalu lambat `Pelan −N` agar penalti
  terlihat.
- `hLap` = rekor lap global (berkedip lewat class `.flash` pada `#statLap` saat
  `state.lapFlash > 0`). `state.lastLap/Name`, `state.bestLap/Name` diisi di
  `Sim.crossCp`; `state.carBestLap/carLastLap` diisi di kurung yang sama.
- Penanda kuning di mobil (`drawCar(..., leader)`) = skor live tertinggi, bukan lagi
  "elit slot 0". Kartu dengan class `.lead` menandai mobil yang sama.
- **Indikator mobil di depan** (`drawLeadLinks`/`drawLeadLabels` di `js/render.js`)
  menggambar garis putus-putus dari tiap mobil ke mobil terdekat di depannya dalam
  kerucut `LEAD_RANGE`/`LEAD_SIDE`, plus label km/j mobil itu. Biru = mobil depan lebih
  cepat, kuning = lebih lambat (perlu mengerem). Sumbernya `car.leadRef` yang **selalu**
  diisi `Sim.senseLead()` tiap langkah (biayanya 3 perbandingan per mobil, bukan
  raycast), jadi indikator hidup walau `SENSE_EXTRA = 'none'`. Garis digambar sebelum
  mobil dan label sesudah mobil supaya tidak tertimpa bodi. Ikut toggle sensor; ini
  **visual saja**, bukan input otak.
- Canvas turunan (pola rumput, lapisan bekas ban) dibuat di `Render.init()`, bukan saat
  parse. `Render.init` wajib dipanggil sebelum `loop()`.
- Lapisan bekas ban hanya berisi generasi berjalan: `Render.syncMarks()` dipanggil tiap
  frame sebelum `render()`, dan menghapus lapisan bila `Sim.state.stepCount` turun
  (`resetRace`/`evolve` memulai generasi dari 0). Tombol Reset memanggil `clearMarks()`
  lalu `syncMarks()` supaya lapisan tidak terhapus dua kali.
- `Render.render(showSensors)` menerima flag sensor; status pause/kecepatan/sensor hanya
  hidup di `js/main.js`.

## Verifikasi manual

Tidak ada test otomatis. Setelah perubahan:

1. Buka `index.html` (atau via `python -m http.server`), pastikan tidak ada error di
   console dan semua `<script>` termuat berurutan (`RA.CFG` … `RA.Sim.state` ada).
2. Cek mobil bergerak maju (start sudah ±42 km/j), sensor tampil, HUD (generasi, lap
   rekor, lap sekarang, lap terakhir, sektor, hidup, km/j, reward) terisi. Pastikan
   mobil tidak bisa mundur walau direm dan reward menampilkan pengurangan saat mobil
   keluar aspal. Saat dua mobil berdekatan, garis putus-putus + label km/j indikator
   mobil depan harus muncul (dan hilang saat toggle sensor dimatikan).
3. Tekan `25×` (dan `100×`) lalu `Pause`, `Reset`, dan toggle sensor. Pastikan cincin
   merah/kuning sempat muncul saat tabrakan/terlalu lambat (fase juara).
4. Biarkan sampai generasi ≥ 5, lalu reload halaman untuk memastikan `localStorage`
   memuat otak tiap mobil dan tidak crash. Setelah `Reset`, reload harus kembali ke
   generasi 1.
5. Untuk perubahan trek: pastikan mobil start menghadap arah balap dan tidak langsung mati.

Untuk perubahan evolusi/fisika, ukur dulu tanpa browser:

```
node tools/headless.js 200 1     # generasi, seed
```

Harness memuat `js/*.js` dengan stub DOM/canvas (grid occupancy dihitung ulang dari
jarak ke polyline), lalu mencetak jarak terbaik, generasi lap pertama, jumlah generasi
yang punya lap, **jumlah generasi dengan keempat mobil lap**, `slotBest`, **waktu/km/j
lap tercepat** (global dan rata-rata 25 generasi terakhir), rata-rata tampilan 25
generasi terakhir, rata-rata lap per mobil, poin kecepatan sektor, poin + km/j rata-rata keluar tikungan (jumlah tikungan dan titik
keluar ikut dicetak), dan poin penalti tabrakan/lambat. Bandingkan
minimal 5–8 seed (untuk perubahan reward, lebih baik 20 seed × 400 generasi: hasil
neuroevolusi di sini bimodal dan seed lottery bisa membalik kesimpulan). Override
eksperimen tersedia lewat env:
`MUT_RATE`, `SIGMAS`, `SIGMAS_AFTER`, `SIGMAS_ADAPT`, `MIGRATE`, `XOVER`,
`IMMIGRANT`, `RESTART_GENS`, `RESTART_N`, `PACE_W`, `ZIG_W`, `LAP_FIT_BONUS`, `LAP_REF_KMH`,
`LAP_SPEED_CAP`, `SEC_REWARD`, `SEC_W`, `SEC_BASE_KMH`, `SEC_REF_KMH`, `SEC_CAP`,
`SEC_GATE`, `EXIT_REWARD`, `EXIT_W`, `EXIT_BASE_KMH`, `EXIT_REF_KMH`, `EXIT_CAP`,
`EXIT_GATE`, `CORNER_ANG`, `CORNER_PEAK`, `CORNER_K`, `CORNER_GAP`, `EXIT_AFTER`, `CRASH_PEN`, `P1_REWARD`, `POS_W`, `SENSE_LEN`,
`SENSE_EXTRA` (=`none|lead|side|preview|both`), `LEAD_RANGE`, `LEAD_SIDE`, `LEAD_SPD_REF`, `LEAD_GATE`, `CAR_HIT_PEN`,
`CAR_HIT_R`, `HIT_CD`, `HIT_GRACE`, `HIT_GATE`, `SLOW_KMH`, `SLOW_STEPS`,
`SLOW_PEN`, `SLOW_GATE`, `NIN`, `NHID`, `START_V`, `MAX_STEPS`, `POP`.
`TRACE=<gen>` mencetak hasil tiap mobil per generasi (jarak, lap, km/j, fitness,
poin sektor) — berguna untuk melihat apakah mobil terjebak di lap lambat.
- Kecepatan lap praktis dibatasi fisika (grip 5 g, radius tikungan trek): plateau
  sekitar 100–125 km/j. Jadi pengukuran 2026-12-08 dengan reward berskala kecepatan
  menunjukkan perbaikan kecil, bukan lompatan besar. Yang terukur untuk bonus
  kecepatan sektor + `SIGMAS_AFTER[0] = .05` (40 seed × 400 gen): kecepatan lap
  25 gen terakhir 98,3 → 101,1 km/j (rata-rata semua seed 83,6 → 85,9), tampilan
  1,52 → 1,57 lap, seed yang bisa lap tetap 34/40, generasi berlap 207 → 206.
  Bonus sektor saja (tanpa mengisi slot sigma) praktis netral; kenaikan kecepatan
  datang dari evaluasi slot 0 yang tidak lagi terbuang. Jangan menyimpulkan reward
  gagal hanya karena lap km/j tidak naik drastis.

## Jebakan yang diketahui

- Urutan `<script>` di `index.html` adalah kontrak: modul memakai `RA.*` milik modul
  sebelumnya saat load. Menukar urutan bisa memunculkan `undefined` di luar dugaan.
- **Bonus kecepatan sektor (`SEC_*`) jangan dibayar sejak checkpoint pertama.** Sinyal
  kecepatan dini membuat mobil mengejar ngebut sebelum belajar menyusuri trek: lap
  pertama lebih lambat, lebih sedikit seed bisa lap, dan juara terjebak di lap kasar.
  Gerbangnya `SEC_GATE = 'champ'` (aktif setelah ada mobil yang benar-benar lap).
- **Reward keluar tikungan (`EXIT_*`) jangan dibayar sejak awal dan jangan dilemahkan.** `'always'` menurunkan lap/mobil 0,81 -> 0,75; bobot kecil (W <= 1, ambang 60) tidak menggerakkan apa pun. Ganti track -> cek ulang jumlah/posisi tikungan yang dicetak headless (harapan 8-15) dan sesuaikan `CORNER_ANG`/`CORNER_PEAK`.
- `track_data.json` tidak otomatis masuk ke halaman; penyalinan `TRACK_STR` manual.
- Garis start selalu di `cl[0]`; kalau daftar titik tidak dirotasi, start line dan urutan
  checkpoint bisa tidak sesuai maksud.
- `Array.from({ length: POP }, RA.Brain.random)` mengirim index sebagai argumen kedua;
  `random` saat ini mengabaikannya. Jangan menambahkan parameter yang mengubah perilaku
  tanpa memeriksa pemanggil ini.
- `bestSector[0]` tidak dipakai (lap penuh memakai `bestLap`); HUD menghitung 11 sektor.
- Penyebab utama "generasi 100 masih bodoh" yang sudah diperbaiki dan **jangan
  dikembalikan**: (a) output gas/rem terpisah yang saling meniadakan sehingga ~95% otak
  acak hanya diam, (b) mobil berputar di tempat memakai 5.200 langkah penuh (sekarang
  `STALL_STEPS`), (c) bonus lap yang hancur karena memakai `1 - lapTime/MAX_STEPS`
  (lulusan 4.800 langkah hanya dapat ±35 poin), dan (d) otak terbaik tidak pernah diuji
  ulang (sekarang juara + elit slot).
- **Jangan menambah penalti waktu** (`-k * stepsAlive/MAX_STEPS`) atau penalti keluar
  aspal yang diskalakan sisa jarak. Keduanya membuat mobil yang diam/berhenti cepat
  mendapat fitness lebih baik daripada mobil yang maju lalu keluar aspal; evolusi
  langsung macet di 0,1–0,4 lap. Penalti harus tetap dan lebih kecil dari satu ruas.
- **Penalti tabrakan dan "terlalu lambat" wajib bergerbang fase juara** (`HIT_GATE`/
  `SLOW_GATE = 'champ'`). Kalau dibayar sejak awal, fase penemuan yang memang butuh
  merangkak dan berkerumun di grid start dihukum dan evolusi melambat drastis (20 seed ×
  400 gen: generasi berlap 224 → 149–168, kecepatan lap 25 gen terakhir 85,6 → 60–64
  km/j). Gerbang ini yang membuat kedua penalti praktis gratis untuk pembelajaran
  (224 generasi berlap, kecepatan lap 85,6 → 82,8 km/j pada uji 20 seed).
- **Jangan menambah input otak (sinar samping / pratinjau trek) tanpa mengukur.** Diukur
  2026-12-08, 20 seed (1–20) × 400 gen, `SENSE_EXTRA` di `js/config.js` (default `'none'`;
  override headless `SENSE_EXTRA=none|side|preview|both`, juga `SIDE_LEN`, `PREVIEW_ANG`).
  Semua varian kalah dari baseline NIN 10:

  | varian | seed lap | lap pertama (rata-rata gen) | gen berlap | 4 mobil lap | km/j lap 25 gen akhir | tampilan | lap/mobil |
  |---|---|---|---|---|---|---|---|
  | baseline (NIN 10) | 18/20 | 136,8 | 237,2 | 126,6 | 92,7 | 1,68 | 0,81 |
  | A: 2 sinar ±90° (40 px, sampel 2 px; NIN 12) | 18/20 | 163,1 | 213,6 | 116,1 | 85,1 | 1,47 | 0,73 |
  | A': sinar ±90° 25 px | 17/20 | 166,9 | 192,3 | 100,8 | 77,7 | 1,37 | 0,65 |
  | B: pratinjau arah trek idx+8/+20 (÷1,2; NIN 12) | 3/20 | 200,7 | 30,0 | 15,9 | 14,4 | 0,41 | 0,12 |
  | B': pratinjau ÷3 (nilai lebih kecil) | 8/20 | 186,1 | 85,7 | 43,1 | 43,1 | 0,88 | 0,39 |
  | A+B (NIN 14) | 5/20 | 204,4 | 49,0 | 26,6 | 23,0 | 0,51 | 0,18 |

  Pratinjau trek sangat merusak (hanya 3/20 seed bisa lap): input ekstra yang bernilai
  besar di tikungan mengganggu penemuan lap pertama, sama seperti sensor lawan. Sinar
  samping lebih ringan tetapi tetap lebih buruk. Mobil sudah punya `s[8]` (offset) dan
  `s[9]` (selisih arah) plus sinar 220 px yang melihat tikungan lebih awal.
- **Jangan memberi mobil sensor lawan.** Percobaan menambah input jarak/arah mobil
  terdekat (NIN 10→12, baik jangkauan 220 px maupun 60/30 px) menurunkan kualitas
  evolusi: generasi berlap 224 → 114–155, kecepatan lap 85,6 → 71,7–82,9 km/j, tampilan
  1,56 → 1,05–1,13 lap. Varian 2026-12-08 (NIN 11, satu input "mobil tepat di depan"
  80/150 px, nol sebelum fase juara) memang memangkas penalti tabrakan 197 → 45–58,
  tetapi generasi dengan 4 mobil lap 127 → 25–33 dan lap per mobil 0,81 → 0,40–0,45.
  Tabrakan hampir semua terjadi di tengah balapan (bukan di grid start), jadi
  merenggangkan grid start juga tidak membantu: jarak 8/12 titik memangkas tabrakan
  setengahnya tetapi generasi berlap 237 → 184/155 (mobil belakang start di tikungan). Input itu ramai justru saat mobil berkerumun (grid start), jadi
  otak belajar bereaksi pada lawan alih-alih pada trek. Kalau tetap ingin dicoba, ukur
  20 seed lebih dulu.
- **Sensor kecepatan mobil di depan (`SENSE_EXTRA = 'lead'`) juga kalah, jangan
  dinyalakan sebagai default.** Varian ini (1 input, index 10 = `(spd mobil depan −
  spd kita) / LEAD_SPD_REF`, dicari `Sim.senseLead()` dalam kerucut `LEAD_SIDE` px
  sampai `LEAD_RANGE` px ke depan; `0` = jalan kosong atau kecepatan sama) diukur
  2026-12-08, 8 seed (1–8) × 400 gen, `LEAD_GATE` dua varian:

  | varian | seed bisa lap | lap pertama (rata-rata gen) | gen berlap | 4 mobil lap | km/j lap 25 gen akhir | tampilan |
  |---|---|---|---|---|---|---|
  | baseline NIN 10 | 7/8 | 162,7 | 1663/3200 | 875 | 103,8 | 1,65 |
  | lead, `LEAD_GATE='always'` | 5/8 | 93,2 | 1328/3200 | 197 | 91,4 | 0,97 |
  | lead, `LEAD_GATE='champ'` | 6/8 | 134,3 | 1424/3200 | 34 | 100,5 | 1,23 |

  Yang paling parah adalah generasi dengan **empat mobil lap**: 875 → 197 (`always`)
  dan → 34 (`champ`). Gerbang `champ` memang memperbaiki kecepatan lap, tetapi justru
  menghancurkan kelaparan mobil lain — input ini membuat mobil belajar "ikut-ikutan"
  kecepatan lawan, bukan kecepatannya sendiri. Karena itu `SENSE_EXTRA` tetap
  `'none'` (NIN 10) dan `SAVE_KEY` tidak perlu di-bump. Jangan jadikan default
  tanpa mengukur 20 seed lebih dulu.
- **Penalti zigzag harus memakai setir yang dihaluskan.** |Δsetir| mentah didominasi
  getaran sensor berundak; menghukumnya (uji `ZIG_W` 0,05–0,1) bukan membuat jalur lebih
  mulus, tetapi memperlambat pencarian lap dan di beberapa seed membuat mobil berhenti
  lap sama sekali. Low-pass 0,12 per langkah membuang getaran itu.
- **Jangan memindahkan juara ke slot lain tanpa evaluasi.** `champSlot` disimpan justru
  karena hasil satu otak bergantung pada posisi/lateral start slot. Demikian pula
  `slotElite[i]` hanya boleh diisi oleh mobil yang lap di slot itu; meminjam elit slot
  lain boleh, tetapi harus diuji dulu (generasi genap).
- Generasi genap sengaja tidak bereksplorasi (semua base dijalankan apa adanya). Kalau
  mengubah paritas ini, ukur ulang: eksplorasi yang terlalu sering menurunkan jumlah
  mobil yang lap, terlalu jarang membuat juara tidak pernah membaik.
- Pencarian hanya punya 4 evaluasi/generasi. Menaikkan `POP` (mis. 8) menambah
  evaluasi, tetapi mengubah jumlah mobil di layar dan jumlah kartu HUD. Kalau POP
  diubah, `COLORS`/`NAMES`/`SIGMAS`/`SIGMAS_AFTER`/`SIGMAS_ADAPT` harus ikut, dan
  `.huds` sudah `repeat(4, 1fr)` jadi 8 kartu otomatis menjadi 2 baris.
- `state.nextBrains` (populasi berikutnya) dan `champBrain`/`slotElite` **wajib**
  dipulihkan saat bootstrap dari `localStorage` (lihat `main.js`/`applySaved`). Tanpa
  itu, mode juara dan elit slot hilang setiap reload dan tiga mobil harus beradaptasi
  ulang. Save lama (tanpa `champ`/`bestBrains`) tetap dimuat: `main.js` memakai
  populasi tersimpan sebagai induk dan mengosongkan `slotBest` karena skala fitness
  berubah.
- `Sim.evolve()` memanggil `RA.Storage.save()`. Saat menguji `sim.js` tanpa memuat
  `storage.js`, sediakan stub `RA.Storage.save` agar tidak error.
