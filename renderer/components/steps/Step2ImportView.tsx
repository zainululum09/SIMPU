import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  FileArchive,
  FileSpreadsheet,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ExamEvent,
  ExcelPreviewResult,
  Student,
  StudentPhotoZipResult,
} from '../../../shared/types';
import { formatTempatTanggalLahir } from '../../../shared/validation';
import { api, fileToBase64 } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';
import { matchesStudentQuery, QuickStudentSearchBar } from '../QuickStudentSearchBar';

interface Step2ImportViewProps {
  event: ExamEvent;
  students: Student[];
  onRefresh: () => Promise<void>;
  onGoToStep5: () => void;
  onGoToStep3: () => void;
  onOpenMaster?: () => void;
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

export const Step2ImportView: React.FC<Step2ImportViewProps> = ({
  event,
  students,
  onRefresh,
  onGoToStep5,
  onGoToStep3,
  onOpenMaster,
}) => {
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [preview, setPreview] = useState<ExcelPreviewResult | null>(null);
  const [selectedFilename, setSelectedFilename] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmCommitOpen, setConfirmCommitOpen] = useState(false);
  const [confirmSyncMasterOpen, setConfirmSyncMasterOpen] = useState(false);
  const [masterCount, setMasterCount] = useState<number | null>(null);
  const [masterGrade9Count, setMasterGrade9Count] = useState<number>(0);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [singleDeleteTarget, setSingleDeleteTarget] = useState<Student | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formNama, setFormNama] = useState('');
  const [formKelas, setFormKelas] = useState('');
  const [formJk, setFormJk] = useState<'L' | 'P'>('L');
  const [formNisn, setFormNisn] = useState('');
  const [formNipd, setFormNipd] = useState('');
  const [formNomorPeserta, setFormNomorPeserta] = useState('');
  const [formTempatLahir, setFormTempatLahir] = useState('');
  const [formTanggalLahir, setFormTanggalLahir] = useState('');
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [photoMap, setPhotoMap] = useState<Record<number, string>>({});
  const [photoBusyId, setPhotoBusyId] = useState<number | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipResult, setZipResult] = useState<StudentPhotoZipResult | null>(null);

  const isAsaj = event.jenis === 'ASAJ';

  const loadPhotos = useCallback(async () => {
    if (!isAsaj || students.length === 0) {
      setPhotoMap({});
      return;
    }
    try {
      const map = await api.getStudentPhotos(event.id);
      setPhotoMap(map || {});
    } catch {
      // Abaikan error pemuatan thumbnail agar tabel tetap tampil
    }
  }, [event.id, isAsaj, students.length]);

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  useEffect(() => {
    let cancelled = false;
    api
      .listMasterStudents()
      .then((list) => {
        if (cancelled) return;
        setMasterCount(list.length);
        setMasterGrade9Count(list.filter((s) => s.tingkat === 9).length);
      })
      .catch(() => {
        if (!cancelled) setMasterCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [event.id]);

  const photoCount = useMemo(
    () => students.filter((s) => Boolean(photoMap[s.id] || s.foto_path)).length,
    [students, photoMap]
  );

  const uniqueClasses = useMemo(
    () =>
      Array.from(new Set(students.map((s) => s.kelas))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [students]
  );

  const hasActiveFilter =
    searchTerm.trim().length > 0 || classFilter !== 'ALL' || genderFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setClassFilter('ALL');
    setGenderFilter('ALL');
  };

  useEffect(() => {
    setSelectedIds(new Set());
  }, [event.id]);

  useEffect(() => {
    const validIdSet = new Set(students.map((s) => s.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (validIdSet.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [students]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
      if (genderFilter !== 'ALL' && s.jk !== genderFilter) return false;
      return matchesStudentQuery(s, searchTerm);
    });
  }, [students, searchTerm, classFilter, genderFilter]);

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

  const openAddModal = () => {
    setEditingStudent(null);
    setFormNama('');
    setFormKelas(isAsaj ? '9A' : '');
    setFormJk('L');
    setFormNisn('');
    setFormNipd('');
    setFormNomorPeserta('');
    setFormTempatLahir('');
    setFormTanggalLahir('');
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setFormNama(student.nama);
    setFormKelas(student.kelas);
    setFormJk(student.jk);
    setFormNisn(student.nisn || '');
    setFormNipd(student.nipd || '');
    setFormNomorPeserta(student.nomor_peserta || '');
    setFormTempatLahir(student.tempat_lahir || '');
    setFormTanggalLahir(student.tanggal_lahir || '');
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleSaveStudentForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSaving(true);
    setFormError(null);
    try {
      const payload = {
        nama: formNama,
        kelas: formKelas,
        jk: formJk,
        nisn: formNisn,
        nipd: formNipd,
        nomor_peserta: formNomorPeserta.trim() || null,
        tempat_lahir: formTempatLahir,
        tanggal_lahir: formTanggalLahir,
      };
      if (editingStudent) {
        await api.updateStudent(event.id, editingStudent.id, payload);
        setSuccessMsg(`Data peserta "${formNama.trim()}" berhasil diperbarui.`);
      } else {
        await api.createStudent(event.id, payload);
        setSuccessMsg(`Peserta "${formNama.trim()}" berhasil ditambahkan.`);
      }
      setFormModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan data peserta.');
    } finally {
      setFormSaving(false);
    }
  };

  const handleConfirmSingleDelete = async () => {
    if (!singleDeleteTarget) return;
    const target = singleDeleteTarget;
    setSingleDeleteTarget(null);
    setLoading(true);
    setLoadingLabel(`Menghapus peserta ${target.nama}...`);
    setErrorMsg(null);
    try {
      await api.deleteStudents(event.id, [target.id]);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
      setSuccessMsg(`Peserta "${target.nama}" telah dihapus.`);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus peserta.');
    } finally {
      setLoading(false);
      setLoadingLabel(null);
    }
  };

  const handleConfirmBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    setConfirmBulkDeleteOpen(false);
    if (ids.length === 0) return;
    setLoading(true);
    setLoadingLabel(`Menghapus ${ids.length} peserta terpilih...`);
    setErrorMsg(null);
    try {
      const res = await api.deleteStudents(event.id, ids);
      setSelectedIds(new Set());
      setSuccessMsg(`Berhasil menghapus ${res.deletedCount} peserta terpilih.`);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus peserta terpilih.');
    } finally {
      setLoading(false);
      setLoadingLabel(null);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setLoading(true);
    setLoadingLabel(`Membaca dan memvalidasi ${file.name}...`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const base64 = await fileToBase64(file);
      const res = await api.previewExcel(event.id, base64, replaceExisting);
      setPreview(res);
      setSelectedFilename(file.name);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membaca file Excel.');
    } finally {
      setLoading(false);
      setLoadingLabel(null);
    }
  };

  const executeCommit = async () => {
    if (!preview) return;
    setConfirmCommitOpen(false);
    setLoading(true);
    setLoadingLabel(`Menyimpan ${preview.validCount} peserta ujian ke database...`);
    setErrorMsg(null);
    try {
      const validRows = preview.rows.filter((r) => r.isValid);
      const res = await api.commitExcel(event.id, validRows, replaceExisting);
      const importedWithNumbers = validRows.filter((r) => Boolean(r.nomor_peserta)).length;
      setPreview(null);
      setSelectedFilename('');
      setZipResult(null);
      setSuccessMsg(
        importedWithNumbers > 0
          ? `Berhasil mengimpor ${res.importedCount} peserta (${importedWithNumbers} sudah membawa Nomor Peserta dari Excel).`
          : `Berhasil mengimpor ${res.importedCount} peserta ujian. Lanjutkan ke Pengaturan Reguler & Santri (Langkah 5) atau Generate Nomor Peserta (Langkah 3).`
      );
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan data import.');
    } finally {
      setLoading(false);
      setLoadingLabel(null);
    }
  };

  const handleCommitClick = () => {
    if (!preview || preview.validCount === 0) return;
    if (replaceExisting && students.length > 0) {
      setConfirmCommitOpen(true);
    } else {
      executeCommit();
    }
  };

  const handleClearAll = async () => {
    setConfirmClearOpen(false);
    setLoading(true);
    setLoadingLabel('Menghapus seluruh data peserta event ini...');
    try {
      await api.clearStudents(event.id);
      setPhotoMap({});
      setZipResult(null);
      await onRefresh();
    } finally {
      setLoading(false);
      setLoadingLabel(null);
    }
  };

  const executeSyncFromMaster = async () => {
    setConfirmSyncMasterOpen(false);
    setLoading(true);
    setLoadingLabel(
      isAsaj
        ? 'Menyinkronkan siswa Kelas 9 dari Master Siswa...'
        : 'Menyinkronkan siswa Kelas 7, 8, dan 9 dari Master Siswa...'
    );
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.syncStudentsFromMaster(event.id);
      setZipResult(null);
      setSuccessMsg(
        `Sinkronisasi Master Siswa selesai: +${res.addedCount} masuk, ${res.updatedCount} diperbarui, -${res.removedCount} keluar (total ${res.totalCount} peserta di event ini).`
      );
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyinkronkan peserta dari Master Siswa.');
    } finally {
      setLoading(false);
      setLoadingLabel(null);
    }
  };

  const handleSyncMasterClick = () => {
    if (students.length > 0) {
      setConfirmSyncMasterOpen(true);
    } else {
      executeSyncFromMaster();
    }
  };

  const handleUploadSinglePhoto = async (
    student: Student,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoBusyId(student.id);
    setErrorMsg(null);
    try {
      const { filename, base64Data } = await normalizeImageFileToBase64(file);
      await api.uploadStudentPhoto(event.id, student.id, filename, base64Data);
      await loadPhotos();
      setSuccessMsg(`Pas foto untuk ${student.nama} berhasil diunggah.`);
    } catch (err: any) {
      setErrorMsg(err.message || `Gagal mengunggah pas foto untuk ${student.nama}.`);
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleDeleteSinglePhoto = async (student: Student) => {
    setPhotoBusyId(student.id);
    setErrorMsg(null);
    try {
      await api.deleteStudentPhoto(event.id, student.id);
      await loadPhotos();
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
      const res = await api.uploadStudentPhotosZip(event.id, zipBase64);
      setZipResult(res);
      await loadPhotos();
      if (res.uploadedCount > 0) {
        setSuccessMsg(
          `Berhasil mencocokkan dan mengunggah ${res.uploadedCount} pas foto siswa dari arsip ZIP.`
        );
      } else {
        setErrorMsg(
          'Tidak ada foto yang cocok dari file ZIP. Pastikan nama setiap file di dalam ZIP berformat nisn.jpg.'
        );
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses file ZIP pas foto.');
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isAsaj
              ? 'Import & Data Peserta & Pas Foto Siswa (ASAJ)'
              : 'Import & Data Peserta Ujian'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Kolom template Excel:{' '}
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              Nomor | Nomor Peserta (Opsional) | NISN | NIPD | NAMA PESERTA | JK | KELAS
              {isAsaj ? ' | Tempat Lahir | Tanggal Lahir' : ''}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" />
            Tambah Peserta
          </button>
          <button
            type="button"
            onClick={() => api.downloadExcelTemplate(event.jenis)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Download Template Excel
          </button>
          {students.length > 0 && (
            <button
              type="button"
              onClick={onGoToStep5}
              className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-purple-700 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-4 w-4" />
              Atur Reguler &amp; Santri
            </button>
          )}
        </div>
      </div>

      {loading && loadingLabel && (
        <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-sm font-semibold text-indigo-800">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600 shrink-0" />
          <span>{loadingLabel}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="flex items-center gap-2.5 font-medium">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
            <span>{successMsg}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoToStep5}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Buka Langkah 5: Reguler &amp; Santri
            </button>
            <button
              type="button"
              onClick={onGoToStep3}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Lanjut Langkah 3: Nomor Peserta
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Sync from Master Siswa Banner */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-5 text-slate-900 dark:text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-white text-indigo-600 dark:bg-slate-900">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Tarik / Sinkronkan dari Master Siswa Tahunan
                {masterCount !== null && (
                  <span className="ml-2 font-mono-num text-xs font-semibold text-indigo-700">
                    ({isAsaj ? `${masterGrade9Count} siswa Kelas 9 siap` : `${masterCount} siswa terdaftar`})
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isAsaj
                  ? 'Event ASAJ otomatis menyaring siswa Tingkat 9 saja dari Master Siswa (beserta pas foto). Nomor peserta siswa lama tetap dipertahankan.'
                  : 'Tarik seluruh siswa Kelas 7, 8, dan 9 beserta status Santri & pas foto dari Master Siswa. Perubahan mutasi masuk/keluar diperbarui otomatis ke snapshot event ini.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenMaster && (
              <button
                type="button"
                onClick={onOpenMaster}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Kelola Master Siswa
              </button>
            )}
            <button
              type="button"
              disabled={loading || (isAsaj ? masterGrade9Count === 0 : masterCount === 0)}
              onClick={handleSyncMasterClick}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" />
              {students.length > 0 ? 'Sinkronkan Mutasi dari Master' : 'Tarik Peserta dari Master'}
            </button>
          </div>
        </div>
      </div>

      {/* Upload Excel Box */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Unggah File Excel (.xlsx / .xls)</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Kolom <span className="font-semibold text-slate-700 dark:text-slate-300">Nomor Peserta</span> boleh diisi langsung dari Excel atau dikosongkan untuk digenerate otomatis di Langkah 3.
              {event.jenis === 'ASAJ' ? ' Khusus ASAJ hanya menerima tingkat 9.' : ''}
            </p>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-indigo-600 dark:border-slate-700"
              />
              Ganti seluruh peserta lama event ini
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap">
              {loading ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {loading ? 'Memproses...' : 'Pilih File Excel'}
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleFilePick}
                className="hidden"
                disabled={loading}
              />
            </label>
          </div>
        </div>

        {/* Preview Panel */}
        {preview && (
          <div className="mt-6 border-t border-slate-200 pt-6 dark:border-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Pratinjau File: {selectedFilename}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                  <span className="font-semibold text-emerald-700">
                    Valid: <span className="font-mono-num">{preview.validCount}</span> baris
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${preview.errorCount > 0 ? 'text-red-600' : 'text-slate-600'}`}>
                    Bermasalah: <span className="font-mono-num">{preview.errorCount}</span> baris
                  </span>
                  {preview.duplicateInFileCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-red-600">Duplikat dalam file: {preview.duplicateInFileCount}</span>
                    </>
                  )}
                  {preview.duplicateInDbCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-red-600">Sudah ada di database: {preview.duplicateInDbCount}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setSelectedFilename('');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                  Batalkan
                </button>
                <button
                  type="button"
                  onClick={handleCommitClick}
                  disabled={preview.validCount === 0 || loading}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Commit Import ({preview.validCount} Peserta Valid)
                </button>
              </div>
            </div>

            {preview.errorCount > 0 && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-red-800">
                  <AlertCircle className="h-4 w-4" />
                  Ringkasan Baris Bermasalah (baris bermasalah tidak akan diimpor):
                </div>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-red-700">
                  {preview.rows
                    .filter((r) => !r.isValid)
                    .map((r, idx) => (
                      <li key={idx}>
                        <span className="font-mono-num font-bold">Baris {r.rowNumber}:</span>{' '}
                        {r.nama || '(Tanpa Nama)'} — {r.errors.join(' ')}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <div className="mt-4 max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Baris</th>
                    <th className="px-3 py-2.5 font-semibold">No. Peserta</th>
                    <th className="px-3 py-2.5 font-semibold">NISN</th>
                    <th className="px-3 py-2.5 font-semibold">NIPD</th>
                    <th className="px-3 py-2.5 font-semibold">Nama Peserta</th>
                    {isAsaj && <th className="px-3 py-2.5 font-semibold">Tempat, Tgl Lahir</th>}
                    <th className="px-3 py-2.5 font-semibold">JK</th>
                    <th className="px-3 py-2.5 font-semibold">Kelas</th>
                    <th className="px-3 py-2.5 font-semibold">Status Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.rows.slice(0, 200).map((row, i) => (
                    <tr key={i} className={row.isValid ? 'bg-white' : 'bg-red-50/70'}>
                      <td className="px-3 py-2 font-mono-num">{row.rowNumber}</td>
                      <td className="px-3 py-2 font-mono-num font-semibold text-indigo-700">
                        {row.nomor_peserta || <span className="font-normal text-slate-400">Otomatis</span>}
                      </td>
                      <td className="px-3 py-2 font-mono-num">{row.nisn || '-'}</td>
                      <td className="px-3 py-2 font-mono-num">{row.nipd || '-'}</td>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{row.nama || '-'}</td>
                      {isAsaj && (
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                          {formatTempatTanggalLahir(row.tempat_lahir, row.tanggal_lahir)}
                        </td>
                      )}
                      <td className="px-3 py-2">{row.jk ?? '-'}</td>
                      <td className="px-3 py-2 font-mono-num">{row.kelas || '-'}</td>
                      <td className="px-3 py-2">
                        {row.isValid ? (
                          <span className="font-semibold text-emerald-700">Valid</span>
                        ) : (
                          <span className="font-medium text-red-700">{row.errors.join('; ')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.rows.length > 200 && (
                <div className="bg-slate-50 px-3 py-2 text-center text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                  Menampilkan 200 baris pertama dari total {preview.rows.length} baris.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bulk Upload Pas Foto Siswa (Khusus ASAJ) */}
      {isAsaj && students.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 text-slate-900 dark:text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-white text-indigo-600 dark:bg-slate-900">
                <Camera className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Pas Foto Siswa (
                  <span className="font-mono-num text-indigo-700">
                    {photoCount}/{students.length}
                  </span>{' '}
                  terunggah)
                  {event.jenis === 'ASAJ' ? ' · Wajib/Disarankan untuk Kartu ASAJ' : ''}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Unggah satuan langsung di baris siswa dengan nama file bebas, atau unggah massal file <code className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono-num font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">.zip</code> dengan format nama file wajib{' '}
                  <code className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 font-mono-num font-semibold text-indigo-700 dark:bg-slate-900">nisn.jpg</code> (contoh: <code className="font-mono-num text-slate-700 dark:text-slate-300">0071234567.jpg</code>).
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap shrink-0">
              {zipBusy ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />
              ) : (
                <FileArchive className="h-4 w-4" />
              )}
              {zipBusy ? 'Mengekstrak & Mencocokkan ZIP...' : 'Upload Massal Pas Foto (.zip)'}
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
            <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <div className="flex flex-wrap items-center gap-3 font-semibold">
                <span className="text-emerald-700">
                  Berhasil diunggah: <span className="font-mono-num">{zipResult.uploadedCount}</span> foto
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={zipResult.unmatchedFiles.length > 0 ? 'text-amber-700' : 'text-slate-600'}>
                  Tidak cocok / dilewati: <span className="font-mono-num">{zipResult.unmatchedFiles.length}</span> file
                </span>
              </div>
              {zipResult.unmatchedFiles.length > 0 && (
                <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto border-t border-slate-100 pt-2 text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  {zipResult.unmatchedFiles.slice(0, 30).map((f, i) => (
                    <li key={i} className="font-mono-num">
                      {f.filename} — <span className="font-sans text-amber-700">{f.reason}</span>
                    </li>
                  ))}
                  {zipResult.unmatchedFiles.length > 30 && (
                    <li className="text-slate-500 dark:text-slate-400">
                      ...dan {zipResult.unmatchedFiles.length - 30} file lainnya.
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Student Search Filter Bar */}
      {students.length > 0 && (
        <QuickStudentSearchBar
          query={searchTerm}
          onQueryChange={setSearchTerm}
          matchCount={filteredStudents.length}
          totalCount={students.length}
          hasActiveFilter={hasActiveFilter}
          onResetFilters={resetFilters}
          ariaLabel="Pencarian cepat daftar peserta terdaftar"
        >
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

      {/* Existing Student Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Data Peserta Terdaftar (<span className="font-mono-num">{students.length}</span>)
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
            Belum ada peserta di event ini. Unduh template Excel lalu unggah file daftar peserta di atas, atau klik tombol <strong>Tambah Peserta</strong>.
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <div>Tidak ada peserta yang cocok dengan pencarian atau filter yang dipilih.</div>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter Pencarian
            </button>
          </div>
        ) : (
          <div className="mt-4 max-h-[460px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Pilih semua peserta yang tampil"
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600 dark:border-slate-700"
                    />
                  </th>
                  <th className="px-3 py-2.5">No</th>
                  {isAsaj && <th className="px-3 py-2.5">Pas Foto</th>}
                  <th className="px-3 py-2.5">No. Peserta</th>
                  <th className="px-3 py-2.5">Nama Peserta</th>
                  {isAsaj && <th className="px-3 py-2.5">Tempat, Tgl Lahir</th>}
                  <th className="px-3 py-2.5">Kelas</th>
                  <th className="px-3 py-2.5">JK</th>
                  <th className="px-3 py-2.5">NISN</th>
                  <th className="px-3 py-2.5">NIPD</th>
                  {isAsaj && <th className="px-3 py-2.5 text-right">Upload Foto (Bebas)</th>}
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
                      {isAsaj && (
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
                      )}
                      <td className="px-3 py-2 font-mono-num font-semibold text-indigo-700">
                        {s.nomor_peserta ?? '-'}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{s.nama}</td>
                      {isAsaj && (
                        <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                          {formatTempatTanggalLahir(s.tempat_lahir, s.tanggal_lahir)}
                        </td>
                      )}
                      <td className="px-3 py-2 font-mono-num">{s.kelas}</td>
                      <td className="px-3 py-2">{s.jk}</td>
                      <td className="px-3 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">{s.nisn || '-'}</td>
                      <td className="px-3 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">{s.nipd || '-'}</td>
                      {isAsaj && (
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700">
                              {isBusy ? (
                                <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />
                              ) : (
                                <Upload className="h-3 w-3" />
                              )}
                              {isBusy ? 'Mengunggah...' : thumbUrl ? 'Ganti Foto' : 'Upload Foto'}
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
                                title="Hapus pas foto"
                                className="rounded-md bg-rose-600 p-1.5 text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit peserta"
                            className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-1 text-xs font-semibold text-white hover:bg-amber-600"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setSingleDeleteTarget(s)}
                            title="Hapus peserta"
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
                Menampilkan 250 dari {filteredStudents.length} peserta yang cocok. Gunakan pencarian atau filter kelas untuk melihat data spesifik.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Peserta */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingStudent ? 'Edit Data Peserta' : 'Tambah Peserta Baru'}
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
                  Nama Peserta <span className="text-rose-600">*</span>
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
                    placeholder={isAsaj ? 'Contoh: 9A' : 'Contoh: 7A, 8B, 9C'}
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">No. Peserta</label>
                  <input
                    type="text"
                    value={formNomorPeserta}
                    onChange={(e) => setFormNomorPeserta(e.target.value)}
                    placeholder="Otomatis jika kosong"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tempat Lahir {isAsaj ? '(ASAJ)' : '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    value={formTempatLahir}
                    onChange={(e) => setFormTempatLahir(e.target.value)}
                    placeholder="Contoh: Bogor"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Tanggal Lahir {isAsaj ? '(ASAJ)' : '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    value={formTanggalLahir}
                    onChange={(e) => setFormTanggalLahir(e.target.value)}
                    placeholder="YYYY-MM-DD atau 12 Mei 2011"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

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
                  {formSaving ? 'Menyimpan...' : editingStudent ? 'Simpan Perubahan' : 'Tambah Peserta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCommitOpen}
        title="Ganti Data Peserta Lama?"
        message="Yakin? Data lama peserta dan hasil distribusi sebelumnya pada event ini akan hilang dan diganti dengan data Excel baru."
        confirmLabel="Ya, Ganti & Import"
        onConfirm={executeCommit}
        onCancel={() => setConfirmCommitOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(singleDeleteTarget)}
        title="Hapus Peserta?"
        message={`Yakin ingin menghapus peserta "${singleDeleteTarget?.nama}" (${singleDeleteTarget?.kelas}) dari event ini?`}
        confirmLabel="Ya, Hapus Peserta"
        onConfirm={handleConfirmSingleDelete}
        onCancel={() => setSingleDeleteTarget(null)}
      />

      <ConfirmDialog
        open={confirmBulkDeleteOpen}
        title="Hapus Peserta Terpilih?"
        message={`Yakin ingin menghapus ${selectedIds.size} peserta yang dipilih beserta penempatan ruangnya dari event ini?`}
        confirmLabel={`Ya, Hapus ${selectedIds.size} Peserta`}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setConfirmBulkDeleteOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title="Kosongkan Semua Peserta?"
        message="Yakin? Data lama seluruh peserta dan pembagian ruangan pada event ini akan dihapus."
        confirmLabel="Ya, Hapus Semua"
        onConfirm={handleClearAll}
        onCancel={() => setConfirmClearOpen(false)}
      />

      <ConfirmDialog
        open={confirmSyncMasterOpen}
        title="Sinkronkan Peserta dengan Master Siswa?"
        message="Siswa baru di Master akan ditambahkan, siswa yang sudah dihapus dari Master (mutasi keluar) akan dihapus dari event ini, sementara nomor peserta siswa yang bertahan tetap terjaga."
        confirmLabel="Ya, Sinkronkan"
        onConfirm={executeSyncFromMaster}
        onCancel={() => setConfirmSyncMasterOpen(false)}
      />
    </div>
  );
};
