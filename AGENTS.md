# AGENTS.md — Racing AI

Panduan kerja untuk agent di repo ini. Baca dulu sebelum mengubah kode.

## Ringkasan

Demo satu halaman: **16 mobil F1 otonom belajar menyusuri sirkuit** dengan evolusi
(penjelajahan per mobil + juara elit yang tidak pernah dihapus). Tidak ada server wajib,
build step, dependency, atau test framework. Aplikasi dipecah per tanggung jawab di
folder `js/`, tetapi semuanya tetap **classic script** (`<script src>`, bukan ES module)
supaya halaman tetap bisa dibuka langsung dengan double-click `index.html`.

**Status sekarang: lima sensor aktif (NIN = 5, NW = 98).** Otak membaca
simpangan dari garis tengah, selisih arah mobil vs trek, kecepatan, arah + tajam
tikungan di depan, dan sudut slip lateral. Fitness
seleksi = jarak + reward shaping (blok `FIT`): **bonus gas dalam aktif** (`W_GAS =
0.01`, gas >70%, hanya di trek lurus dan saat maju). Bonus kecepatan, penalti
slip, penalti tepi, dan bonus checkpoint tetap **bobot 0** karena 20 seed ×
300 gen belum ada kombinasi yang mengalahkan jarak murni. Checkpoint/lap tetap
dicatat untuk HUD dan pemicu fase juara; bonus checkpoint hanya berlaku bila
`W_CP > 0`. Detail rumus, normalisasi, dan hasil ukur ada di
[`docs/AI-ARCHITECTURE.md`](docs/AI-ARCHITECTURE.md); ukur setiap perubahan dengan
`tools/headless.js` (≥20 seed).

`track-from-svg.py` hanya alat bantu offline untuk mengubah gambar SVG sirkuit menjadi
daftar koordinat.

## Menjalankan

- Buka `index.html` langsung di browser (double-click / `start index.html`), atau
- `python -m http.server 8000` lalu buka `http://127.0.0.1:8000/`.

Tidak perlu instalasi apa pun. Progres latihan disimpan di `localStorage`
(key `racing-ai-brain-v14`: populasi berikutnya, otak juara, dan elit tiap slot);
tombol **Reset** menghapusnya. Snapshot otak juga bisa di-commit ke
`data/brains.js` supaya laptop lain memakai otak yang sama (lihat bagian
**Berbagi otak antar laptop**).

## Struktur file

| File | Isi |
|---|---|
| `index.html` | Markup HUD/kontrol/teks penjelasan + urutan `<script>`. Tidak ada logika. |
| `css/style.css` | Seluruh style halaman. |
| `js/config.js` | Semua konstanta (kanvas, lintasan + `TRACK_NAME`/`TRACK_ID`, checkpoint, `SENSOR_SPEC`/`ACTIVE_SENSORS`/`SENSOR_TUNE`, topologi otak, fisika, populasi, evolusi, bobot `FIT`/`CURRICULUM`, `SAVE_KEY`) + `clamp`/`gauss`. Dimuat pertama. |
| `js/track.js` | Parse `TRACK_STR` → `cl`, `N`, `LEN`/`PT_PX`, `CP`, `CORNERS` (belokan ternomor untuk `cornerNo`), `trackPath`, grid occupancy, `isTrack`, `nearestIdx`. |
| `js/sensors.js` | `RA.Sensors.read(car)` → vektor input otak + `RA.Sensors.measure(car)` → telemetri offset/heading/speed untuk fitness. Katalog `IMPL` + validasi spec↔implementasi. **Tidak mengubah state.** |
| `js/brain.js` | MLP `NIN→NHID→NOUT`: `random`, `forward`, `mutate`, `crossover`. |
| `js/car.js` | Fisika mobil (bicycle model + friction circle), bekas ban, deteksi keluar aspal. Memanggil `RA.Sensors.read` lalu `RA.Brain.forward`. |
| `js/sim.js` | State balapan (`RA.Sim.state`), timer checkpoint/lap, progres/rekor, `stepCar`, `simStep`, `evolve` (juara + elit slot), reset rekor. **Fitness = jarak + `FIT` (default 0).** |
| `js/storage.js` | Serialisasi populasi + juara + elit slot + rekor ke `localStorage` (`save`, `load`, `applySaved`, `clear`, `updateNote`), plus snapshot `data/brains.js` (`download`, `importText`). |
| `js/render.js` | Semua gambar kanvas + sparkline: `init`, `render`, `skid`, `clearMarks`, `spark`. Sensor tidak digambar (input abstrak, bukan sinar). |
| `js/main.js` | Render loop, kartu HUD **per mobil**, tombol kontrol (termasuk kecepatan 1–100×, unduh/impor otak), bootstrap (muat otak tersimpan / mulai baru). |
| `data/brains.js` | Snapshot otak yang **di-commit** (classic script yang mengisi `window.RA_SAVED_BRAIN`). Kosong = `null`. Dimuat sebelum `js/storage.js`. |
| `tools/headless.js` | Alat bantu Node: jalankan ratusan generasi tanpa browser (stub DOM/canvas) untuk mengukur evolusi. |
| `track-from-svg.py` | Offline: parse path SVG → resample → relax → tulis `track_data.json`. **Tidak** dipakai saat runtime. |
| `track_data.json` | Artefak sementara dari script Python (tidak ada di repo sampai script dijalankan). Tidak dibaca oleh aplikasi. |
| `design/hud-redesign.html` | Mockup statis layout HUD per mobil (referensi desain, tidak dimuat aplikasi). |
| `docs/AI-ARCHITECTURE.md` | Arsitektur AI: alur data, rumus & normalisasi sensor, tabel ablasi, cara menambah sensor, hasil negatif. |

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
config ─→ track ─→ sensors ─→ brain ─→ car ─→ sim ─→ storage
                     ↑                  │       │        │
                     └──────────────────┴───────┴────────┴──→ render (butuh Sim.state)
                                                                   │
                                                                 main (merangkai semua)
