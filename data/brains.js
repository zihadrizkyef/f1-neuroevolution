// Snapshot otak bersama untuk dipakai lintas laptop.
//
// Kosong (null) = mulai dari otak acak. Untuk mengisi:
//   1. Jalankan aplikasi sampai beberapa generasi.
//   2. Klik "Unduh otak" → dapat file brains.js.
//   3. Timpa file ini dengan hasil unduhan, lalu commit & push.
//   4. Di laptop lain: git pull, buka halaman — snapshot ini dimuat otomatis
//      bila generasinya lebih tinggi daripada progres di localStorage.
//
// Format harus sama dengan penyimpanan localStorage (`racing-ai-brain-v10`).
// Snapshot dengan topologi/NW berbeda akan diabaikan.

window.RA_SAVED_BRAIN = null;
