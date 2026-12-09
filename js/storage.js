// ───────────────────────────── penyimpanan ─────────────────────────────
// Serialisasi otak tiap mobil + rekor ke localStorage, plus snapshot
// data/brains.js (dipakai bersama antar laptop). State asli hidup di
// RA.Sim.state.
(function (RA) {
"use strict";

const { NW, POP, SAVE_KEY } = RA.CFG;
// penanda "Reset sudah menolak snapshot ini": berisi gen snapshot yang dilewati,
// jadi snapshot baru yang di-push nanti (gen berbeda) tetap boleh masuk.
const SKIP_KEY = SAVE_KEY + '-skip-bundle';

let storageOk = true;
let source = 'local';   // 'local' | 'bundle' — dari mana load() terakhir mengambil otak

// snapshot = isi save; dipakai bersama oleh localStorage dan unduhan data/brains.js
function snapshot() {
  const S = RA.Sim.state;
  return {
    key: SAVE_KEY,          // versi skema + skala fitness; dibandingkan di applySaved
    gen: S.gen,
    best: Math.round(S.bestEver),
    bestScore: isFinite(S.bestScore) ? +S.bestScore.toFixed(2) : null,
    bestLap: isFinite(S.bestLap) ? S.bestLap : null,
    bestLapName: S.bestLapName || null,
    bestLapColor: S.bestLapColor || null,
    sectors: Array.from(S.bestSector, v => isFinite(v) ? v : null),
    carBest: Array.from(S.carBestLap, v => isFinite(v) ? v : null),
    slotBest: Array.from(S.slotBest, v => isFinite(v) ? +v.toFixed(2) : null),
    hist: S.hist.slice(-120).map(v => Math.round(v)),
    // Bobot disimpan PRESISI PENUH, jangan dibulatkan. Otak juara sering
    // berada di titik kritis: selisih bobot 5e-5 (akibat toFixed(4)) sudah
    // cukup membuat mobil yang tadinya 1 lap langsung keluar di tikungan
    // pertama, sehingga setelah Ctrl+R bot terlihat "bodoh lagi". Nilai
    // Float32Array ditulis JSON sebagai double eksak, jadi muat ulang
    // menghasilkan perilaku yang sama persis.
    // populasi yang akan dijalankan setelah reload (juara + penjelajah)
    brains: S.nextBrains.map(b => b ? Array.from(b) : null),
    // ingatan evolusi: otak terbaik tiap garis + elit slot yang sudah lap
    bestBrains: S.bestBrains.map(b => b ? Array.from(b) : null),
    slotElite: S.slotElite.map(b => b ? Array.from(b) : null),
    slotEliteFit: Array.from(S.slotEliteFit, v => isFinite(v) ? +v.toFixed(2) : null),
    champ: S.champBrain ? Array.from(S.champBrain) : null,
    champFit: isFinite(S.champFit) ? +S.champFit.toFixed(2) : null,
    champSlot: S.champSlot,
    champStarted: S.champStarted
  };
}

function save() {
  const S = RA.Sim.state;
  if (!S.nextBrains.some(Boolean)) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot()));
    storageOk = true;
  } catch (e) {
    storageOk = false;
  }
  updateNote();
}

// snapshot dianggap sah hanya kalau bentuknya cocok dengan topologi sekarang;
// snapshot dari versi lama (NW beda) ditolak supaya bobot tidak salah arti.
function valid(d) {
  if (!d || !Array.isArray(d.brains) || d.brains.length !== POP) return false;
  for (const b of d.brains) {
    if (!Array.isArray(b) || b.length !== NW) return false;
  }
  return true;
}

function readLocal() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return valid(d) ? d : null;
  } catch (e) { return null; }
}

// data/brains.js (di-commit ke repo) menulis global ini saat halaman dimuat
function readBundle() {
  const d = window.RA_SAVED_BRAIN;
  return valid(d) ? d : null;
}

function bundleSkipped(gen) {
  try { return localStorage.getItem(SKIP_KEY) === String(gen); } catch (e) { return false; }
}

// localStorage menang saat generasinya sama/lebih tinggi; snapshot repo hanya
// dipakai kalau lebih baru (misalnya baru di-pull dari laptop lain).
function load() {
  source = 'local';
  const local = readLocal();
  const bundle = readBundle();
  if (bundle && !bundleSkipped(bundle.gen)) {
    if (!local || (bundle.gen || 0) > (local.gen || 0)) {
      source = 'bundle';
      return bundle;
    }
  }
  return local;
}