data/brains.js (snapshot, classic script) ────────────────────────→ storage
```

- `config.js` tidak boleh bergantung pada modul lain.
- `track.js` hanya bergantung pada `RA.CFG`.
- `sensors.js` bergantung pada `RA.CFG` (spec/tuning) dan `RA.Track` (`cl`, `N`).
  Tidak boleh mengubah state mobil; hanya membaca.
- `car.js` memakai `RA.Track.isTrack`, `RA.Sensors.read`, `RA.Brain.forward`, dan
  `RA.Car.onSkid` (diisi `main.js` dengan `RA.Render.skid`) — jadi `car.js` tidak
  mengimpor render.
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
`carBestLap[i]`, `carLastLap[i]`, `carLapFlash[i]`). Jangan menyimpan salinan state di
modul lain; baca/tulis langsung ke objek itu agar HUD, render, dan evolusi selalu
sinkron.

## Aturan penting

### Commit & push setiap perubahan
- **Selalu commit dan push** setelah satu perubahan selesai dan sudah diverifikasi
  (untuk evolusi/fisika: ukur `tools/headless.js` di ≥5 seed dulu). Jangan biarkan
  pekerjaan yang sudah jalan menumpuk di working tree.
- Urutannya: `git status` → `git add -A` → `git commit -m "<ringkasan>"` → `git push`.
  Push ke remote branch yang sedang dipakai.
- Pesan commit menjelaskan **apa** dan **kenapa**, bukan sekadar "update".
- Jangan commit artefak sementara (`track_data.json`) atau hasil eksperimen yang belum
  diuji. Pisahkan perubahan yang tidak berkaitan ke commit sendiri.
- Jangan force-push atau menulis ulang riwayat branch bersama.

### Modular tanpa build
- Tetap **classic script**: jangan memakai `import`/`export`, bundler, framework,
  CDN, atau `type="module"`. ES module gagal dibuka via `file://` karena CORS.
- Jangan menambah dependency runtime. Semua harus jalan dengan membuka `index.html`.
- Fungsi privat tetap di dalam IIFE; yang diekspor hanya lewat objek `RA.*`.
- Gaya kode: `const`/`let`, fungsi biasa, komentar berbahasa Indonesia. Ikuti gaya
  yang ada.
- Jika menambah modul baru: daftarkan di tabel atas, tambahkan `<script>` pada urutan
  yang benar di `index.html`, dan pastikan tidak menciptakan siklus dependensi saat load.

### Lintasan adalah sumber kebenaran
- `TRACK_STR` (di `js/config.js`) adalah daftar `"x,y"` dipisah spasi, koordinat px
  kanvas, **berurutan searah balap** (mobil hanya maju mengikuti urutan ini).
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

