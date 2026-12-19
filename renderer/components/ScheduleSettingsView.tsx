import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarRange,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ExamEvent,
  HariUjian,
  Schedule,
  ScheduleExcelPreviewResult,
  SubjectConfig,
  SubjectTargetGrup,
  Tingkat,
} from '../../shared/types';
import {
  calculateEndTime,
  compareKelas,
  deriveHariFromTanggal,
  formatHariTanggalLong,
  formatTargetLabel,
  parseTargetKelas,
} from '../../shared/validation';
import { api, fileToBase64 } from '../api';
import type { ClassStatRow } from './steps/Step5ClassesView';

interface ScheduleSettingsViewProps {
  event: ExamEvent | null;
  schedules: Schedule[];
  subjectConfigs: SubjectConfig[];
  classes: ClassStatRow[];
  onRefresh: () => Promise<void>;
  onGoToEvent?: () => void;
  embeddedInWizard?: boolean;
  onNextStep?: () => void;
}


function targetBadgeStyle(grup: SubjectTargetGrup | undefined): string {
  switch (grup) {
    case 'REGULER':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'KHUSUS':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    case 'CUSTOM':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const ScheduleSettingsView: React.FC<ScheduleSettingsViewProps> = ({
  event,
  schedules,
  subjectConfigs,
  classes,
  onRefresh,
  onGoToEvent,
  embeddedInWizard = false,
  onNextStep,
}) => {
  const [activeTab, setActiveTab] = useState<'subjects' | 'schedules' | 'import'>('schedules');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isAsaj = event?.jenis === 'ASAJ';

  // ==================== GLOBAL TIMING REFERENCE STATE ====================
  const [jam1Mulai, setJam1Mulai] = useState(event?.jam1_mulai || '07:30');
  const [jam2Mulai, setJam2Mulai] = useState(event?.jam2_mulai || '09:15');
  const [jam3Mulai, setJam3Mulai] = useState(event?.jam3_mulai || '11:00');
  const [durasiGlobal, setDurasiGlobal] = useState(event?.durasi_default || 90);
  const [applyTimingToExisting, setApplyTimingToExisting] = useState(event?.jenis !== 'ASAJ');
  const [timingSaving, setTimingSaving] = useState(false);

  // ==================== TAB 1: SUBJECTS STATE ====================
  const availableLevels: Tingkat[] = useMemo(
    () => (event?.jenis === 'ASAJ' ? [9] : [7, 8, 9]),
    [event?.jenis]
  );

  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [subName, setSubName] = useState('');
  const [subDurasi, setSubDurasi] = useState(event?.durasi_default || 90);
  const [subTingkats, setSubTingkats] = useState<Tingkat[]>([7, 8, 9]);
  const [subTargetGrup, setSubTargetGrup] = useState<SubjectTargetGrup>('SEMUA');
  const [subTargetKelasList, setSubTargetKelasList] = useState<string[]>([]);
  const [subCustomManual, setSubCustomManual] = useState('');
  const [subSyncSchedules, setSubSyncSchedules] = useState(true);
  const [subSaving, setSubSaving] = useState(false);

  const [subSearch, setSubSearch] = useState('');
  const [subFilterTingkat, setSubFilterTingkat] = useState<'ALL' | Tingkat>('ALL');
  const [subFilterGrup, setSubFilterGrup] = useState<'ALL' | SubjectTargetGrup>('ALL');

  // ==================== TAB 2: SCHEDULES STATE ====================
  const [viewMode, setViewMode] = useState<'matrix' | 'list'>('matrix');
  const [filterTanggal, setFilterTanggal] = useState<string>('ALL');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const defaultTanggal = event?.tanggal_mulai || '2026-12-07';
  const [schTanggal, setSchTanggal] = useState(defaultTanggal);
  const [schJamKe, setSchJamKe] = useState(1);
  const [schWaktuMulai, setSchWaktuMulai] = useState(event?.jam1_mulai || '07:30');
  const [schDurasi, setSchDurasi] = useState(event?.durasi_default || 90);
  const [schTingkat, setSchTingkat] = useState<Tingkat | 'ALL'>('ALL');
  const [schMapel, setSchMapel] = useState('');
  const [schFollowSameDay, setSchFollowSameDay] = useState(true);
  const [schSyncAllLevelsOnDate, setSchSyncAllLevelsOnDate] = useState(true);
  const [editingScheduleJamKeOrig, setEditingScheduleJamKeOrig] = useState<number | null>(null);
  const [editingDayOldDate, setEditingDayOldDate] = useState<string | null>(null);
  const [editingDayNewDate, setEditingDayNewDate] = useState('');
  const [dayShiftBusy, setDayShiftBusy] = useState(false);
  const [schSaving, setSchSaving] = useState(false);

  // ==================== TAB 3: EXCEL IMPORT STATE ====================
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFilename, setImportFilename] = useState('');
  const [importReplaceExisting, setImportReplaceExisting] = useState(false);
  const [importPreview, setImportPreview] = useState<ScheduleExcelPreviewResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  useEffect(() => {
    const j1 = event?.jam1_mulai || '07:30';
    const d = event?.durasi_default || 90;
    setJam1Mulai(j1);
    setJam2Mulai(event?.jam2_mulai || '09:15');
    setJam3Mulai(event?.jam3_mulai || '11:00');
    setDurasiGlobal(d);
    setApplyTimingToExisting(event?.jenis !== 'ASAJ');
    setSubDurasi(d);
    setSchWaktuMulai(j1);
    setSchDurasi(d);
  }, [event?.id, event?.jenis, event?.jam1_mulai, event?.jam2_mulai, event?.jam3_mulai, event?.durasi_default]);

  useEffect(() => {
    setSubTingkats(availableLevels);
    if (event?.jenis === 'ASAJ') {
      setSchTingkat(9);
    }
  }, [availableLevels, event?.jenis]);

  useEffect(() => {
    if (event?.tanggal_mulai && !editingScheduleId) {
      setSchTanggal(event.tanggal_mulai);
    }
  }, [event?.id, event?.tanggal_mulai, editingScheduleId]);

  if (!event) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Pilih atau Buat Event Terlebih Dahulu</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Pengaturan mata pelajaran, target kelas, dan jadwal ujian tersimpan per event ujian.
        </p>
        {onGoToEvent && (
          <button
            type="button"
            onClick={onGoToEvent}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Buka Langkah 1: Event Ujian
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  // ==================== HELPERS FOR CLASS CHECKBOXES ====================
  const selectableClassesForSubject = useMemo(
    () => classes.filter((c) => subTingkats.includes(c.tingkat)),
    [classes, subTingkats]
  );

  const resolveCustomKelasString = (selectedList: string[], manualStr: string): string => {
    const combined = [...selectedList, ...parseTargetKelas(manualStr)];
    return Array.from(new Set(combined)).sort(compareKelas).join(',');
  };

  const getGlobalStartTime = (jamKe: number): string => {
    if (jamKe === 1) return jam1Mulai || '07:30';
    if (jamKe === 2) return jam2Mulai || '09:15';
    return jam3Mulai || '11:00';
  };

  const handleSaveTimingReference = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setTimingSaving(true);
    const applyExisting = isAsaj ? applyTimingToExisting : true;
    try {
      await api.updateEventScheduleTiming(event.id, {
        jam1_mulai: jam1Mulai,
        jam2_mulai: jam2Mulai,
        jam3_mulai: jam3Mulai,
        durasi_default: Number(durasiGlobal) || 90,
        applyToExisting: applyExisting,
      });
      await onRefresh();
      setFeedback({
        type: 'success',
        text: applyExisting
          ? `Referensi waktu disimpan & diterapkan ke seluruh jadwal (Jam 1: ${jam1Mulai}, Jam 2: ${jam2Mulai}, Jam 3: ${jam3Mulai}, Durasi: ${durasiGlobal} menit).`
          : `Referensi default jam-ke & durasi (${durasiGlobal} menit) disimpan tanpa mengubah waktu/durasi sesi ASAJ yang sudah dibuat.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menyimpan referensi waktu.' });
    } finally {
      setTimingSaving(false);
    }
  };

  // ==================== SUBJECT HANDLERS ====================
  const resetSubjectForm = () => {
    setEditingSubjectId(null);
    setSubName('');
    setSubDurasi(Number(durasiGlobal) || 90);
    setSubTingkats(availableLevels);
    setSubTargetGrup('SEMUA');
    setSubTargetKelasList([]);
    setSubCustomManual('');
    setSubSyncSchedules(true);
  };

  const handleEditSubject = (cfg: SubjectConfig) => {
    setEditingSubjectId(cfg.id);
    setSubName(cfg.mata_ujian);
    setSubDurasi(cfg.durasi_default || Number(durasiGlobal) || 90);
    setSubTingkats([cfg.tingkat]);
    setSubTargetGrup(cfg.target_grup || 'SEMUA');
    const parsed = parseTargetKelas(cfg.target_kelas);
    setSubTargetKelasList(parsed);
    setSubCustomManual(classes.length === 0 ? parsed.join(', ') : '');
    setSubSyncSchedules(true);
    setActiveTab('subjects');
    setFeedback(null);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const targetKelasStr =
      subTargetGrup === 'CUSTOM'
        ? resolveCustomKelasString(subTargetKelasList, subCustomManual)
        : '';

    if (subTargetGrup === 'CUSTOM' && !targetKelasStr) {
      setFeedback({ type: 'error', text: 'Pilih minimal satu kelas untuk target Kelas Tertentu.' });
      return;
    }

    setSubSaving(true);
    try {
      const resolvedSubjectDurasi = isAsaj
        ? Math.max(10, Math.min(360, Math.round(Number(subDurasi) || Number(durasiGlobal) || 90)))
        : (Number(durasiGlobal) || 90);
      if (editingSubjectId !== null) {
        await api.updateSubjectConfig(editingSubjectId, {
          mata_ujian: subName.trim(),
          durasi_default: resolvedSubjectDurasi,
          tingkat: subTingkats[0],
          target_grup: subTargetGrup,
          target_kelas: targetKelasStr,
          syncSchedules: subSyncSchedules,
        });
        setFeedback({ type: 'success', text: `Mata pelajaran "${subName.trim()}" berhasil diperbarui.` });
      } else {
        await api.upsertSubjectConfig(event.id, {
          mata_ujian: subName.trim(),
          durasi_default: resolvedSubjectDurasi,
          tingkats: subTingkats,
          target_grup: subTargetGrup,
          target_kelas: targetKelasStr,
          syncSchedules: subSyncSchedules,
        });
        setFeedback({ type: 'success', text: `Mata pelajaran "${subName.trim()}" berhasil disimpan.` });
      }
      resetSubjectForm();
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menyimpan mata pelajaran.' });
    } finally {
      setSubSaving(false);
    }
  };

  const handleDeleteSubject = async (cfg: SubjectConfig) => {
    setFeedback(null);
    try {
      await api.deleteSubjectConfig(cfg.id);
      if (editingSubjectId === cfg.id) resetSubjectForm();
      setFeedback({
        type: 'success',
        text: `Konfigurasi mapel "${cfg.mata_ujian}" (Tingkat ${cfg.tingkat}) dihapus.`,
      });
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menghapus mata pelajaran.' });
    }
  };

  const filteredSubjectConfigs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subjectConfigs.filter((c) => {
      if (subFilterTingkat !== 'ALL' && c.tingkat !== subFilterTingkat) return false;
      if (subFilterGrup !== 'ALL' && (c.target_grup || 'SEMUA') !== subFilterGrup) return false;
      if (q && !c.mata_ujian.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subjectConfigs, subSearch, subFilterTingkat, subFilterGrup]);

  // ==================== SCHEDULE HANDLERS ====================
  const resetScheduleForm = () => {
    const wasEditing = editingScheduleId !== null;
    setEditingScheduleId(null);
    setEditingScheduleJamKeOrig(null);
    setSchFollowSameDay(true);
    setSchSyncAllLevelsOnDate(true);
    setSchMapel('');
    if (wasEditing) {
      setSchJamKe(1);
      setSchWaktuMulai(getGlobalStartTime(1));
    } else {
      setSchWaktuMulai(getGlobalStartTime(Number(schJamKe)));
    }
    setSchDurasi(Number(durasiGlobal) || 90);
  };

  const handleTanggalChange = (nextDate: string) => {
    setSchTanggal(nextDate);
    if (editingScheduleId === null) {
      setSchJamKe(1);
      setSchWaktuMulai(getGlobalStartTime(1));
    }
  };

  const handleJamKeChange = (nextJam: number) => {
    setSchJamKe(nextJam);
    setSchWaktuMulai(getGlobalStartTime(nextJam));
  };

  const handleScheduleMapelChange = (nextMapel: string) => {
    setSchMapel(nextMapel);
    if (!isAsaj || editingScheduleId !== null) return;
    const clean = nextMapel.trim().toLowerCase();
    if (!clean) return;
    const targetLevel = schTingkat === 'ALL' ? availableLevels[0] : schTingkat;
    const found = subjectConfigs.find(
      (c) => c.tingkat === targetLevel && c.mata_ujian.trim().toLowerCase() === clean
    );
    if (found?.durasi_default) {
      setSchDurasi(found.durasi_default);
    }
  };

  const handleEditSchedule = (sc: Schedule) => {
    setEditingScheduleId(sc.id);
    setEditingScheduleJamKeOrig(sc.jam_ke);
    setSchFollowSameDay(true);
    setSchSyncAllLevelsOnDate(true);
    setSchTanggal(sc.tanggal);
    setSchJamKe(sc.jam_ke);
    setSchWaktuMulai(sc.waktu_mulai || getGlobalStartTime(sc.jam_ke));
    setSchDurasi(sc.durasi_menit || Number(durasiGlobal) || 90);
    setSchTingkat(sc.tingkat);
    setSchMapel(sc.mata_ujian);
    setActiveTab('schedules');
    setFeedback(null);
  };

  const handleShiftDayDate = async (oldTanggal: string) => {
    if (!editingDayNewDate || editingDayNewDate === oldTanggal) {
      setEditingDayOldDate(null);
      return;
    }
    setDayShiftBusy(true);
    setFeedback(null);
    try {
      const res = await api.shiftDaySchedulesDate(event.id, oldTanggal, editingDayNewDate);
      setEditingDayOldDate(null);
      await onRefresh();
      setFeedback({
        type: 'success',
        text: `Tanggal jadwal ${oldTanggal} dipindahkan ke ${res.hari}, ${editingDayNewDate} (${res.updatedCount} sesi mengikuti).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal mengubah tanggal jadwal.' });
    } finally {
      setDayShiftBusy(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanMapel = schMapel.trim();
    if (!cleanMapel) {
      setFeedback({ type: 'error', text: 'Nama mata ujian wajib diisi.' });
      return;
    }
    if (!schTanggal) {
      setFeedback({ type: 'error', text: 'Tanggal ujian wajib diisi.' });
      return;
    }
    const derivedHariForDate = deriveHariFromTanggal(schTanggal);
    if (!derivedHariForDate) {
      setFeedback({
        type: 'error',
        text: 'Tanggal ujian jatuh pada hari Minggu atau format tidak valid. Pilih tanggal Senin–Sabtu.',
      });
      return;
    }

    const resolvedStart = isAsaj
      ? (schWaktuMulai.trim() || getGlobalStartTime(Number(schJamKe)))
      : getGlobalStartTime(Number(schJamKe));
    if (isAsaj && !/^([01]\d|2[0-3]):[0-5]\d$/.test(resolvedStart)) {
      setFeedback({ type: 'error', text: 'Format Waktu Mulai harus HH:MM (contoh 10:30).' });
      return;
    }
    const resolvedDurasi = isAsaj
      ? Math.max(10, Math.min(360, Math.round(Number(schDurasi) || Number(durasiGlobal) || 90)))
      : (Number(durasiGlobal) || 90);

    setSchSaving(true);
    try {
      if (editingScheduleId !== null) {
        const lvl = schTingkat === 'ALL' ? availableLevels[0] : schTingkat;
        await api.updateSchedule(editingScheduleId, {
          hari: derivedHariForDate,
          tanggal: schTanggal,
          jam_ke: Number(schJamKe),
          waktu_mulai: resolvedStart,
          tingkat: lvl,
          mata_ujian: cleanMapel,
          durasi_menit: resolvedDurasi,
          followSameDay: editingScheduleJamKeOrig === 1 ? schFollowSameDay : false,
          syncAllTingkatOnDate:
            editingScheduleJamKeOrig === 1 && schFollowSameDay ? schSyncAllLevelsOnDate : false,
        });
        const movedNote =
          editingScheduleJamKeOrig === 1 && schFollowSameDay
            ? ' (Jam ke-2/3 pada tanggal yang sama ikut disesuaikan)'
            : '';
        setFeedback({
          type: 'success',
          text: `Detail jadwal "${cleanMapel.toUpperCase()}" berhasil diperbarui${movedNote}.`,
        });
      } else {
        const candidateLevels: Tingkat[] =
          schTingkat === 'ALL' ? availableLevels : [schTingkat];
        const matchedEntries = candidateLevels
          .map((lvl) => ({
            lvl,
            cfg: subjectConfigs.find(
              (c) =>
                c.tingkat === lvl &&
                c.mata_ujian.trim().toLowerCase() === cleanMapel.toLowerCase()
            ),
          }))
          .filter((item): item is { lvl: Tingkat; cfg: SubjectConfig } => Boolean(item.cfg));

        if (matchedEntries.length === 0) {
          setFeedback({
            type: 'error',
            text:
              schTingkat === 'ALL'
                ? `Mata pelajaran "${cleanMapel}" belum terdaftar di menu Input Mata Pelajaran. Silakan tambahkan terlebih dahulu.`
                : `Mata pelajaran "${cleanMapel}" belum terdaftar untuk Tingkat ${schTingkat} di menu Input Mata Pelajaran.`,
          });
          setSchSaving(false);
          return;
        }

        const unscheduledEntries = matchedEntries.filter(
          ({ lvl, cfg }) =>
            !scheduledMapelLevelSet.has(`${lvl}|${cfg.mata_ujian.trim().toLowerCase()}`)
        );
        if (unscheduledEntries.length === 0) {
          setFeedback({
            type: 'error',
            text: `Mata pelajaran "${cleanMapel}" sudah masuk jadwal untuk tingkat yang dipilih.`,
          });
          setSchSaving(false);
          return;
        }

        for (const { lvl, cfg } of unscheduledEntries) {
          await api.createSchedule(event.id, {
            hari: derivedHariForDate,
            tanggal: schTanggal,
            jam_ke: Number(schJamKe),
            waktu_mulai: resolvedStart,
            tingkat: lvl,
            mata_ujian: cfg.mata_ujian,
            durasi_menit: isAsaj ? resolvedDurasi : (Number(durasiGlobal) || 90),
            target_grup: cfg.target_grup,
            target_kelas: cfg.target_kelas,
          });
        }
        const levelSummary = unscheduledEntries.map((m) => `Tkt ${m.lvl}`).join(', ');
        setFeedback({
          type: 'success',
          text: `Berhasil menambahkan ${unscheduledEntries.length} entri jadwal "${cleanMapel.toUpperCase()}" (${levelSummary}) tanggal ${schTanggal}.`,
        });
      }
      resetScheduleForm();
      await onRefresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menyimpan jadwal ujian.' });
    } finally {
      setSchSaving(false);
    }
  };

  const handleDeleteSchedule = async (id: number) => {
    setFeedback(null);
    await api.deleteSchedule(id);
    if (editingScheduleId === id) resetScheduleForm();
    await onRefresh();
  };

  const handleClearAllSchedules = async () => {
    setFeedback(null);
    await api.clearSchedules(event.id);
    setConfirmClearAll(false);
    resetScheduleForm();
    setFeedback({ type: 'success', text: 'Seluruh detail jadwal ujian berhasil dikosongkan.' });
    await onRefresh();
  };

  const uniqueScheduleDates = useMemo(() => {
    const map = new Map<string, HariUjian>();
    for (const s of schedules) {
      if (!map.has(s.tanggal)) map.set(s.tanggal, s.hari);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [schedules]);

  const filteredSchedules = useMemo(
    () =>
      filterTanggal === 'ALL'
        ? schedules
        : schedules.filter((s) => s.tanggal === filterTanggal),
    [schedules, filterTanggal]
  );

  const matrixRows = useMemo(() => {
    const map = new Map<
      string,
      {
        hari: HariUjian;
        tanggal: string;
        jamKe: number;
        waktu: string;
        byLevel: Record<number, Schedule[]>;
      }
    >();
    for (const s of filteredSchedules) {
      const key = `${s.tanggal}|${s.hari}|${s.jam_ke}|${s.waktu_mulai}|${s.waktu_selesai}`;
      const row = map.get(key) ?? {
        hari: s.hari,
        tanggal: s.tanggal,
        jamKe: s.jam_ke,
        waktu: `${s.waktu_mulai} - ${s.waktu_selesai}`,
        byLevel: {},
      };
      if (!row.byLevel[s.tingkat]) row.byLevel[s.tingkat] = [];
      row.byLevel[s.tingkat].push(s);
      map.set(key, row);
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        a.tanggal.localeCompare(b.tanggal) ||
        a.jamKe - b.jamKe ||
        a.waktu.localeCompare(b.waktu)
    );
  }, [filteredSchedules]);

  // ==================== EXCEL IMPORT HANDLERS ====================
  const handleSelectExcelFile = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setImportBusy(true);
    setImportFilename(file.name);
    try {
      const b64 = await fileToBase64(file);
      const preview = await api.previewScheduleExcel(event.id, b64);
      setImportPreview(preview);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal membaca file Excel jadwal.' });
      setImportPreview(null);
    } finally {
      setImportBusy(false);
    }
  };

  const handleCommitExcelImport = async () => {
    if (!importPreview) return;
    const validRows = importPreview.rows.filter((r) => r.isValid);
    if (validRows.length === 0) return;

    setImportBusy(true);
    setFeedback(null);
    try {
      const res = await api.commitScheduleExcel(event.id, validRows, importReplaceExisting);
      setImportPreview(null);
      setImportFilename('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
      setActiveTab('schedules');
      setFeedback({
        type: 'success',
        text: `Berhasil mengimpor ${res.importedCount} entri jadwal ujian dari Excel ke event ini.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menyimpan hasil import jadwal.' });
    } finally {
      setImportBusy(false);
    }
  };

  const currentStartTime = isAsaj
    ? (schWaktuMulai || getGlobalStartTime(Number(schJamKe)))
    : getGlobalStartTime(Number(schJamKe));
  const currentDurasi = isAsaj
    ? (Number(schDurasi) || Number(durasiGlobal) || 90)
    : (Number(durasiGlobal) || 90);
  const autoEndTime = calculateEndTime(currentStartTime, currentDurasi);
  const derivedSchHari = deriveHariFromTanggal(schTanggal);

  const scheduledMapelLevelSet = useMemo(() => {
    const set = new Set<string>();
    for (const sc of schedules) {
      set.add(`${sc.tingkat}|${sc.mata_ujian.trim().toLowerCase()}`);
    }
    return set;
  }, [schedules]);

  const allSubjectNames = useMemo(
    () => Array.from(new Set(subjectConfigs.map((c) => c.mata_ujian))),
    [subjectConfigs]
  );

  const unscheduledSubjectNames = useMemo(() => {
    const candidateLevels = schTingkat === 'ALL' ? availableLevels : [schTingkat];
    return allSubjectNames.filter((name) => {
      const key = name.trim().toLowerCase();
      const configuredForSelection = subjectConfigs.filter(
        (c) => c.mata_ujian.trim().toLowerCase() === key && candidateLevels.includes(c.tingkat)
      );
      if (configuredForSelection.length === 0) return false;
      return configuredForSelection.some(
        (cfg) => !scheduledMapelLevelSet.has(`${cfg.tingkat}|${key}`)
      );
    });
  }, [allSubjectNames, subjectConfigs, schTingkat, availableLevels, scheduledMapelLevelSet]);

  const subjectOptionsForForm =
    editingScheduleId !== null ? allSubjectNames : unscheduledSubjectNames;

  const matchedSubjectRules = useMemo(() => {
    const clean = schMapel.trim().toLowerCase();
    if (!clean) return [];
    const levels = schTingkat === 'ALL' ? availableLevels : [schTingkat];
    return levels.map((lvl) => {
      const found = subjectConfigs.find(
        (c) => c.tingkat === lvl && c.mata_ujian.trim().toLowerCase() === clean
      );
      return {
        tingkat: lvl,
        label: found ? formatTargetLabel(found.target_grup, found.target_kelas) : '— (Kosong)',
        configured: Boolean(found),
      };
    });
  }, [schMapel, schTingkat, availableLevels, subjectConfigs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {embeddedInWizard
              ? 'Langkah 7: Atur Jadwal Ujian'
              : 'Atur Jadwal Ujian'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isAsaj
              ? 'Khusus ASAJ: atur referensi awal jam-ke, lalu tentukan waktu mulai dan durasi khusus per mata pelajaran/sesi (mis. 90 atau 120 menit, atau jam mulai yang berbeda).'
              : 'Atur referensi jam-ke & durasi seragam, daftar mata pelajaran & kelas berlakunya, lalu lengkapi tanggal pada detail jadwal atau import dari Excel.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => api.downloadScheduleExcelTemplate()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Unduh Template Excel Jadwal
          </button>
          {onNextStep && (
            <button
              type="button"
              onClick={onNextStep}
              disabled={schedules.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              Lanjut ke Langkah 8: Cetak Dokumen
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Global Time Reference Panel (Jam 1, Jam 2, Jam 3 & Duration) */}
      <form
        onSubmit={handleSaveTimingReference}
        className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-[220px] flex-1">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Clock className="h-4 w-4 text-indigo-600" />
              {isAsaj
                ? 'Referensi Awal Jam-Ke & Durasi Default (ASAJ)'
                : 'Referensi Waktu Jam-Ke & Durasi Seragam'}
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {isAsaj
                ? 'Menjadi nilai bawaan saat menambah mapel/sesi baru. Waktu mulai dan durasi tetap bisa diubah per mapel/sesi.'
                : 'Satu referensi waktu dan durasi untuk seluruh mata pelajaran di semua hari ujian.'}
            </p>
            {isAsaj && (
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={applyTimingToExisting}
                  onChange={(e) => setApplyTimingToExisting(e.target.checked)}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                <span>Terapkan &amp; timpa waktu/durasi ke seluruh jadwal yang sudah ada</span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">Jam ke-1 Mulai</label>
              <input
                type="time"
                value={jam1Mulai}
                onChange={(e) => setJam1Mulai(e.target.value)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">Jam ke-2 Mulai</label>
              <input
                type="time"
                value={jam2Mulai}
                onChange={(e) => setJam2Mulai(e.target.value)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">Jam ke-3 Mulai</label>
              <input
                type="time"
                value={jam3Mulai}
                onChange={(e) => setJam3Mulai(e.target.value)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                {isAsaj ? 'Durasi Default (mnt)' : 'Durasi Semua Mapel (mnt)'}
              </label>
              <input
                type="number"
                min={10}
                max={360}
                step={5}
                value={durasiGlobal}
                onChange={(e) => setDurasiGlobal(Number(e.target.value))}
                className="mt-1 w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                required
              />
            </div>
            <button
              type="submit"
              disabled={timingSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              {timingSaving
                ? 'Menyimpan...'
                : isAsaj && !applyTimingToExisting
                ? 'Simpan Referensi Default'
                : 'Simpan & Terapkan Referensi'}
            </button>
          </div>
        </div>
      </form>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-700">
        <button
          type="button"
          onClick={() => setActiveTab('subjects')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'subjects'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          1. Input Mata Pelajaran &amp; Kelas Berlaku ({subjectConfigs.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('schedules')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'schedules'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
          }`}
        >
          <CalendarRange className="h-4 w-4" />
          2. Detail Jadwal &amp; Tanggal ({schedules.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('import')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'import'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          3. Import Excel &amp; Template
        </button>
      </div>

      {/* ==================== TAB 1: MATA PELAJARAN & TARGET KELAS ==================== */}
      {activeTab === 'subjects' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSubject}
            className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingSubjectId !== null ? 'Edit Mata Pelajaran' : 'Input Mata Pelajaran'}
              </h2>
              {editingSubjectId !== null && (
                <button
                  type="button"
                  onClick={resetSubjectForm}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal Edit
                </button>
              )}
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Nama Mata Pelajaran</label>
                <input
                  type="text"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="Contoh: Bahasa Indonesia / Bahasa Arab"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isAsaj ? 'Durasi Mapel (menit)' : 'Durasi Seragam'}
                  </label>
                  {isAsaj ? (
                    <input
                      type="number"
                      min={10}
                      max={360}
                      step={5}
                      value={subDurasi}
                      onChange={(e) => setSubDurasi(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
                      required
                    />
                  ) : (
                    <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                      <span className="font-mono-num text-blue-950">{durasiGlobal} menit</span>{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">(Referensi Global)</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Tingkat Berlaku</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {availableLevels.map((lvl) => {
                      const checked = subTingkats.includes(lvl);
                      return (
                        <label
                          key={lvl}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            checked
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={editingSubjectId !== null}
                            onChange={() => {
                              if (editingSubjectId !== null) return;
                              setSubTingkats((prev) =>
                                prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl].sort()
                              );
                            }}
                            className="accent-amber-400"
                          />
                          Kelas {lvl}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mata Pelajaran Berlaku Untuk Kelas Mana Saja?
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: 'SEMUA', label: 'Semua Kelas', desc: 'Reguler & Santri' },
                      { value: 'REGULER', label: 'Hanya Reguler', desc: 'Kecuali Santri' },
                      { value: 'KHUSUS', label: 'Hanya Santri', desc: 'Santri saja' },
                      { value: 'CUSTOM', label: 'Kelas Tertentu', desc: 'Pilih kelas spesifik' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSubTargetGrup(opt.value)}
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        subTargetGrup === opt.value
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                          : 'border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div
                        className={`text-[11px] ${
                          subTargetGrup === opt.value ? 'text-indigo-100' : 'text-slate-600'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {subTargetGrup === 'CUSTOM' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Pilih Kelas Berlaku:</div>
                  {selectableClassesForSubject.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selectableClassesForSubject.map((cls) => {
                        const checked = subTargetKelasList.includes(cls.kelas);
                        return (
                          <label
                            key={cls.kelas}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${
                              checked
                                ? 'border-indigo-700 bg-indigo-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSubTargetKelasList((prev) =>
                                  prev.includes(cls.kelas)
                                    ? prev.filter((k) => k !== cls.kelas)
                                    : [...prev, cls.kelas]
                                )
                              }
                              className="sr-only"
                            />
                            <span>{cls.kelas}</span>
                            {cls.isKhusus && (
                              <span className={checked ? 'text-indigo-200' : 'text-violet-700'}>
                                (Santri)
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Data peserta belum diimpor. Ketik manual daftar kelas dipisah koma di bawah:
                    </p>
                  )}
                  <input
                    type="text"
                    value={subCustomManual}
                    onChange={(e) => setSubCustomManual(e.target.value)}
                    placeholder="Tambah manual dipisah koma, misal: 7A, 7B"
                    className="mt-2 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              )}

              <label className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={subSyncSchedules}
                  onChange={(e) => setSubSyncSchedules(e.target.checked)}
                  className="mt-0.5 accent-blue-900"
                />
                <span>
                  Terapkan aturan kelas &amp; durasi ini ke jadwal ujian yang sudah ada untuk mata pelajaran yang sama.
                </span>
              </label>

              <button
                type="submit"
                disabled={subSaving}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {subSaving
                  ? 'Menyimpan...'
                  : editingSubjectId !== null
                  ? 'Simpan Perubahan Mapel'
                  : 'Simpan Mata Pelajaran'}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Daftar Mata Pelajaran ({filteredSubjectConfigs.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kartu Peserta dan Label Sampul Soal otomatis mengikuti aturan kelas berlaku tiap mapel.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder="Cari mapel..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
                />
                <select
                  value={subFilterTingkat}
                  onChange={(e) =>
                    setSubFilterTingkat(
                      e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as Tingkat)
                    )
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700"
                >
                  <option value="ALL">Semua Tingkat</option>
                  {availableLevels.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Tingkat {lvl}
                    </option>
                  ))}
                </select>
                <select
                  value={subFilterGrup}
                  onChange={(e) =>
                    setSubFilterGrup(e.target.value as 'ALL' | SubjectTargetGrup)
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700"
                >
                  <option value="ALL">Semua Kelompok</option>
                  <option value="SEMUA">Semua Kelas</option>
                  <option value="REGULER">Hanya Reguler</option>
                  <option value="KHUSUS">Hanya Santri</option>
                  <option value="CUSTOM">Kelas Tertentu</option>
                </select>
              </div>
            </div>

            {filteredSubjectConfigs.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada data mata pelajaran. Tambahkan melalui formulir di samping atau lewat Import Excel.
              </div>
            ) : (
              <div className="mt-4 max-h-[520px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5">Tingkat</th>
                      <th className="px-3 py-2.5">Mata Pelajaran</th>
                      <th className="px-3 py-2.5">Durasi</th>
                      <th className="px-3 py-2.5">Berlaku Untuk</th>
                      <th className="px-3 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredSubjectConfigs.map((cfg) => (
                      <tr key={cfg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="px-3 py-2.5 font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                          Tingkat {cfg.tingkat}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {cfg.mata_ujian}
                        </td>
                        <td className="px-3 py-2.5 font-mono-num text-slate-600 dark:text-slate-400">
                          {cfg.durasi_default} mnt
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${targetBadgeStyle(
                              cfg.target_grup
                            )}`}
                          >
                            {formatTargetLabel(cfg.target_grup, cfg.target_kelas)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEditSubject(cfg)}
                            className="mr-1 rounded bg-amber-500 p-1.5 text-slate-950 hover:bg-amber-400"
                            title="Edit mata pelajaran"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(cfg)}
                            className="rounded bg-rose-600 p-1.5 text-white hover:bg-rose-700"
                            title="Hapus mata pelajaran"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: DETAIL JADWAL & TANGGAL ==================== */}
      {activeTab === 'schedules' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSchedule}
            className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingScheduleId !== null ? 'Edit Detail Jadwal' : 'Tambah Detail Jadwal'}
              </h2>
              {editingScheduleId !== null && (
                <button
                  type="button"
                  onClick={resetScheduleForm}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal Edit
                </button>
              )}
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Tanggal Ujian</label>
                  <input
                    type="date"
                    value={schTanggal}
                    onChange={(e) => handleTanggalChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm dark:border-slate-700"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Hari (Otomatis)</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={derivedSchHari ?? (schTanggal ? 'Minggu (Tidak valid)' : '-')}
                    aria-label="Hari (Otomatis)"
                    className={`mt-1 w-full cursor-not-allowed rounded-lg border px-2.5 py-2 text-sm font-semibold focus:outline-none ${
                      derivedSchHari
                        ? 'border-slate-200 bg-slate-100 text-slate-700'
                        : 'border-red-300 bg-red-50 text-red-700'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Jam Ke</label>
                  <select
                    value={schJamKe}
                    onChange={(e) => handleJamKeChange(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono-num text-xs sm:text-sm dark:border-slate-700"
                  >
                    <option value={1}>Jam ke-1 ({jam1Mulai})</option>
                    <option value={2}>Jam ke-2 ({jam2Mulai})</option>
                    <option value={3}>Jam ke-3 ({jam3Mulai})</option>
                  </select>
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isAsaj ? 'Preview Waktu Sesi' : 'Waktu Otomatis'}
                  </label>
                  <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono-num text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100">
                    {currentStartTime} - {autoEndTime}
                    <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">({currentDurasi} mnt)</span>
                  </div>
                </div>
              </div>

              {isAsaj && (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Waktu Mulai (Khusus Sesi)
                    </label>
                    <input
                      type="time"
                      value={schWaktuMulai}
                      onChange={(e) => setSchWaktuMulai(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Durasi (Menit)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={360}
                      step={5}
                      value={schDurasi}
                      onChange={(e) => setSchDurasi(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Untuk Tingkat</label>
                <select
                  value={schTingkat}
                  onChange={(e) => {
                    const nextVal =
                      e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as Tingkat);
                    setSchTingkat(nextVal);
                  }}
                  disabled={editingScheduleId !== null || event.jenis === 'ASAJ'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm disabled:bg-slate-100 dark:border-slate-700"
                >
                  {editingScheduleId === null && event.jenis !== 'ASAJ' && (
                    <option value="ALL">Semua Tingkat (7, 8, 9)</option>
                  )}
                  {availableLevels.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Tingkat {lvl} saja
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Mata Pelajaran</label>
                <input
                  type="text"
                  list="schedule-subject-suggestions"
                  value={schMapel}
                  onChange={(e) => handleScheduleMapelChange(e.target.value)}
                  placeholder={
                    editingScheduleId === null &&
                    subjectConfigs.length > 0 &&
                    unscheduledSubjectNames.length === 0
                      ? 'Semua mapel sudah masuk jadwal'
                      : 'Pilih atau ketik nama mapel...'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                  required
                />
                <datalist id="schedule-subject-suggestions">
                  {subjectOptionsForForm.map((sub) => (
                    <option key={sub} value={sub} />
                  ))}
                </datalist>
                {editingScheduleId === null && subjectConfigs.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {unscheduledSubjectNames.length > 0
                      ? `Tersedia ${unscheduledSubjectNames.length} mapel yang belum masuk jadwal.`
                      : 'Seluruh mata pelajaran untuk tingkat ini sudah masuk jadwal.'}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/70">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Aturan Kelas Berlaku (Otomatis dari Input Mapel):
                </div>
                {matchedSubjectRules.length === 0 ? (
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    Ketik/pilih mata pelajaran untuk melihat aturan kelas dari menu Input Mata Pelajaran.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1">
                    {matchedSubjectRules.map((r) => (
                      <div key={r.tingkat} className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                        <span className="font-mono-num font-semibold">Tingkat {r.tingkat}:</span>
                        <span className={r.configured ? 'font-bold text-indigo-700' : 'text-slate-400 italic'}>
                          {r.label}
                        </span>
                      </div>
                    ))}
                    {matchedSubjectRules.some((r) => !r.configured) && (
                      <p className="mt-1 border-t border-slate-200 pt-1 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        Tingkat yang kosong tidak akan dibuatkan jadwal (hanya tingkat yang terdaftar di Input Mapel).
                      </p>
                    )}
                  </div>
                )}
              </div>

              {editingScheduleId !== null && editingScheduleJamKeOrig === 1 && (
                <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-slate-800 dark:text-slate-200">
                  <label className="flex items-start gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={schFollowSameDay}
                      onChange={(e) => setSchFollowSameDay(e.target.checked)}
                      className="mt-0.5 accent-blue-900"
                    />
                    <span>
                      Ubah hari/tanggal Jam ke-1 otomatis mengikutkan Jam ke-2 &amp; ke-3 di hari yang sama.
                    </span>
                  </label>
                  {schFollowSameDay && (
                    <label className="ml-5 flex items-start gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={schSyncAllLevelsOnDate}
                        onChange={(e) => setSchSyncAllLevelsOnDate(e.target.checked)}
                        className="mt-0.5 accent-blue-900"
                      />
                      <span>Ikutkan juga seluruh tingkat (7, 8, 9) pada tanggal asal tersebut.</span>
                    </label>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={schSaving}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {schSaving
                  ? 'Menyimpan...'
                  : editingScheduleId !== null
                  ? 'Perbarui Jadwal'
                  : 'Simpan Jadwal'}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-indigo-700" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Detail Jadwal Ujian ({filteredSchedules.length} sesi)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={filterTanggal}
                  onChange={(e) => setFilterTanggal(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700"
                >
                  <option value="ALL">Semua Tanggal ({uniqueScheduleDates.length} hari)</option>
                  {uniqueScheduleDates.map(([tgl, h]) => (
                    <option key={tgl} value={tgl}>
                      {h}, {tgl}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewMode('matrix')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold ${
                      viewMode === 'matrix'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Matrix Tanggal
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold ${
                      viewMode === 'list'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    Daftar Detail
                  </button>
                </div>

                {schedules.length > 0 && !confirmClearAll && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Kosongkan
                  </button>
                )}
                {confirmClearAll && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs text-rose-900">
                    <span className="font-semibold">Hapus semua?</span>
                    <button
                      type="button"
                      onClick={handleClearAllSchedules}
                      className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-700"
                    >
                      <Check className="h-3 w-3" />
                      Ya
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="inline-flex items-center gap-1 rounded bg-slate-600 px-2 py-0.5 font-semibold text-white hover:bg-slate-700"
                    >
                      <X className="h-3 w-3" />
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </div>

            {filteredSchedules.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada detail jadwal ujian. Tambahkan lewat formulir di samping atau melalui tab Import Excel.
              </div>
            ) : viewMode === 'matrix' ? (
              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-3">Tanggal &amp; Hari</th>
                      <th className="px-3 py-3">Jam</th>
                      <th className="px-3 py-3">Waktu</th>
                      {availableLevels.map((lvl) => (
                        <th key={lvl} className="px-3 py-3">
                          Tingkat {lvl}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {matrixRows.map((row, idx) => {
                      const prevDate = idx > 0 ? matrixRows[idx - 1].tanggal : null;
                      const isFirstDateRow = row.tanggal !== prevDate;
                      return (
                      <tr key={idx} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="px-3 py-2.5">
                          <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100">
                            {formatHariTanggalLong(row.hari, row.tanggal)}
                          </div>
                          {isFirstDateRow && (
                            <div className="mt-1">
                              {editingDayOldDate === row.tanggal ? (
                                <div className="flex flex-wrap items-center gap-1">
                                  <input
                                    type="date"
                                    value={editingDayNewDate}
                                    onChange={(e) => setEditingDayNewDate(e.target.value)}
                                    className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] dark:border-slate-700"
                                  />
                                  <button
                                    type="button"
                                    disabled={dayShiftBusy}
                                    onClick={() => handleShiftDayDate(row.tanggal)}
                                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Check className="h-3 w-3" />
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingDayOldDate(null)}
                                    className="inline-flex items-center gap-1 rounded bg-slate-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-700"
                                  >
                                    <X className="h-3 w-3" />
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDayOldDate(row.tanggal);
                                    setEditingDayNewDate(row.tanggal);
                                  }}
                                  className="mt-1 inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-700"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                  Ubah Tanggal Hari Ini
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono-num">Ke-{row.jamKe}</td>
                        <td className="px-3 py-2.5 font-mono-num text-slate-600 whitespace-nowrap dark:text-slate-400">
                          {row.waktu}
                        </td>
                        {availableLevels.map((lvl) => {
                          const entries = row.byLevel[lvl] ?? [];
                          return (
                            <td key={lvl} className="px-3 py-2.5">
                              {entries.length > 0 ? (
                                <div className="space-y-1.5">
                                  {entries.map((cell) => (
                                    <div
                                      key={cell.id}
                                      className="flex items-start justify-between gap-2 rounded border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-semibold uppercase text-slate-900 dark:text-slate-100">
                                          {cell.mata_ujian}
                                        </div>
                                        <span
                                          className={`mt-0.5 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${targetBadgeStyle(
                                            cell.target_grup
                                          )}`}
                                        >
                                          {formatTargetLabel(cell.target_grup, cell.target_kelas)}
                                        </span>
                                      </div>
                                      <div className="flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => handleEditSchedule(cell)}
                                          className="rounded bg-amber-500 p-1 text-slate-950 hover:bg-amber-400"
                                          title="Edit sesi ini"
                                        >
                                          <Pencil className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteSchedule(cell.id)}
                                          className="rounded bg-rose-600 p-1 text-white hover:bg-rose-700"
                                          title="Hapus sesi ini"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-4 max-h-[500px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5">Tanggal / Hari</th>
                      <th className="px-3 py-2.5">Jam</th>
                      <th className="px-3 py-2.5">Waktu</th>
                      <th className="px-3 py-2.5">Tingkat</th>
                      <th className="px-3 py-2.5">Mata Pelajaran</th>
                      <th className="px-3 py-2.5">Berlaku Untuk</th>
                      <th className="px-3 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredSchedules.map((sc) => (
                      <tr key={sc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="px-3 py-2 whitespace-nowrap font-semibold text-slate-900 dark:text-slate-100">
                          {formatHariTanggalLong(sc.hari, sc.tanggal)}
                        </td>
                        <td className="px-3 py-2 font-mono-num">{sc.jam_ke}</td>
                        <td className="px-3 py-2 font-mono-num whitespace-nowrap">
                          {sc.waktu_mulai} - {sc.waktu_selesai}
                        </td>
                        <td className="px-3 py-2 font-mono-num font-semibold">Tingkat {sc.tingkat}</td>
                        <td className="px-3 py-2 font-semibold uppercase text-slate-900 dark:text-slate-100">{sc.mata_ujian}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${targetBadgeStyle(
                              sc.target_grup
                            )}`}
                          >
                            {formatTargetLabel(sc.target_grup, sc.target_kelas)}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEditSchedule(sc)}
                            className="mr-1 rounded bg-amber-500 p-1.5 text-slate-950 hover:bg-amber-400"
                            title="Edit jadwal"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSchedule(sc.id)}
                            className="rounded bg-rose-600 p-1.5 text-white hover:bg-rose-700"
                            title="Hapus jadwal"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: IMPORT EXCEL & TEMPLATE ==================== */}
      {activeTab === 'import' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Step A: Template Download */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-6 text-slate-900 lg:col-span-5 dark:text-slate-100">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                1. Template Excel Jadwal Ujian
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Gunakan file template resmi agar format tanggal, jam, tingkat, dan kelas berlaku terbaca akurat tanpa error.
              </p>

              <button
                type="button"
                onClick={() => api.downloadScheduleExcelTemplate()}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Download className="h-4 w-4" />
                Download Template_Import_Jadwal_Ujian.xlsx
              </button>

              <div className="mt-4 rounded-lg border border-emerald-200 bg-white p-3.5 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <div className="font-bold text-slate-900 dark:text-slate-100">Struktur Kolom Baris 1:</div>
                <ul className="mt-2 space-y-1.5">
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Tanggal:</span> <code className="font-mono-num text-indigo-700">YYYY-MM-DD</code> atau <code className="font-mono-num text-indigo-700">DD/MM/YYYY</code>
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Hari:</span> Senin–Sabtu (boleh dikosongkan, otomatis dari Tanggal)
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Jam Ke &amp; Waktu Mulai:</span> contoh <code className="font-mono-num text-indigo-700">1</code> &amp; <code className="font-mono-num text-indigo-700">07:30</code>
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Durasi (Menit):</span> angka menit (contoh: <code className="font-mono-num text-indigo-700">90</code>)
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Tingkat:</span> isi <code className="font-mono-num text-indigo-700">7</code>, <code className="font-mono-num text-indigo-700">8</code>, <code className="font-mono-num text-indigo-700">9</code>, atau <code className="font-mono-num text-indigo-700">SEMUA</code>
                  </li>
                  <li>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Berlaku Untuk:</span> isi <code className="font-mono-num text-indigo-700">SEMUA</code>, <code className="font-mono-num text-indigo-700">REGULER</code>, <code className="font-mono-num text-indigo-700">KHUSUS</code>, atau daftar kelas dipisah koma (contoh: <code className="font-mono-num text-indigo-700">7H, 7I</code>)
                  </li>
                </ul>
              </div>
            </div>

            {/* Step B: Upload Form */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <Upload className="h-5 w-5 text-indigo-700" />
                2. Upload File Excel Jadwal (.xlsx / .xls)
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Setiap baris jadwal yang valid juga otomatis mendaftarkan konfigurasi Mata Pelajaran &amp; Kelas Berlakunya.
              </p>

              <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition-colors hover:border-blue-800 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/70">
                <Upload className="h-8 w-8 text-indigo-700" />
                <span className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {importBusy
                    ? 'Memproses file Excel...'
                    : importFilename || 'Klik untuk memilih file Excel jadwal (.xlsx / .xls)'}
                </span>
                <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Mendukung sheet Jadwal Ujian sesuai template
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => handleSelectExcelFile(e.target.files?.[0])}
                  className="hidden"
                />
              </label>

              <label className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={importReplaceExisting}
                  onChange={(e) => setImportReplaceExisting(e.target.checked)}
                  className="accent-blue-900"
                />
                Hapus dan ganti seluruh jadwal lama pada event ini saat menyimpan hasil import
              </label>
            </div>
          </div>

          {/* Preview Table */}
          {importPreview && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Pratinjau Hasil Validasi Excel ({importPreview.rows.length} entri)
                  </h3>
                  <div className="mt-1 flex flex-wrap gap-4 text-xs">
                    <span className="font-semibold text-emerald-700">
                      Valid: {importPreview.validCount} baris
                    </span>
                    <span
                      className={`font-semibold ${
                        importPreview.errorCount > 0 ? 'text-red-700' : 'text-slate-500'
                      }`}
                    >
                      Error: {importPreview.errorCount} baris
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={importBusy || importPreview.validCount === 0}
                  onClick={handleCommitExcelImport}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {importBusy
                    ? 'Menyimpan...'
                    : `Simpan ${importPreview.validCount} Jadwal Valid ke Database`}
                </button>
              </div>

              <div className="mt-4 max-h-[440px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5">Baris</th>
                      <th className="px-3 py-2.5">Tanggal &amp; Hari</th>
                      <th className="px-3 py-2.5">Jam &amp; Waktu</th>
                      <th className="px-3 py-2.5">Tingkat</th>
                      <th className="px-3 py-2.5">Mata Pelajaran</th>
                      <th className="px-3 py-2.5">Berlaku Untuk</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importPreview.rows.map((r, idx) => (
                      <tr
                        key={`${r.rowNumber}-${r.tingkat}-${idx}`}
                        className={r.isValid ? 'bg-white' : 'bg-red-50/60'}
                      >
                        <td className="px-3 py-2 font-mono-num text-slate-500 dark:text-slate-400">#{r.rowNumber}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-mono-num font-semibold">{r.tanggal || '-'}</span>{' '}
                          <span className="text-slate-500 dark:text-slate-400">({r.hari ?? '-'})</span>
                        </td>
                        <td className="px-3 py-2 font-mono-num whitespace-nowrap">
                          Jam {r.jam_ke} · {r.waktu_mulai}–{r.waktu_selesai}
                        </td>
                        <td className="px-3 py-2 font-mono-num font-semibold">
                          {r.tingkat ? `Tingkat ${r.tingkat}` : '-'}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                          {r.mata_ujian || '-'}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${targetBadgeStyle(
                              r.target_grup
                            )}`}
                          >
                            {formatTargetLabel(r.target_grup, r.target_kelas)}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {r.isValid ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Siap Impor
                            </span>
                          ) : (
                            <div className="space-y-0.5 text-red-700">
                              {r.errors.map((err, ei) => (
                                <div key={ei}>{err}</div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
