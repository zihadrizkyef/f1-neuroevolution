// ───────────────────────────── kerangka aplikasi ─────────────────────────────
// Menyambungkan modul: render loop, HUD per mobil, tombol kontrol, dan bootstrap awal.
(function (RA) {
"use strict";

const { POP, DT, N_CP, COLORS, NAMES, KMH } = RA.CFG;
const { N } = RA.Track;
const { clamp } = RA.util;
const S = RA.Sim.state;

let paused = false;
let speed = 4;
let hudTick = 0;

const elGen = document.getElementById('hGen');
const elLap = document.getElementById('hLap');
const elAlive = document.getElementById('hAlive');
const statLap = document.getElementById('statLap');

// waktu lap dalam detik; nama pemegang rekor hanya dipakai di topbar
const lapText = (steps, name) => {
  if (!isFinite(steps)) return '—';
  return (steps * DT).toFixed(2) + ' s' +
    (name ? ' <small>' + name + '</small>' : '');
};
const secText = steps => isFinite(steps)
  ? (steps * DT).toFixed(2) + ' <small>s</small>'
  : '—';

// ── kartu HUD tiap mobil: dibangun sekali dari COLORS/NAMES ──
const huds = document.getElementById('huds');
const cards = COLORS.map((color, i) => {
  const card = document.createElement('article');
  card.className = 'car-card';
  card.style.setProperty('--car', color);
  card.innerHTML =
    '<div class="car-head">' +
      '<span class="dot"></span>' +
      '<span class="car-name">' + NAMES[i] + '</span>' +
      '<span class="lead-badge">P1</span>' +
      '<span class="car-status">Hidup</span>' +
    '</div>' +
    '<div class="car-stats">' +
      '<div class="cs"><div class="k">Lap Terbaik</div><div class="v" data-f="best">—</div></div>' +
      '<div class="cs"><div class="k">Lap Sekarang</div><div class="v" data-f="cur">—</div></div>' +
      '<div class="cs"><div class="k">Lap Terakhir</div><div class="v" data-f="last">—</div></div>' +
      '<div class="cs"><div class="k">Jarak</div><div class="v" data-f="dist">0.00 <small>lap</small></div></div>' +
      '<div class="cs"><div class="k">Skor</div><div class="v" data-f="fit">0</div></div>' +
      '<div class="cs"><div class="k">Sektor</div><div class="v" data-f="sec">0/' + (N_CP - 1) + '</div></div>' +
      '<div class="cs"><div class="k">Kecepatan</div><div class="v" data-f="kmh">0 <small>km/j</small></div></div>' +
      // indikator gas: seberapa dalam pedal ditekan (input otak), bukan kecepatan
      '<div class="cs"><div class="k">Gas</div><div class="v" data-f="gas">0 <small>%</small></div>' +
        '<div class="gauge"><i data-f="gasbar"></i></div></div>' +
    '</div>' +
    '<div class="bar"><i></i></div>';
  huds.appendChild(card);

  const q = sel => card.querySelector(sel);
  return {
    card,
    best: q('[data-f="best"]'),
    cur: q('[data-f="cur"]'),
    last: q('[data-f="last"]'),
    dist: q('[data-f="dist"]'),
    fit: q('[data-f="fit"]'),
    sec: q('[data-f="sec"]'),
    kmh: q('[data-f="kmh"]'),
    gas: q('[data-f="gas"]'),
    gasBar: q('[data-f="gasbar"]'),
    status: q('.car-status'),
    bar: q('.bar i')
  };
});

function updateHud() {
  elGen.textContent = S.gen;
  elLap.innerHTML = lapText(S.bestLap, S.bestLapName);
  elAlive.textContent = S.cars.filter(c => c.alive).length + '/' + POP;
  if (statLap) statLap.classList.toggle('flash', S.lapFlash > 0);

  const lead = S.cars.reduce((a, c) => (c.alive && (!a || c.score > a.score) ? c : a), null);

  // urutan posisi: skor (fit) tertinggi = P1 paling atas; hanya top 4 yang tampil
  const rank = S.cars.map((c, i) => i).sort((a, b) => S.cars[b].fit - S.cars[a].fit);
  rank.forEach((ci, pos) => {
    const ui = cards[ci];
    if (!ui) return;
    ui.card.style.order = pos;
    ui.card.style.display = pos < 4 ? '' : 'none';
  });

  S.cars.forEach((car, i) => {
    const ui = cards[i];
    if (!ui) return;

    ui.card.classList.toggle('lead', car === lead);
    ui.card.classList.toggle('dead', !car.alive);
    ui.card.classList.toggle('flash', S.carLapFlash[i] > 0);

    ui.best.innerHTML = secText(S.carBestLap[i]);
    const running = car.alive && car.lapStartStep >= 0;
    ui.cur.innerHTML = secText(running ? S.stepCount - car.lapStartStep : NaN);
    ui.cur.classList.toggle('run', running);
    ui.last.innerHTML = secText(S.carLastLap[i]);

    ui.dist.innerHTML = (Math.max(0, car.dist) / N).toFixed(2) + ' <small>lap</small>';
    ui.fit.textContent = Math.round(car.fit);   // metrik seleksi (jarak + shaping)

    // cpPtr = checkpoint berikutnya; 0 setelah CP terakhir berarti tinggal finish
    const secDone = !running ? 0 : (car.cpPtr === 0 ? N_CP - 1 : car.cpPtr);
    ui.sec.textContent = secDone + '/' + (N_CP - 1);
    ui.bar.style.width = (secDone / (N_CP - 1) * 100).toFixed(1) + '%';

    // kecepatan nyata mobil (px/langkah → km/j); mobil mati = 0
    const kmh = car.alive ? Math.hypot(car.vx, car.vy) * KMH : 0;
    ui.kmh.innerHTML = Math.round(kmh) + ' <small>km/j</small>';
    // gas = besar input otak (0..1), bukan kecepatan; mobil mati tidak menggas
    const gas = car.alive && car.act ? clamp(car.act.gas, 0, 1) : 0;
    ui.gas.innerHTML = Math.round(gas * 100) + ' <small>%</small>';
    ui.gasBar.style.width = (gas * 100).toFixed(0) + '%';
    ui.gasBar.style.background = 'hsl(' + Math.round(145 - 100 * gas) + ',92%,55%)';
    ui.status.textContent = car.alive ? 'Hidup' : 'Keluar';
  });

  RA.Render.spark(S.hist);
}

// satu "frame" simulasi: langkah fisika + hitung mundur efek kilat (tanpa gambar)
function tick() {
  if (!paused) for (let s = 0; s < speed; s++) RA.Sim.simStep();
  for (let k = 0; k < N_CP; k++) if (S.cpFlash[k] > 0) S.cpFlash[k] -= 1;
  for (let i = 0; i < POP; i++) if (S.carLapFlash[i] > 0) S.carLapFlash[i] -= 1;
  if (S.lapFlash > 0) S.lapFlash -= 1;
}

function loop() {
  if (!document.hidden) {
    tick();
    RA.Render.syncMarks();                    // generasi baru → bekas ban lama dibersihkan
    RA.Render.render();
    if (++hudTick % 6 === 0) updateHud();
  }
  requestAnimationFrame(loop);
}

// ── jalan terus saat tab di background ──
// Chrome menghentikan requestAnimationFrame di tab tersembunyi dan menahan
// setTimeout di main thread (1×/detik, lalu 1×/menit). Timer di dalam Web Worker
// tidak ditahan, jadi worker kecil (dibuat dari Blob agar tetap jalan via file://)
// hanya mengirim "detak" ~60×/detik; simulasinya tetap di halaman ini. Saat tab
// tersembunyi tiap detak = satu frame (tanpa gambar), jadi laju latihan sama.
const BG_MS = 1000 / 60;
let bgLast = 0, bgAcc = 0;
function bgBeat() {
  if (!document.hidden) return;
  const now = performance.now();
  // jumlah frame mengikuti waktu nyata (bukan jumlah detak), jadi laju sama dengan
  // saat tab terlihat; tunggakan dibatasi 1 detik agar tab tidak hang
  bgAcc = Math.min(1000, bgAcc + now - bgLast);
  bgLast = now;
  const stop = now + 40;
  while (bgAcc >= BG_MS && performance.now() < stop) { tick(); bgAcc -= BG_MS }
}
(function startBackgroundTicker() {
  try {
    const src = 'setInterval(function(){postMessage(0)},' + BG_MS + ')';
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = bgBeat;
  } catch (e) {
    // cadangan: timer biasa (ditahan Chrome, tetapi bgBeat mengejar frame tertinggal)
    setInterval(bgBeat, BG_MS);
  }
  document.addEventListener('visibilitychange', () => { bgLast = performance.now(); bgAcc = 0 });
})();

// ── kontrol ──
const bPause = document.getElementById('bPause');
bPause.onclick = () => {
  paused = !paused;
  bPause.textContent = paused ? '▶ Lanjut' : '⏸ Pause';
  bPause.classList.toggle('on', paused);
};

document.querySelectorAll('.spd').forEach(b => {
  b.onclick = () => {
    speed = +b.dataset.s;
    document.querySelectorAll('.spd').forEach(x => x.classList.toggle('on', x === b));
  };
});

document.getElementById('bReset').onclick = () => {
  RA.Sim.resetTraining();
  RA.Storage.clear();
  RA.Render.clearMarks();
  RA.Sim.resetRace(Array.from({ length: POP }, RA.Brain.random));
  RA.Render.syncMarks();                      // clearMarks() di atas sudah mengosongkan
  updateHud();
  RA.Storage.updateNote();
};

// ── berbagi otak antar laptop lewat repo ──
// browser tidak bisa menulis ke disk sendiri, jadi alurnya: unduh → timpa
// data/brains.js → commit & push → git pull di laptop lain.
const shareNote = document.getElementById('shareNote');
function tell(msg, bad) {
  if (!shareNote) return;
  shareNote.hidden = !msg;
  shareNote.textContent = msg || '';
  shareNote.style.color = bad ? '#f87171' : '#5f7d92';
}

const bExport = document.getElementById('bExport');
if (bExport) bExport.onclick = () => {
  if (!RA.Storage.download()) {
    tell('Belum ada otak untuk diunduh — tunggu sampai generasi pertama selesai.', true);
    return;
  }
  tell('brains.js terunduh. Timpa data/brains.js dengan file itu, lalu commit & push. ' +
    'Di laptop lain: git pull dan buka halaman — otak langsung dipakai.');
};

const bImport = document.getElementById('bImport');
const bImportFile = document.getElementById('bImportFile');
if (bImport && bImportFile) {
  bImport.onclick = () => bImportFile.click();
  bImportFile.onchange = () => {
    const f = bImportFile.files && bImportFile.files[0];
    if (!f) return;
    f.text().then(txt => {
      if (!confirm('Pakai otak dari file ini? Progres yang tersimpan di browser ini akan diganti.')) return;
      if (!RA.Storage.importText(txt)) {
        tell('File otak tidak dikenali atau dibuat oleh versi lain.', true);
        return;
      }
      location.reload();
    }).catch(() => tell('Gagal membaca file.', true));
    bImportFile.value = '';
  };
}

// Simpan juga saat halaman ditinggalkan (Ctrl+R, tutup tab, pindah tab). Simpan
// berkala di Sim.evolve() hanya tiap 5 generasi, jadi tanpa ini refresh di
// tengah generasi bisa membuang beberapa generasi terakhir. state.nextBrains
// selalu berisi populasi yang SEDANG berjalan, jadi reload melanjutkan
// generasi yang sama, bukan mengulang dari save lama.
for (const ev of ['pagehide', 'beforeunload']) window.addEventListener(ev, () => RA.Storage.save());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) RA.Storage.save();
  else updateHud();                          // HUD langsung segar saat kembali
});

// ── mulai ──
(function start() {
  RA.Render.init(document.getElementById('c'), document.getElementById('spark'));
  RA.Car.onSkid = RA.Render.skid;

  const saved = RA.Storage.load();
  if (saved) {
    // lanjutkan garis keturunan tiap mobil dari otak terbaiknya sendiri
    S.gen = saved.gen || 1;
    S.bestEver = typeof saved.best === 'number' ? saved.best : -Infinity;
    RA.Storage.applySaved(saved);
    if (Array.isArray(saved.hist)) S.hist.push(...saved.hist.slice(-240));
    const brains = saved.brains.map(b => Float32Array.from(b));
    if (!saved.bestBrains) {
      // save lama: belum ada ingatan per garis, pakai populasi tersimpan sebagai induk
      S.bestBrains = brains.map(b => Float32Array.from(b));
      S.slotBest.fill(-Infinity);            // skala fitness berubah, jangan warisi
      S.slotStall.fill(0);
    }
    RA.Sim.resetRace(brains);
    S.nextBrains = brains;
  } else {
    RA.Sim.resetRace(Array.from({ length: POP }, RA.Brain.random));
  }
  updateHud();
  RA.Storage.updateNote();
  loop();
})();

})(window.RA = window.RA || {});