### Otak, sensor & checkpoint
- Topologi ada di `js/config.js`: **5→12→2** (`NIN/NHID/NOUT/NW`), `NW = 98`.
  Layout bobot di `forward()` (`js/brain.js`) harus cocok dengan
  `NW = NIN*NHID + NHID + NHID*NOUT + NOUT`.
- **`NIN` dihitung, jangan ditulis manual.** `SENSOR_SPEC` di `js/config.js` adalah
  katalog sensor (`{ id, n, on }`); `ACTIVE_SENSORS` menyaring yang `on`, dan `NIN =
  Σ n`. Urutan entri = urutan input. `js/sensors.js` memvalidasi spec ↔ implementasi
  saat load dan melempar error bila tidak cocok.
- Sensor aktif: `offset` (simpangan lateral), `heading` (selisih arah vs trek),
  `speed` (kecepatan ternormalisasi), `curvature` (arah + tajam tikungan 18 titik di
  depan), `slip` (sudut slip lateral bertanda). Ablasi 20 seed × 300 gen: +curvature
  sendirian 15/20 seed lap (112,9 km/j saat berhasil, tapi 5 seed macet di hairpin),
  +slip sendirian 20/20 tapi 95,4 km/j (di bawah baseline 97,7). Kombinasi keduanya
  dinyalakan atas permintaan untuk diuji di browser; ukur ulang bila ingin menjadikan
  ini default. `lookNear` (titik pandang 14 titik di depan) tetap **mati**:
  3 sensor = 20/20 seed lap, +lookNear = 15/20. Sensor `cornerDist`, `trackName`,
  dan `cornerNo` juga **mati** (belum diukur 20 seed). Rumus dan tabel ablasi lengkap di
  `docs/AI-ARCHITECTURE.md`.
- Menambah sensor: (1) entri `SENSOR_SPEC`, (2) implementasi `{ n, read }` di
  `IMPL` (`js/sensors.js`), (3) normalisasi ke ±1 di dalam sensor, (4) **bump
  `SAVE_KEY`**, (5) ukur **≥20 seed × 300 gen** sebelum `on: true`. Sensor yang tidak
  menang → `on: false` + catat hasilnya di docs. Jangan menambah input yang
  berkorelasi hanya karena "terdengar berguna"; ada 4 evaluasi/generasi.
- `RA.Sensors.read(car)` memakai satu buffer yang dipakai ulang. `car.js` hanya
  memanggil `RA.Brain.forward(car.brain, RA.Sensors.read(car))`; jangan menghitung
  sensor di `car.js` atau menyimpan referensi buffer.
- Sensor tidak digambar di kanvas. Input adalah angka abstrak (offset/heading/titik
  pandang), bukan sinar; menambah indikator sensor akan menyesatkan.
- `NOUT = 2`: `out[0]` = gas/rem **bertanda** (+ gas, − rem), `out[1]` = setir. Jangan
  kembali ke dua output gas/rem terpisah — waktu keduanya sekitar nol hasilnya saling
  meniadakan dan hampir semua otak acak hanya diam di tempat.
- Checkpoint = `N_CP = 12` dan dipilih merata di `js/track.js`:
  `CP[k] = round(k*N/12) % N`. Checkpoint **tidak memberi poin**; ia hanya memicu
  pencatatan waktu sektor/lap dan HUD. Mengubah `N_CP` mengubah pembagian sektor.
- Rekor `bestSector`/`bestLap` dan `carBestLap`/`carLastLap` hanya untuk HUD. Tombol
  Reset menghapusnya lewat `Sim.resetTraining()` + `Storage.clear()`.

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
- `Car.step` hanya mengurus fisika + bekas ban + `alive`. Progres lintasan dan
  checkpoint ditangani `Sim.stepCar` setelah mobil masih hidup — jangan pindahkan cek
  `alive` ke luar urutan ini.
- **Tidak ada gigi mundur.** Gaya rem hanya aktif saat `vx > .02`, dan `vx` dikunci `>= 0`
  setelah integrasi. Jangan menambahkan gaya negatif yang membuat mobil bergerak mundur;
  setengah negatif `out[0]` tetap "rem" (memperlambat), bukan reverse.
