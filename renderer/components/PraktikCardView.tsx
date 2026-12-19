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
  PraktikSubjectItem,
  PraktikSubjectTarget,
} from '../../shared/types';
import {
  compareKelas,
  filterPraktikSubjectsForStudent,
  formatKepsekIdLabel,
  formatTanggalIndoLong,
  normalizePraktikSubjectItems,
} from '../../shared/validation';
import { api, fileToBase64, SchoolSettingWithImages, triggerBrowserDownload } from '../api';

interface PraktikCardViewProps {
  activeEventId: number | null;
  school: SchoolSettingWithImages;
}

interface PreviewStudent {
  nama: string;
  kelas: string;
  nisn: string;
  nipd: string;
  nomor_peserta: string | null;
  isKhusus: boolean;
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

  const [sourceType, setSourceType] = useState<'master' | 'event' | 'imported'>('master');
  const [selectedEventId, setSelectedEventId] = useState<number>(0);
  const [kelasFilter, setKelasFilter] = useState<string>('SEMUA');
  const [previewGroup, setPreviewGroup] = useState<'REGULER' | 'SANTRI'>('REGULER');

  const [tahunAjaran, setTahunAjaran] = useState('2025 - 2026');
  const [lokasiPengesahan, setLokasiPengesahan] = useState('');
  const [tanggalPengesahan, setTanggalPengesahan] = useState('');
  const [subjectItems, setSubjectItems] = useState<PraktikSubjectItem[]>([]);
  const [newSubject, setNewSubject] = useState('');
  const [newSubjectTarget, setNewSubjectTarget] = useState<PraktikSubjectTarget>('SEMUA');

  const [excelPreview, setExcelPreview] = useState<ExcelPreviewResult | null>(null);
  const [replaceImported, setReplaceImported] = useState(true);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  const [eventGrade9Students, setEventGrade9Students] = useState<PreviewStudent[]>([]);
  const [masterGrade9Students, setMasterGrade9Students] = useState<PreviewStudent[]>([]);
  const [knownKhususClasses, setKnownKhususClasses] = useState<Set<string>>(new Set());