// rekor & skor per mobil disimpan di state; gen/hist/otak diurus main.js.
// Snapshot tanpa `key` (atau key versi lain) dibuat saat skala fitness berbeda
// (mis. v10 = jarak murni). Otaknya tetap dipakai, tetapi angka fitness-nya
// TIDAK diwarisi: nilai lama yang lebih tinggi bisa mengunci evolusi. Jadi
// memori fitness di-reset, bukan otaknya yang dibuang.
function applySaved(saved) {
  const S = RA.Sim.state;
  const fitOk = saved.key === SAVE_KEY;
  if (!fitOk) {
    S.bestScore = -Infinity;
    S.slotBest.fill(-Infinity);
    S.slotEliteFit.fill(-Infinity);
    S.champFit = -Infinity;
    S.champStarted = false;
    S.champWarmup = 0;
  }

  if (fitOk && typeof saved.bestScore === 'number') S.bestScore = saved.bestScore;
  if (typeof saved.bestLap === 'number' && saved.bestLap > 0) {
    S.bestLap = saved.bestLap;
    if (saved.bestLapName) S.bestLapName = saved.bestLapName;
    if (saved.bestLapColor) S.bestLapColor = saved.bestLapColor;
  }
  if (Array.isArray(saved.sectors)) {
    for (let k = 0; k < S.bestSector.length && k < saved.sectors.length; k++) {
      const v = saved.sectors[k];
      if (typeof v === 'number' && v > 0) S.bestSector[k] = v;
    }
  }
  if (fitOk && Array.isArray(saved.slotBest)) {
    for (let i = 0; i < POP && i < saved.slotBest.length; i++) {
      const v = saved.slotBest[i];
      if (typeof v === 'number') S.slotBest[i] = v;
    }
  }
  if (Array.isArray(saved.carBest)) {
    for (let i = 0; i < POP && i < saved.carBest.length; i++) {
      const v = saved.carBest[i];
      if (typeof v === 'number' && v > 0) S.carBestLap[i] = v;
    }
  }
  // ingatan evolusi per garis/slot
  const readBrains = (arr, target) => {
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < POP && i < arr.length; i++) {
      if (Array.isArray(arr[i]) && arr[i].length === NW) target[i] = Float32Array.from(arr[i]);
    }
  };
  readBrains(saved.bestBrains, S.bestBrains);
  readBrains(saved.slotElite, S.slotElite);
  if (fitOk && Array.isArray(saved.slotEliteFit)) {
    for (let i = 0; i < POP && i < saved.slotEliteFit.length; i++) {
      if (typeof saved.slotEliteFit[i] === 'number') S.slotEliteFit[i] = saved.slotEliteFit[i];
    }
  }
  // juara global: supaya setelah reload mobil juara tetap tampil dari awal
  if (Array.isArray(saved.champ) && saved.champ.length === NW) {
    S.champBrain = Float32Array.from(saved.champ);
    if (fitOk) {
      if (typeof saved.champFit === 'number') S.champFit = saved.champFit;
      if (saved.champStarted) S.champStarted = true;
    }
    if (typeof saved.champSlot === 'number') S.champSlot = saved.champSlot % POP;
  }
}

function clear() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  source = 'local';
  // Reset harus benar-benar mulai dari gen 1. Tanpa penanda ini, reload berikutnya
  // akan memuat lagi data/brains.js (gen-nya lebih tinggi dari save kosong).
  // Penanda memuat gen snapshot yang ditolak, jadi snapshot baru tetap masuk.
  try {
    const b = readBundle();
    if (b) localStorage.setItem(SKIP_KEY, String(b.gen));
  } catch (e) {}
}

// ── berbagi otak lewat repo ──
// Unduh snapshot sekarang sebagai file JS yang bisa langsung menimpa
// data/brains.js. Tidak ada akses tulis ke disk dari browser, jadi langkah
// menaruh file + commit tetap manual.
function download() {
  const S = RA.Sim.state;
  if (!S.nextBrains.some(Boolean)) return false;
  const body =
    '// Snapshot otak Racing AI (dibuat dari tombol "Unduh otak").\n' +
    '// Timpa data/brains.js dengan file ini, lalu commit & push.\n' +
    'window.RA_SAVED_BRAIN = ' + JSON.stringify(snapshot()) + ';\n';
  try {
    const url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'brains.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch (e) { return false; }
}

// terima file hasil unduhan (JS dengan window.RA_SAVED_BRAIN = {...};) atau JSON murni.
// Sengaja JSON.parse, bukan eval/new Function: isi file tidak dieksekusi.
function parseSnapshot(text) {
  if (typeof text !== 'string') return null;
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const d = JSON.parse(text.slice(a, b + 1));
    return valid(d) ? d : null;
  } catch (e) { return null; }
}

function importText(text) {
  const d = parseSnapshot(text);
  if (!d) return false;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    localStorage.removeItem(SKIP_KEY);
    return true;
  } catch (e) { return false; }
}

function updateNote() {
  const el = document.getElementById('saveNote');
  if (!el) return;
  const S = RA.Sim.state;
  if (!storageOk) {
    el.textContent = '⚠ Penyimpanan browser tidak aktif — progres hilang saat ditutup';
    el.style.color = '#f87171';
  } else if (S.nextBrains.some(Boolean) && source === 'bundle') {
    el.textContent = '📦 Memakai otak bersama dari data/brains.js (generasi ' + S.gen +
      ') · progres baru disimpan di browser';
    el.style.color = '#5f7d92';
  } else if (S.nextBrains.some(Boolean)) {
    el.textContent = '💾 Otak juara & elit tiap mobil tersimpan otomatis (localStorage) · generasi ' + S.gen;
    el.style.color = '#5f7d92';
  }
}

RA.Storage = { save, load, applySaved, clear, updateNote, download, importText };

})(window.RA = window.RA || {});