- Mobil mati jika salah satu dari 6 titik body keluar aspal (`isTrack`). `CAR_SCALE`
  memengaruhi hitbox sekaligus gambar; naikkan hati-hati agar mobil tidak langsung mati.
- Mobil start dengan **rolling start** `START_V = .45` px/langkah (≈42 km/j). Dari
  keadaan diam, sebagian besar otak acak tidak pernah belajar menambah gas dan hanya
  merangkak. Jangan set 0 tanpa mengukur ulang headless.
- Satu generasi berakhir saat semua mobil mati, `MAX_STEPS = 5200` langkah, **atau**
  tidak ada mobil yang menambah jarak selama `STALL_STEPS = 420` langkah. Pemeriksaan
  macet ini penting: mobil yang berputar di tempat tidak boleh memakai 5.200 langkah
  penuh. Penandanya `state.progressMark` dan `state.stallSteps`, direset di `resetRace`.

### Skor & seleksi
- `car.fit` = akumulasi fitness per langkah; `scoreOf(car) = fitnessOf(car) = car.fit`.
  Skor HUD (penanda pemimpin dan kolom **Skor**) identik dengan fitness agar yang
  terlihat sama dengan yang dipilih.
- Rumus: `fit += d + W_SPEED·v·max(0,d) + W_GAS·gas+·straight·v·max(0,d) − W_SLIP·|heading|·v − W_EDGE·max(0,|offset|−EDGE_T0)·v`
  per langkah, plus `W_CP` per checkpoint. Semua dalam satuan poin garis tengah.
  `gas+ = max(0, (gas−GAS_T0)/(1−GAS_T0))` dengan `gas = car.act.gas` (0..1) dan
  `GAS_T0 = 0.7`; `straight = max(0, 1 − |curvature|/GAS_CURV_T0)` mencegah otak
  gas mentok di hairpin. `W_GAS = 0.01`; suku lain bobot 0.
- **Bonus kecepatan wajib digerbang `d > 0`.** Tanpa itu mobil yang berputar di
  tempat bisa farming skor tanpa kemajuan.
- **Penalti wajib dikalikan `v`.** Saat mobil diam penalti harus nol; kalau tidak,
  mobil yang berhenti mengalahkan mobil yang maju lalu keluar aspal (jebakan lama).
- `car.dist` = akumulasi pergeseran index garis tengah (titik), jadi 1 lap ≈ `N` titik.
  `car.fit` ≈ `car.dist` kecuali shaping menyala. HUD menampilkan `dist / N` sebagai
  **Jarak** dan `fit` sebagai **Skor**.
- Mobil yang keluar aspal berhenti bergerak (`alive = false`) tetapi **tidak** kehilangan
  poin: jarak/fitness yang sudah ditempuh tetap dihitung. Ini bukan penalti; episode
  mobil itu hanya berakhir.
- Menambah/mengubah shaping: ukur dulu dengan headless. Jangan mencampur
  reward berskala besar dengan jarak mentah tanpa menormalkan, karena `slotBest`/
  `champFit` tersimpan dalam satuan fitness dan nilai lama yang lebih tinggi bisa
  mengunci evolusi. Bump `SAVE_KEY` bila skala fitness berubah.
- `CURRICULUM` hanya boleh menaikkan skala secara monoton (lihat catatan di
  `js/config.js`); skala turun = nilai lama lebih tinggi dari yang bisa dicapai.

### Evolusi (dua fase)
- `POP = 16` (20 seed × 300 gen: 19/20 seed lap, 121 km/j; POP 4 hanya 13/20, 105 km/j). Nilai SIGMAS per slot dihitung dari rumus yang sama dengan harness. `COLORS`/`NAMES`/`SIGMAS`/`SIGMAS_AFTER`/`SIGMAS_ADAPT` harus sepanjang
  `POP` (headless mengisi default bila `POP` dioverride).
- **Fase penemuan** (belum ada mobil yang menyelesaikan lap pada generasi berjalan):
  ke-16 mobil menjelajah sendiri-sendiri. `evolve()` menyimpan
  `bestBrains[i]`/`slotBest[i]` bila fit naik dan menaikkan `slotStall[i]` bila tidak.
  Anak = `mutate(base, MUT_RATE, SIGMAS[i] * boost)` dengan
  `boost = min(2, 1 + slotStall[i]/30)`; `base` bisa berganti ke `champBrain` dengan
  peluang `MIGRATE = .35`, atau hasil `crossover()` dua elit dengan `XOVER = .35`.
  Fase ini sengaja mempertahankan 4 garis independen.
  **Restart penemuan**: bila belum ada lap dan `noImprove >= RESTART_GENS = 80`,
  `RESTART_N = 2` garis dengan `slotBest` terendah dibuang (otak acak, `slotBest`
  di-reset). Hanya berlaku di fase penemuan, tidak menyentuh juara.
