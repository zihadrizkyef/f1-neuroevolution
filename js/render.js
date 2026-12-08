// ───────────────────────────── render ─────────────────────────────
// Semua gambar kanvas: latar rumput, aspal, garis start, checkpoint, mobil,
// bekas ban, dan sparkline HUD.
(function (RA) {
"use strict";

const { W, H, TRACK_W, N_CP, CAR_SCALE, SENSE_ANG, SENSE_LEN, KMH } = RA.CFG;
const { clamp } = RA.util;
const { cl, N, CP, trackPath } = RA.Track;

let ctx = null;             // kanvas utama
let sctx = null;            // kanvas sparkline
let mctx = null;            // lapisan bekas ban
let marksAt = -1;           // state.stepCount saat bekas ban mulai (0 = generasi baru)
let grassPattern = null;

// siapkan kanvas turunan (rumput & bekas ban) — dipanggil sekali dari main.js
function init(canvas, sparkCanvas) {
  ctx = canvas.getContext('2d');
  sctx = sparkCanvas.getContext('2d');

  const tile = document.createElement('canvas');
  tile.width = tile.height = 48;
  const g = tile.getContext('2d');
  g.fillStyle = '#122a19'; g.fillRect(0, 0, 48, 48);
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * .09;
    g.fillStyle = Math.random() < .5 ? `rgba(80,170,110,${a})` : `rgba(0,0,0,${a})`;
    g.fillRect(Math.random() * 48, Math.random() * 48, 2, 2);
  }
  grassPattern = ctx.createPattern(tile, 'repeat');

  const marks = document.createElement('canvas');
  marks.width = W; marks.height = H;
  mctx = marks.getContext('2d');
}

// satu goresan bekas ban (dipanggil Car.onSkid)
function skid(x0, y0, x1, y1) {
  if (!mctx) return;
  mctx.strokeStyle = 'rgba(10,13,17,.55)';
  mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(x0, y0); mctx.lineTo(x1, y1); mctx.stroke();
}

function clearMarks() {
  if (mctx) mctx.clearRect(0, 0, W, H);
}

// lapisan bekas ban hanya menampung satu generasi: begitu stepCount turun
// (resetRace/evolve), goresan generasi lalu dibuang
function syncMarks() {
  if (RA.Sim.state.stepCount < marksAt) clearMarks();
  marksAt = RA.Sim.state.stepCount;
}

const rr = (x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

function drawStartLine() {
  const p = cl[0], q = cl[2];
  const ang = Math.atan2(q.y - p.y, q.x - p.x);
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(ang);
  const hw = TRACK_W / 2, n = 8, cw = 9, ch = (hw * 2) / n;
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = ((i + r) % 2) ? '#f1f5f9' : '#111827';
      ctx.fillRect(-cw + r * cw, -hw + i * ch, cw, ch);
    }
  }
  ctx.restore();
}

// garis checkpoint: biru = rekor sektor sudah ada, kuning = baru dipecahkan
function drawCheckpoints() {
  const S = RA.Sim.state;
  for (let k = 1; k < N_CP; k++) {
    const i = CP[k], p = cl[i], q = cl[(i + 1) % N];
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const hw = TRACK_W / 2 - 1;
    const f = S.cpFlash[k] > 0 ? S.cpFlash[k] / 45 : 0;
    const hasRec = isFinite(S.bestSector[k]);

    ctx.save();
    ctx.lineWidth = f > 0 ? 3.5 : 2;
    ctx.strokeStyle = f > 0
      ? `rgba(250,204,21,${.35 + .6 * f})`
      : hasRec ? 'rgba(56,189,248,.32)' : 'rgba(255,255,255,.13)';
    ctx.setLineDash(f > 0 ? [] : [6, 7]);
    ctx.beginPath();
    ctx.moveTo(p.x + nx * hw, p.y + ny * hw);
    ctx.lineTo(p.x - nx * hw, p.y - ny * hw);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = f > 0 ? 'rgba(250,204,21,.95)' : 'rgba(255,255,255,.35)';
    ctx.font = '600 9px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(k), p.x + nx * (hw + 7), p.y + ny * (hw + 7));
    ctx.restore();
  }
}

// panah indikator: makin besar nilainya makin merah, kecil makin hijau
const arrowColor = (v, a) => `hsla(${Math.round(130 - 130 * clamp(v, 0, 1))}, 92%, 55%, ${a})`;

