// ───────────────────────────── otak ─────────────────────────────
// MLP sederhana (NIN→12→2) dengan bobot flat. Layout bobot harus konsisten
// dengan NW = NIN*NHID + NHID + NHID*NOUT + NOUT.
// Baseline sekarang NIN = 0: tanpa input, keluaran hanya ditentukan bias dan
// bobot keluaran. `forward` tetap aman untuk NIN = 0 (loop input dilewati).
(function (RA) {
"use strict";

const { NIN, NHID, NOUT, NW } = RA.CFG;
const { clamp, gauss } = RA.util;

const random = () => {
  const w = new Float32Array(NW);
  for (let i = 0; i < NW; i++) w[i] = gauss() * .6;
  return w;
};

function forward(w, x) {
  const h = new Float32Array(NHID);
  let o = NIN * NHID;
  for (let j = 0; j < NHID; j++) {
    let s = 0;
    for (let i = 0; i < NIN; i++) s += x[i] * w[i * NHID + j];
    h[j] = Math.tanh(s + w[o + j]);
  }
  o += NHID;
  const out = new Float32Array(NOUT);
  for (let k = 0; k < NOUT; k++) {
    let s = 0;
    for (let j = 0; j < NHID; j++) s += h[j] * w[o + j * NOUT + k];
    out[k] = Math.tanh(s + w[o + NHID * NOUT + k]);
  }
  return out;
}

// belum dipakai; disimpan untuk eksperimen seleksi campuran
function crossover(a, b) {
  const c = new Float32Array(NW);
  const cut = Math.random() * NW | 0;
  for (let i = 0; i < NW; i++) c[i] = (i < cut || Math.random() < .5) ? a[i] : b[i];
  return c;
}

function mutate(w, rate, sigma) {
  for (let i = 0; i < NW; i++) {
    if (Math.random() < rate) w[i] = clamp(w[i] + gauss() * sigma, -6, 6);
  }
  return w;
}

RA.Brain = { random, forward, crossover, mutate };

})(window.RA = window.RA || {});
