import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  ClipboardCheck,
  CreditCard,
  Download,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Loader2,
  Package,
  Palette,
  Printer,
  Save,
  Table2,
  Tag,
  Users,
  X,
} from 'lucide-react';
import type {
  DistributionResult,
  ExamEvent,
  Room,
  Schedule,
  Student,
} from '../../../shared/types';
import {
  doesTargetApplyToStudent,
  formatKepsekIdLabel,
  formatRoomCodeTwoDigits,
  formatTanggalIndoLong,
  formatTanggalIndoShort3,
  formatTempatTanggalLahir,
} from '../../../shared/validation';
import { api, SchoolSettingWithImages, triggerBrowserDownload } from '../../api';
import type { ClassStatRow } from './Step5ClassesView';

interface Step8PrintViewProps {
  event: ExamEvent;
  school: SchoolSettingWithImages;
  students: Student[];
  rooms: Room[];
  classes?: ClassStatRow[];
  schedules: Schedule[];
  distribution: DistributionResult | null;
}

export const Step8PrintView: React.FC<Step8PrintViewProps> = ({
  event,
  school,
  students,
  rooms,
  classes = [],
  schedules,
  distribution,
}) => {
  const [kartuMode, setKartuMode] = useState<'all' | 'room' | 'class'>('all');
  const [kartuRoomId, setKartuRoomId] = useState<number>(rooms[0]?.id ?? 0);
  const [kartuKelas, setKartuKelas] = useState<string>('');
  const [previewStudentId, setPreviewStudentId] = useState<number>(students[0]?.id ?? 0);

  const [docRoomId, setDocRoomId] = useState<string>('ALL');
  const [hadirMode, setHadirMode] = useState<'kosong' | 'semua'>(() =>
    schedules.length > 0 ? 'semua' : 'kosong'
  );

  const [busyDoc, setBusyDoc] = useState<string | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [labelBgHeader, setLabelBgHeader] = useState<string>(school.label_bg_header || '#FFFF00');
  const [labelBgAccent, setLabelBgAccent] = useState<string>(school.label_bg_accent || '#9BC2E6');
  const [savingColors, setSavingColors] = useState(false);
  const [colorSavedMsg, setColorSavedMsg] = useState<string | null>(null);
  const [studentPhotos, setStudentPhotos] = useState<Record<number, string>>({});
  const [ljkSoalCount, setLjkSoalCount] = useState<20 | 40>(() =>
    event.jenis === 'ASTS' ? 20 : 40
  );

  const isAsaj = event.jenis === 'ASAJ';

  useEffect(() => {
    setLjkSoalCount(event.jenis === 'ASTS' ? 20 : 40);
  }, [event.id, event.jenis]);

  useEffect(() => {
    if (!isAsaj || students.length === 0) {
      setStudentPhotos({});
      return;
    }
    let cancelled = false;
    api
      .getStudentPhotos(event.id)
      .then((res) => {
        if (!cancelled) setStudentPhotos(res ?? {});
      })
      .catch(() => {
        if (!cancelled) setStudentPhotos({});
      });
    return () => {
      cancelled = true;
    };
  }, [event.id, isAsaj, students.length]);

  const uniqueClasses = useMemo(
    () => Array.from(new Set(students.map((s) => s.kelas))),
    [students]
  );

  useEffect(() => {
    setLabelBgHeader(school.label_bg_header || '#FFFF00');
    setLabelBgAccent(school.label_bg_accent || '#9BC2E6');
  }, [school.label_bg_header, school.label_bg_accent]);

  useEffect(() => {
    if (!kartuKelas && uniqueClasses.length > 0) setKartuKelas(uniqueClasses[0]);
    if (!kartuRoomId && rooms.length > 0) setKartuRoomId(rooms[0].id);
    if (!previewStudentId && students.length > 0) setPreviewStudentId(students[0].id);
  }, [uniqueClasses, rooms, students, kartuKelas, kartuRoomId, previewStudentId]);

  useEffect(() => {
    if (schedules.length === 0 && hadirMode === 'semua') {
      setHadirMode('kosong');
    }
  }, [schedules.length, hadirMode]);

  const studentRoomMap = useMemo(() => {
    const rMap = new Map(rooms.map((r) => [r.id, r.nama]));
    const res = new Map<number, string>();
    if (distribution) {
      for (const a of distribution.assignments) {
        res.set(a.student_id, rMap.get(a.room_id) ?? 'Belum Diatur');
      }
    }
    return res;
  }, [rooms, distribution]);

  const specialClassSet = useMemo(
    () => new Set(classes.filter((c) => c.isKhusus).map((c) => c.kelas)),
    [classes]
  );

  const previewStudent = students.find((s) => s.id === previewStudentId) ?? students[0] ?? null;
  const previewSchedules = useMemo(() => {
    if (!previewStudent) return [];
    return schedules
      .filter((s) =>
        doesTargetApplyToStudent(
          s.target_grup,
          s.target_kelas,
          s.tingkat,
          previewStudent,
          specialClassSet
        )
      )
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.jam_ke - b.jam_ke);
  }, [schedules, previewStudent, specialClassSet]);

  const pengesahanLokasi = (school.lokasi_pengesahan ?? '').trim();
  const pengesahanTanggal = (school.tanggal_pengesahan ?? '').trim()
    ? formatTanggalIndoLong(school.tanggal_pengesahan!)
    : '';
  const pengesahanLabel = [pengesahanLokasi, pengesahanTanggal].filter(Boolean).join(', ');

  const openOrDownloadPdf = async (
    action: 'preview' | 'download',
    docKey: string,
    title: string,
    filename: string,
    kind:
      | 'kartu'
      | 'label-soal'
      | 'label-ljk'
      | 'daftar-peserta'
      | 'daftar-hadir'
      | 'nomor-meja'
      | 'denah'
      | 'skenario'
      | 'berita-acara'
      | 'ljk',
    payload?: Record<string, unknown>
  ) => {
    setBusyDoc(docKey);
    setErrorMsg(null);
    try {
      const blob = await api.fetchPdfBlob(kind, event.id, payload);
      if (action === 'download') {
        triggerBrowserDownload(blob, filename);
      } else {
        if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
        const url = URL.createObjectURL(blob);
        setPdfPreviewTitle(title);
        setPdfPreviewUrl(url);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghasilkan PDF.');
    } finally {
      setBusyDoc(null);
    }
  };

  const handleSaveLabelColors = async (nextHdr = labelBgHeader, nextAcc = labelBgAccent) => {
    setSavingColors(true);
    setColorSavedMsg(null);
    try {
      await api.updateSchoolSettings({
        label_bg_header: nextHdr,
        label_bg_accent: nextAcc,
      });
      setColorSavedMsg('Warna label disimpan');
      setTimeout(() => setColorSavedMsg(null), 2500);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan warna label.');
    } finally {
      setSavingColors(false);
    }
  };

  const handleDownloadAllZip = async () => {
    setBusyDoc('bundle-zip');
    setErrorMsg(null);
    try {
      await api.downloadAllPdfBundle(event.id, event.jenis, {
        bgHeader: labelBgHeader,
        bgAccent: labelBgAccent,
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengunduh bundel semua dokumen PDF.');
    } finally {
      setBusyDoc(null);
    }
  };

  const selectedRoomNumber = docRoomId === 'ALL' ? undefined : Number(docRoomId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Langkah 8: Cetak Dokumen & Berkas Panitia</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Semua dokumen dicetak dalam format PDF presisi siap kertas A4 standar (InkJet/Laser).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={students.length === 0 || busyDoc !== null}
            onClick={handleDownloadAllZip}
            title="Berisi seluruh PDF dokumen panitia + Excel Arsip 3 Sheet (Data Peserta, Skenario Detail L+P, Skenario Ringkas)"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
          >
            {busyDoc === 'bundle-zip' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileArchive className="h-4 w-4" />
            )}
            {busyDoc === 'bundle-zip' ? 'Menyiapkan ZIP Arsip...' : 'Unduh Semua (PDF + Excel .zip)'}
          </button>

          <button
            type="button"
            disabled={students.length === 0}
            onClick={() => api.exportArchiveExcel(event.id, event.jenis)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Unduh Excel Arsip (3 Sheet)
          </button>

          <button
            type="button"
            onClick={() => api.exportEventExcel(event.id)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Mentah Peserta (.xlsx)
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {/* SECTION 1: KARTU PESERTA A6 (4 PER A4) + LIVE PREVIEW */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <CreditCard className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isAsaj
                  ? '1. Kartu Peserta ASAJ (Ukuran 10 × 7 cm Dua Sisi · 4 Kartu per A4)'
                  : '1. Kartu Peserta Ujian (Ukuran A6 · 4 Kartu per A4 + Garis Potong)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAsaj
                  ? 'Format khusus ASAJ (10 × 7 cm): sisi kiri memuat Logo Kiri + Logo Sekolah, Tahun Ajaran, Tempat/Tanggal Lahir, Pas Foto 2×3 cm & TTD Kepsek; sisi kanan memuat Jadwal Ujian.'
                  : 'Memuat kop sekolah, logo, jadwal ujian per tingkat dengan header UPPERCASE, dan tanda tangan Kepala Sekolah.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={kartuMode}
              onChange={(e) => setKartuMode(e.target.value as 'all' | 'room' | 'class')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
            >
              <option value="all">Semua Peserta ({students.length})</option>
              <option value="room">Per Ruangan</option>
              <option value="class">Per Kelas</option>
            </select>

            {kartuMode === 'room' && (
              <select
                value={kartuRoomId}
                onChange={(e) => setKartuRoomId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nama}
                  </option>
                ))}
              </select>
            )}

            {kartuMode === 'class' && (
              <select
                value={kartuKelas}
                onChange={(e) => setKartuKelas(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                {uniqueClasses.map((k) => (
                  <option key={k} value={k}>
                    Kelas {k}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={students.length === 0 || busyDoc !== null}
              onClick={() =>
                openOrDownloadPdf(
                  'preview',
                  'kartu',
                  'Pratinjau PDF Kartu Peserta (A6, 4 per A4)',
                  `Kartu_Peserta_${event.jenis}.pdf`,
                  'kartu',
                  { mode: kartuMode, roomId: kartuRoomId, kelas: kartuKelas }
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-sky-700 disabled:opacity-50"
            >
              {busyDoc === 'kartu' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              Pratinjau PDF
            </button>
            <button
              type="button"
              disabled={students.length === 0 || busyDoc !== null}
              onClick={() =>
                openOrDownloadPdf(
                  'download',
                  'kartu',
                  'Kartu Peserta',
                  `Kartu_Peserta_${event.jenis}_${kartuMode}.pdf`,
                  'kartu',
                  { mode: kartuMode, roomId: kartuRoomId, kelas: kartuKelas }
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {busyDoc === 'kartu' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {busyDoc === 'kartu' ? 'Membuat PDF...' : 'Unduh PDF Kartu'}
            </button>
          </div>
        </div>

        {/* Live Card Preview */}
        {previewStudent && (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-4">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                Pratinjau Tampilan Kartu per Peserta:
              </label>
              <select
                value={previewStudent.id}
                onChange={(e) => setPreviewStudentId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                {students.slice(0, 120).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nomor_peserta ?? '----'} · {s.nama} ({s.kelas})
                  </option>
                ))}
              </select>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {isAsaj
                  ? 'Tampilan di samping adalah simulasi proporsional Kartu Peserta ASAJ (10 × 7 cm per sisi, Pas Foto 2 × 3 cm). Pada file PDF, 4 kartu lipat disusun vertikal per halaman A4 lengkap dengan garis lipat & garis potong.'
                  : 'Tampilan di samping adalah simulasi proporsional Kartu A6 (105 × 148 mm). Pada file PDF, 4 kartu otomatis disusun 2×2 dalam satu lembar A4 lengkap dengan garis potong dan stempel ruang.'}
              </p>
            </div>

            {isAsaj ? (
              <div className="overflow-x-auto lg:col-span-8">
                {(() => {
                  const rawRoom = studentRoomMap.get(previewStudent.id) ?? 'Belum Diatur';
                  const roomDisplay =
                    rawRoom && rawRoom !== 'Belum Diatur'
                      ? formatRoomCodeTwoDigits(rawRoom)
                      : 'Belum Diatur';
                  const stuPhotoUrl = studentPhotos[previewStudent.id];

                  const groupedDays: Array<{
                    hariUpper: string;
                    tanggal: string;
                    rows: Schedule[];
                  }> = [];
                  for (const sc of previewSchedules.slice(0, 12)) {
                    const hariUpper = sc.hari.trim().toUpperCase();
                    const prev = groupedDays[groupedDays.length - 1];
                    if (prev && prev.hariUpper === hariUpper && prev.tanggal === sc.tanggal) {
                      prev.rows.push(sc);
                    } else {
                      groupedDays.push({ hariUpper, tanggal: sc.tanggal, rows: [sc] });
                    }
                  }

                  return (
                    <div
                      className="mx-auto flex w-[760px] items-stretch gap-2 text-slate-900 dark:text-slate-100"
                      style={{ fontFamily: 'Tahoma, sans-serif' }}
                    >
                      {/* Sisi Kiri ASAJ (10 x 7 cm) */}
                      <div className="flex w-[375px] shrink-0 flex-col justify-between border border-slate-900 bg-white p-2 dark:bg-slate-900">
                        <div>
                          {/* Header Kop ASAJ: Logo Kiri + Judul Tahun Ajaran + Logo Sekolah */}
                          <div className="flex items-center justify-between gap-2 pb-1">
                            {school.logoKiriDataUrl ? (
                              <img
                                src={school.logoKiriDataUrl}
                                alt="Logo Kiri"
                                referrerPolicy="no-referrer"
                                className="h-9 w-9 shrink-0 object-contain"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-dashed border-slate-300 text-[7px] text-slate-400 dark:border-slate-700">
                                LOGO 1
                              </div>
                            )}
                            <div className="flex-1 text-center font-bold uppercase leading-tight">
                              <div className="text-[9.5px]">KARTU PESERTA ASESMEN SUMATIF AKHIR JENJANG</div>
                              <div className="text-[11px]">{school.nama_sekolah}</div>
                              <div className="text-[9.5px]">TAHUN AJARAN {event.tahun_ajaran}</div>
                            </div>
                            {school.logoDataUrl ? (
                              <img
                                src={school.logoDataUrl}
                                alt="Logo Sekolah"
                                referrerPolicy="no-referrer"
                                className="h-9 w-9 shrink-0 object-contain"
                              />
                            ) : (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-dashed border-slate-300 text-[7px] text-slate-400 dark:border-slate-700">
                                LOGO 2
                              </div>
                            )}
                          </div>
                          <div className="border-t-2 border-slate-900 pt-[1.5px]">
                            <div className="border-t border-slate-900" />
                          </div>

                          {/* Identitas Peserta ASAJ */}
                          <div className="mt-1.5 space-y-0.5 text-[9.5px] leading-snug">
                            <div className="flex">
                              <span className="w-[122px] shrink-0">No. Peserta</span>
                              <span className="mr-1.5 font-bold">:</span>
                              <span className="font-mono-num font-bold">{previewStudent.nomor_peserta ?? '-'}</span>
                            </div>
                            <div className="flex">
                              <span className="w-[122px] shrink-0">Nama Peserta</span>
                              <span className="mr-1.5 font-bold">:</span>
                              <span className="truncate font-bold uppercase">{previewStudent.nama}</span>
                            </div>
                            <div className="flex">
                              <span className="w-[122px] shrink-0">NIPD / NISN</span>
                              <span className="mr-1.5">:</span>
                              <span className="font-mono-num">
                                {previewStudent.nipd || '-'} / {previewStudent.nisn || '-'}
                              </span>
                            </div>
                            <div className="flex">
                              <span className="w-[122px] shrink-0">Tempat, Tanggal Lahir</span>
                              <span className="mr-1.5">:</span>
                              <span className="truncate uppercase">
                                {formatTempatTanggalLahir(previewStudent.tempat_lahir, previewStudent.tanggal_lahir)}
                              </span>
                            </div>
                            <div className="flex">
                              <span className="w-[122px] shrink-0">Kelas / Ruang</span>
                              <span className="mr-1.5">:</span>
                              <span>
                                {previewStudent.kelas} / {roomDisplay}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Bawah: Pas Foto 2x3 cm (kiri) + Pengesahan TTD (kanan) */}
                        <div className="mt-2 flex items-end justify-between gap-2 px-1">
                          <div className="flex h-[108px] w-[72px] shrink-0 flex-col overflow-hidden border border-slate-900 bg-white dark:bg-slate-900">
                            <div className="flex flex-1 items-center justify-center overflow-hidden bg-slate-50 p-0.5 dark:bg-slate-800/70">
                              {stuPhotoUrl ? (
                                <img
                                  src={stuPhotoUrl}
                                  alt={`Pas Foto ${previewStudent.nama}`}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-slate-100 dark:bg-slate-800">
                                  <svg
                                    viewBox="0 0 64 88"
                                    className="h-full w-full"
                                    aria-label="Foto Profil Default"
                                  >
                                    <rect width="64" height="88" fill="#e8eef5" />
                                    <path
                                      d="M10 88v-14c0-11 9.8-18 22-18s22 7 22 18v14H10z"
                                      fill="#73849c"
                                    />
                                    <path d="M24 56l8 9 8-9z" fill="#f8fafc" />
                                    <rect x="26" y="45" width="12" height="13" rx="4" fill="#a3b1c4" />
                                    <ellipse cx="32" cy="31" rx="13.5" ry="15.5" fill="#a3b1c4" />
                                  </svg>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="relative min-w-[175px] pb-0.5 text-left text-[9.5px] leading-tight">
                            {pengesahanLabel && (
                              <div className="relative z-10 whitespace-nowrap">{pengesahanLabel}</div>
                            )}
                            <div className="relative z-10">Kepala Sekolah,</div>
                            {school.ttdDataUrl ? (
                              <div className="relative z-0 -my-2 flex h-11 items-center pl-1">
                                <img
                                  src={school.ttdDataUrl}
                                  alt="TTD Kepsek"
                                  className="h-11 max-w-[115px] object-contain"
                                />
                              </div>
                            ) : (
                              <div className="h-7" />
                            )}
                            <div className="relative z-10 inline-block border-b border-slate-900 font-bold">
                              {school.nama_kepsek}
                            </div>
                            <div className="relative z-10 mt-0.5 text-[9px] text-slate-700 dark:text-slate-300">
                              {formatKepsekIdLabel(school.nip_kepsek, school.nuptk_kepsek)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Sisi Kanan ASAJ: Jadwal (10 x 7 cm) */}
                      <div className="flex w-[375px] shrink-0 flex-col border border-slate-900 bg-white dark:bg-slate-900">
                        <div className="border-b border-slate-900 px-2 py-1 text-center font-bold uppercase leading-tight">
                          <div className="text-[9.5px]">JADWAL ASESMEN SUMATIF AKHIR JENJANG</div>
                          <div className="text-[10.5px]">{school.nama_sekolah}</div>
                          <div className="text-[9.5px]">TAHUN AJARAN {event.tahun_ajaran}</div>
                        </div>
                        <table className="w-full flex-1 border-collapse text-[8.5px]">
                          <thead>
                            <tr className="border-b border-slate-900 text-center font-bold">
                              <th className="w-6 border-r border-slate-900 py-0.5">No</th>
                              <th className="w-[82px] border-r border-slate-900 py-0.5">Hari/Tanggal</th>
                              <th className="w-7 border-r border-slate-900 py-0.5">Jam</th>
                              <th className="w-[68px] border-r border-slate-900 py-0.5">Waktu</th>
                              <th className="py-0.5">Mata Uji</th>
                            </tr>
                          </thead>
                          <tbody>
                            {groupedDays.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="p-3 text-center text-slate-400">
                                  Jadwal ujian belum diatur.
                                </td>
                              </tr>
                            ) : (
                              groupedDays.map((grp, gIdx) =>
                                grp.rows.map((sc, rIdx) => (
                                  <tr key={sc.id} className="border-t border-slate-800">
                                    {rIdx === 0 && (
                                      <td
                                        rowSpan={grp.rows.length}
                                        className="border-r border-slate-900 px-1 text-center align-middle"
                                      >
                                        {gIdx + 1}
                                      </td>
                                    )}
                                    {rIdx === 0 && (
                                      <td
                                        rowSpan={grp.rows.length}
                                        className="border-r border-slate-900 px-1 py-0.5 text-center align-middle leading-tight"
                                      >
                                        <div className="font-bold uppercase">{grp.hariUpper},</div>
                                        <div>{sc.tanggal ? formatTanggalIndoLong(sc.tanggal) : ''}</div>
                                      </td>
                                    )}
                                    <td className="border-r border-slate-900 px-1 text-center">{sc.jam_ke}</td>
                                    <td className="border-r border-slate-900 px-1 text-center whitespace-nowrap">
                                      {sc.waktu_mulai}-{sc.waktu_selesai}
                                    </td>
                                    <td className="px-1.5 py-0.5 uppercase">{sc.mata_ujian}</td>
                                  </tr>
                                ))
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="flex justify-center lg:col-span-8">
                <div
                  className="w-full max-w-[400px] rounded border-2 border-slate-800 bg-white p-2 text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100"
                  style={{ fontFamily: 'Tahoma, sans-serif' }}
                >
                  {/* Kop (Kop Utuh rata kiri proporsional) */}
                  {school.kop_mode === 'utuh' && school.kopUtuhDataUrl ? (
                    <div className="pb-1">
                      <img
                        src={school.kopUtuhDataUrl}
                        alt="Kop Sekolah Utuh"
                        referrerPolicy="no-referrer"
                        className="max-h-[1.8cm] max-w-full object-contain object-left"
                      />
                    </div>
                  ) : (
                    <div className="border-b-2 border-slate-800 pb-1.5">
                      <div className="flex items-center gap-2.5">
                        {school.logoDataUrl ? (
                          <img
                            src={school.logoDataUrl}
                            alt="Logo Sekolah"
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 object-contain"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-300 bg-slate-50 text-[8px] font-bold text-slate-400 dark:border-slate-700 dark:bg-slate-800/70">
                            LOGO
                          </div>
                        )}
                        <div className="flex-1 text-center">
                          <div className="text-[9px] font-bold uppercase leading-tight">{school.nama_sekolah}</div>
                          <div className="text-[8px] leading-tight text-slate-600 dark:text-slate-400">{school.alamat}</div>
                          <div className="text-[8px] leading-tight text-slate-600 dark:text-slate-400">NPSN: {school.npsn}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Judul 3 Baris */}
                  <div className="mt-1 text-center text-[8.5px] font-bold uppercase leading-tight text-slate-900 dark:text-slate-100">
                    <div>KARTU TANDA PESERTA</div>
                    <div className="text-[8px]">{event.nama}</div>
                    <div className="text-[8px]">TAHUN AJARAN {event.tahun_ajaran}</div>
                  </div>

                  {/* Tabel Identitas Berborder */}
                  {(() => {
                    const rawRoom = studentRoomMap.get(previewStudent.id) ?? 'Belum Diatur';
                    const roomDisplay =
                      rawRoom && rawRoom !== 'Belum Diatur'
                        ? formatRoomCodeTwoDigits(rawRoom)
                        : 'Belum Diatur';
                    return (
                      <div className="mt-1.5 flex items-stretch gap-1.5">
                        <table className="flex-1 border-collapse border border-slate-500 text-[8px] leading-tight">
                          <tbody>
                            <tr>
                              <td className="w-[96px] border border-slate-500 px-1.5 py-1 text-slate-700 dark:text-slate-300">
                                NOMOR PESERTA
                              </td>
                              <td className="border border-slate-500 px-1.5 py-1 font-bold">
                                {previewStudent.nomor_peserta ?? '-'}
                              </td>
                            </tr>
                            <tr>
                              <td className="border border-slate-500 px-1.5 py-1 text-slate-700 dark:text-slate-300">
                                NAMA SISWA
                              </td>
                              <td className="border border-slate-500 px-1.5 py-1 font-bold uppercase">
                                {previewStudent.nama}
                              </td>
                            </tr>
                            <tr>
                              <td className="border border-slate-500 px-1.5 py-1 text-slate-700 dark:text-slate-300">
                                KELAS / RUANG
                              </td>
                              <td className="border border-slate-500 px-1.5 py-1 font-bold">
                                {previewStudent.kelas} / {roomDisplay}
                              </td>
                            </tr>
                            <tr>
                              <td className="border border-slate-500 px-1.5 py-1 text-slate-700 dark:text-slate-300">
                                NIS / NISN
                              </td>
                              <td className="border border-slate-500 px-1.5 py-1 font-bold">
                                {previewStudent.nipd} / {previewStudent.nisn}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}

                  {/* Subjudul JADWAL */}
                  <div className="mt-1.5 text-[8.5px] font-bold uppercase text-slate-900 dark:text-slate-100">
                    JADWAL {event.jenis}
                  </div>

                  {/* Tabel Jadwal (Tahoma 8pt, Header lebih tinggi wrap center UPPERCASE, rowspan No. & Hari/Tanggal) */}
                  <table className="mt-0.5 w-full border-collapse border border-slate-500 text-[8px]">
                    <thead>
                      <tr className="h-[0.65cm] bg-slate-50 text-center font-bold uppercase leading-tight text-slate-900 dark:bg-slate-800/70 dark:text-slate-100">
                        <th className="w-6 border border-slate-500 px-0.5 py-1 text-center align-middle">
                          NO.
                        </th>
                        <th className="w-[54px] border border-slate-500 px-0.5 py-1 text-center align-middle whitespace-normal">
                          HARI / TANGGAL
                        </th>
                        <th className="w-7 border border-slate-500 px-0.5 py-1 text-center align-middle">
                          JAM
                        </th>
                        <th className="w-[66px] border border-slate-500 px-0.5 py-1 text-center align-middle">
                          WAKTU
                        </th>
                        <th className="border border-slate-500 px-1 py-1 text-center align-middle">
                          MATA PELAJARAN
                        </th>
                        <th className="w-[58px] border border-slate-500 px-0.5 py-1 text-center align-middle whitespace-normal">
                          PARAF PENGAWAS
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const slice = previewSchedules.slice(0, 12);
                        let dayNo = 0;
                        return slice.map((sc, idx, arr) => {
                          const dayKey = `${sc.hari.toUpperCase()}|${sc.tanggal}`;
                          const prevKey = idx > 0 ? `${arr[idx - 1].hari.toUpperCase()}|${arr[idx - 1].tanggal}` : null;
                          const isFirstOfDay = dayKey !== prevKey;
                          if (isFirstOfDay) dayNo++;
                          let rowSpan = 1;
                          if (isFirstOfDay) {
                            for (let j = idx + 1; j < arr.length; j++) {
                              if (`${arr[j].hari.toUpperCase()}|${arr[j].tanggal}` === dayKey) {
                                rowSpan++;
                              } else {
                                break;
                              }
                            }
                          }
                          const shortDate = sc.tanggal ? formatTanggalIndoShort3(sc.tanggal) : '';
                          const dateParts = shortDate.trim().split(/\s+/);
                          const dayMonth =
                            dateParts.length >= 3 ? `${dateParts[0]} ${dateParts[1]}` : shortDate;
                          const year = dateParts.length >= 3 ? dateParts.slice(2).join(' ') : '';
                          return (
                            <tr key={sc.id} className="h-[0.5cm]">
                              {isFirstOfDay && (
                                <td
                                  rowSpan={rowSpan}
                                  className="border border-slate-500 px-0.5 py-0.5 text-center align-middle"
                                >
                                  {dayNo}
                                </td>
                              )}
                              {isFirstOfDay && (
                                <td
                                  rowSpan={rowSpan}
                                  className="border border-slate-500 px-0.5 py-0.5 text-center align-middle leading-tight whitespace-normal"
                                >
                                  <div className="font-bold uppercase">{sc.hari},</div>
                                  {rowSpan >= 2 && year ? (
                                    <>
                                      <div>{dayMonth}</div>
                                      <div>{year}</div>
                                    </>
                                  ) : (
                                    <div>{shortDate}</div>
                                  )}
                                </td>
                              )}
                              <td className="border border-slate-500 px-0.5 py-0.5 text-center">{sc.jam_ke}</td>
                              <td className="border border-slate-500 px-0.5 py-0.5 text-center whitespace-nowrap">
                                {sc.waktu_mulai}-{sc.waktu_selesai}
                              </td>
                              <td className="border border-slate-500 px-1 py-0.5 uppercase">{sc.mata_ujian}</td>
                              <td className="border border-slate-500 px-0.5 py-0.5" />
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>

                  {/* Kepsek TTD (tanpa placeholder cap basah, TTD lebih besar sedikit menimpa teks atas/bawah) */}
                  <div className="mt-2 flex justify-end text-[8px] leading-tight">
                    <div className="relative min-w-[180px] text-left">
                      {pengesahanLabel && (
                        <div className="relative z-10 whitespace-nowrap">{pengesahanLabel}</div>
                      )}
                      <div className="relative z-10">Kepala Sekolah,</div>
                      {school.ttdDataUrl ? (
                        <div className="relative z-0 -my-2.5 flex h-11 items-center pl-1">
                          <img
                            src={school.ttdDataUrl}
                            alt="TTD Kepsek"
                            className="h-11 max-w-[120px] object-contain"
                          />
                        </div>
                      ) : (
                        <div className="h-6" />
                      )}
                      <div className="relative z-10 font-bold">{school.nama_kepsek}</div>
                      <div className="relative z-10 text-slate-600 dark:text-slate-400">
                        {formatKepsekIdLabel(school.nip_kepsek, school.nuptk_kepsek)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: FILTER RUANGAN UNTUK LABEL & BERKAS PANITIA */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              2. Label & Berkas Panitia per Ruangan
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">Target Ruangan:</label>
            <select
              value={docRoomId}
              onChange={(e) => setDocRoomId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
            >
              <option value="ALL">Semua Ruangan ({rooms.length})</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nama}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Warna Background Label Amplop Soal & LJK */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <Palette className="h-4 w-4 text-indigo-600" />
              Warna Background Label Amplop:
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Header Tabel:</span>
              <input
                type="color"
                value={labelBgHeader}
                onChange={(e) => setLabelBgHeader(e.target.value.toUpperCase())}
                className="h-7 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
              />
              <span className="font-mono-num text-[11px] font-semibold text-slate-700 dark:text-slate-300">{labelBgHeader}</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Sorotan Data &amp; Mapel:</span>
              <input
                type="color"
                value={labelBgAccent}
                onChange={(e) => setLabelBgAccent(e.target.value.toUpperCase())}
                className="h-7 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
              />
              <span className="font-mono-num text-[11px] font-semibold text-slate-700 dark:text-slate-300">{labelBgAccent}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { name: 'Kuning / Biru', h: '#FFFF00', a: '#9BC2E6' },
                { name: 'Hijau / Krem', h: '#A9D08E', a: '#FFF2CC' },
                { name: 'Putih Polos', h: '#FFFFFF', a: '#FFFFFF' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setLabelBgHeader(preset.h);
                  setLabelBgAccent(preset.a);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span
                  className="inline-block h-3 w-3 rounded-sm border border-slate-300 dark:border-slate-700"
                  style={{ backgroundColor: preset.h }}
                />
                <span
                  className="inline-block h-3 w-3 rounded-sm border border-slate-300 dark:border-slate-700"
                  style={{ backgroundColor: preset.a }}
                />
                {preset.name}
              </button>
            ))}

            <button
              type="button"
              disabled={savingColors}
              onClick={() => handleSaveLabelColors()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingColors ? 'Menyimpan...' : colorSavedMsg || 'Simpan Warna Default'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Label Soal */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Package className="h-4 w-4 text-indigo-600" />
                Label Amplop Soal (19 × 8,5 cm Landscape)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Ukuran 19 × 8,5 cm Landscape (Times New Roman 12pt &amp; Nomor Ruang 64pt). Memuat rincian jumlah siswa per kelas, total peserta ruang, hari/tanggal, jam ke, waktu, dan mata pelajaran.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'soal',
                    'Pratinjau Label Amplop Soal (19 × 8,5 cm)',
                    `Label_Soal_${event.jenis}.pdf`,
                    'label-soal',
                    { roomId: selectedRoomNumber, bgHeader: labelBgHeader, bgAccent: labelBgAccent }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'soal',
                    'Label Soal',
                    `Label_Soal_${event.jenis}.pdf`,
                    'label-soal',
                    { roomId: selectedRoomNumber, bgHeader: labelBgHeader, bgAccent: labelBgAccent }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'soal' ? 'Memproses...' : 'Unduh PDF Label Soal'}
              </button>
            </div>
          </div>

          {/* Label Amplop LJK */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Tag className="h-4 w-4 text-indigo-600" />
                Label Amplop LJK (19 × 8,5 cm Landscape)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Ukuran 19 × 8,5 cm Landscape (Times New Roman diperbesar untuk kelas &amp; jumlah siswa, Nomor Ruang 64pt). Memuat nomor ruang, identitas event &amp; sekolah, serta tabel rincian kelas dan jumlah siswa.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'ljk',
                    'Pratinjau Label Amplop LJK (19 × 8,5 cm)',
                    `Label_LJK_${event.jenis}.pdf`,
                    'label-ljk',
                    { roomId: selectedRoomNumber, bgHeader: labelBgHeader, bgAccent: labelBgAccent }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'ljk',
                    'Label Amplop LJK',
                    `Label_Amplop_LJK_${event.jenis}.pdf`,
                    'label-ljk',
                    { roomId: selectedRoomNumber, bgHeader: labelBgHeader, bgAccent: labelBgAccent }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'ljk' ? 'Memproses...' : 'Unduh PDF Label LJK'}
              </button>
            </div>
          </div>

          {/* Daftar Peserta */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Users className="h-4 w-4 text-indigo-600" />
                Daftar Peserta per Ruangan
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isAsaj
                  ? 'Khusus ASAJ: Kop Sekolah penuh, kotak R. XX, kolom No. Urt, No. PESERTA, NIPD, NISN, Nama Peserta, JK, KELAS (minimal 20 baris) serta tanda tangan Kepala Sekolah.'
                  : 'Format standar: Kop Sekolah, badge RUANG, kolom No (Urt, Peserta, Induk Sekolah, NISN), Nama Peserta, JK, KELAS (jumlah baris mengikuti peserta, dibulatkan genap ke atas).'}
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'peserta',
                    'Pratinjau Daftar Peserta Ruangan',
                    `Daftar_Peserta_${event.jenis}.pdf`,
                    'daftar-peserta',
                    { roomId: selectedRoomNumber }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'peserta',
                    'Daftar Peserta',
                    `Daftar_Peserta_Ruang_${event.jenis}.pdf`,
                    'daftar-peserta',
                    { roomId: selectedRoomNumber }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'peserta' ? 'Memproses...' : 'Unduh PDF Daftar Peserta'}
              </button>
            </div>
          </div>

          {/* Daftar Hadir per Jam */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <FileText className="h-4 w-4 text-indigo-600" />
                Daftar Hadir Peserta per Jam
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isAsaj
                  ? 'Khusus ASAJ: Kop Sekolah rata kiri, kotak R. XX, daftar peserta per jam ujian, kolom Tanda Tangan zig-zag 2 baris & 2 Pengawas Ruang.'
                  : 'Berlaku per jam ujian (memfilter peserta & ruangan sesuai jadwal tiap jam), Kop Sekolah rata kiri, kolom Paraf zig-zag 2 baris & Paraf Pengawas.'}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={schedules.length === 0}
                  onClick={() => setHadirMode('semua')}
                  className={`rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    hadirMode === 'semua'
                      ? 'bg-indigo-600 font-bold text-white shadow-xs'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <div className="flex items-center gap-1.5">
                    <CalendarCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Isi Hari (Semua Hari)</span>
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] font-normal ${
                      hadirMode === 'semua' ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    Gabungan semua hari &amp; jam
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setHadirMode('kosong')}
                  className={`rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    hadirMode === 'kosong'
                      ? 'bg-indigo-600 font-bold text-white shadow-xs'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span>Kosong</span>
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] font-normal ${
                      hadirMode === 'kosong' ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    Isi manual / siap fotokopi
                  </div>
                </button>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() => {
                  const fileName =
                    hadirMode === 'kosong'
                      ? `Daftar_Hadir_Kosong_${event.jenis}.pdf`
                      : `Daftar_Hadir_Semua_Hari_${event.jenis}.pdf`;
                  openOrDownloadPdf(
                    'preview',
                    'hadir',
                    hadirMode === 'kosong'
                      ? 'Pratinjau Daftar Hadir - Kosong'
                      : 'Pratinjau Daftar Hadir - Semua Hari (Per Jam)',
                    fileName,
                    'daftar-hadir',
                    {
                      mode: hadirMode,
                      roomId: selectedRoomNumber,
                    }
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() => {
                  const fileName =
                    hadirMode === 'kosong'
                      ? `Daftar_Hadir_Kosong_${event.jenis}.pdf`
                      : `Daftar_Hadir_Semua_Hari_${event.jenis}.pdf`;
                  openOrDownloadPdf(
                    'download',
                    'hadir',
                    'Daftar Hadir',
                    fileName,
                    'daftar-hadir',
                    {
                      mode: hadirMode,
                      roomId: selectedRoomNumber,
                    }
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'hadir' ? 'Memproses...' : 'Unduh PDF Daftar Hadir'}
              </button>
            </div>
          </div>

          {/* Label Nomor Meja */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Tag className="h-4 w-4 text-indigo-600" />
                {isAsaj ? 'Label Nomor Meja ASAJ (10 × 7 cm · 8 per A4)' : 'Label Nomor Meja Cetak (2 Peserta/Meja)'}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isAsaj
                  ? 'Khusus ASAJ: desain identik dengan Kartu Peserta ASAJ 10 × 7 cm (memuat Kop, Identitas & Tempat/Tanggal Lahir, Pas Foto 2×3 cm, dan TTD Kepsek) tanpa bagian Jadwal.'
                  : 'Kartu tempel meja simpel dengan font Bold besar & jelas: hanya menampilkan nomor meja (R. XX - Y) dan nomor peserta kiri/kanan (tanpa nama, kelas, maupun JK).'}
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'meja',
                    'Pratinjau Label Nomor Meja',
                    `Nomor_Meja_${event.jenis}.pdf`,
                    'nomor-meja',
                    { roomId: selectedRoomNumber }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'meja',
                    'Nomor Meja',
                    `Nomor_Meja_${event.jenis}.pdf`,
                    'nomor-meja',
                    { roomId: selectedRoomNumber }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'meja' ? 'Memproses...' : 'Unduh PDF Nomor Meja'}
              </button>
            </div>
          </div>

          {/* Denah Tempat Duduk */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <LayoutGrid className="h-4 w-4 text-indigo-600" />
                {isAsaj ? 'Denah Tempat Duduk ASAJ per Ruangan' : 'Denah Tempat Duduk Zigzag per Ruangan'}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isAsaj
                  ? 'Khusus ASAJ: format A4 Portrait 1 meja = 1 peserta dengan Pas Foto siswa, Nomor Peserta & Nama Peserta UPPERCASE, badge R. XX, serta 2 kotak PENGAWAS.'
                  : 'Peta visual denah meja & kursi pola zigzag per ruangan (A4 Landscape) menggunakan font Bold untuk header R. XX - Y & nomor peserta (tanpa nama/kelas/JK), dilengkapi kotak PENGAWAS kiri/kanan.'}
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'denah',
                    'Pratinjau Denah Tempat Duduk Zigzag',
                    `Denah_Ruangan_${event.jenis}.pdf`,
                    'denah',
                    { roomId: selectedRoomNumber }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'denah',
                    'Denah Tempat Duduk',
                    `Denah_Tempat_Duduk_${event.jenis}.pdf`,
                    'denah',
                    { roomId: selectedRoomNumber }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'denah' ? 'Memproses...' : 'Unduh PDF Denah'}
              </button>
            </div>
          </div>

          {/* Berita Acara Penyelenggaraan Ujian */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <FileText className="h-4 w-4 text-indigo-600" />
                Berita Acara Penyelenggaraan Ujian (Kosong / Siap Tulis Tangan)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Format A4 Portrait untuk Pengawas Ruang: hanya Judul Event, Tahun Ajaran, dan Kop/Identitas Sekolah yang terisi otomatis; kolom hari/tanggal, waktu, mata pelajaran, ruang, jumlah peserta, catatan, dan tanda tangan Pengawas I/II dibiarkan kosong untuk ditulis tangan.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'berita-acara',
                    'Pratinjau Berita Acara Penyelenggaraan Ujian',
                    `Berita_Acara_${event.jenis}.pdf`,
                    'berita-acara'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'berita-acara',
                    'Berita Acara',
                    `Berita_Acara_${event.jenis}.pdf`,
                    'berita-acara'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'berita-acara' ? 'Memproses...' : 'Unduh PDF Berita Acara'}
              </button>
            </div>
          </div>

          {/* Lembar Jawaban Komputer (LJK Exam Reader) */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <ClipboardCheck className="h-4 w-4 text-indigo-600" />
                Lembar Jawaban Komputer (LJK Exam Reader)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Format A4 Portrait kompatibel pemindaian Exam Reader (kotak fiducial OMR, Nomor Peserta 4 digit, Pilihan Ganda A–D, dan garis Uraian). Judul event, nama sekolah, logo, dan tahun ajaran mengikuti Event aktif secara otomatis.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Jumlah Soal PG:</label>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setLjkSoalCount(20)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      ljkSoalCount === 20
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    20 Soal (ASTS)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLjkSoalCount(40)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      ljkSoalCount === 40
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    40 Soal (ASAS/ASAT/ASAJ)
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'ljk',
                    `Pratinjau LJK ${event.jenis}`,
                    `LJK_${event.jenis}.pdf`,
                    'ljk',
                    { soalCount: ljkSoalCount }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'ljk',
                    `LJK ${event.jenis}`,
                    `LJK_${event.jenis}.pdf`,
                    'ljk',
                    { soalCount: ljkSoalCount }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'ljk' ? 'Memproses...' : 'Unduh PDF LJK'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 3: REKAP SKENARIO PEMBAGIAN RUANG (A4 LANDSCAPE & EXCEL) */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Table2 className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                3. Rekap Skenario Pembagian Ruang (Matriks Ruang × Kelas)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rekapitulasi distribusi peserta berformat A4 Landscape (Detail L/P &amp; Ringkas) serta Excel multi-sheet.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busyDoc !== null || !distribution}
            onClick={() => api.exportSkenarioExcel(event.id)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel Skenario (.xlsx)
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Table2 className="h-4 w-4 text-indigo-600" />
                Skenario Format Detail L / P (A4 Landscape)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Menampilkan rincian jumlah peserta Laki-laki (L) dan Perempuan (P) setiap kelas di setiap ruang, lengkap dengan jumlah per kelas dan total grand.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null || !distribution}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'skenario-detail',
                    'Pratinjau Skenario Pembagian Ruang (Detail L/P)',
                    `Skenario_Pembagian_Ruang_${event.jenis}_Detail_LP.pdf`,
                    'skenario',
                    { mode: 'detail-lp' }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null || !distribution}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'skenario-detail',
                    'Skenario Pembagian Ruang (Detail L/P)',
                    `Skenario_Pembagian_Ruang_${event.jenis}_Detail_LP.pdf`,
                    'skenario',
                    { mode: 'detail-lp' }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'skenario-detail' ? 'Memproses...' : 'Unduh PDF Detail L/P'}
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-100">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Table2 className="h-4 w-4 text-indigo-600" />
                Skenario Format Ringkas per Kelas (A4 Landscape)
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Menampilkan total peserta tiap kelas per ruangan dalam 1 kolom ringkas dengan dua baris verifikasi total kelas.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={busyDoc !== null || !distribution}
                onClick={() =>
                  openOrDownloadPdf(
                    'preview',
                    'skenario-ringkas',
                    'Pratinjau Skenario Pembagian Ruang (Ringkas)',
                    `Skenario_Pembagian_Ruang_${event.jenis}_Ringkas.pdf`,
                    'skenario',
                    { mode: 'ringkas' }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                Pratinjau
              </button>
              <button
                type="button"
                disabled={busyDoc !== null || !distribution}
                onClick={() =>
                  openOrDownloadPdf(
                    'download',
                    'skenario-ringkas',
                    'Skenario Pembagian Ruang (Ringkas)',
                    `Skenario_Pembagian_Ruang_${event.jenis}_Ringkas.pdf`,
                    'skenario',
                    { mode: 'ringkas' }
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {busyDoc === 'skenario-ringkas' ? 'Memproses...' : 'Unduh PDF Ringkas'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Preview PDF */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/70 p-4 sm:p-6">
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-700">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{pdfPreviewTitle}</h3>
              <div className="flex items-center gap-2">
                <a
                  href={pdfPreviewUrl}
                  download={`${pdfPreviewTitle.replace(/\s+/g, '_')}.pdf`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Simpan PDF
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                  className="rounded-lg bg-slate-600 p-1.5 text-white hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title={pdfPreviewTitle}
              className="w-full flex-1 border-0 bg-slate-100 dark:bg-slate-800"
            />
          </div>
        </div>
      )}
    </div>
  );
};