function drawArrows(c) {
  if (!c.act) return;
  const gas = clamp(c.act.gas, 0, 1);
  const st = clamp(c.act.steer, -1, 1);

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.psi);
  ctx.globalAlpha = c.alive ? 1 : .25;
  ctx.lineCap = 'round';

  const arrow = (x0, y0, ang, len, v) => {
    if (v < .05) return;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const x1 = x0 + dx * len, y1 = y0 + dy * len;
    const col = arrowColor(v, .35 + .6 * v);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1 - dx * 3.5, y1 - dy * 3.5);
    ctx.stroke();
    const hw = 4.4;
    ctx.beginPath();
    ctx.moveTo(x1 + dx * 1.5, y1 + dy * 1.5);
    ctx.lineTo(x1 - dx * 5 - dy * hw, y1 - dy * 5 + dx * hw);
    ctx.lineTo(x1 - dx * 5 + dy * hw, y1 - dy * 5 - dx * hw);
    ctx.closePath();
    ctx.fill();
  };

  // gas: panah ke depan
  arrow(8, 0, 0, 5 + gas * 20, gas);
  // setir: panah ke arah belok (kanan = +y)
  arrow(0, 0, st >= 0 ? Math.PI / 2 : -Math.PI / 2, 6 + Math.abs(st) * 16, Math.abs(st));
  // rem tidak punya panah karena mobil tidak bisa mundur; braking ditandai lampu rem

  ctx.restore();
}

// Indikator "mobil di depan": garis putus-putus dari mobil kita ke mobil
// terdekat yang ada di depan (kerucut LEAD_RANGE/LEAD_SIDE yang sama dengan
// sensor) plus kecepatannya dalam km/j. Warnanya mengikuti selisih kecepatan:
// kuning = mobil depan lebih lambat (perlu mengerem), biru = lebih cepat.
// Hanya tampil saat sensor dinyalakan; ini indikator visual, bukan input otak.
// Garis digambar SEBELUM mobil (supaya tidak menutupi bodi); label km/j
// digambar SESUDAH mobil (supaya tidak tertimpa saat mobil berdekatan).
const LEAD_FONT = '9px ui-monospace, SFMono-Regular, Menlo, monospace';