- **Fase juara** (`state.champStarted`, di-set saat `car.laps > 0`):
  - `champBrain` = otak dengan fitness terbaik lintas generasi. Ia dijalankan **tanpa
    mutasi di `champSlot`**, yaitu slot start asal tempat ia mencetak rekor.
  - Slot lain memakai `slotElite[i] || slotElite[i ^ 2] || champBrain` sebagai base.
  - **Generasi genap** (dan satu generasi `champWarmup`): semua base dijalankan apa
    adanya. **Generasi ganjil**: mutasi kecil (`SIGMAS_AFTER[i]` bila slot sudah punya
    elit, `SIGMAS_ADAPT[i]` bila belum) dengan boost `min(2, 1 + noImprove/60)`.
    Peluang `IMMIGRANT = .05` mengganti satu anak dengan otak acak.
- `crossover()` di `js/brain.js` tetap campuran acak per bobot, bukan potong satu titik.
- Jangan mengganti struktur dua fase tanpa mengukur banyak seed.

### Storage
- `Storage.save()` dipanggil tiap 5 generasi **setelah** populasi berikutnya dibentuk,
  dan juga dari `main.js` saat `pagehide`/`beforeunload`/tab disembunyikan.
  Isi: rekor (`gen`, `best`, `bestScore`, `bestLap`, `sectors`, `carBest`), `hist`,
  `brains` (= `nextBrains`), `bestBrains`, `slotBest`, `slotElite`, `slotEliteFit`,
  `champ`, `champFit`, `champSlot`, `champStarted`.
- **Bobot disimpan presisi penuh (`Array.from(b)`), jangan dibulatkan.** Selisih kecil
  akibat `toFixed` cukup untuk membalik perilaku otak setelah reload.
- `SAVE_KEY` sekarang `racing-ai-brain-v14` (lima sensor aktif; NW = 98; POP = 16;
  skala fitness berubah karena bonus gas aktif).
  Naikkan setiap kali `NIN`/topologi atau skala fitness berubah. `load()` juga menolak
  otak dengan panjang `NW` berbeda dan format `brains` harus berisi `POP` array.
- Snapshot membawa field `key`. `applySaved()` menerima snapshot tanpa `key`/key lain
  (mis. dari v10) tetapi **mengosongkan memori fitness** (`slotBest`, `slotEliteFit`,
  `champFit`, `bestScore`, `champStarted`) karena satuannya berbeda; otaknya tetap
  dipakai dan akan dievaluasi ulang.

### Berbagi otak antar laptop
- Otak tidak pernah masuk git secara otomatis. Snapshot dibagikan lewat file
  **`data/brains.js`** yang di-commit: satu file classic script berisi
  `window.RA_SAVED_BRAIN = { ... };` dengan skema **identik** dengan isi `localStorage`.
- Alur: tombol **Unduh otak** (`Storage.download()`) mengunduh `brains.js` → timpa
  `data/brains.js` → `git add`/commit/push → di laptop lain `git pull` + buka halaman.
  Tombol **Impor otak** (`Storage.importText()`) memuat file yang sama tanpa git
  (menulis ke `localStorage`, lalu reload).
- Urutan pemilihan di `load()`: snapshot dengan **gen lebih tinggi** menang; bila
  seri, `localStorage` menang (latihan lokal tidak ditimpa). Snapshot dengan `NW`/`POP`
  beda diabaikan diam-diam, jadi aman bila `SAVE_KEY` di-bump nanti.
- **Reset** menulis penanda `racing-ai-brain-v14-skip-bundle` berisi gen snapshot yang
  dilewati, supaya reload setelah Reset tetap mulai gen 1. Snapshot baru dengan gen
  berbeda tetap dimuat.
- `download()` memakai `snapshot()` yang sama dengan `save()`, jadi daftar field tidak
  boleh diduplikasi. Bobot tetap presisi penuh; jangan membulatkan saat mengunduh.