  const loadState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.getPraktikState();
      setState(data);
      setTahunAjaran(data.config.tahunAjaran);
      setLokasiPengesahan(data.config.lokasiPengesahan);
      setTanggalPengesahan(data.config.tanggalPengesahan);
      setSubjectItems(
        data.config.subjectItems && data.config.subjectItems.length > 0
          ? data.config.subjectItems
          : normalizePraktikSubjectItems(data.config.subjects)
      );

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
      setErrorMsg(e.message || 'Gagal memuat data Kartu Praktik.');
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    if (sourceType !== 'master' && sourceType !== 'imported') {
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
        const khususSet = new Set(
          allMaster.filter((m) => m.is_khusus === 1).map((m) => m.kelas.trim().toUpperCase())
        );
        setKnownKhususClasses(khususSet);

        if (sourceType === 'master') {
          const asajNpByNisn = new Map<string, string>();
          for (const s of asajList) {
            const key = s.nisn.trim();
            if (key && s.nomor_peserta) asajNpByNisn.set(key, s.nomor_peserta);
          }
          const g9: PreviewStudent[] = allMaster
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
              isKhusus: s.is_khusus === 1,
            }));
          setMasterGrade9Students(g9);
        }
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
    Promise.all([api.listStudents(selectedEventId), api.listClasses(selectedEventId)])
      .then(([all, classes]) => {
        if (cancelled) return;
        const specialSet = new Set(
          classes.filter((c) => c.isKhusus).map((c) => c.kelas.trim().toUpperCase())
        );
        const g9: PreviewStudent[] = all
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
            nomor_peserta: s.nomor_peserta,
            isKhusus: specialSet.has(s.kelas.trim().toUpperCase()),
          }));
        setEventGrade9Students(g9);
      })
      .catch(() => {
        if (!cancelled) setEventGrade9Students([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceType, selectedEventId]);

  const activeStudents = useMemo<PreviewStudent[]>(() => {
    if (sourceType === 'master') return masterGrade9Students;
    if (sourceType === 'imported') {
      return (state?.importedStudents ?? []).map((s) => ({
        nama: s.nama,
        kelas: s.kelas,
        nisn: s.nisn,
        nipd: s.nipd,
        nomor_peserta: s.nomor_peserta,
        isKhusus: knownKhususClasses.has(s.kelas.trim().toUpperCase()),
      }));
    }
    return eventGrade9Students;
  }, [sourceType, masterGrade9Students, state?.importedStudents, eventGrade9Students, knownKhususClasses]);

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

  const sampleStudent = useMemo(() => {
    const wantKhusus = previewGroup === 'SANTRI';
    return (
      filteredStudents.find((s) => s.isKhusus === wantKhusus) ??
      filteredStudents[0] ??
      activeStudents[0] ??
      null
    );
  }, [filteredStudents, activeStudents, previewGroup]);

  const previewSubjects = useMemo(
    () => filterPraktikSubjectsForStudent(subjectItems, previewGroup === 'SANTRI'),
    [subjectItems, previewGroup]
  );

  const savedNormalizedItems = useMemo(() => {
    if (!state) return [];
    return state.config.subjectItems && state.config.subjectItems.length > 0
      ? state.config.subjectItems
      : normalizePraktikSubjectItems(state.config.subjects);
  }, [state]);

  const isDirty = useMemo(() => {
    if (!state) return false;
    return (
      tahunAjaran !== state.config.tahunAjaran ||
      lokasiPengesahan !== state.config.lokasiPengesahan ||
      tanggalPengesahan !== state.config.tanggalPengesahan ||
      JSON.stringify(subjectItems) !== JSON.stringify(savedNormalizedItems)
    );
  }, [state, tahunAjaran, lokasiPengesahan, tanggalPengesahan, subjectItems, savedNormalizedItems]);

  const handleSaveConfig = async (overrideItems?: PraktikSubjectItem[]) => {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const cleanItems = (overrideItems ?? subjectItems)
        .map((i) => ({ nama: i.nama.trim(), target: i.target }))
        .filter((i) => Boolean(i.nama));
      if (cleanItems.length === 0) {
        throw new Error('Minimal 1 mata pelajaran praktik.');
      }
      const saved = await api.savePraktikConfig({
        tahunAjaran: tahunAjaran.trim() || '2025 - 2026',
        lokasiPengesahan: lokasiPengesahan.trim(),
        tanggalPengesahan: tanggalPengesahan.trim(),
        subjects: cleanItems.map((i) => i.nama),
        subjectItems: cleanItems,
      });
      setState((prev) => (prev ? { ...prev, config: saved } : prev));
      setSubjectItems(
        saved.subjectItems && saved.subjectItems.length > 0
          ? saved.subjectItems
          : normalizePraktikSubjectItems(saved.subjects)
      );
      setSuccessMsg('Pengaturan disimpan.');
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
    setSubjectItems((prev) => [...prev, { nama: val, target: newSubjectTarget }]);
    setNewSubject('');
  };

  const handleUpdateSubjectName = (index: number, val: string) => {
    setSubjectItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, nama: val } : item))
    );
  };

  const handleToggleTargetCheckbox = (
    index: number,
    clicked: PraktikSubjectTarget,
    checked: boolean
  ) => {
    setSubjectItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (clicked === 'SEMUA') {
          return { ...item, target: checked ? 'SEMUA' : 'REGULER' };
        }
        const hasReguler = item.target === 'SEMUA' || item.target === 'REGULER';
        const hasSantri = item.target === 'SEMUA' || item.target === 'SANTRI';
        const nextReguler = clicked === 'REGULER' ? checked : hasReguler;
        const nextSantri = clicked === 'SANTRI' ? checked : hasSantri;
        if (nextReguler && nextSantri) return { ...item, target: 'SEMUA' };
        if (nextReguler) return { ...item, target: 'REGULER' };
        if (nextSantri) return { ...item, target: 'SANTRI' };
        // Fallback when last box is unchecked
        return { ...item, target: 'SEMUA' };
      })
    );
  };

  const handleMoveSubject = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= subjectItems.length) return;
    setSubjectItems((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handleRemoveSubject = (index: number) => {
    setSubjectItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleResetDefaultSubjects = () => {
    if (!state) return;
    setSubjectItems(state.defaultSubjects.map((nama) => ({ nama, target: 'SEMUA' })));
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
      setErrorMsg('Tidak ada data Kelas 9 yang valid.');
      return;
    }
    setImporting(true);
    setErrorMsg(null);
    try {
      const res = await api.commitPraktikExcel(validRows, replaceImported);
      setExcelPreview(null);
      setSourceType('imported');
      setSuccessMsg(`${res.importedCount} siswa Kelas 9 diimpor.`);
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
    setSuccessMsg('Data import dihapus.');
    await loadState();
  };

  const handleGenerateNumbers = async () => {
    setBusyNum(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.generatePraktikNumbers();
      setSuccessMsg(`Nomor di-generate untuk ${res.count} siswa.`);
      await loadState();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal generate nomor.');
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
        triggerBrowserDownload(blob, `Kartu_Praktik_A6_${suffix}.pdf`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membuat PDF Kartu Praktik.');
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
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-10 dark:border-slate-800 dark:bg-slate-900">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
        <span className="ml-2 text-xs text-slate-600 dark:text-slate-400">Memuat...</span>
      </div>
    );
  }

  const missingNomorCount =
    sourceType === 'imported'
      ? state.importedStudents.filter((s) => !s.nomor_peserta).length
      : activeStudents.filter((s) => !s.nomor_peserta).length;

  const canExport =
    busyPdf === null &&
    filteredStudents.length > 0 &&
    subjectItems.some((s) => s.nama.trim().length > 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Kartu Ujian Praktik (A6)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Khusus Kelas 9 · 4 kartu per lembar A4 · Centang berlaku mapel untuk Semua, Reguler, atau Santri.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handlePdf('preview')}
            disabled={!canExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            {busyPdf === 'preview' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
            Pratinjau
          </button>
          <button
            type="button"
            onClick={() => handlePdf('download')}
            disabled={!canExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
          >
            {busyPdf === 'download' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Unduh PDF
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left column */}
        <div className="space-y-5 xl:col-span-7">
          {/* 1. Sumber Data */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              1. Sumber Data Kelas 9
            </h2>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                {
                  id: 'master' as const,
                  title: 'Master Siswa',
                  meta: state.masterGrade9Count > 0 ? `${state.masterGrade9Count} siswa` : 'Kosong',
                  icon: Database,
                },
                {
                  id: 'event' as const,
                  title: 'Event DB',
                  meta: state.eventSources.length > 0 ? `${state.eventSources.length} event` : 'Kosong',
                  icon: Database,
                },
                {
                  id: 'imported' as const,
                  title: 'Import Excel',
                  meta: state.importedStudents.length > 0 ? `${state.importedStudents.length} siswa` : 'Unggah file',
                  icon: FileSpreadsheet,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = sourceType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSourceType(opt.id)}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-indigo-600 bg-indigo-50 text-slate-900 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{opt.title}</div>
                      <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.meta}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {sourceType === 'master' && (
              <div className="mt-3">
                {state.masterGrade9Count === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada siswa Kelas 9 di Master Siswa.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono-num text-xs text-slate-600 dark:text-slate-400">
                      {state.masterGrade9Count} siswa · {state.masterGrade9Classes.join(', ')}
                    </span>
                    <select
                      aria-label="Filter kelas"
                      value={kelasFilter}
                      onChange={(e) => setKelasFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="SEMUA">Semua Kelas 9 ({activeStudents.length})</option>
                      {availableClasses.map((k) => (
                        <option key={k} value={k}>
                          Kelas {k} ({activeStudents.filter((s) => s.kelas === k).length})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {sourceType === 'event' && (
              <div className="mt-3">
                {state.eventSources.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada event dengan siswa Kelas 9.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      aria-label="Pilih event"
                      value={selectedEventId}
                      onChange={(e) => setSelectedEventId(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {state.eventSources.map((src) => (
                        <option key={src.eventId} value={src.eventId}>
                          {src.nama} ({src.jenis}) — {src.grade9Count}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter kelas"
                      value={kelasFilter}
                      onChange={(e) => setKelasFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="SEMUA">Semua Kelas 9 ({activeStudents.length})</option>
                      {availableClasses.map((k) => (
                        <option key={k} value={k}>
                          Kelas {k} ({activeStudents.filter((s) => s.kelas === k).length})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {sourceType === 'imported' && (
              <div className="mt-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => api.downloadPraktikTemplate()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Template Excel
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                    <Upload className="h-3.5 w-3.5" />
                    Unggah Excel
                    <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleExcelFile} />
                  </label>
                  {state.importedStudents.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={handleGenerateNumbers}
                        disabled={busyNum}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {busyNum ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Hash className="h-3.5 w-3.5" />}
                        Generate Nomor
                      </button>
                      <button
                        type="button"
                        onClick={handleClearImported}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={replaceImported}
                    onChange={(e) => setReplaceImported(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  Ganti data import lama
                </label>

                {excelPreview && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                    <span className="font-mono-num text-xs text-slate-700 dark:text-slate-300">
                      {excelPreview.validCount} valid · {excelPreview.errorCount} error
                    </span>
                    <button
                      type="button"
                      onClick={handleCommitExcel}
                      disabled={importing || excelPreview.validCount === 0}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {importing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                      Simpan
                    </button>
                  </div>
                )}

                {state.importedStudents.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                      {state.importedStudents.length} siswa ·{' '}
                      {missingNomorCount > 0 ? `${missingNomorCount} belum bernomor` : 'Semua bernomor'}
                    </span>
                    <select
                      aria-label="Filter kelas"
                      value={kelasFilter}
                      onChange={(e) => setKelasFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="SEMUA">Semua Kelas 9 ({activeStudents.length})</option>
                      {availableClasses.map((k) => (
                        <option key={k} value={k}>
                          Kelas {k} ({activeStudents.filter((s) => s.kelas === k).length})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 2. Mata Pelajaran & Pengesahan */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                2. Mapel Praktik &amp; Pengesahan
              </h2>
              <button
                type="button"
                onClick={() => handleSaveConfig()}
                disabled={saving}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                  isDirty ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {isDirty ? 'Simpan' : 'Tersimpan'}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Tahun Ajaran
                </label>
                <input
                  type="text"
                  value={tahunAjaran}
                  onChange={(e) => setTahunAjaran(e.target.value)}
                  placeholder="2025 - 2026"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Kota
                </label>
                <input
                  type="text"
                  value={lokasiPengesahan}
                  onChange={(e) => setLokasiPengesahan(e.target.value)}
                  placeholder="Bogor"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Tanggal Pengesahan
                </label>
                <input
                  type="date"
                  value={tanggalPengesahan}
                  onChange={(e) => setTanggalPengesahan(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Subject editor */}
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Daftar Mapel ({subjectItems.length})
                </span>
                <button
                  type="button"
                  onClick={handleResetDefaultSubjects}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <RotateCcw className="h-3 w-3" />
                  Default
                </button>
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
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
                  placeholder="Tambah mata pelajaran praktik..."
                  className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <select
                  aria-label="Berlaku untuk kelompok"
                  value={newSubjectTarget}
                  onChange={(e) => setNewSubjectTarget(e.target.value as PraktikSubjectTarget)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="SEMUA">Semua</option>
                  <option value="REGULER">Reguler</option>
                  <option value="SANTRI">Santri</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>

              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="w-9 px-2 py-2 text-center">#</th>
                      <th className="px-2 py-2">Mata Pelajaran</th>
                      <th className="w-16 px-2 py-2 text-center">Semua</th>
                      <th className="w-16 px-2 py-2 text-center">Reguler</th>
                      <th className="w-16 px-2 py-2 text-center">Santri</th>
                      <th className="w-24 px-2 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subjectItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          Belum ada mata pelajaran.
                        </td>
                      </tr>
                    ) : (
                      subjectItems.map((item, idx) => {
                        const isAll = item.target === 'SEMUA';
                        const isReg = item.target === 'SEMUA' || item.target === 'REGULER';
                        const isSan = item.target === 'SEMUA' || item.target === 'SANTRI';
                        return (
                          <tr
                            key={idx}
                            className="bg-white hover:bg-slate-50/70 dark:bg-slate-900 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-2 py-1.5 text-center font-mono-num text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={item.nama}
                                onChange={(e) => handleUpdateSubjectName(idx, e.target.value)}
                                className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-medium text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none dark:text-slate-100 dark:focus:bg-slate-800"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${item.nama} untuk Semua`}
                                checked={isAll}
                                onChange={(e) =>
                                  handleToggleTargetCheckbox(idx, 'SEMUA', e.target.checked)
                                }
                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${item.nama} untuk Reguler`}
                                checked={isReg}
                                onChange={(e) =>
                                  handleToggleTargetCheckbox(idx, 'REGULER', e.target.checked)
                                }
                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <input
                                type="checkbox"
                                aria-label={`${item.nama} untuk Santri`}
                                checked={isSan}
                                onChange={(e) =>
                                  handleToggleTargetCheckbox(idx, 'SANTRI', e.target.checked)
                                }
                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleMoveSubject(idx, -1)}
                                  disabled={idx === 0}
                                  className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700"
                                  title="Naik"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveSubject(idx, 1)}
                                  disabled={idx === subjectItems.length - 1}
                                  className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700"
                                  title="Turun"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSubject(idx)}
                                  className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>

        {/* Right column: Live A6 Mockup Preview */}
        <div className="xl:col-span-5">
          <section className="sticky top-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pratinjau A6</h2>
                <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  {filteredStudents.length} peserta · {previewSubjects.length} mapel
                </div>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewGroup('REGULER')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    previewGroup === 'REGULER'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Reguler
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewGroup('SANTRI')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    previewGroup === 'SANTRI'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Santri
                </button>
              </div>
            </div>

            <div className="paper-preview rounded-lg border border-slate-300 bg-white p-4 text-slate-950">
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
                    <div className="text-xs font-bold uppercase text-slate-900">
                      {school.nama_sekolah}
                    </div>
                    <div className="text-[10px] text-slate-600">{school.alamat}</div>
                    <div className="text-[10px] text-slate-600">NPSN: {school.npsn}</div>
                  </div>
                </div>
              )}

              <div className="mt-2 text-center text-[11px] font-bold leading-tight text-slate-950">
                <div>KARTU TANDA PESERTA</div>
                <div>UJIAN SEKOLAH PRAKTIK</div>
                <div>TAHUN AJARAN {(tahunAjaran || '2025 - 2026').replace(/\//g, ' - ')}</div>
              </div>

              <table className="mt-2 w-full border-collapse text-[10px] text-slate-950">
                <tbody>
                  <tr>
                    <td className="w-28 border border-slate-700 px-1.5 py-0.5">NOMOR PESERTA</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-mono-num font-bold">
                      {sampleStudent ? formatPreviewNomor(sampleStudent.nomor_peserta) : '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-1.5 py-0.5">NAMA SISWA</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-bold uppercase">
                      {sampleStudent ? sampleStudent.nama : 'NAMA PESERTA'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-1.5 py-0.5">KELAS</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-bold">
                      {sampleStudent ? formatPreviewKelas(sampleStudent.kelas) : '9 -'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-1.5 py-0.5">NIS / NISN</td>
                    <td className="border border-slate-700 px-1.5 py-0.5 font-mono-num font-bold">
                      {sampleStudent ? `${sampleStudent.nipd || '-'} / ${sampleStudent.nisn || '-'}` : '- / -'}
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
                  {previewSubjects.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="border border-slate-700 px-2 py-2 text-center text-slate-500">
                        Tidak ada mapel untuk kelompok {previewGroup === 'SANTRI' ? 'Santri' : 'Reguler'}.
                      </td>
                    </tr>
                  ) : (
                    previewSubjects.map((sub, i) => (
                      <tr key={i}>
                        <td className="border border-slate-700 px-1 py-0.5 text-center font-mono-num">
                          {i + 1}
                        </td>
                        <td className="border border-slate-700 px-1 py-0.5">&nbsp;</td>
                        <td className="border border-slate-700 px-1.5 py-0.5">{sub}</td>
                        <td className="border border-slate-700 px-1 py-0.5">&nbsp;</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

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
          <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pratinjau Kartu Praktik (A6)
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
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewUrl}
              title="Pratinjau PDF Kartu Ujian Praktik"
              className="min-h-0 w-full flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