function drawLeadLinks(show) {
  if (!show) return;
  const cars = RA.Sim.state.cars;
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 5]);
  for (const c of cars) {
    const o = c.leadRef;
    // label tetap ditampilkan walau mobil depan sudah keluar aspal: itu justru
    // informasi berguna (mobil di depan melambat/berhenti)
    if (!c.alive || !o) continue;
    const rel = (o.spd - c.spd) * KMH;
    const col = rel < 0 ? 'rgba(250,204,21,' : 'rgba(56,189,248,';
    ctx.strokeStyle = col + (o.alive ? '.55)' : '.35)');
    const cs = Math.cos(c.psi), sn = Math.sin(c.psi);
    ctx.beginPath();
    ctx.moveTo(c.x + cs * 8, c.y + sn * 8);
    ctx.lineTo(o.x, o.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLeadLabels(show) {
  if (!show) return;
  ctx.save();
  ctx.font = LEAD_FONT;
  ctx.textAlign = 'center';
  for (const c of RA.Sim.state.cars) {
    const o = c.leadRef;
    if (!c.alive || !o) continue;
    const rel = (o.spd - c.spd) * KMH;
    const col = rel < 0 ? 'rgba(250,204,21,' : 'rgba(56,189,248,';
    const mx = (c.x + o.x) / 2, my = (c.y + o.y) / 2;
    const label = (o.spd * KMH).toFixed(0) + ' km/j';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(9,14,20,.75)';
    ctx.fillRect(mx - tw / 2 - 3, my - 14, tw + 6, 12);
    ctx.fillStyle = col + '.95)';
    ctx.fillText(label, mx, my - 4.5);
  }
  ctx.restore();
}

function drawCar(c, showSensors, leader) {
  const delta = c.act ? c.act.delta : 0;

  ctx.save();
  if (!c.alive) ctx.globalAlpha = .3;

  drawArrows(c);

  ctx.translate(c.x, c.y);

  // kilau benturan: cincin merah melebar sesaat setelah menabrak mobil lain
  if (c.hitFlash > 0) {
    const f = clamp(c.hitFlash / 30, 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(248,113,113,' + (.7 * f) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + (1 - f) * 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // kilau "terlalu lambat": cincin kuning tipis saat hukuman lambat kena
  if (c.slowFlash > 0) {
    const f = clamp(c.slowFlash / 45, 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(250,204,21,' + (.55 * f) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 8 + (1 - f) * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (showSensors && c.alive && c.sensors) {
    ctx.save();
    ctx.rotate(c.psi);
    ctx.strokeStyle = 'rgba(255,255,255,.13)';
    ctx.lineWidth = 1;
    for (let i = 0; i < SENSE_ANG.length; i++) {
      const a = SENSE_ANG[i];
      const len = (1 - c.sensors[i]) * SENSE_LEN;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(4 + Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.rotate(c.psi);
  ctx.scale(CAR_SCALE, CAR_SCALE);

  ctx.fillStyle = 'rgba(0,0,0,.35)';
  rr(-10, -4, 21, 12, 4); ctx.fill();

  // roda (depan ikut berbelok)
  const wheel = (wx, wy, rot) => {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(rot);
    ctx.fillStyle = '#0d1117';
    rr(-3, -1.9, 6, 3.8, 1.2); ctx.fill();
    ctx.restore();
  };
  wheel(-5, -6, 0);
  wheel(-5, 6, 0);
  wheel(5, -6, delta);
  wheel(5, 6, delta);

  ctx.fillStyle = c.color;
  rr(-10, -5.5, 21, 11, 3.5); ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,.22)';
  rr(-8, -4.5, 17, 3, 1.5); ctx.fill();

  ctx.fillStyle = 'rgba(9,14,20,.82)';
  rr(1.5, -4.2, 5.5, 8.4, 1.5); ctx.fill();

  ctx.fillStyle = '#fff8d8';
  ctx.fillRect(9.5, -4, 1.6, 2.4);
  ctx.fillRect(9.5, 1.6, 1.6, 2.4);

  // lampu rem
  if (c.act && c.act.brake > .12) {
    const a = clamp(c.act.brake * 1.4, 0, 1);
    ctx.save();
    ctx.shadowColor = 'rgba(255,40,40,' + a + ')';
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(255,45,45,' + a + ')';
    ctx.fillRect(-11.5, -4.4, 2.6, 3);
    ctx.fillRect(-11.5, 1.4, 2.6, 3);
    ctx.restore();
  }

  // semburan gas
  if (c.act && c.act.gas > .35) {
    const a = clamp((c.act.gas - .35) / .65, 0, 1);
    ctx.save();
    ctx.shadowColor = 'rgba(255,150,60,' + (a * .9) + ')';
    ctx.shadowBlur = 10 + a * 10;
    ctx.fillStyle = 'rgba(255,170,70,' + (a * .85) + ')';
    ctx.beginPath();
    ctx.ellipse(-12, 0, 2.5 + a * 3, 2 + a * 1.6, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  // kehilangan traksi
  if (c.slip > .2) {
    ctx.fillStyle = 'rgba(255,120,40,.9)';
    ctx.beginPath(); ctx.arc(-9, 0, 1.8, 0, 7); ctx.fill();
  }

  if (leader) {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-1, -11); ctx.lineTo(2.4, -6.4); ctx.lineTo(-4.4, -6.4);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function render(showSensors) {
  const S = RA.Sim.state;
  ctx.fillStyle = grassPattern;
  ctx.fillRect(0, 0, W, H);

  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = TRACK_W + 6; ctx.stroke(trackPath);
  ctx.strokeStyle = '#2b313a'; ctx.lineWidth = TRACK_W; ctx.stroke(trackPath);
  ctx.strokeStyle = '#333a45'; ctx.lineWidth = TRACK_W - 16; ctx.stroke(trackPath);

  ctx.setLineDash([15, 19]);
  ctx.strokeStyle = 'rgba(255,255,255,.15)';
  ctx.lineWidth = 3;
  ctx.stroke(trackPath);
  ctx.setLineDash([]);

  drawStartLine();
  drawCheckpoints();

  // bekas ban + efek pudar
  ctx.drawImage(mctx.canvas, 0, 0);
  mctx.globalCompositeOperation = 'destination-out';
  mctx.fillStyle = 'rgba(0,0,0,.003)';
  mctx.fillRect(0, 0, W, H);
  mctx.globalCompositeOperation = 'source-over';

  // penanda kuning = mobil yang sedang memimpin (skor tertinggi)
  let leader = null;
  for (const c of S.cars) if (c.alive && (!leader || c.score > leader.score)) leader = c;
  drawLeadLinks(showSensors);
  for (const c of S.cars) drawCar(c, showSensors, c === leader);
  drawLeadLabels(showSensors);
}

// sparkline jarak maksimum per generasi
function spark(hist) {
  const w = sctx.canvas.width, h = sctx.canvas.height;
  sctx.clearRect(0, 0, w, h);
  if (hist.length < 2) return;
  const mx = Math.max(1, ...hist);
  sctx.beginPath();
  for (let i = 0; i < hist.length; i++) {
    const x = (i / (hist.length - 1)) * (w - 2) + 1;
    const y = h - 2 - (hist[i] / mx) * (h - 5);
    i ? sctx.lineTo(x, y) : sctx.moveTo(x, y);
  }
  sctx.strokeStyle = '#38bdf8';
  sctx.lineWidth = 1.5;
  sctx.stroke();
  sctx.lineTo(w - 1, h); sctx.lineTo(1, h); sctx.closePath();
  sctx.fillStyle = 'rgba(56,189,248,.14)';
  sctx.fill();
}

RA.Render = { init, render, skid, clearMarks, syncMarks, spark };

})(window.RA = window.RA || {});