- File snapshot berukuran beberapa KB (≤13 otak × 74 bobot). Jangan menaruh riwayat
  snapshot lama di repo; cukup satu file terbaru.

### UI & render
- Bahasa antarmuka **Indonesia**. Jika mengubah aturan, perbarui juga teks blok `.reward`
  dan `.note` di `index.html` agar dokumentasi di layar tidak menyesatkan.
- ID elemen yang dipakai `js/main.js`: `c`, `spark`, `hGen`, `hLap` (dengan `statLap`),
  `hAlive`, `huds`, `bPause`, `bReset`, `bExport`, `bImport`, `bImportFile`, `shareNote`,
  `saveNote`, tombol `.spd`. Jaga sinkronisasi saat mengubah markup.
- HUD per mobil **dibangun dinamis** oleh `main.js` ke dalam `#huds` dari
  `COLORS`/`NAMES` (`POP` kartu `.car-card`, nilai dicari lewat `[data-f=...]`).
  Jangan menduplikasi markup kartu di `index.html`.
- Tata letak ada di `css/style.css`. `.layout` = dua kolom: `.huds` (kartu menurun) di
  kiri, `.view` (trek `.stage` + `.ctrl` + `#shareNote`) di kanan. Di layar ≤880px arah
  kolom dibalik lewat `.view { order: -1 }` sehingga **trek di atas, HUD di bawah**, dan
  `#huds` kembali jadi kisi kartu. `.docs` (teks penjelasan) selalu di bawah `.layout`.
  `.wrap` memakai `min-height: 100vh`, **bukan `height: 100vh`**, supaya di jendela
  pendek halaman menggulir alih-alih memotong kartu HUD atau menimpa teks; kartu diberi
  `flex: 0 0 auto` agar tidak dipencet kolom.
- Tiap kartu menampilkan `Lap Terbaik`, `Lap Sekarang`, `Lap Terakhir`, `Jarak`,
  `Skor` (`car.fit` = metrik seleksi), `Sektor` (`car.cpPtr`), `Kecepatan`
  (km/j dari `hypot(vx,vy)·KMH`), dan `Gas`
  (`car.act.gas` 0–100% + bar tipis; indikator kedalaman pedal, bukan kecepatan —
  angka Km/j sudah dihapus dari kartu). Kartu diberi
  class `.lead` untuk pemimpin skor live, `.dead` saat mobil keluar, dan `.flash` saat
  rekor lap mobil itu dipecahkan. Status menampilkan `Hidup` atau `Keluar`.
- `hLap` = rekor lap global (berkedip lewat class `.flash` pada `#statLap` saat
  `state.lapFlash > 0`).
- Penanda kuning di mobil (`drawCar(c, leader)`) = jarak tempuh tertinggi.
- Panah indikator (`drawArrows`) mengikuti **besar input otak**, bukan kecepatan:
  gas = panah depan **hijau → kuning** (jangan merah), rem = panah **merah ke belakang**,
  setir = panah samping (merah hanya saat mentok). Mobil yang pelan di tikungan wajar
  menunjukkan panah rem merah atau panah setir merah; jangan "memperbaiki" warna gas
  menjadi merah karena itu membuat merah punya dua arti (gas mentok vs mengerem).
- Canvas turunan (pola rumput, lapisan bekas ban) dibuat di `Render.init()`, bukan saat
  parse. `Render.init` wajib dipanggil sebelum `loop()`.
- Lapisan bekas ban hanya berisi generasi berjalan: `Render.syncMarks()` dipanggil tiap
  frame sebelum `render()`, dan menghapus lapisan bila `Sim.state.stepCount` turun.
- `Render.render()` tidak lagi menerima flag sensor.

## Verifikasi manual

Tidak ada test otomatis. Setelah perubahan:

1. Buka `index.html` (atau via `python -m http.server`), pastikan tidak ada error di
   console dan semua `<script>` termuat berurutan (`RA.CFG` … `RA.Sim.state` ada).
2. Cek mobil bergerak (start ±42 km/j), HUD (generasi, lap rekor, lap sekarang, lap
   terakhir, sektor, gas, hidup) terisi, dan tidak ada tombol/indikator sensor.
   Pastikan mobil tidak bisa mundur walau direm. Di `100×`, dalam beberapa puluh
   generasi minimal satu mobil harus menyelesaikan lap (default 3 sensor: 20/20 seed).
