import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Download, HardDrive, HelpCircle, Image as ImageIcon, Loader2 } from 'lucide-react';
import { api, triggerBrowserDownload } from '../api';

export const HelpGuideView: React.FC = () => {
  const [downloading, setDownloading] = useState(false);

  const handleDownloadGuide = async () => {
    setDownloading(true);
    try {
      const blob = await api.fetchPdfBlob('panduan');
      triggerBrowserDownload(blob, 'Panduan_Panitia_SIMPU_Ujian.pdf');
    } finally {
      setDownloading(false);
    }
  };

  const mainMenus = [
    {
      title: 'Master Siswa Tahunan',
      desc: 'Impor Excel siswa cukup 1x per tahun ajaran (Kelas 7, 8, 9), atur status bawaan Santri/Reguler, kelola mutasi masuk/keluar, dan simpan pas foto (.zip nisn.jpg) agar semua event berikutnya cukup sinkronisasi.',
    },
    {
      title: 'Peserta Event Aktif',
      desc: 'Tarik/sinkronkan peserta dari Master Siswa (ASAJ otomatis filter Kelas 9) atau impor Excel khusus event, edit peserta, serta hapus massal lewat ceklis kiri.',
    },
    {
      title: 'Rekap Skenario Ruang',
      desc: 'Matriks sebaran peserta per ruang x kelas (Detail L+P dan Ringkas) yang dapat diunduh sebagai file Excel atau PDF A4 Landscape.',
    },
    {
      title: 'Kartu Ujian Praktik (A6)',
      desc: 'Modul mandiri khusus Kelas 9 (ambil dari Master Siswa, Event DB, atau Excel), atur daftar mapel praktik bebas, lalu cetak kartu ukuran A6.',
    },
  ];

  const steps = [
    {
      num: 1,
      title: 'Buat / Pilih Event Ujian',
      desc: 'Tentukan jenis ujian (ASTS, ASAS, ASAJ, ASAT), tahun ajaran, semester, dan rentang tanggal. Event ASAJ otomatis membatasi peserta hanya tingkat 9 dan mengaktifkan aturan 1 meja 1 peserta.',
    },
    {
      num: 2,
      title: 'Generate / Periksa Nomor Peserta',
      desc: 'Untuk ASTS/ASAS/ASAT menghasilkan 4 digit ([Tingkat][001..]). Khusus ASAJ menghasilkan pola 02-13-0207-001-8 dengan kode wilayah/sekolah yang dapat disesuaikan serta kode unik menurun berulang (8,7,6,5,4,3,2,1,9).',
    },
    {
      num: 3,
      title: 'Atur Ruangan & Kapasitas',
      desc: 'Gunakan pemetaan otomatis Kelas ↔ Ruang untuk langsung mengambil kapasitas dari jumlah siswa tiap kelas hasil import (lalu tetap bebas diubah kapan saja), atau tambah ruangan secara manual.',
    },
    {
      num: 4,
      title: 'Atur Reguler & Santri (Opsional)',
      desc: 'Aktifkan sakelar Santri untuk kelas tertentu jika ingin dipisahkan dari Reguler pada event ASTS/ASAS/ASAT. Kelompok Santri hanya digabung dengan sesama Santri dari tingkat berbeda.',
    },
    {
      num: 5,
      title: 'Distribusi & Denah Ruang',
      desc: 'ASTS/ASAS/ASAT: memasangkan tepat 2 kelas berbeda tingkat per ruangan (round-robin, L-L & P-P). Khusus ASAJ: peserta dibagi berurutan Nomor Peserta dengan aturan 1 meja untuk 1 peserta.',
    },
    {
      num: 6,
      title: 'Atur Jam Ujian, Mapel & Jadwal',
      desc: 'Tetapkan jam mulai ke-1, ke-2, ke-3 serta durasi menit default, lalu atur daftar Mata Pelajaran & tanggal ujian. Jika tanggal/hari diubah di satu sesi, sesi lain di hari yang sama dapat mengikuti.',
    },
    {
      num: 7,
      title: 'Cetak Dokumen & Unduh Arsip (ZIP)',
      desc: 'Cetak seluruh PDF (Kartu, Label, Daftar Hadir, Denah Zigzag, Berita Acara, LJK Exam Reader), atau klik Unduh Semua (.zip) untuk mendapatkan seluruh PDF sekaligus Excel Arsip 3 Sheet (Data Peserta, Skenario Detail L+P, Skenario Ringkas).',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Bantuan & Panduan Panitia</h1>
          <p className="mt-1 text-sm text-slate-600">
            Panduan lengkap langkah demi langkah bagi staf panitia sekolah (berfungsi 100% offline tanpa internet).
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadGuide}
          disabled={downloading}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
        >
          {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {downloading ? 'Membuat PDF...' : 'Unduh Buku Panduan PDF'}
        </button>
      </div>

      {/* Menu Utama Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <BookOpen className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Menu Utama & Pengelolaan Peserta</h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {mainMenus.map((item) => (
            <div key={item.title} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-slate-900">
              <div className="text-sm font-bold text-indigo-900">{item.title}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Visual Diagram of Core Rules */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <BookOpen className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Aturan Penempatan Ruang, Meja, Mode ASAJ & LJK</h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-slate-900">
            <div className="text-sm font-bold text-indigo-900">1. Round-Robin (ASTS/ASAS/ASAT)</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Setiap ruangan berisi tepat 2 kelas berbeda tingkat. Setiap kelas muncul di tepat 2 ruangan agar tidak menumpuk.
            </p>
            <div className="mt-3 space-y-1 font-mono-num text-xs text-slate-800">
              <div className="rounded border border-slate-200 bg-white px-2.5 py-1">Ruang 01: 7A + 8G</div>
              <div className="rounded border border-slate-200 bg-white px-2.5 py-1">Ruang 02: 7A + 9D</div>
              <div className="rounded border border-slate-200 bg-white px-2.5 py-1">Ruang 03: 8G + 9D</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-slate-900">
            <div className="text-sm font-bold text-indigo-900">2. Paritas L/P &amp; Meja Sama JK</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Untuk non-ASAJ, 1 meja berisi 2 peserta berjenis kelamin sama (L-L atau P-P). Jika total ruang ganjil, tepat 1 peserta menempati meja sendirian di barisan depan (Meja 01).
            </p>
            <div className="mt-3 space-y-1 font-mono-num text-xs">
              <div className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
                Meja 01 (Depan): L + KOSONG (Ganjil)
              </div>
              <div className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-sky-900">Meja 02: L + L (Valid)</div>
              <div className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-rose-900">Meja 03: P + P (Valid)</div>
            </div>
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-slate-900">
            <div className="text-sm font-bold text-indigo-900">3. Aturan Khusus ASAJ &amp; LJK</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Distribusi ASAJ mengikuti urutan Nomor Peserta dengan 1 meja untuk 1 peserta. Di halaman cetak tersedia juga LJK Exam Reader (20 atau 40 soal PG + Uraian) dengan judul otomatis mengikuti Event aktif.
            </p>
            <div className="mt-3 space-y-1 font-mono-num text-xs">
              <div className="rounded border border-indigo-200 bg-white px-2.5 py-1 font-bold text-indigo-800">
                02-13-0207-001-8 (1 Peserta)
              </div>
              <div className="rounded border border-indigo-200 bg-white px-2.5 py-1 font-bold text-indigo-800">
                LJK PG: 20 (ASTS) / 40 Soal
              </div>
              <div className="rounded border border-indigo-200 bg-white px-2.5 py-1 text-slate-700">
                ZIP Foto: nisn.jpg
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-slate-900">
            <div className="text-sm font-bold text-indigo-900">4. Urutan Meja Zigzag (Ular)</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Nomor meja berjalan berlawanan arah di tiap baris agar memudahkan pengawasan dan pembagian soal di ruang ujian.
            </p>
            <div className="mt-3 space-y-1.5 font-mono-num text-xs text-slate-800">
              <div className="rounded border border-slate-200 bg-white px-2.5 py-1">Baris 1: M01 -&gt; M02 -&gt; M03</div>
              <div className="rounded border border-slate-200 bg-white px-2.5 py-1">Baris 2: M06 &lt;- M05 &lt;- M04</div>
              <div className="rounded border border-slate-200 bg-white px-2.5 py-1">Baris 3: M07 -&gt; M08 -&gt; M09</div>
            </div>
          </div>
        </div>
      </div>

      {/* Portable Windows, Seed/Backup & Photo Upload Tips */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <HardDrive className="h-4 w-4 text-indigo-600" />
            Penyimpanan Data &amp; Backup Manual
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Versi Windows Portabel (<span className="font-mono-num font-semibold text-slate-900">.exe</span>) menyimpan folder{' '}
            <span className="font-mono-num font-semibold text-indigo-700">SIMPU_Data</span> di direktori yang sama dengan aplikasi (berisi{' '}
            <span className="font-mono-num text-slate-800">simpu_ujian.db</span>, foto siswa, kop sekolah, dan arsip cadangan). Data contoh awal hanya diisi satu kali saat pertama kali dibuka. Pencadangan dilakukan secara manual melalui tombol{' '}
            <span className="font-semibold text-slate-800">Backup Sekarang (.db)</span> di menu Backup &amp; Restore Data.
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 text-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
            <ImageIcon className="h-4 w-4 text-emerald-700" />
            Master Siswa, Mutasi &amp; Sinkronisasi Event
          </div>
          <p className="mt-2 text-xs leading-relaxed text-emerald-900/90">
            Kelola data induk setahun sekali di menu <span className="font-semibold text-emerald-950">Master Siswa Tahunan</span>. Jika ada mutasi masuk/keluar di tengah semester, perbarui di Master lalu klik{' '}
            <span className="font-semibold text-emerald-950">Sinkronkan dari Master</span> pada event berjalan—arsip event terdahulu tetap tersimpan aman sebagai snapshot tersendiri.
          </p>
        </div>
      </div>

      {/* 7 Step Guide */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <HelpCircle className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Ringkasan Alur Kerja 7 Langkah</h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {steps.map((s) => (
            <div key={s.num} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-slate-900">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-mono-num text-sm font-bold text-white">
                {s.num}
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <span>{s.title}</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
