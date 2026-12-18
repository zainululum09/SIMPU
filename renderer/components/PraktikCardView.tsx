import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Hash,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ExcelPreviewResult,
  PraktikDataState,
} from '../../shared/types';
import { compareKelas, formatKepsekIdLabel, formatTanggalIndoLong } from '../../shared/validation';
import { api, fileToBase64, SchoolSettingWithImages, triggerBrowserDownload } from '../api';

interface PraktikCardViewProps {
  activeEventId: number | null;
  school: SchoolSettingWithImages;
}

export const PraktikCardView: React.FC<PraktikCardViewProps> = ({ activeEventId, school }) => {
  const [state, setState] = useState<PraktikDataState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyPdf, setBusyPdf] = useState<'preview' | 'download' | null>(null);
  const [busyNum, setBusyNum] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Source selection
  const [sourceType, setSourceType] = useState<'master' | 'event' | 'imported'>('master');
  const [selectedEventId, setSelectedEventId] = useState<number>(0);
  const [kelasFilter, setKelasFilter] = useState<string>('SEMUA');

  // Config draft state
  const [tahunAjaran, setTahunAjaran] = useState('2025 - 2026');
  const [lokasiPengesahan, setLokasiPengesahan] = useState('Bogor');
  const [tanggalPengesahan, setTanggalPengesahan] = useState('2026-04-13');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [newSubject, setNewSubject] = useState('');

  // Excel import preview
  const [excelPreview, setExcelPreview] = useState<ExcelPreviewResult | null>(null);
  const [replaceImported, setReplaceImported] = useState(true);

  // PDF Preview Modal
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  // Selected event or Master Grade 9 preview student list
  const [eventGrade9Students, setEventGrade9Students] = useState<
    Array<{ nama: string; kelas: string; nisn: string; nipd: string; nomor_peserta: string | null }>
  >([]);
  const [masterGrade9Students, setMasterGrade9Students] = useState<
    Array<{ nama: string; kelas: string; nisn: string; nipd: string; nomor_peserta: string | null }>
  >([]);

  const loadState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.getPraktikState();
      setState(data);
      setTahunAjaran(data.config.tahunAjaran);
      setLokasiPengesahan(data.config.lokasiPengesahan);
      setTanggalPengesahan(data.config.tanggalPengesahan);
      setSubjects(data.config.subjects);

      const hasMaster = data.masterGrade9Count > 0;
      const hasEventSources = data.eventSources.length > 0;
      const hasImported = data.importedStudents.length > 0;

      if (hasEventSources) {
        const preferred =
          (activeEventId && data.eventSources.find((e) => e.eventId === activeEventId)) ||
          data.eventSources.find((e) => e.jenis === 'ASAJ') ||
          data.eventSources[0];
        setSelectedEventId((prev) =>
          prev && data.eventSources.some((e) => e.eventId === prev) ? prev : preferred.eventId
        );
      }

      setSourceType((prev) => {
        if (prev === 'imported' && hasImported) return 'imported';
        if (prev === 'event' && hasEventSources) return 'event';
        if (hasMaster) return 'master';
        if (hasEventSources) return 'event';
        if (hasImported) return 'imported';
        return 'master';
      });
    } catch (e: any) {
      setErrorMsg(e.message || 'Gagal memuat modul Kartu Ujian Praktik.');
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    if (sourceType !== 'master') {
      setMasterGrade9Students([]);
      return;
    }
    let cancelled = false;
    const asajSource = state?.eventSources.find((e) => e.jenis === 'ASAJ');
    Promise.all([
      api.listMasterStudents(),
      asajSource ? api.listStudents(asajSource.eventId) : Promise.resolve([]),
    ])
      .then(([allMaster, asajList]) => {
        if (cancelled) return;
        const asajNpByNisn = new Map<string, string>();
        for (const s of asajList) {
          const key = s.nisn.trim();
          if (key && s.nomor_peserta) asajNpByNisn.set(key, s.nomor_peserta);
        }
        const g9 = allMaster
          .filter((s) => s.tingkat === 9)
          .sort(
            (a, b) =>
              compareKelas(a.kelas, b.kelas) ||
              a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' })
          )
          .map((s) => ({
            nama: s.nama,
            kelas: s.kelas,
            nisn: s.nisn,
            nipd: s.nipd,
            nomor_peserta: s.nisn ? (asajNpByNisn.get(s.nisn.trim()) ?? null) : null,
          }));
        setMasterGrade9Students(g9);
      })
      .catch(() => {
        if (!cancelled) setMasterGrade9Students([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceType, state?.eventSources]);

  useEffect(() => {
    if (sourceType !== 'event' || !selectedEventId) {
      setEventGrade9Students([]);
      return;
    }
    let cancelled = false;
    api
      .listStudents(selectedEventId)
      .then((all) => {
        if (cancelled) return;
        const g9 = all
          .filter((s) => s.tingkat === 9)
          .sort(
            (a, b) =>
              compareKelas(a.kelas, b.kelas) ||
              a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' })
          );
        setEventGrade9Students(g9);
      })
      .catch(() => {
        if (!cancelled) setEventGrade9Students([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceType, selectedEventId]);

  const activeStudents = useMemo(() => {
    if (sourceType === 'master') {
      return masterGrade9Students;
    }
    if (sourceType === 'imported') {
      return state?.importedStudents ?? [];
    }
    return eventGrade9Students;
  }, [sourceType, masterGrade9Students, state?.importedStudents, eventGrade9Students]);

  const availableClasses = useMemo(() => {
    const set = new Set(activeStudents.map((s) => s.kelas));
    return Array.from(set).sort(compareKelas);
  }, [activeStudents]);

  useEffect(() => {
    if (kelasFilter !== 'SEMUA' && !availableClasses.includes(kelasFilter)) {
      setKelasFilter('SEMUA');
    }
  }, [availableClasses, kelasFilter]);

  const filteredStudents = useMemo(() => {
    if (kelasFilter === 'SEMUA') return activeStudents;
    return activeStudents.filter((s) => s.kelas === kelasFilter);
  }, [activeStudents, kelasFilter]);

  const sampleStudent = filteredStudents[0] ?? activeStudents[0] ?? null;

  const isDirty = useMemo(() => {
    if (!state) return false;
    return (
      tahunAjaran !== state.config.tahunAjaran ||
      lokasiPengesahan !== state.config.lokasiPengesahan ||
      tanggalPengesahan !== state.config.tanggalPengesahan ||
      JSON.stringify(subjects) !== JSON.stringify(state.config.subjects)
    );
  }, [state, tahunAjaran, lokasiPengesahan, tanggalPengesahan, subjects]);

  const handleSaveConfig = async (overrideSubjects?: string[]) => {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const cleanSubjects = (overrideSubjects ?? subjects)
        .map((s) => s.trim())
        .filter(Boolean);
      if (cleanSubjects.length === 0) {
        throw new Error('Minimal harus ada 1 mata pelajaran ujian praktik.');
      }
      const saved = await api.savePraktikConfig({
        tahunAjaran: tahunAjaran.trim() || '2025 - 2026',
        lokasiPengesahan: lokasiPengesahan.trim(),
        tanggalPengesahan: tanggalPengesahan.trim(),
        subjects: cleanSubjects,
      });
      setState((prev) => (prev ? { ...prev, config: saved } : prev));
      setSubjects(saved.subjects);
      setSuccessMsg('Pengaturan Kartu Ujian Praktik berhasil disimpan.');
      return saved;
    } catch (e: any) {
      setErrorMsg(e.message || 'Gagal menyimpan pengaturan.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubject = () => {
    const val = newSubject.trim();
    if (!val) return;
    setSubjects((prev) => [...prev, val]);
    setNewSubject('');
  };

  const handleUpdateSubject = (index: number, val: string) => {
    setSubjects((prev) => prev.map((item, idx) => (idx === index ? val : item)));
  };

  const handleMoveSubject = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= subjects.length) return;
    setSubjects((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handleRemoveSubject = (index: number) => {
    setSubjects((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleResetDefaultSubjects = () => {
    if (!state) return;
    setSubjects([...state.defaultSubjects]);
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const base64 = await fileToBase64(file);
      const res = await api.previewPraktikExcel(base64, replaceImported);
      setExcelPreview(res);
      setSourceType('imported');
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membaca file Excel.');
    }
  };

  const handleCommitExcel = async () => {
    if (!excelPreview) return;
    const validRows = excelPreview.rows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      setErrorMsg('Tidak ada baris data Kelas 9 yang valid untuk diimpor.');
      return;
    }
    setImporting(true);
    setErrorMsg(null);
    try {
      const res = await api.commitPraktikExcel(validRows, replaceImported);
      setExcelPreview(null);
      setSourceType('imported');
      setSuccessMsg(`Berhasil mengimpor ${res.importedCount} peserta Kelas 9.`);
      await loadState();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan data import.');
    } finally {
      setImporting(false);
    }
  };

  const handleClearImported = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    await api.clearPraktikStudents();
    setExcelPreview(null);
    setSuccessMsg('Data hasil import Ujian Praktik telah dihapus.');
    await loadState();
  };

  const handleGenerateNumbers = async () => {
    setBusyNum(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.generatePraktikNumbers();
      setSuccessMsg(`Nomor peserta berhasil di-generate untuk ${res.count} siswa Kelas 9.`);
      await loadState();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal generate nomor peserta.');
    } finally {
      setBusyNum(false);
    }
  };

  const handlePdf = async (mode: 'preview' | 'download') => {
    setErrorMsg(null);
    if (isDirty) {
      const saved = await handleSaveConfig();
      if (!saved) return;
    }
    setBusyPdf(mode);
    try {
      const blob = await api.fetchPraktikPdfBlob({
        sourceType,
        eventId: sourceType === 'event' ? selectedEventId : undefined,
        kelasFilter,
      });
      if (mode === 'preview') {
        if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
        setPdfPreviewUrl(URL.createObjectURL(blob));
      } else {
        const suffix = kelasFilter === 'SEMUA' ? 'Semua_Kelas9' : kelasFilter;
        triggerBrowserDownload(blob, `Kartu_Ujian_Praktik_A6_${suffix}.pdf`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membuat PDF Kartu Ujian Praktik.');
    } finally {
      setBusyPdf(null);
    }
  };

  const formatPreviewNomor = (raw: string | null | undefined) => {
    if (!raw || !raw.trim()) return '-';
    if (!raw.includes('-')) return raw;
    return raw
      .split('-')
      .map((g) => g.trim().split('').join(' '))
      .join(' - ');
  };

  const formatPreviewKelas = (kelas: string) => {
    const m = kelas.trim().toUpperCase().match(/^([789])\s*([A-Z0-9]+)$/);
    return m ? `${m[1]} ${m[2]}` : kelas;
  };

  if (loading || !state) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-12">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span className="ml-2.5 text-sm font-medium text-slate-600">Memuat modul Kartu Ujian Praktik...</span>
      </div>
    );
  }

  const missingNomorCount =
    sourceType === 'imported'
      ? state.importedStudents.filter((s) => !s.nomor_peserta).length
      : eventGrade9Students.filter((s) => !s.nomor_peserta).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Kartu Tanda Peserta Ujian Sekolah Praktik (A6)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Cetak kartu ujian praktik khusus peserta <span className="font-semibold text-slate-800">Kelas 9</span>{' '}
            ukuran <span className="font-semibold text-slate-800">A6</span> (4 kartu per halaman A4) langsung dari database atau file Excel tanpa manajemen ruangan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handlePdf('preview')}
            disabled={busyPdf !== null || filteredStudents.length === 0 || subjects.filter((s) => s.trim()).length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            {busyPdf === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
            Pratinjau PDF (A6)
          </button>
          <button
            type="button"
            onClick={() => handlePdf('download')}
            disabled={busyPdf !== null || filteredStudents.length === 0 || subjects.filter((s) => s.trim()).length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
          >
            {busyPdf === 'download' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Unduh PDF Kartu Praktik
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left column: Data Source + Subject Config */}
        <div className="space-y-6 xl:col-span-7">
          {/* Card 1: Sumber Data Kelas 9 */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">1. Sumber Data Peserta Kelas 9</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Gunakan data Kelas 9 yang sudah ada pada event di database, atau impor file Excel khusus Kelas 9.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setSourceType('master')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  sourceType === 'master'
                    ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Database
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    sourceType === 'master' ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-bold">Master Siswa (Kelas 9)</div>
                  <div className="mt-0.5 text-xs text-slate-500 font-mono-num">
                    {state.masterGrade9Count > 0
                      ? `${state.masterGrade9Count} siswa Kelas 9`
                      : 'Master Kelas 9 kosong'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSourceType('event')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  sourceType === 'event'
                    ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Database
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    sourceType === 'event' ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-bold">Database Event</div>
                  <div className="mt-0.5 text-xs text-slate-500 font-mono-num">
                    {state.eventSources.length > 0
                      ? `${state.eventSources.length} event memiliki Kelas 9`
                      : 'Belum ada Kelas 9 di event'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSourceType('imported')}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  sourceType === 'imported'
                    ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    sourceType === 'imported' ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-bold">Import Excel Kelas 9</div>
                  <div className="mt-0.5 text-xs text-slate-500 font-mono-num">
                    {state.importedStudents.length > 0
                      ? `${state.importedStudents.length} peserta tersimpan`
                      : 'Unggah file .xlsx / .xls'}
                  </div>
                </div>
              </button>
            </div>

            {sourceType === 'master' ? (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                {state.masterGrade9Count === 0 ? (
                  <p className="text-xs text-slate-600">
                    Belum ada siswa Kelas 9 di Master Siswa Tahunan. Isi di menu Master Siswa atau pilih tab <span className="font-semibold text-indigo-700">Database Event</span> / <span className="font-semibold text-indigo-700">Import Excel Kelas 9</span>.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                      <div className="font-bold text-slate-900">
                        Sumber: Master Siswa Tahunan (Kelas 9)
                      </div>
                      <div className="mt-0.5 text-slate-500 font-mono-num">
                        {state.masterGrade9Count} siswa · {state.masterGrade9Classes.join(', ')}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Filter Cetak per Kelas</label>
                      <select
                        value={kelasFilter}
                        onChange={(e) => setKelasFilter(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="SEMUA">Semua Kelas 9 ({activeStudents.length} siswa)</option>
                        {availableClasses.map((k) => {
                          const cnt = activeStudents.filter((s) => s.kelas === k).length;
                          return (
                            <option key={k} value={k}>
                              Kelas {k} ({cnt} siswa)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            ) : sourceType === 'event' ? (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                {state.eventSources.length === 0 ? (
                  <p className="text-xs text-slate-600">
                    Belum ada event yang memiliki siswa tingkat 9 di database. Silakan pilih tab{' '}
                    <span className="font-semibold text-indigo-700">Import Excel Kelas 9</span> di sebelah kanan untuk mengimpor langsung.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Pilih Event Sumber Data Kelas 9
                        </label>
                        <select
                          value={selectedEventId}
                          onChange={(e) => setSelectedEventId(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                        >
                          {state.eventSources.map((src) => (
                            <option key={src.eventId} value={src.eventId}>
                              {src.nama} ({src.jenis}) — {src.grade9Count} siswa Kelas 9
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Filter Cetak per Kelas</label>
                        <select
                          value={kelasFilter}
                          onChange={(e) => setKelasFilter(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="SEMUA">Semua Kelas 9 ({activeStudents.length} siswa)</option>
                          {availableClasses.map((k) => {
                            const cnt = activeStudents.filter((s) => s.kelas === k).length;
                            return (
                              <option key={k} value={k}>
                                Kelas {k} ({cnt} siswa)
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => api.downloadPraktikTemplate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh Template Excel Kelas 9
                  </button>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
                    <Upload className="h-3.5 w-3.5" />
                    Pilih File Excel (.xlsx/.xls)
                    <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleExcelFile} />
                  </label>

                  {state.importedStudents.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={handleGenerateNumbers}
                        disabled={busyNum}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                        title="Isi otomatis nomor peserta pola ASAJ (02-13-0207-001-8) berdasarkan pengaturan sekolah"
                      >
                        {busyNum ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Hash className="h-3.5 w-3.5" />}
                        Generate Nomor Peserta
                      </button>

                      <button
                        type="button"
                        onClick={handleClearImported}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Data Import
                      </button>
                    </>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={replaceImported}
                    onChange={(e) => setReplaceImported(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  Ganti seluruh data import Kelas 9 sebelumnya saat mengunggah Excel baru
                </label>

                {excelPreview && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-800">
                        Pratinjau Import: <span className="font-mono-num text-emerald-700">{excelPreview.validCount} valid</span>,{' '}
                        <span className="font-mono-num text-rose-600">{excelPreview.errorCount} bermasalah</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCommitExcel}
                        disabled={importing || excelPreview.validCount === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Simpan {excelPreview.validCount} Peserta
                      </button>
                    </div>
                    {excelPreview.errorCount > 0 && (
                      <div className="mt-2 max-h-36 overflow-y-auto rounded border border-rose-200 bg-rose-50/70 p-2 text-xs text-rose-800">
                        {excelPreview.rows
                          .filter((r) => !r.isValid)
                          .slice(0, 15)
                          .map((r) => (
                            <div key={r.rowNumber}>
                              Baris {r.rowNumber} ({r.nama || 'Tanpa Nama'}): {r.errors.join(' ')}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {state.importedStudents.length > 0 && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Filter Cetak per Kelas</label>
                      <select
                        value={kelasFilter}
                        onChange={(e) => setKelasFilter(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="SEMUA">Semua Kelas 9 ({activeStudents.length} siswa)</option>
                        {availableClasses.map((k) => {
                          const cnt = activeStudents.filter((s) => s.kelas === k).length;
                          return (
                            <option key={k} value={k}>
                              Kelas {k} ({cnt} siswa)
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <div className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 font-mono-num">
                        Total terdata: <span className="font-bold text-slate-900">{state.importedStudents.length}</span> siswa{' '}
                        {missingNomorCount > 0 ? `(${missingNomorCount} belum bernomor)` : '(semua bernomor)'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Card 2: Tahun Ajaran, Pengesahan & Daftar Mapel Praktik */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">2. Mata Pelajaran &amp; Pengesahan Kartu</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mapel yang tidak diujikan teori (ASAJ) tetap dapat dimasukkan. Kolom Hari/Tanggal Pelaksanaan &amp; Paraf Penguji dibiarkan kosong.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSaveConfig()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {isDirty ? 'Simpan Pengaturan' : 'Tersimpan'}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tahun Ajaran</label>
                <input
                  type="text"
                  value={tahunAjaran}
                  onChange={(e) => setTahunAjaran(e.target.value)}
                  placeholder="2025 - 2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kota / Lokasi Pengesahan</label>
                <input
                  type="text"
                  value={lokasiPengesahan}
                  onChange={(e) => setLokasiPengesahan(e.target.value)}
                  placeholder="Bogor"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tanggal Pengesahan</label>
                <input
                  type="date"
                  value={tanggalPengesahan}
                  onChange={(e) => setTanggalPengesahan(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Subject list editor */}
            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Daftar Mata Pelajaran Ujian Praktik ({subjects.length} mapel)
                </span>
                <button
                  type="button"
                  onClick={handleResetDefaultSubjects}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Default (9 Mapel)
                </button>
              </div>

              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubject();
                    }
                  }}
                  placeholder="Tambah nama mata pelajaran praktik (mis. PKKa, BTA, PJOK)..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Mapel
                </button>
              </div>

              <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="w-12 px-3 py-2 text-center">No.</th>
                      <th className="px-3 py-2">Mata Pelajaran Praktik</th>
                      <th className="w-32 px-3 py-2 text-right">Urutan &amp; Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-4 text-center text-xs text-slate-500">
                          Belum ada mata pelajaran praktik. Tambahkan minimal 1 mata pelajaran.
                        </td>
                      </tr>
                    ) : (
                      subjects.map((sub, idx) => (
                        <tr key={idx} className="bg-white hover:bg-slate-50/60">
                          <td className="px-3 py-1.5 text-center font-mono-num text-xs font-semibold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-1.5">
                            <input
                              type="text"
                              value={sub}
                              onChange={(e) => handleUpdateSubject(idx, e.target.value)}
                              className="w-full rounded border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveSubject(idx, -1)}
                                disabled={idx === 0}
                                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                                title="Naikkan urutan"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveSubject(idx, 1)}
                                disabled={idx === subjects.length - 1}
                                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                                title="Turunkan urutan"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveSubject(idx)}
                                className="rounded p-1 text-rose-600 hover:bg-rose-50"
                                title="Hapus mapel"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>

        {/* Right column: Live A6 Mockup Preview */}
        <div className="xl:col-span-5">
          <section className="sticky top-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Pratinjau Tata Letak Kartu (Ukuran A6)</h2>
                <p className="text-xs text-slate-500 font-mono-num">
                  105 × 148 mm • 4 kartu per lembar A4 • {filteredStudents.length} peserta siap cetak
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-300 bg-white p-4 shadow-2xs">
              {/* Kop preview */}
              {school.kop_mode === 'utuh' && school.kopUtuhDataUrl ? (
                <div className="flex justify-center border-b border-slate-900 pb-1.5">
                  <img
                    src={school.kopUtuhDataUrl}
                    alt="Kop Sekolah"
                    className="max-h-14 w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-2 border-b-2 border-slate-900 pb-2 text-center">
                  {school.logoDataUrl && (
                    <img src={school.logoDataUrl} alt="Logo" className="h-9 w-9 object-contain" />
                  )}
                  <div className="flex-1">
                    <div className="text-xs font-bold uppercase text-slate-900">{school.nama_sekolah}</div>
                    <div className="text-[10px] text-slate-600">{school.alamat}</div>
                    <div className="text-[10px] text-slate-600">NPSN: {school.npsn}</div>
                  </div>
                </div>
              )}

              {/* Title */}
              <div className="mt-2 text-center text-[11px] font-bold leading-tight text-slate-950">
                <div>KARTU TANDA PESERTA</div>
                <div>UJIAN SEKOLAH PRAKTIK</div>
                <div>TAHUN AJARAN {(tahunAjaran || '2025 - 2026').replace(/\//g, ' - ')}</div>
              </div>

              {/* 4-row Identity Table */}
              <table className="mt-2 w-full border-collapse text-[10px] text-slate-950">
                <tbody>
                  <tr>
                    <td className="w-28 border border-slate-700 px-1.5 py-0.5">NOMOR PESERTA</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-mono-num font-bold">
                      {sampleStudent ? formatPreviewNomor(sampleStudent.nomor_peserta) : '0 2 - 1 3 - 0 2 0 7 - 0 0 1 - 8'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-1.5 py-0.5">NAMA SISWA</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-bold uppercase">
                      {sampleStudent ? sampleStudent.nama : 'ABDULLAH YASSER AL-QAHTANI'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-1.5 py-0.5">KELAS</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-bold">
                      {sampleStudent ? formatPreviewKelas(sampleStudent.kelas) : '9 A'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-1.5 py-0.5">NIS / NISN</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-mono-num font-bold">
                      {sampleStudent ? `${sampleStudent.nipd || '-'} / ${sampleStudent.nisn || '-'}` : '232407137 / 0115429114'}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="mt-2.5 text-[11px] font-bold text-slate-950">JADWAL US PRAKTIK</div>

              <table className="mt-1 w-full border-collapse text-[10px] text-slate-950">
                <thead>
                  <tr className="text-center font-bold">
                    <th className="w-7 border border-slate-700 px-1 py-1">No.</th>
                    <th className="w-24 border border-slate-700 px-1 py-1 leading-tight">
                      Hari / Tanggal
                      <br />
                      Pelaksanaan
                    </th>
                    <th className="border border-slate-700 px-1.5 py-1">Mata Pelajaran</th>
                    <th className="w-20 border border-slate-700 px-1 py-1">Paraf Penguji</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .map((sub, i) => (
                      <tr key={i}>
                        <td className="border border-slate-700 px-1 py-0.5 text-center font-mono-num">{i + 1}</td>
                        <td className="border border-slate-700 px-1 py-0.5">&nbsp;</td>
                        <td className="border border-slate-700 px-1.5 py-0.5">{sub}</td>
                        <td className="border border-slate-700 px-1 py-0.5">&nbsp;</td>
                      </tr>
                    ))}
                </tbody>
              </table>

              {/* Signature block */}
              <div className="mt-3 flex justify-end text-[10px] text-slate-950">
                <div className="w-44 text-left">
                  <div>
                    {[lokasiPengesahan, tanggalPengesahan ? formatTanggalIndoLong(tanggalPengesahan) : '']
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                  <div>Kepala Sekolah,</div>
                  <div className="my-1 flex h-8 items-center">
                    {school.ttdDataUrl && (
                      <img src={school.ttdDataUrl} alt="TTD" className="h-8 w-auto object-contain" />
                    )}
                  </div>
                  <div className="font-bold underline">{school.nama_kepsek}</div>
                  <div>{formatKepsekIdLabel(school.nip_kepsek, school.nuptk_kepsek)}</div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div className="text-sm font-bold text-slate-900">
                Pratinjau Kartu Tanda Peserta Ujian Sekolah Praktik (A6)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePdf('download')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title="Pratinjau PDF Kartu Ujian Praktik"
              className="min-h-0 w-full flex-1 border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
};