3. Tekan `25×` (dan `100×`) lalu `Pause`, `Reset`. Pastikan bekas ban hilang saat
   generasi baru.
4. Biarkan sampai generasi ≥ 5, lalu reload halaman untuk memastikan `localStorage`
   memuat otak tiap mobil dan tidak crash. Setelah `Reset`, reload harus kembali ke
   generasi 1 (termasuk saat `data/brains.js` berisi snapshot — lihat penanda skip).
5. Uji berbagi otak: klik **Unduh otak**, pastikan file `brains.js` berisi
   `window.RA_SAVED_BRAIN`, timpa `data/brains.js`, reload, dan generasi di HUD sama
   dengan snapshot. Lalu **Impor otak** dari file yang sama dan pastikan halaman
   reload ke generasi tersebut. Hapus `localStorage` di devtools → reload harus tetap
   memuat snapshot repo.
6. Untuk perubahan trek: pastikan mobil start menghadap arah balap dan tidak langsung mati.

Untuk perubahan evolusi/fisika/sensor, ukur dulu tanpa browser:

```
node tools/headless.js 300 1     # generasi, seed
```

Harness memuat `js/*.js` dengan stub DOM/canvas (grid occupancy dihitung ulang dari
jarak ke polyline), lalu mencetak jarak terbaik, generasi lap pertama, jumlah generasi
yang punya lap, jumlah generasi dengan keempat mobil lap, `slotBest`, waktu/km/j lap
tercepat, rata-rata tampilan 25 generasi terakhir, dan lap per mobil.

**Hasil default sekarang (3 sensor, 20 seed × 300 gen): 20/20 seed bisa lap**,
rata-rata jarak terbaik 1,75 lap, kecepatan lap 25 gen terakhir rata-rata 97,7 km/j
(rentang ±88–107). Baseline tanpa sensor (0/20 seed lap) hanya untuk pembanding
eksperimen: `SENSORS=none node tools/headless.js 300 1`.

Override eksperimen lewat env: `SENSORS` (mis. `offset,heading` atau
`offset,heading,speed,lookNear`), `LOOK_NEAR`, `CURV_AHEAD`, `SLIP_NORM`, `MUT_RATE`,
`SIGMAS`, `SIGMAS_AFTER`, `MIGRATE`, `XOVER`, `IMMIGRANT`, `RESTART_GENS`, `RESTART_N`,
`MAX_STEPS`, `START_V`, `NHID`, `POP`, `TRACK_W`, `MU_G`, `W_SPEED`, `W_SLIP`, `W_EDGE`,
`W_CP`, `CURRICULUM=on|off`. `TRACE=<gen>` mencetak hasil tiap mobil per generasi.
`SENSORS` menghitung ulang `NIN`/`NW`; jangan mengganti `NIN` langsung. Reward
shaping diukur dengan `W_SLIP=0.1 W_CP=2 node tools/headless.js 300 1` (bobot
lain 0), lalu bandingkan jarak/kecepatan dengan baseline.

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
- Penyebab utama "generasi 100 masih bodoh" yang sudah diperbaiki dan **jangan
  dikembalikan**: (a) output gas/rem terpisah yang saling meniadakan sehingga ~95% otak
  acak hanya diam, (b) mobil berputar di tempat memakai 5.200 langkah penuh (sekarang
  `STALL_STEPS`), (c) bonus lap yang hancur karena memakai `1 - lapTime/MAX_STEPS`, dan
  (d) otak terbaik tidak pernah diuji ulang (sekarang juara + elit slot).
- **Jangan menambah penalti waktu** atau penalti keluar aspal yang diskalakan sisa
  jarak. Keduanya membuat mobil yang diam/berhenti cepat mendapat fitness lebih baik
  daripada mobil yang maju lalu keluar aspal.
- **Shaping `FIT` harus tetap dalam satuan poin dan digerbang kemajuan/kecepatan.**
  Reward kecepatan tanpa `d > 0` bisa di-farming dengan berputar di tempat; penalti
  tanpa faktor `v` membuat mobil diam menang. Bobot blueprint (`W_SPEED=1`, `W_CP=50`)
  tidak boleh dipakai apa adanya — 5.200 langkah × 1 poin ≈ 4× jarak satu lap.
