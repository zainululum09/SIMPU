import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  FileArchive,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ExamEvent,
  ExcelPreviewResult,
  MasterClassStats,
  MasterStudent,
  StudentPhotoZipResult,
} from '../../shared/types';
import { formatTempatTanggalLahir } from '../../shared/validation';
import { api, fileToBase64 } from '../api';
import { ConfirmDialog } from './ConfirmDialog';
import { matchesStudentQuery, QuickStudentSearchBar } from './QuickStudentSearchBar';

interface MasterStudentsViewProps {
  events: ExamEvent[];
  onRefreshApp: () => Promise<void>;
}

async function normalizeImageFileToBase64(
  file: File
): Promise<{ filename: string; base64Data: string }> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png')) {
    const base64Data = await fileToBase64(file);
    return { filename: file.name, base64Data };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Format gambar tidak dapat dibaca browser.'));
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width || 300;
    canvas.height = img.naturalHeight || img.height || 400;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Gagal mengonversi format gambar.');
    ctx.drawImage(img, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    const idx = dataUrl.indexOf(',');
    return {
      filename: `${file.name.replace(/\.[^.]+$/, '')}.png`,
      base64Data: idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const MasterStudentsView: React.FC<MasterStudentsViewProps> = ({
  events,
  onRefreshApp,
}) => {
  const [students, setStudents] = useState<MasterStudent[]>([]);
  const [classes, setClasses] = useState<MasterClassStats[]>([]);
  const [photoMap, setPhotoMap] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Excel import
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [preview, setPreview] = useState<ExcelPreviewResult | null>(null);
  const [selectedFilename, setSelectedFilename] = useState('');
  const [confirmCommitOpen, setConfirmCommitOpen] = useState(false);

  // Pull from Event
  const [pullEventId, setPullEventId] = useState<number>(events[0]?.id ?? 0);
  const [confirmPullOpen, setConfirmPullOpen] = useState(false);

  // Filters & Selection
  const [searchTerm, setSearchTerm] = useState('');
  const [tingkatFilter, setTingkatFilter] = useState<'ALL' | '7' | '8' | '9'>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Delete dialogs
  const [singleDeleteTarget, setSingleDeleteTarget] = useState<MasterStudent | null>(null);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Add / Edit modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<MasterStudent | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formKelas, setFormKelas] = useState('');
  const [formJk, setFormJk] = useState<'L' | 'P'>('L');
  const [formNisn, setFormNisn] = useState('');
  const [formNipd, setFormNipd] = useState('');
  const [formTempatLahir, setFormTempatLahir] = useState('');
  const [formTanggalLahir, setFormTanggalLahir] = useState('');
  const [formIsKhusus, setFormIsKhusus] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Photos
  const [photoBusyId, setPhotoBusyId] = useState<number | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipResult, setZipResult] = useState<StudentPhotoZipResult | null>(null);
  const [togglingClass, setTogglingClass] = useState<string | null>(null);

  const loadMasterData = useCallback(async () => {
    try {
      const [stuList, clsList, photos] = await Promise.all([
        api.listMasterStudents(),
        api.listMasterClasses(),
        api.getMasterStudentPhotos(),
      ]);
      setStudents(stuList);
      setClasses(clsList);
      setPhotoMap(photos || {});
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memuat Master Siswa.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    if (!pullEventId && events.length > 0) {
      const nonAsaj = events.find((e) => e.jenis !== 'ASAJ') ?? events[0];
      setPullEventId(nonAsaj.id);
    }
  }, [events, pullEventId]);

  useEffect(() => {
    const valid = new Set(students.map((s) => s.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [students]);

  const counts = useMemo(() => {
    let g7 = 0;
    let g8 = 0;
    let g9 = 0;
    let photos = 0;
    for (const s of students) {
      if (s.tingkat === 7) g7++;
      else if (s.tingkat === 8) g8++;
      else if (s.tingkat === 9) g9++;
      if (photoMap[s.id] || s.foto_path) photos++;
    }
    return { total: students.length, g7, g8, g9, photos };
  }, [students, photoMap]);

  const uniqueClasses = useMemo(
    () =>
      Array.from(new Set(students.map((s) => s.kelas))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students]
  );

  const hasActiveFilter =
    searchTerm.trim().length > 0 ||
    tingkatFilter !== 'ALL' ||
    classFilter !== 'ALL' ||
    genderFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setTingkatFilter('ALL');
    setClassFilter('ALL');
    setGenderFilter('ALL');
  };

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (tingkatFilter !== 'ALL' && String(s.tingkat) !== tingkatFilter) return false;
      if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
      if (genderFilter !== 'ALL' && s.jk !== genderFilter) return false;
      return matchesStudentQuery(
        {
          nama: s.nama,
          kelas: s.kelas,
          nisn: s.nisn,
          nipd: s.nipd,
          nomor_peserta: null,
        },
        searchTerm
      );
    });
  }, [students, searchTerm, tingkatFilter, classFilter, genderFilter]);

  const visibleStudents = useMemo(() => filteredStudents.slice(0, 250), [filteredStudents]);
  const allVisibleSelected =
    visibleStudents.length > 0 && visibleStudents.every((s) => selectedIds.has(s.id));

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const s of visibleStudents) next.delete(s.id);
      } else {
        for (const s of visibleStudents) next.add(s.id);
      }
      return next;
    });
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleClassKhusus = async (cls: MasterClassStats) => {
    setTogglingClass(cls.kelas);
    setErrorMsg(null);
    try {
      await api.toggleMasterClassKhusus(cls.kelas, !cls.isKhusus);
      await loadMasterData();
      setSuccessMsg(
        `Status default kelas ${cls.kelas} diubah menjadi ${!cls.isKhusus ? 'Santri' : 'Reguler'}.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengubah status kelas.');
    } finally {
      setTogglingClass(null);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyLabel(`Membaca ${file.name}...`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const base64 = await fileToBase64(file);
      const res = await api.previewMasterExcel(base64, replaceExisting);
      setPreview(res);
      setSelectedFilename(file.name);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membaca file Excel Master.');
    } finally {
      setBusyLabel(null);
    }
  };

  const executeCommitImport = async () => {
    if (!preview) return;
    setConfirmCommitOpen(false);
    setBusyLabel(`Menyimpan ${preview.validCount} siswa ke Master Tahunan...`);
    setErrorMsg(null);
    try {
      const validRows = preview.rows.filter((r) => r.isValid);
      const res = await api.commitMasterExcel(validRows, replaceExisting);
      setPreview(null);
      setSelectedFilename('');
      setZipResult(null);
      setSuccessMsg(
        `Berhasil menyimpan ${res.importedCount} siswa ke Master Siswa Tahunan. Kini event ujian apa pun dapat langsung menyinkronkan data ini.`
      );
      await loadMasterData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan data Master Siswa.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleCommitClick = () => {
    if (!preview || preview.validCount === 0) return;
    if (replaceExisting && students.length > 0) {
      setConfirmCommitOpen(true);
    } else {
      executeCommitImport();
    }
  };

  const handlePullFromEvent = async () => {
    setConfirmPullOpen(false);
    if (!pullEventId) return;
    setBusyLabel('Menyalin data siswa dari event terpilih ke Master...');
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.pullMasterFromEvent(pullEventId, true);
      setSuccessMsg(`Berhasil menyalin ${res.importedCount} siswa ke Master Siswa Tahunan.`);
      await loadMasterData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyalin siswa dari event.');
    } finally {
      setBusyLabel(null);
    }
  };

  const openAddModal = () => {
    setEditingStudent(null);
    setFormNama('');
    setFormKelas('');
    setFormJk('L');
    setFormNisn('');
    setFormNipd('');
    setFormTempatLahir('');
    setFormTanggalLahir('');
    setFormIsKhusus(false);
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (s: MasterStudent) => {
    setEditingStudent(s);
    setFormNama(s.nama);
    setFormKelas(s.kelas);
    setFormJk(s.jk);
    setFormNisn(s.nisn || '');
    setFormNipd(s.nipd || '');
    setFormTempatLahir(s.tempat_lahir || '');
    setFormTanggalLahir(s.tanggal_lahir || '');
    setFormIsKhusus(s.is_khusus === 1);
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleSaveStudentForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSaving(true);
    setFormError(null);
    try {
      if (editingStudent) {
        await api.updateMasterStudent(editingStudent.id, {
          nama: formNama,
          kelas: formKelas,
          jk: formJk,
          nisn: formNisn,
          nipd: formNipd,
          tempat_lahir: formTempatLahir,
          tanggal_lahir: formTanggalLahir,
        });
        setSuccessMsg(`Data Master "${formNama.trim()}" berhasil diperbarui.`);
      } else {
        await api.createMasterStudent({
          nama: formNama,
          kelas: formKelas,
          jk: formJk,
          nisn: formNisn,
          nipd: formNipd,
          tempat_lahir: formTempatLahir,
          tanggal_lahir: formTanggalLahir,
          is_khusus: formIsKhusus,
        });
        setSuccessMsg(`Siswa mutasi masuk "${formNama.trim()}" ditambahkan ke Master Siswa.`);
      }
      setFormModalOpen(false);
      await loadMasterData();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan data siswa Master.');
    } finally {
      setFormSaving(false);
    }
  };

  const handleConfirmSingleDelete = async () => {
    if (!singleDeleteTarget) return;
    const target = singleDeleteTarget;
    setSingleDeleteTarget(null);
    setBusyLabel(`Menghapus ${target.nama} dari Master...`);
    setErrorMsg(null);
    try {
      await api.deleteMasterStudents([target.id]);
      setSuccessMsg(`"${target.nama}" dihapus dari Master Siswa (mutasi keluar).`);
      await loadMasterData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus siswa.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleConfirmBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    setConfirmBulkDeleteOpen(false);
    if (ids.length === 0) return;
    setBusyLabel(`Menghapus ${ids.length} siswa terpilih dari Master...`);
    setErrorMsg(null);
    try {
      const res = await api.deleteMasterStudents(ids);
      setSelectedIds(new Set());
      setSuccessMsg(`${res.deletedCount} siswa dihapus dari Master Siswa.`);
      await loadMasterData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus siswa terpilih.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleClearAll = async () => {
    setConfirmClearOpen(false);
    setBusyLabel('Mengosongkan Master Siswa...');
    setErrorMsg(null);
    try {
      await api.clearMasterStudents();
      setSelectedIds(new Set());
      setZipResult(null);
      setSuccessMsg('Seluruh data Master Siswa telah dikosongkan.');
      await loadMasterData();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengosongkan Master Siswa.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleUploadSinglePhoto = async (
    student: MasterStudent,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusyId(student.id);
    setErrorMsg(null);
    try {
      const { filename, base64Data } = await normalizeImageFileToBase64(file);
      await api.uploadMasterStudentPhoto(student.id, filename, base64Data);
      await loadMasterData();
      await onRefreshApp();
      setSuccessMsg(`Pas foto Master untuk ${student.nama} berhasil diunggah.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengunggah pas foto.');
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleDeleteSinglePhoto = async (student: MasterStudent) => {
    setPhotoBusyId(student.id);
    setErrorMsg(null);
    try {
      await api.deleteMasterStudentPhoto(student.id);
      await loadMasterData();
      setSuccessMsg(`Pas foto ${student.nama} dihapus.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus pas foto.');
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleUploadZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setZipBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setZipResult(null);
    try {
      const zipBase64 = await fileToBase64(file);
      const res = await api.uploadMasterStudentPhotosZip(zipBase64);
      setZipResult(res);
      await loadMasterData();
      if (res.uploadedCount > 0) {
        setSuccessMsg(
          `Berhasil mencocokkan dan mengunggah ${res.uploadedCount} pas foto siswa ke Master Siswa.`
        );
      } else {
        setErrorMsg(
          'Tidak ada foto yang cocok dari arsip ZIP. Pastikan format nama file adalah nisn.jpg.'
        );
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses file ZIP pas foto.');
    } finally {
      setZipBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-12 dark:border-slate-700 dark:bg-slate-900">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span className="ml-2.5 text-sm font-medium text-slate-600 dark:text-slate-400">Memuat Master Siswa Tahunan...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Master Siswa Tahunan (Kelas 7, 8 &amp; 9)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Impor data siswa cukup <span className="font-semibold text-slate-800 dark:text-slate-200">1× per tahun ajaran</span>. Kelola mutasi masuk/keluar, status Santri per kelas, dan pas foto di sini—event ujian cukup menyinkronkan data dari Master.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            Tambah Mutasi Masuk
          </button>
          <button
            type="button"
            onClick={() => api.downloadExcelTemplate('ASAS')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            Download Template Excel
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Master Siswa</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">{counts.total}</div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {classes.length} rombel · {counts.photos} pas foto
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tingkat 7</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">{counts.g7}</div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">ASTS / ASAS / ASAT</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tingkat 8</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">{counts.g8}</div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">ASTS / ASAS / ASAT</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tingkat 9</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-indigo-700">{counts.g9}</div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">ASTS / ASAS / ASAJ &amp; Praktik</div>
        </div>
      </div>

      {busyLabel && (
        <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-900">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>{busyLabel}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Import Excel & Salin dari Event */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-8 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Impor Excel Master Siswa</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Mendukung unggah awal tahun (centang ganti semua) atau impor susulan siswa mutasi masuk (hilangkan centang).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-indigo-600 dark:border-slate-700"
                />
                Ganti seluruh Master lama
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap">
                <Upload className="h-4 w-4" />
                Pilih File Excel (.xlsx/.xls)
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleFilePick}
                  className="hidden"
                  disabled={Boolean(busyLabel)}
                />
              </label>
            </div>
          </div>

          {preview && (
            <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pratinjau: {selectedFilename}</h3>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span className="font-semibold text-emerald-700 font-mono-num">
                      Valid: {preview.validCount}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className={`font-semibold font-mono-num ${preview.errorCount > 0 ? 'text-red-600' : 'text-slate-600'}`}>
                      Bermasalah: {preview.errorCount}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null);
                      setSelectedFilename('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Batalkan
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitClick}
                    disabled={preview.validCount === 0 || Boolean(busyLabel)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Simpan ke Master ({preview.validCount})
                  </button>
                </div>
              </div>

              {preview.errorCount > 0 && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertCircle className="h-4 w-4" />
                    Baris bermasalah dilewati saat penyimpanan:
                  </div>
                  <ul className="mt-1.5 max-h-32 space-y-1 overflow-y-auto">
                    {preview.rows
                      .filter((r) => !r.isValid)
                      .slice(0, 30)
                      .map((r, i) => (
                        <li key={i}>
                          <span className="font-mono-num font-bold">Baris {r.rowNumber}:</span> {r.nama || '(Tanpa Nama)'} — {r.errors.join(' ')}
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="mt-3 max-h-60 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2">Baris</th>
                      <th className="px-3 py-2">NISN</th>
                      <th className="px-3 py-2">NIPD</th>
                      <th className="px-3 py-2">Nama</th>
                      <th className="px-3 py-2">JK</th>
                      <th className="px-3 py-2">Kelas</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.rows.slice(0, 150).map((row, idx) => (
                      <tr key={idx} className={row.isValid ? 'bg-white' : 'bg-red-50/70'}>
                        <td className="px-3 py-1.5 font-mono-num">{row.rowNumber}</td>
                        <td className="px-3 py-1.5 font-mono-num">{row.nisn || '-'}</td>
                        <td className="px-3 py-1.5 font-mono-num">{row.nipd || '-'}</td>
                        <td className="px-3 py-1.5 font-medium text-slate-900 dark:text-slate-100">{row.nama || '-'}</td>
                        <td className="px-3 py-1.5">{row.jk ?? '-'}</td>
                        <td className="px-3 py-1.5 font-mono-num">{row.kelas || '-'}</td>
                        <td className="px-3 py-1.5">
                          {row.isValid ? (
                            <span className="font-semibold text-emerald-700">Valid</span>
                          ) : (
                            <span className="text-red-700">{row.errors.join('; ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Pull from existing Event */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4 dark:border-slate-700 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Salin dari Event DB</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Jika data peserta sudah diimpor di salah satu event, salin langsung ke Master Siswa beserta status Santri dan fotonya.
            </p>
          </div>

          <div className="mt-4 space-y-2.5">
            <select
              value={pullEventId}
              onChange={(e) => setPullEventId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {events.length === 0 && <option value={0}>Belum ada event</option>}
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.nama} ({ev.jenis})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!pullEventId || Boolean(busyLabel)}
              onClick={() => setConfirmPullOpen(true)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50 dark:border-slate-700"
            >
              <Database className="h-3.5 w-3.5" />
              Salin Event ke Master Siswa
            </button>
          </div>
        </section>
      </div>

      {/* Default Class Status: Reguler / Santri */}
      {classes.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Pengaturan Bawaan Kelas Reguler / Santri</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Klik kelas untuk menandai sebagai kelas <span className="font-semibold text-slate-700 dark:text-slate-300">Santri</span> atau <span className="font-semibold text-slate-700 dark:text-slate-300">Reguler</span>. Pengaturan ini otomatis terbawa saat menyinkronkan ke event baru.
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {classes.map((cls) => (
              <button
                key={cls.kelas}
                type="button"
                disabled={togglingClass === cls.kelas}
                onClick={() => handleToggleClassKhusus(cls)}
                className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                  cls.isKhusus
                    ? 'border-violet-300 bg-violet-50 text-violet-950 hover:bg-violet-100'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="font-mono-num text-sm font-bold">{cls.kelas}</span>
                  <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">{cls.total}</span>
                </div>
                <span
                  className={`mt-1 text-[11px] font-semibold ${
                    cls.isKhusus ? 'text-violet-700' : 'text-slate-500'
                  }`}
                >
                  {togglingClass === cls.kelas ? 'Menyimpan...' : cls.isKhusus ? 'Santri' : 'Reguler'}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Bulk Upload Pas Foto Master */}
      {students.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-indigo-600 dark:border-slate-700 dark:bg-slate-800/70">
                <Camera className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Arsip Pas Foto Master ({' '}
                  <span className="font-mono-num text-indigo-700">
                    {counts.photos}/{counts.total}
                  </span>{' '}
                  terunggah)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Foto di Master Siswa otomatis terbawa ke Event ASAJ saat sinkronisasi. Unggah massal{' '}
                  <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono-num font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">.zip</code>{' '}
                  dengan nama file <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono-num font-semibold text-indigo-700 dark:border-slate-700 dark:bg-slate-800/70">nisn.jpg</code>.
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap shrink-0">
              {zipBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileArchive className="h-4 w-4" />
              )}
              {zipBusy ? 'Memproses ZIP...' : 'Upload Massal Foto (.zip)'}
              <input
                type="file"
                accept=".zip,application/zip"
                onChange={handleUploadZip}
                className="hidden"
                disabled={zipBusy}
              />
            </label>
          </div>

          {zipResult && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
              <div className="flex items-center gap-3 font-semibold">
                <span className="text-emerald-700 font-mono-num">Cocok: {zipResult.uploadedCount} foto</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={zipResult.unmatchedFiles.length > 0 ? 'text-amber-700 font-mono-num' : 'text-slate-600 font-mono-num'}>
                  Dilewati: {zipResult.unmatchedFiles.length} file
                </span>
              </div>
              {zipResult.unmatchedFiles.length > 0 && (
                <ul className="mt-2 max-h-24 space-y-1 overflow-y-auto border-t border-slate-200 pt-2 text-slate-600 dark:border-slate-700 dark:text-slate-400">
                  {zipResult.unmatchedFiles.slice(0, 20).map((f, i) => (
                    <li key={i} className="font-mono-num">
                      {f.filename} — <span className="font-sans text-amber-700">{f.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {/* Search & Filters */}
      {students.length > 0 && (
        <QuickStudentSearchBar
          query={searchTerm}
          onQueryChange={setSearchTerm}
          matchCount={filteredStudents.length}
          totalCount={students.length}
          hasActiveFilter={hasActiveFilter}
          onResetFilters={resetFilters}
          ariaLabel="Pencarian cepat Master Siswa"
        >
          <select
            value={tingkatFilter}
            onChange={(e) => setTingkatFilter(e.target.value as 'ALL' | '7' | '8' | '9')}
            aria-label="Filter tingkat"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <option value="ALL">Semua Tingkat</option>
            <option value="7">Kelas 7 ({counts.g7})</option>
            <option value="8">Kelas 8 ({counts.g8})</option>
            <option value="9">Kelas 9 ({counts.g9})</option>
          </select>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter kelas"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <option value="ALL">Semua Kelas ({uniqueClasses.length})</option>
            {uniqueClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'ALL' | 'L' | 'P')}
            aria-label="Filter jenis kelamin"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <option value="ALL">Semua JK</option>
            <option value="L">Laki-laki (L)</option>
            <option value="P">Perempuan (P)</option>
          </select>
        </QuickStudentSearchBar>
      )}

      {/* Master Students Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Daftar Master Siswa (<span className="font-mono-num">{students.length}</span>)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmBulkDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Terpilih ({selectedIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-600 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal Pilih
                </button>
              </>
            )}

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Tambah
            </button>

            {students.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Kosongkan
              </button>
            )}
          </div>
        </div>

        {students.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Master Siswa masih kosong. Impor file Excel seluruh siswa (Kelas 7, 8, 9) di atas, atau salin dari event yang sudah ada.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <div>Tidak ada siswa yang cocok dengan filter pencarian.</div>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="mt-4 max-h-[480px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Pilih semua siswa yang tampil"
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600 dark:border-slate-700"
                    />
                  </th>
                  <th className="px-3 py-2.5">No</th>
                  <th className="px-3 py-2.5">Foto</th>
                  <th className="px-3 py-2.5">Nama Siswa</th>
                  <th className="px-3 py-2.5">Tempat, Tgl Lahir</th>
                  <th className="px-3 py-2.5">Kelas</th>
                  <th className="px-3 py-2.5">Grup</th>
                  <th className="px-3 py-2.5">JK</th>
                  <th className="px-3 py-2.5">NISN</th>
                  <th className="px-3 py-2.5">NIPD</th>
                  <th className="px-3 py-2.5 text-right">Upload Foto</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleStudents.map((s, idx) => {
                  const thumbUrl = photoMap[s.id];
                  const isBusy = photoBusyId === s.id;
                  const isSelected = selectedIds.has(s.id);
                  return (
                    <tr
                      key={s.id}
                      className={isSelected ? 'bg-indigo-50/60 hover:bg-indigo-50' : 'hover:bg-slate-50'}
                    >
                      <td className="w-10 px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(s.id)}
                          aria-label={`Pilih ${s.nama}`}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600 dark:border-slate-700"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono-num text-xs text-slate-500 dark:text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={`Foto ${s.nama}`}
                            referrerPolicy="no-referrer"
                            className="h-10 w-8 rounded border border-slate-200 object-cover dark:border-slate-700"
                          />
                        ) : (
                          <div className="flex h-10 w-8 items-center justify-center rounded border border-dashed border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800/70">
                            <User className="h-4 w-4" />
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{s.nama}</td>
                      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                        {formatTempatTanggalLahir(s.tempat_lahir, s.tanggal_lahir)}
                      </td>
                      <td className="px-3 py-2 font-mono-num font-semibold text-slate-800 dark:text-slate-200">{s.kelas}</td>
                      <td className="px-3 py-2 text-xs font-medium">
                        <span className={s.is_khusus === 1 ? 'text-violet-700 font-semibold' : 'text-slate-600'}>
                          {s.is_khusus === 1 ? 'Santri' : 'Reguler'}
                        </span>
                      </td>
                      <td className="px-3 py-2">{s.jk}</td>
                      <td className="px-3 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">{s.nisn || '-'}</td>
                      <td className="px-3 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">{s.nipd || '-'}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700">
                            {isBusy ? (
                              <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />
                            ) : (
                              <Upload className="h-3 w-3" />
                            )}
                            {isBusy ? 'Mengunggah...' : thumbUrl ? 'Ganti' : 'Foto'}
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isBusy}
                              onChange={(e) => handleUploadSinglePhoto(s, e)}
                              className="hidden"
                            />
                          </label>
                          {thumbUrl && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteSinglePhoto(s)}
                              title="Hapus foto"
                              className="rounded-md bg-rose-600 p-1.5 text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-1 text-xs font-semibold text-white hover:bg-amber-600"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setSingleDeleteTarget(s)}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredStudents.length > 250 && (
              <div className="bg-slate-50 px-4 py-2 text-center text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                Menampilkan 250 dari {filteredStudents.length} siswa yang cocok. Gunakan pencarian atau filter kelas.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingStudent ? 'Edit Data Siswa Master' : 'Tambah Siswa Mutasi Masuk (Master)'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStudentForm} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nama Lengkap <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  placeholder="Contoh: Ahmad Pratama"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kelas <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formKelas}
                    onChange={(e) => setFormKelas(e.target.value)}
                    placeholder="Contoh: 7A, 8H, 9C"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Jenis Kelamin <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={formJk}
                    onChange={(e) => setFormJk(e.target.value as 'L' | 'P')}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">NISN</label>
                  <input
                    type="text"
                    value={formNisn}
                    onChange={(e) => setFormNisn(e.target.value)}
                    placeholder="Opsional"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">NIPD</label>
                  <input
                    type="text"
                    value={formNipd}
                    onChange={(e) => setFormNipd(e.target.value)}
                    placeholder="Opsional"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Tempat Lahir</label>
                  <input
                    type="text"
                    value={formTempatLahir}
                    onChange={(e) => setFormTempatLahir(e.target.value)}
                    placeholder="Contoh: Bogor"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Tanggal Lahir</label>
                  <input
                    type="text"
                    value={formTanggalLahir}
                    onChange={(e) => setFormTanggalLahir(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {!editingStudent && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={formIsKhusus}
                    onChange={(e) => setFormIsKhusus(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-indigo-600 dark:border-slate-700"
                  />
                  Tandai sebagai kelas Santri (jika kelas belum terdaftar)
                </label>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-600 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {formSaving ? 'Menyimpan...' : editingStudent ? 'Simpan Perubahan' : 'Simpan ke Master'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCommitOpen}
        title="Ganti Seluruh Master Siswa?"
        message="Data Master Siswa lama akan diganti dengan daftar Excel baru. Snapshot peserta pada event ujian terdahulu tetap aman dan tidak berubah."
        confirmLabel="Ya, Ganti Master"
        onConfirm={executeCommitImport}
        onCancel={() => setConfirmCommitOpen(false)}
      />

      <ConfirmDialog
        open={confirmPullOpen}
        title="Salin Siswa dari Event ke Master?"
        message="Data Master Siswa saat ini akan diisi ulang menggunakan daftar siswa, status Santri, dan foto dari event terpilih."
        confirmLabel="Ya, Salin ke Master"
        onConfirm={handlePullFromEvent}
        onCancel={() => setConfirmPullOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(singleDeleteTarget)}
        title="Hapus Siswa dari Master?"
        message={`Yakin ingin menghapus "${singleDeleteTarget?.nama}" (${singleDeleteTarget?.kelas}) dari Master Siswa (mutasi keluar)? Event lama tidak akan terpengaruh.`}
        confirmLabel="Ya, Hapus"
        onConfirm={handleConfirmSingleDelete}
        onCancel={() => setSingleDeleteTarget(null)}
      />

      <ConfirmDialog
        open={confirmBulkDeleteOpen}
        title="Hapus Siswa Terpilih dari Master?"
        message={`Yakin ingin menghapus ${selectedIds.size} siswa terpilih dari Master Siswa (mutasi keluar)?`}
        confirmLabel={`Ya, Hapus ${selectedIds.size} Siswa`}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setConfirmBulkDeleteOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title="Kosongkan Master Siswa?"
        message="Seluruh daftar di Master Siswa akan dihapus. Snapshot siswa pada event yang sudah pernah berjalan tetap aman."
        confirmLabel="Ya, Kosongkan Master"
        onConfirm={handleClearAll}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
