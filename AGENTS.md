# AGENTS.md — Racing AI

Panduan kerja untuk agent di repo ini. Baca dulu sebelum mengubah kode.

## Ringkasan

Demo satu halaman: **4 mobil F1 otonom belajar menyusuri sirkuit** dengan evolusi
(hill-climbing + elitisme). Tidak ada server wajib, build step, dependency, atau test
framework. Aplikasi dipecah per tanggung jawab di folder `js/`, tetapi semuanya tetap
**classic script** (`<script src>`, bukan ES module) supaya halaman tetap bisa dibuka
langsung dengan double-click `index.html`. `track-from-svg.py` hanya alat bantu offline
untuk mengubah gambar SVG sirkuit menjadi daftar koordinat.

## Menjalankan

- Buka `index.html` langsung di browser (double-click / `start index.html`), atau
- `python -m http.server 8000` lalu buka `http://127.0.0.1:8000/`.

Tidak perlu instalasi apa pun. Progres latihan disimpan di `localStorage`
(key `racing-ai-brain-v2`, satu otak per mobil); tombol **Reset** menghapusnya.

## Struktur file

| File | Isi |
|---|---|
| `index.html` | Markup HUD/kontrol/teks penjelasan + urutan `<script>`. Tidak ada logika. |
| `css/style.css` | Seluruh style halaman. |
| `js/config.js` | Semua konstanta (kanvas, lintasan, checkpoint, topologi otak, fisika, populasi, `SAVE_KEY`) + `clamp`/`gauss`. Dimuat pertama. |
| `js/track.js` | Parse `TRACK_STR` → `cl`, `N`, `CP`, `trackPath`, grid occupancy, `isTrack`, `nearestIdx`. |
| `js/brain.js` | MLP 8→12→3: `random`, `forward`, `mutate`, `crossover` (belum dipakai). |
| `js/car.js` | Sensor mobil, fisika (bicycle model + friction circle), bekas ban, deteksi keluar aspal. |
| `js/sim.js` | State balapan (`RA.Sim.state`), timer checkpoint/lap, rekor lap **per mobil**, `stepCar`, `simStep`, `evolve` per mobil, reset rekor. |
| `js/storage.js` | Serialisasi otak **tiap mobil** + rekor (global & per mobil) ke `localStorage` (`save`, `load`, `applySaved`, `clear`, `updateNote`). |
| `js/render.js` | Semua gambar kanvas + sparkline: `init`, `render`, `skid`, `clearMarks`, `spark`. |
| `js/main.js` | Render loop, kartu HUD **per mobil**, tombol kontrol, bootstrap (muat otak tersimpan / mulai baru). |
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
histori, garis keturunan tiap mobil: `bestBrains[i]`, `slotBest[i]`, `slotStall[i]`,
dan rekor lap per mobil: `carBestLap[i]`, `carLastLap[i]`, `carLapFlash[i]`).
Jangan menyimpan salinan state di modul lain; baca/tulis langsung ke objek itu agar HUD,
render, dan evolusi selalu sinkron.

## Aturan penting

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
- Topologi ada di `js/config.js` (`NIN/NHID/NOUT/NW`); layout bobot di `forward()`
  (`js/brain.js`) harus cocok dengan `NW = NIN*NHID + NHID + NHID*NOUT + NOUT`.
- Kalau topologi diubah: bump nilai `SAVE_KEY` (mis. `racing-ai-brain-v3`) supaya otak
  lama tidak dimuat. `load()` juga menolak otak dengan panjang `NW` berbeda dan format
  `brains` harus berisi `POP` array.
- Checkpoint = `N_CP = 12` dan dipilih merata di `js/track.js`:
  `CP[k] = round(k*N/12) % N`. Mengubah `N_CP` mengubah pembagian sektor; pastikan trek
  cukup panjang agar tiap sektor > 1 langkah.
- Bonus sektor bergantung pada rekor `bestSector`/`bestLap` (dalam langkah). Rekor ikut
  tersimpan di localStorage tetapi **di-reset** oleh tombol Reset lewat
  `Sim.resetTraining()` + `Storage.clear()`.
- Skor live `scoreOf(car) = dist + bonus + lapFit` dipakai HUD/penanda pemimpin.
  Seleksi antar-generasi memakai `fitnessOf(car) = dist + lapFit` (bonus rekor bergantung
  era, jadi tidak stabil untuk membandingkan generasi). `bestEver` hanya jarak (HUD &
  sparkline). `lapFit = LAP_SCORE_W * clamp(1 - bestLap/MAX_STEPS, 0, 1)`; lap tanpa
  bestLap memberi 0. Jangan tertukar saat mengubah logika evolusi.

### Fisika
- Satuan: langkah = `1/60` detik; `PX_PER_M = 2.3`; konversi `A2` (m/s² → px/langkah²) dan
  `KMH`. Konstanta kendaraan ada di objek `PH` (`js/config.js`); komentar menyebut
  spesifikasi F1.
- Loop simulasi memakai `DT` tetap; tombol kecepatan hanya mengalikan **jumlah langkah per
  frame** (`speed` di `js/main.js`), bukan `dt`. Jangan mengubah `DT` per frame.
- `Car.step` hanya mengurus fisika + sensor + bekas ban + `alive`. Progres lintasan dan
  checkpoint ditangani `Sim.stepCar` setelah mobil masih hidup — jangan pindahkan cek
  `alive` ke luar urutan ini.
- **Tidak ada gigi mundur.** Gaya rem hanya aktif saat `vx > .02`, dan `vx` dikunci `>= 0`
  setelah integrasi. Jangan menambahkan gaya negatif yang membuat mobil bergerak mundur;
  output otak kedua tetap "rem" (memperlambat), bukan reverse.
