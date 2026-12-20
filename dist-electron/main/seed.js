"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedInitialDataIfEmpty = seedInitialDataIfEmpty;
/**
 * Aplikasi dimulai dalam kondisi bersih tanpa data seed event maupun data peserta simulasi.
 * Fungsi ini dipertahankan sebagai penanda inisialisasi awal agar tidak ada skrip lain yang gagal.
 */
function seedInitialDataIfEmpty(examDb) {
    const seedFlag = examDb.db
        .prepare("SELECT value FROM app_meta WHERE key = 'initial_seed_done'")
        .get();
    if (seedFlag?.value === '1')
        return;
    examDb.db
        .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_seed_done', '1')")
        .run();
}
