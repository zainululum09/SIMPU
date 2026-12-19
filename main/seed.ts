import { ExamDatabase } from './database';

/**
 * Aplikasi dimulai dalam kondisi bersih tanpa data seed event maupun data peserta simulasi.
 * Fungsi ini dipertahankan sebagai penanda inisialisasi awal agar tidak ada skrip lain yang gagal.
 */
export function seedInitialDataIfEmpty(examDb: ExamDatabase): void {
  const seedFlag = examDb.db
    .prepare("SELECT value FROM app_meta WHERE key = 'initial_seed_done'")
    .get() as { value: string } | undefined;
  if (seedFlag?.value === '1') return;

  examDb.db
    .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_seed_done', '1')")
    .run();
}
