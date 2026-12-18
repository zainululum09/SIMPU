# SIMPU — Sistem Manajemen Peserta Ujian Sekolah

Aplikasi desktop Windows offline (standalone, tanpa koneksi internet) untuk panitia ujian sekolah (ASTS, ASAS, ASAJ, ASAT). Dirancang khusus agar mudah dioperasikan staf non-teknis dengan alur wizard 8 langkah dan mudah diwariskan antar pengurus panitia.

---

## Fitur Utama

1. **Alur Wizard 8 Langkah dengan Indikator Progress**:
   - Langkah 1: Buat / Pilih Event (`ASTS`, `ASAS`, `ASAJ`, `ASAT`)
   - Langkah 2: Import Peserta via Excel (`.xlsx` / `.xls`) + Pratinjau & Validasi Baris
   - Langkah 3: Generate Nomor Peserta 4 Digit (`[Tingkat][001..]`)
   - Langkah 4: Atur Ruangan & Kapasitas (kapasitas tiap ruang boleh berbeda)
   - Langkah 5: Atur Kelas Khusus Dinamis (toggle ON/OFF tanpa hardcode; khusus tidak dicampur reguler)
   - Langkah 6: Distribusi Peserta Round-Robin + Penempatan Meja Zigzag (snake) & Validasi Paritas L/P
   - Langkah 7: Atur Jadwal Ujian (otomatis menghitung jam selesai dari durasi)
   - Langkah 8: Cetak Dokumen PDF Presisi (`pdf-lib`) & Export Excel
2. **Dokumen PDF Siap Cetak A4**:
   - **Kartu Peserta** (A6 portrait, 4 kartu per lembar A4 dengan garis potong, kop & logo sekolah, jadwal per tingkat, TTD kepala sekolah).
   - **Label Sampul Soal** (1/3 A4 portrait, 3 label per lembar A4 Landscape, menampilkan semua mapel ruangan).
   - **Label Amplop LJK** (1/3 A4 portrait, tanpa jadwal).
   - **Berkas Panitia**: Daftar Peserta per Ruangan, Daftar Hadir per Hari, Label Nomor Meja (2 kursi/meja, pasangan JK sama), dan Denah Tempat Duduk Zigzag.
3. **Auto-Backup & Portabilitas**:
   - Setiap kali aplikasi dibuka, database otomatis disalin ke folder `backup/YYYY-MM-DD_HHmm.db` dan menyimpan riwayat **30 hari terakhir**.
   - Tombol **Backup Sekarang** & **Restore dari File `.db`** untuk memindahkan seluruh data cukup dengan 1 file.

---

## Struktur Proyek

```
├── main/                 # Electron Main Process, Preload, IPC, SQLite (better-sqlite3), Auto-Backup, Seed
├── renderer/             # Antarmuka React + Vite + TypeScript + Tailwind CSS
├── shared/               # Types, Validasi, Excel (xlsx), PDF (pdf-lib), Algoritma Distribusi & Denah Zigzag
│   └── __tests__/        # Unit tests Vitest (distribusi, denah zigzag, Excel, penomoran, PDF)
├── server.ts             # Server Express + Vite (untuk menjalankan & menguji di browser pada port 3000)
├── electron-builder.yml  # Konfigurasi NSIS Installer Windows (.exe)
└── package.json
```

---

## Prasyarat Sistem (Windows 10 / 11 64-bit)

- **Pengguna Akhir (Instalasi `.exe`)**:
  - Windows 10 / 11 64-bit, RAM ≥ 4 GB.
  - Apabila muncul pesan missing DLL pada Windows versi lama, instal **Microsoft Visual C++ Redistributable 2015–2022 (x64)** dari situs resmi Microsoft.
- **Pengembang (Build dari Source / Membuat `.exe`)**:
  - Node.js 20+ atau 22 LTS (x64).
  - Untuk kompilasi native `better-sqlite3` di Windows: Visual Studio Build Tools (Desktop development with C++) atau `windows-build-tools`.

---

## Cara Menjalankan & Menguji (Development & Test)

1. **Instal dependensi**:
   ```bash
   npm install
   ```
   Jika ingin membangun installer Electron di Windows, pastikan paket Electron juga terpasang:
   ```bash
   npm install -D electron electron-builder @electron/rebuild
   npx electron-rebuild -f -w better-sqlite3
   ```

2. **Jalankan mode Web/Preview (Port 3000)**:
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` di browser. Data contoh (1 event ASAS dengan 15 kelas termasuk kelas khusus `7H, 8H, 9H`, 15 ruangan kapasitas bervariasi, dan jadwal) otomatis tersedia pada pertama kali dijalankan.

3. **Jalankan Unit Test (Algoritma Distribusi, Zigzag, Excel, Penomoran, PDF)**:
   ```bash
   npm test
   ```

4. **Build Aplikasi Web**:
   ```bash
   npm run build
   ```

5. **Build Installer Windows `.exe` (NSIS)**:
   Jalankan pada komputer Windows 64-bit:
   ```bash
   npm run dist
   ```
   File installer siap distribusi akan dihasilkan di folder `release/SIMPU-Ujian-Setup-1.0.0-x64.exe`.

---

## Panduan Singkat Import Excel & Backup/Restore

- **Import Excel**: Klik **Download Template Excel** di Langkah 2. Pastikan baris 1 memiliki header persis:
  `Nomor | NISN | NIPD | NAMA PESERTA | JK | KELAS`
  Format kelas harus tingkat `7`, `8`, atau `9` diikuti paralel (contoh `7A`, `8D`, `9H`).
- **Backup & Pindah Komputer**: Masuk ke menu **Backup & Restore Data**, klik **Backup Sekarang (.db)**, lalu simpan file `.db` ke flashdisk. Di komputer baru, buka menu yang sama dan klik **Restore dari File .db**.
