import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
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

  const steps = [
    {
      num: '1',
      title: 'Event Ujian',
      desc: 'Buat atau pilih event (ASTS, ASAS, ASAJ, ASAT). ASAJ otomatis membatasi peserta Kelas 9 dengan 1 meja per peserta.',
    },
    {
      num: '2',
      title: 'Peserta Event',
      desc: 'Tarik/sinkronkan dari Master Siswa, impor Excel event, edit data, atau hapus massal lewat ceklis kiri.',
    },
    {
      num: '3',
      title: 'Nomor Peserta',
      desc: 'Generate 4 digit untuk ASTS/ASAS/ASAT, atau pola 02-13-0207-001-8 untuk ASAJ.',
    },
    {
      num: '4',
      title: 'Ruangan',
      desc: 'Tentukan pemetaan Kelas ke Ruang untuk mengisi kapasitas otomatis (tetap bebas diubah), atau tambah ruang manual.',
    },
    {
      num: '5',
      title: 'Reguler & Santri',
      desc: 'Tandai kelas Santri bila perlu dipisahkan dari kelas Reguler pada event non-ASAJ.',
    },
    {
      num: '6',
      title: 'Distribusi & Denah',
      desc: 'Proses distribusi otomatis dan atur denah zigzag (ganjil berada di barisan depan) atau 1 meja untuk ASAJ.',
    },
    {
      num: '7',
      title: 'Jadwal Ujian',
      desc: 'Atur jam mulai, durasi, daftar mapel, dan jadwal ujian (input manual atau impor Excel).',
    },
    {
      num: '8',
      title: 'Cetak Dokumen',
      desc: 'Cetak PDF (Kartu, Label, Daftar Hadir, Denah, Berita Acara, LJK) atau unduh ZIP lengkap beserta Excel arsip 3 sheet.',
    },
  ];

  const notes = [
    {
      title: 'Master Siswa',
      desc: 'Impor Excel siswa cukup 1x per tahun ajaran. Mutasi masuk/keluar diperbarui di Master lalu disinkronkan ke event aktif tanpa mengubah arsip event lama.',
    },
    {
      title: 'Kartu Praktik (A6)',
      desc: 'Mendukung sumber Master Siswa Kelas 9, Event DB, atau Excel. Setiap mapel praktik dapat diberi centang berlaku untuk Semua, Reguler, atau Santri.',
    },
    {
      title: 'Penyimpanan & Backup',
      desc: 'Aplikasi mulai kosong tanpa data simulasi. Data tersimpan offline di folder SIMPU_Data dengan backup manual (.db).',
    },
    {
      title: 'Preferensi UI',
      desc: 'Atur tema terang/gelap, ukuran teks, kerapatan ruang, dan lebar menu samping di menu Preferensi.',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Panduan Panitia</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Alur kerja singkat SIMPU dari atas ke bawah.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadGuide}
          disabled={downloading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
        >
          {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          {downloading ? 'Membuat PDF...' : 'Unduh Buku Panduan'}
        </button>
      </div>

      {/* Sequential 8-Step List */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
          Alur Ujian (1 – 8)
        </div>
        <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0 dark:divide-slate-800">
          {steps.map((s) => (
            <div
              key={s.num}
              className="flex items-start gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-50 font-mono-num text-xs font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {s.num}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{s.title}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {s.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Key Notes */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {notes.map((n) => (
          <div
            key={n.title}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{n.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