- **Jangan menaikkan `W_GAS` tanpa mengukur ulang.** Bonus gas mentok memberi dorongan
  gas penuh di hairpin: `W_GAS=0,03` tanpa gerbang lurus hanya 2/5 seed lap,
  `W_GAS=0,1` dengan gerbang 4/5. Nilai aktif 0,01 sudah paling aman (5/5 seed).
- **`CURRICULUM` hanya boleh menaikkan skala.** Menurunkan `W_SPEED` di tengah
  latihan membuat `slotBest`/`champFit` lama mustahil dikejar (evolusi terkunci).
- **`RA.Sensors.measure` juga memakai buffer yang dipakai ulang.** Jangan menyimpan
  objek `telemetry`; pakai nilainya seketika di `stepCar`.
- **Jangan memberi mobil sensor lawan** atau pratinjau trek tanpa mengukur ulang. Di
  versi sebelumnya input tambahan itu terbukti merusak pembelajaran; ukur 20 seed ×
  300–400 generasi sebelum menjadikannya default.
- **Lookahead jauh sudah diuji dan ditolak.** Menambah titik pandang 20–38 titik di
  depan (baik sendirian maupun bersama lookahead dekat) membuat 4/5 seed macet di
  hairpin pertama (±0,39 lap). Satu lookahead pun belum terbukti lebih baik dari
  tanpa lookahead (15/20 vs 20/20 seed lap). Jangan menaikkan jumlah input tanpa
  tabel ablasi baru di `docs/AI-ARCHITECTURE.md`.
- **`NIN` adalah turunan, bukan angka bebas.** Mengubah `SENSOR_SPEC`/`ACTIVE_SENSORS`
  tanpa bump `SAVE_KEY` akan membuat `Storage.load()` menolak save lama (bentuk bobot
  beda) atau, lebih buruk, memuat bobot dengan arti yang salah.
- **Buffer `RA.Sensors.read` dipakai ulang.** Jangan menyimpannya untuk dipakai di
  langkah berikutnya atau di mobil lain; `Brain.forward` harus membacanya seketika.
- **Jangan menambahkan sensor yang menghitung state sendiri di `car.js`.** Semua input
  harus lewat `js/sensors.js` agar urutan dan normalisasinya satu pintu.
- **Jangan mengubah `SIGMAS`/`SIGMAS_AFTER`/`SIGMAS_ADAPT`/`MUT_RATE` tanpa menguji
  `tools/headless.js` banyak seed.**
- **Jangan memindahkan juara ke slot lain tanpa evaluasi.** `champSlot` disimpan justru
  karena hasil satu otak bergantung pada posisi/lateral start slot. Demikian pula
  `slotElite[i]` hanya boleh diisi oleh mobil yang lap di slot itu.
- Generasi genap sengaja tidak bereksplorasi. Kalau mengubah paritas ini, ukur ulang.
- Pencarian hanya punya 4 evaluasi/generasi. Menaikkan `POP` mengubah jumlah mobil di
  layar dan jumlah kartu HUD; `COLORS`/`NAMES`/`SIGMAS`/`SIGMAS_AFTER`/`SIGMAS_ADAPT`
  harus ikut.
- `state.nextBrains` dan `champBrain`/`slotElite` **wajib** dipulihkan saat bootstrap
  dari `localStorage` (lihat `main.js`/`applySaved`). Tanpa itu, mode juara dan elit
  slot hilang setiap reload.
- `Sim.evolve()` memanggil `RA.Storage.save()`. Saat menguji `sim.js` tanpa memuat
  `storage.js`, sediakan stub `RA.Storage.save` agar tidak error.
- **Jangan menyalin isi `data/brains.js` ke `localStorage` saat build.** Pemilihan
  snapshot dilakukan `Storage.load()` (gen tertinggi menang); menulis paksa ke
  `localStorage` akan menimpa latihan lokal yang lebih baru.
- **Jangan mengosongkan `data/brains.js` tanpa memahami efeknya di laptop lain.**
  Laptop dengan `localStorage` lama tetap jalan, tetapi instalasi baru kembali acak.
  Bila `NIN` berubah, snapshot lama otomatis diabaikan (bentuk bobot beda); tidak
  perlu menghapus file, cukup timpa dengan snapshot baru setelah latihan.