- Mobil mati jika salah satu dari 6 titik body keluar aspal (`isTrack`). `CAR_SCALE`
  memengaruhi hitbox sekaligus gambar; naikkan hati-hati agar mobil tidak langsung mati.
- Satu generasi berakhir saat semua mobil mati atau `MAX_STEPS = 5200` langkah.

### Evolusi (per mobil)
- `POP = 4`; `COLORS`/`NAMES`/`SIGMAS` harus sepanjang `POP`.
- **Tiap mobil punya otak sendiri.** `Sim.evolve()` menilai tiap mobil dengan
  `fitnessOf`, menyimpan `bestBrains[i]` + `slotBest[i]` bila membaik, dan menaikkan
  `slotStall[i]` bila tidak. Generasi berikutnya tiap mobil memutasi otaknya sendiri:
  `mutate(bestBrains[i], MUT_RATE, SIGMAS[i] * boost)` dengan
  `boost = min(3, 1 + slotStall[i]/40)`. Tidak ada satu juara global yang disalin ke semua.
- `scoreOf` (jarak + bonus + best lap) hanya untuk HUD & penanda pemimpin. Jangan memakai
  `score` untuk `slotBest` karena bonus bergantung era.
- `crossover()` di `js/brain.js` saat ini **dead code** (tidak dipanggil). Jika ingin
  memakainya, ganti bagian pembentukan `brains` di `evolve()` sekaligus.
- `Storage.save()` dipanggil tiap 5 generasi; isi: `gen`, `best`, `bestScore`, `bestLap`
  (+nama/warna pemegang), `sectors`, `carBest` (rekor lap per mobil), `slotBest`, `hist`
  (120 terakhir), dan `brains` (satu array per mobil, dibulatkan 4 desimal).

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
  `Jarak`, `Reward` (`car.dist + car.bonus`, poin generasi berjalan), `Sektor`
  (`car.cpPtr`), dan `Km/j`. Kartu diberi class `.lead` untuk
  pemimpin skor live, `.dead` saat mobil keluar, dan `.flash` saat rekor lap mobil itu
  dipecahkan (`state.carLapFlash[i] > 0`).
- `hLap` = rekor lap global (berkedip lewat class `.flash` pada `#statLap` saat
  `state.lapFlash > 0`). `state.lastLap/Name`, `state.bestLap/Name` diisi di
  `Sim.crossCp`; `state.carBestLap/carLastLap` diisi di kurung yang sama.
- Penanda kuning di mobil (`drawCar(..., leader)`) = skor live tertinggi, bukan lagi
  "elit slot 0". Kartu dengan class `.lead` menandai mobil yang sama.
- Canvas turunan (pola rumput, lapisan bekas ban) dibuat di `Render.init()`, bukan saat
  parse. `Render.init` wajib dipanggil sebelum `loop()`.
- `Render.render(showSensors)` menerima flag sensor; status pause/kecepatan/sensor hanya
  hidup di `js/main.js`.

## Verifikasi manual

Tidak ada test otomatis. Setelah perubahan:

1. Buka `index.html` (atau via `python -m http.server`), pastikan tidak ada error di
   console dan semua `<script>` termuat berurutan (`RA.CFG` … `RA.Sim.state` ada).
2. Cek mobil bergerak maju, sensor tampil, HUD (generasi, lap rekor, lap sekarang, lap
   terakhir, sektor, hidup, km/j) terisi. Pastikan mobil tidak bisa mundur walau direm.
3. Tekan `25×` lalu `Pause`, `Reset`, dan toggle sensor.
4. Biarkan sampai generasi ≥ 5, lalu reload halaman untuk memastikan `localStorage`
   memuat otak tiap mobil dan tidak crash. Setelah `Reset`, reload harus kembali ke
   generasi 1.
5. Untuk perubahan trek: pastikan mobil start menghadap arah balap dan tidak langsung mati.

## Jebakan yang diketahui

- Urutan `<script>` di `index.html` adalah kontrak: modul memakai `RA.*` milik modul
  sebelumnya saat load. Menukar urutan bisa memunculkan `undefined` di luar dugaan.
- `track_data.json` tidak otomatis masuk ke halaman; penyalinan `TRACK_STR` manual.
- Garis start selalu di `cl[0]`; kalau daftar titik tidak dirotasi, start line dan urutan
  checkpoint bisa tidak sesuai maksud.
- `Array.from({ length: POP }, RA.Brain.random)` mengirim index sebagai argumen kedua;
  `random` saat ini mengabaikannya. Jangan menambahkan parameter yang mengubah perilaku
  tanpa memeriksa pemanggil ini.
- `bestSector[0]` tidak dipakai (lap penuh memakai `bestLap`); HUD menghitung 11 sektor.
- Tiap mobil berevolusi sendiri (1+1 hill-climbing). Tidak ada imigran acak selain Reset,
  jadi satu garis bisa lama tertahan di lokal optimum; `slotStall` memperbesar langkah
  mutasi (hingga 3×) sebagai jalan keluar. Jangan mengubah `SIGMAS`/`MUT_RATE` tanpa
  menguji beberapa ratus generasi headless.
- `state.bestBrains` **wajib** dipulihkan saat bootstrap dari `localStorage` (lihat
  `main.js`). Kalau `slotBest` dimuat tetapi `bestBrains` kosong, `evolve()` memakai
  fallback otak mobil berjalan (aman, tapi progres tersimpan hilang) — jangan diandalkan.
- `Sim.evolve()` memanggil `RA.Storage.save()`. Saat menguji `sim.js` tanpa memuat
  `storage.js`, sediakan stub `RA.Storage.save` agar tidak error.
