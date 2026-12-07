// ───────────────────────────── penyimpanan ─────────────────────────────
// Serialisasi otak tiap mobil + rekor ke localStorage. State asli hidup di
// RA.Sim.state.
(function (RA) {
"use strict";

const { NW, POP, SAVE_KEY } = RA.CFG;
let storageOk = true;

function save() {
  const S = RA.Sim.state;
  if (!S.bestBrains.some(Boolean)) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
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
      // satu otak terbaik per mobil (hasil evolusi masing-masing)
      brains: S.bestBrains.map(b => b ? Array.from(b, v => +v.toFixed(4)) : null)
    }));
    storageOk = true;
  } catch (e) {
    storageOk = false;
  }
  updateNote();
}

function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.brains) || d.brains.length !== POP) return null;
    for (const b of d.brains) {
      if (!Array.isArray(b) || b.length !== NW) return null;
    }
    return d;
  } catch (e) { return null; }
}

// rekor & skor per mobil disimpan di state; gen/hist/otak diurus main.js
function applySaved(saved) {
  const S = RA.Sim.state;
  if (typeof saved.bestScore === 'number') S.bestScore = saved.bestScore;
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
  if (Array.isArray(saved.slotBest)) {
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
}

function clear() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
}

function updateNote() {
  const el = document.getElementById('saveNote');
  if (!el) return;
  const S = RA.Sim.state;
  if (!storageOk) {
    el.textContent = '⚠ Penyimpanan browser tidak aktif — progres hilang saat ditutup';
    el.style.color = '#f87171';
  } else if (S.bestBrains.some(Boolean)) {
    el.textContent = '💾 Otak terbaik tiap mobil tersimpan otomatis (localStorage) · generasi ' + S.gen;
    el.style.color = '#5f7d92';
  }
}

RA.Storage = { save, load, applySaved, clear, updateNote };

})(window.RA = window.RA || {});
