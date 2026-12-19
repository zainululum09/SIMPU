import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  LayoutGrid,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Table2,
  XCircle,
} from 'lucide-react';
import type { DistributionResult, ExamEvent, Room, RoomSeatingPlan, Student } from '../../../shared/types';
import { formatRoomCodeTwoDigits } from '../../../shared/validation';
import { api } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';
import { matchesStudentQuery, QuickStudentSearchBar } from '../QuickStudentSearchBar';
import { RekapSkenarioView } from '../RekapSkenarioView';
import type { ClassStatRow } from './Step5ClassesView';

interface Step6DistributionViewProps {
  event: ExamEvent;
  students?: Student[];
  rooms?: Room[];
  classes?: ClassStatRow[];
  distribution: DistributionResult | null;
  seatingPlans: RoomSeatingPlan[];
  onRefresh: () => Promise<void>;
  onGoToStep5: () => void;
  onNextStep: () => void;
}

export const Step6DistributionView: React.FC<Step6DistributionViewProps> = ({
  event,
  students = [],
  rooms = [],
  classes = [],
  distribution,
  seatingPlans,
  onRefresh,
  onGoToStep5,
  onNextStep,
}) => {
  const [activeTab, setActiveTab] = useState<'summary' | 'skenario' | 'denah'>('summary');
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastAttemptError, setLastAttemptError] = useState<DistributionResult | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [overrideRows, setOverrideRows] = useState<string>('');
  const [overrideCols, setOverrideCols] = useState<string>('');
  const [applyingAllLayout, setApplyingAllLayout] = useState(false);
  const [layoutMessage, setLayoutMessage] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [roomFilter, setRoomFilter] = useState('ALL');

  useEffect(() => {
    if (seatingPlans.length > 0 && (!selectedRoomId || !seatingPlans.some((p) => p.roomId === selectedRoomId))) {
      setSelectedRoomId(seatingPlans[0].roomId);
    }
  }, [seatingPlans, selectedRoomId]);

  const isAsaj = event.jenis === 'ASAJ';
  const currentPlan = seatingPlans.find((p) => p.roomId === selectedRoomId) ?? seatingPlans[0] ?? null;
  const isSinglePerDesk = Boolean(currentPlan?.singlePerDesk) || isAsaj;

  useEffect(() => {
    if (currentPlan) {
      setOverrideRows(String(currentPlan.rows));
      setOverrideCols(String(currentPlan.cols));
    }
  }, [currentPlan?.roomId, currentPlan?.rows, currentPlan?.cols]);

  const participantLocations = useMemo(() => {
    const list: Array<{
      student: Student;
      roomId: number;
      roomName: string;
      row: number;
      mejaNo: number;
      kursiNo: 1 | 2;
    }> = [];
    for (const plan of seatingPlans) {
      for (const desk of plan.desks) {
        for (const seat of desk.seats) {
          if (seat.student) {
            list.push({
              student: seat.student,
              roomId: plan.roomId,
              roomName: plan.roomName,
              row: desk.row,
              mejaNo: desk.mejaNo,
              kursiNo: seat.kursiNo,
            });
          }
        }
      }
    }
    return list;
  }, [seatingPlans]);

  const uniqueClasses = useMemo(() => {
    if (distribution) {
      return distribution.classReports
        .map((c) => c.kelas)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    return Array.from(new Set(participantLocations.map((p) => p.student.kelas))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [distribution, participantLocations]);

  const hasActiveFilter =
    searchTerm.trim().length > 0 || classFilter !== 'ALL' || roomFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setClassFilter('ALL');
    setRoomFilter('ALL');
  };

  const matchedLocations = useMemo(() => {
    return participantLocations.filter((loc) => {
      if (classFilter !== 'ALL' && loc.student.kelas !== classFilter) return false;
      if (roomFilter !== 'ALL' && String(loc.roomId) !== roomFilter) return false;
      return matchesStudentQuery(loc.student, searchTerm);
    });
  }, [participantLocations, classFilter, roomFilter, searchTerm]);

  const matchedStudentIds = useMemo(
    () => new Set(matchedLocations.map((m) => m.student.id)),
    [matchedLocations]
  );

  const matchedCountByRoom = useMemo(() => {
    const map = new Map<number, number>();
    for (const loc of matchedLocations) {
      map.set(loc.roomId, (map.get(loc.roomId) ?? 0) + 1);
    }
    return map;
  }, [matchedLocations]);

  const matchedCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const loc of matchedLocations) {
      map.set(loc.student.kelas, (map.get(loc.student.kelas) ?? 0) + 1);
    }
    return map;
  }, [matchedLocations]);

  const filteredRoomReports = useMemo(() => {
    if (!distribution) return [];
    if (!hasActiveFilter) return distribution.roomReports;
    return distribution.roomReports.filter((rr) => (matchedCountByRoom.get(rr.roomId) ?? 0) > 0);
  }, [distribution, hasActiveFilter, matchedCountByRoom]);

  const filteredClassReports = useMemo(() => {
    if (!distribution) return [];
    if (!hasActiveFilter) return distribution.classReports;
    return distribution.classReports.filter((cr) => (matchedCountByClass.get(cr.kelas) ?? 0) > 0);
  }, [distribution, hasActiveFilter, matchedCountByClass]);

  const handleJumpToRoomDenah = (roomId: number) => {
    setSelectedRoomId(roomId);
    setActiveTab('denah');
  };

  const handleRunDistribution = async (newSeed?: number, allowFlexible = false) => {
    setLoading(true);
    setLastAttemptError(null);
    try {
      const seed = newSeed ?? Math.floor(100000 + Math.random() * 899999);
      const res = await api.runDistribution(event.id, seed, allowFlexible);
      if (!res.success) {
        setLastAttemptError(res);
      } else {
        await onRefresh();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmResetAndRerun = async () => {
    setConfirmResetOpen(false);
    const nextSeed = Math.floor(100000 + Math.random() * 899999);
    await handleRunDistribution(nextSeed, false);
  };

  const handleSaveLayoutOverride = async () => {
    if (!currentPlan) return;
    const r = parseInt(overrideRows, 10);
    const c = parseInt(overrideCols, 10);
    const minCols = isSinglePerDesk ? 1 : 2;
    if (isNaN(r) || isNaN(c) || r < 1 || c < minCols) return;
    setLayoutMessage(null);
    await api.updateRoomLayout(event.id, currentPlan.roomId, r, c);
    await onRefresh();
    setLayoutMessage(
      isSinglePerDesk
        ? `Layout ${r} baris × ${c} meja (1 peserta/meja) diterapkan untuk ${currentPlan.roomName}.`
        : `Layout ${r} baris × ${c} kursi diterapkan untuk ${currentPlan.roomName}.`
    );
  };

  const handleSaveLayoutOverrideAll = async () => {
    const r = parseInt(overrideRows, 10);
    const c = parseInt(overrideCols, 10);
    const minCols = isSinglePerDesk ? 1 : 2;
    if (isNaN(r) || isNaN(c) || r < 1 || c < minCols) return;
    setApplyingAllLayout(true);
    setLayoutMessage(null);
    try {
      await api.updateAllRoomLayouts(event.id, r, c);
      await onRefresh();
      setLayoutMessage(
        isSinglePerDesk
          ? `Layout ${r} baris × ${c} meja (1 peserta/meja) berhasil diterapkan ke semua ruangan.`
          : `Layout ${r} baris × ${c} kursi berhasil diterapkan ke semua ruangan.`
      );
    } finally {
      setApplyingAllLayout(false);
    }
  };

  const handleResetLayoutAuto = async () => {
    if (!currentPlan) return;
    setLayoutMessage(null);
    await api.updateRoomLayout(event.id, currentPlan.roomId, null, null);
    await onRefresh();
    setLayoutMessage(`Layout ${currentPlan.roomName} dikembalikan ke pengaturan otomatis.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isAsaj
              ? 'Langkah 6: Distribusi Peserta & Denah ASAJ (1 Meja 1 Peserta)'
              : 'Langkah 6: Distribusi Peserta & Denah Zigzag'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isAsaj
              ? 'Khusus ASAJ: peserta ditempatkan berurutan berdasarkan Nomor Peserta ke setiap ruangan (1 meja untuk 1 peserta) dengan pola meja zigzag.'
              : 'Menyusun tepat 2 kelas berbeda tingkat per ruangan dengan pemecahan kelas mendekati 50:50, pemisahan Santri dan Reguler, penyeimbangan paritas L/P, dan pasangan meja beda kelas ber-JK sama.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!distribution ? (
            <button
              type="button"
              onClick={() => handleRunDistribution(event.distribution_seed || 202612, false)}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
              {loading ? 'Memproses Distribusi...' : 'Proses Distribusi Peserta'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                {loading ? 'Memproses Ulang...' : 'Reset & Ulangi Distribusi'}
              </button>
              <button
                type="button"
                onClick={onNextStep}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
              >
                Lanjut ke Langkah 7: Jadwal Ujian
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Animated Loading Banner during Distribution / Layout Processing */}
      {(loading || applyingAllLayout) && (
        <div className="relative overflow-hidden rounded-xl border border-indigo-200 bg-indigo-50 p-5 text-indigo-950">
          <div className="relative flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-indigo-950">
                {applyingAllLayout
                  ? 'Menerapkan tata letak meja ke semua ruangan...'
                  : isAsaj
                  ? 'Sedang memproses distribusi ASAJ (urut Nomor Peserta & 1 meja 1 peserta)...'
                  : 'Sedang memproses distribusi ruangan & denah tempat duduk zigzag...'}
              </div>
              <p className="mt-0.5 text-xs text-indigo-700">
                Mohon tunggu sebentar, sistem sedang menghitung komposisi ruang dan menyusun peta meja peserta.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Error / Fallback Report */}
      {lastAttemptError && !lastAttemptError.success && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-950">
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
            <div className="flex-1">
              <h2 className="text-base font-bold text-rose-950">
                Distribusi Tidak Dapat Diproses dengan Aturan Ketat
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-rose-800">
                {lastAttemptError.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
              {lastAttemptError.suggestions.length > 0 && (
                <div className="mt-3 text-xs font-medium text-rose-700">
                  Saran: {lastAttemptError.suggestions.join(' ')}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {lastAttemptError.needsFlexibleOption && (
                  <button
                    type="button"
                    onClick={() => handleRunDistribution(undefined, true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Opsi (a): Izinkan Mode Fleksibel (1× / 3× per Kelas)
                  </button>
                )}
                <button
                  type="button"
                  onClick={onGoToStep5}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Opsi (b): Ubah Penandaan Reguler &amp; Santri
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {!distribution && !lastAttemptError && !loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Shuffle className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
            {isAsaj ? 'Siap Menjalankan Distribusi ASAJ' : 'Siap Menjalankan Distribusi Ruangan'}
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600 dark:text-slate-400">
            {isAsaj
              ? 'Klik tombol Proses Distribusi Peserta di atas untuk menempatkan seluruh peserta berurutan menurut Nomor Peserta (1 meja untuk 1 peserta).'
              : 'Klik tombol Proses Distribusi Peserta di atas untuk menempatkan peserta secara acak terkendali (seeded) sekaligus membentuk penomoran meja zigzag.'}
          </p>
        </div>
      )}

      {distribution && (
        <>
          {/* Warnings for Odd Totals */}
          {distribution.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Catatan Penanganan Total Peserta Ganjil ({distribution.warnings.length} ruangan):
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-xs text-amber-900">
                {distribution.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Quick Student Search Filter Bar above Distribution Lists */}
          <QuickStudentSearchBar
            query={searchTerm}
            onQueryChange={setSearchTerm}
            placeholder="Cari cepat peserta di distribusi: nama, no. peserta, NISN, atau kelas..."
            matchCount={matchedLocations.length}
            totalCount={participantLocations.length}
            hasActiveFilter={hasActiveFilter}
            onResetFilters={resetFilters}
            ariaLabel="Pencarian cepat peserta pada distribusi ruangan"
          >
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter kelas"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <option value="ALL">Semua Kelas ({uniqueClasses.length})</option>
              {uniqueClasses.map((k) => (
                <option key={k} value={k}>
                  Kelas {k}
                </option>
              ))}
            </select>

            <select
              value={roomFilter}
              onChange={(e) => {
                const val = e.target.value;
                setRoomFilter(val);
                if (val !== 'ALL') {
                  setSelectedRoomId(Number(val));
                }
              }}
              aria-label="Filter ruangan"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <option value="ALL">Semua Ruangan ({distribution.roomReports.length})</option>
              {distribution.roomReports.map((rr) => (
                <option key={rr.roomId} value={String(rr.roomId)}>
                  {rr.roomName}
                </option>
              ))}
            </select>
          </QuickStudentSearchBar>

          {/* Quick Participant Locator Panel when filter is active */}
          {hasActiveFilter && (
            <div className="rounded-xl border border-indigo-200 bg-white p-4 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Hasil Pencarian Peserta ({' '}
                  <span className="font-mono-num text-indigo-700">{matchedLocations.length}</span> )
                </div>
                {matchedLocations.length > 50 && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Menampilkan 50 peserta pertama. Persempit kata kunci untuk hasil lebih spesifik.
                  </span>
                )}
              </div>

              {matchedLocations.length === 0 ? (
                <div className="py-5 text-center text-sm text-slate-500 dark:text-slate-400">
                  Tidak ada peserta ujian yang cocok dengan filter pencarian.{' '}
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="ml-1 inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset filter
                  </button>
                </div>
              ) : (
                <div className="mt-2.5 max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2">No. Peserta</th>
                        <th className="px-3 py-2">Nama Peserta</th>
                        <th className="px-3 py-2">Kelas</th>
                        <th className="px-3 py-2">JK</th>
                        <th className="px-3 py-2">Ruangan</th>
                        <th className="px-3 py-2">Posisi Duduk</th>
                        <th className="px-3 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {matchedLocations.slice(0, 50).map((loc) => (
                        <tr key={loc.student.id} className="hover:bg-indigo-50/40">
                          <td className="px-3 py-2 font-mono-num font-bold text-indigo-700">
                            {loc.student.nomor_peserta ?? '-'}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{loc.student.nama}</td>
                          <td className="px-3 py-2 font-mono-num">{loc.student.kelas}</td>
                          <td className="px-3 py-2">{loc.student.jk}</td>
                          <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{loc.roomName}</td>
                          <td className="px-3 py-2 font-mono-num text-slate-600 dark:text-slate-400">
                            {isSinglePerDesk
                              ? `Baris ${loc.row} · Meja ${String(loc.mejaNo).padStart(2, '0')} (1 Peserta)`
                              : `Baris ${loc.row} · Meja ${String(loc.mejaNo).padStart(2, '0')} · Kursi ${loc.kursiNo}`}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleJumpToRoomDenah(loc.roomId)}
                              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                            >
                              <MapPin className="h-3 w-3" />
                              Lihat di Denah
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Segmented Tab */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'summary'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <ClipboardCheck className="h-4 w-4" />
                Hasil &amp; Checklist Validasi ({filteredRoomReports.length}
                {hasActiveFilter ? `/${distribution.roomReports.length}` : ''} Ruang)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('skenario')}
                className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'skenario'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-4 w-4" />
                Matriks Skenario Ruang
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('denah')}
                className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'denah'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
                {isAsaj ? 'Denah Tempat Duduk (1 Meja 1 Peserta)' : 'Denah Tempat Duduk Zigzag'}
              </button>
            </div>

            <div className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
              {isAsaj ? 'Mode ASAJ: Urut No. Peserta' : `Seed: ${distribution.seed}`}
            </div>
          </div>

          {activeTab === 'skenario' ? (
            <RekapSkenarioView
              event={event}
              students={students}
              rooms={rooms}
              classes={classes}
              distribution={distribution}
              onRefresh={onRefresh}
              embedded
            />
          ) : activeTab === 'summary' ? (
            <div className="space-y-6">
              {/* Per-room distribution table */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isAsaj
                      ? 'Tabel Distribusi ASAJ per Ruangan (Urut Nomor Peserta)'
                      : 'Tabel Distribusi & Checklist Validasi per Ruangan'}
                  </h2>
                  {hasActiveFilter && (
                    <span className="text-xs font-medium text-indigo-700">
                      Menampilkan {filteredRoomReports.length} dari {distribution.roomReports.length} ruangan
                    </span>
                  )}
                </div>
                {filteredRoomReports.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Tidak ada ruangan yang memuat peserta sesuai filter pencarian.
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-3">Ruang</th>
                        <th className="px-3 py-3">{isAsaj ? 'Mode' : 'Grup'}</th>
                        <th className="px-3 py-3">{isAsaj ? 'Rincian Kelas' : 'Komposisi 2 Kelas'}</th>
                        <th className="px-3 py-3 text-right">Terisi / Kapasitas</th>
                        <th className="px-3 py-3 text-right">L</th>
                        <th className="px-3 py-3 text-right">P</th>
                        {isAsaj ? (
                          <th className="px-3 py-3">Validasi Aturan ASAJ</th>
                        ) : (
                          <>
                            <th className="px-3 py-3">2 Tingkat Beda</th>
                            <th className="px-3 py-3">Tidak Campur</th>
                            <th className="px-3 py-3">Paritas JK</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredRoomReports.map((rr) => {
                        const roomMatchCount = matchedCountByRoom.get(rr.roomId) ?? 0;
                        return (
                        <tr key={rr.roomId} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                          <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">
                            <div className="flex items-center gap-2">
                              <span>{rr.roomName}</span>
                              {hasActiveFilter && roomMatchCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleJumpToRoomDenah(rr.roomId)}
                                  className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-indigo-800 hover:bg-indigo-200"
                                  title="Lihat posisi peserta di denah ruangan ini"
                                >
                                  {roomMatchCount} cocok
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            {isAsaj ? (
                              <span className="font-bold text-indigo-700">ASAJ</span>
                            ) : (
                              <span
                                className={`font-bold ${
                                  rr.grup === 'KHUSUS' ? 'text-violet-700' : 'text-indigo-700'
                                }`}
                              >
                                {rr.grup === 'KHUSUS' ? 'Khusus' : 'Reguler'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono-num">
                            {rr.classes.map((c) => `${c.kelas} (${c.count})`).join(' + ')}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num font-semibold">
                            <span className={rr.isWithinCapacity ? 'text-slate-900' : 'text-red-700'}>
                              {rr.totalPeserta}
                            </span>{' '}
                            <span className="text-slate-400">/ {rr.kapasitas}</span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-num">{rr.countL}</td>
                          <td className="px-3 py-2.5 text-right font-mono-num">{rr.countP}</td>
                          {isAsaj ? (
                            <td className="px-3 py-2.5">
                              {rr.isWithinCapacity ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Urut No. Peserta · 1 Meja 1 Peserta
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                  <XCircle className="h-3.5 w-3.5" /> Melebihi Kapasitas
                                </span>
                              )}
                            </td>
                          ) : (
                            <>
                              <td className="px-3 py-2.5">
                                {rr.isExactTwoDifferentLevels ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Ya
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                    <XCircle className="h-3.5 w-3.5" /> Tidak
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5">
                                {rr.isNoMixedKhususReguler ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Aman
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                    <XCircle className="h-3.5 w-3.5" /> Campur
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5">
                                {!rr.isParityValid ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                    <XCircle className="h-3.5 w-3.5" /> L/P Ganjil
                                  </span>
                                ) : rr.isOddTotalWarning ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                    <AlertTriangle className="h-3.5 w-3.5" /> 1 Meja Tunggal
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Genap-Genap
                                  </span>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </div>

              {/* Per-class distribution summary */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isAsaj
                      ? 'Sebaran Ruangan per Kelas (Berdasarkan Urutan Nomor Peserta)'
                      : 'Verifikasi Pola Round-Robin (Setiap Kelas Muncul di Tepat 2 Ruangan)'}
                  </h2>
                  {hasActiveFilter && (
                    <span className="text-xs font-medium text-indigo-700">
                      Menampilkan {filteredClassReports.length} dari {distribution.classReports.length} kelas
                    </span>
                  )}
                </div>
                {filteredClassReports.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Tidak ada kelas yang cocok dengan filter pencarian.
                  </div>
                ) : (
                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredClassReports.map((cr) => {
                      const classMatchCount = matchedCountByClass.get(cr.kelas) ?? 0;
                      return (
                        <div
                          key={cr.kelas}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                            cr.isKhusus
                              ? 'border-violet-200 bg-violet-50/60 text-slate-900'
                              : 'border-slate-200 bg-slate-50/70 text-slate-900'
                          }`}
                        >
                          <div>
                            <span className="font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
                              {cr.kelas}
                            </span>{' '}
                            <span
                              className={`font-semibold ${
                                cr.isKhusus ? 'text-violet-700' : 'text-sky-700'
                              }`}
                            >
                              · {cr.isKhusus ? 'Khusus' : 'Reguler'}
                            </span>
                            {hasActiveFilter && classMatchCount > 0 && (
                              <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-amber-900">
                                {classMatchCount} cocok
                              </span>
                            )}
                            <div className="mt-0.5 text-slate-600 dark:text-slate-400">
                              {cr.roomNames.join(', ')}
                            </div>
                          </div>
                          {isAsaj ? (
                            <span className="inline-flex items-center gap-1 font-mono-num font-bold text-emerald-700">
                              <CheckCircle2 className="h-4 w-4" />
                              {cr.occurrenceCount} Ruang
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 font-mono-num font-bold ${
                                cr.isExactTwoRooms ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {cr.isExactTwoRooms ? (
                                <CheckCircle2 className="h-4 w-4" />
                              ) : (
                                <AlertTriangle className="h-4 w-4" />
                              )}
                              {cr.occurrenceCount}×
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* DENAH TEMPAT DUDUK ZIGZAG */
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Pilih Ruangan:</label>
                  <select
                    value={currentPlan?.roomId ?? ''}
                    onChange={(e) => setSelectedRoomId(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:text-slate-100"
                  >
                    {seatingPlans.map((p) => (
                      <option key={p.roomId} value={p.roomId}>
                        {p.roomName} ({p.totalPeserta}/{p.kapasitas} peserta)
                      </option>
                    ))}
                  </select>
                </div>

                {currentPlan && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Saran sistem:{' '}
                      <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                        {currentPlan.suggestedRows} baris ×{' '}
                        {isSinglePerDesk
                          ? `${currentPlan.suggestedCols} meja`
                          : `${currentPlan.suggestedCols} kursi`}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <label className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                      Baris:
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={overrideRows}
                        onChange={(e) => setOverrideRows(e.target.value)}
                        className="w-14 rounded border border-slate-300 px-2 py-1 font-mono-num focus:border-indigo-600 focus:outline-none dark:border-slate-700"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                      {isSinglePerDesk ? 'Meja/Baris:' : 'Kursi/Baris (genap):'}
                      <input
                        type="number"
                        min={isSinglePerDesk ? 1 : 2}
                        max={isSinglePerDesk ? 10 : 16}
                        step={isSinglePerDesk ? 1 : 2}
                        value={overrideCols}
                        onChange={(e) => setOverrideCols(e.target.value)}
                        className="w-14 rounded border border-slate-300 px-2 py-1 font-mono-num focus:border-indigo-600 focus:outline-none dark:border-slate-700"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveLayoutOverride}
                      disabled={applyingAllLayout}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Terapkan Layout
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveLayoutOverrideAll}
                      disabled={applyingAllLayout}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {applyingAllLayout ? 'Menerapkan...' : 'Terapkan ke Semua Ruangan'}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetLayoutAuto}
                      disabled={applyingAllLayout}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-600 px-3 py-1.5 font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Otomatis
                    </button>
                  </div>
                )}
              </div>

              {layoutMessage && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{layoutMessage}</span>
                </div>
              )}

              {hasActiveFilter && matchedLocations.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-950">
                  <span className="font-semibold text-indigo-900">Peserta cocok di ruangan:</span>
                  {seatingPlans
                    .filter((p) => (matchedCountByRoom.get(p.roomId) ?? 0) > 0)
                    .map((p) => {
                      const count = matchedCountByRoom.get(p.roomId) ?? 0;
                      const isCurrent = currentPlan?.roomId === p.roomId;
                      return (
                        <button
                          key={p.roomId}
                          type="button"
                          onClick={() => setSelectedRoomId(p.roomId)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                            isCurrent
                              ? 'bg-indigo-600 text-white font-bold shadow-xs'
                              : 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100'
                          }`}
                        >
                          <MapPin className="h-3 w-3" />
                          {p.roomName} (<span className="font-mono-num">{count}</span>)
                        </button>
                      );
                    })}
                </div>
              )}

              {currentPlan && (
                <div className="mt-5">
                  <div className="mx-auto mb-5 max-w-md rounded-lg border border-slate-300 bg-slate-100 py-2.5 text-center text-xs font-bold tracking-wide text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    DEPAN KELAS / MEJA PENGAWAS &amp; PAPAN TULIS
                  </div>

                  {/* Zigzag Grid */}
                  <div className="space-y-3 overflow-x-auto pb-2">
                    {Array.from({ length: currentPlan.rows }, (_, rIdx) => {
                      const rowNum = rIdx + 1;
                      const isLTR = rowNum % 2 === 1;
                      const rowDesks = currentPlan.desks
                        .filter((d) => d.row === rowNum)
                        .sort((a, b) => a.deskCol - b.deskCol);

                      if (rowDesks.length === 0) return null;

                      const roomCode = formatRoomCodeTwoDigits(currentPlan.roomName);

                      return (
                        <div key={rowNum} className="flex items-center gap-3">
                          <div className="flex w-24 shrink-0 items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            <span className="font-mono-num">Baris {rowNum}</span>
                            {isLTR ? (
                              <ArrowRight className="h-3.5 w-3.5 text-indigo-600" />
                            ) : (
                              <ArrowLeft className="h-3.5 w-3.5 text-violet-600" />
                            )}
                          </div>

                          <div
                            className="grid flex-1 gap-3"
                            style={{
                              gridTemplateColumns: `repeat(${currentPlan.desksPerRow}, minmax(${
                                isSinglePerDesk ? '155px' : '200px'
                              }, 1fr))`,
                            }}
                          >
                            {Array.from({ length: currentPlan.desksPerRow }, (_, cIdx) => {
                              const dCol = cIdx + 1;
                              const desk = rowDesks.find((d) => d.deskCol === dCol);
                              if (!desk) {
                                return (
                                  <div
                                    key={dCol}
                                    className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-3 text-center text-xs text-slate-400 dark:border-slate-700"
                                  >
                                    Meja Kosong
                                  </div>
                                );
                              }

                              const visualSeats = [...desk.seats].sort((a, b) => a.col - b.col);
                              const mejaCode = String(desk.mejaNo).padStart(2, '0');

                              if (isSinglePerDesk) {
                                const seat = visualSeats[0];
                                const st = seat?.student;
                                const isSearchMatch =
                                  hasActiveFilter && st ? matchedStudentIds.has(st.id) : false;
                                const isDimmed = hasActiveFilter && (!st || !isSearchMatch);

                                return (
                                  <div
                                    key={desk.mejaNo}
                                    className={`overflow-hidden rounded-lg border border-slate-300 bg-white transition-opacity ${
                                      isSearchMatch
                                        ? 'ring-2 ring-indigo-600'
                                        : isDimmed
                                        ? 'opacity-45'
                                        : ''
                                    }`}
                                  >
                                    <div className="flex items-center justify-between border-b border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-950">
                                      <span className="font-mono-num">
                                        R.{roomCode} - {mejaCode}
                                      </span>
                                      <span className="text-[11px] font-semibold text-indigo-700">
                                        ASAJ
                                      </span>
                                    </div>
                                    <div className={`p-3 text-center ${isSearchMatch ? 'bg-indigo-50' : ''}`}>
                                      {st ? (
                                        <>
                                          <div className="font-mono-num text-base font-bold text-slate-950">
                                            {st.nomor_peserta ?? '-'}
                                          </div>
                                          <div
                                            className="mt-0.5 truncate text-xs font-bold uppercase text-slate-800 dark:text-slate-200"
                                            title={st.nama}
                                          >
                                            {st.nama}
                                          </div>
                                          <div className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                            {st.kelas} · {st.jk}
                                          </div>
                                        </>
                                      ) : (
                                        <div className="py-2 text-xs font-bold text-slate-400">
                                          KOSONG
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={desk.mejaNo}
                                  className={`overflow-hidden rounded-lg border ${
                                    desk.isSingleOccupant
                                      ? 'border-amber-400 bg-amber-50/40'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  <div
                                    className={`flex items-center justify-between border-b px-2.5 py-1 text-xs font-bold ${
                                      desk.pairGender === 'L'
                                        ? 'border-sky-200 bg-sky-50 text-sky-950'
                                        : 'border-violet-200 bg-violet-50 text-violet-950'
                                    }`}
                                  >
                                    <span className="font-mono-num font-bold">
                                      R.{roomCode} - {mejaCode}
                                    </span>
                                    <span>
                                      {desk.isSingleOccupant
                                        ? `${desk.pairGender} (Tunggal)`
                                        : `${desk.pairGender}-${desk.pairGender}`}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-700">
                                    {visualSeats.map((seat) => {
                                      const isSearchMatch =
                                        hasActiveFilter && seat.student
                                          ? matchedStudentIds.has(seat.student.id)
                                          : false;
                                      const isDimmed =
                                        hasActiveFilter && (!seat.student || !isSearchMatch);

                                      return (
                                        <div
                                          key={seat.kursiNo}
                                          className={`p-2 transition-opacity ${
                                            isSearchMatch
                                              ? 'bg-indigo-50 ring-2 ring-inset ring-indigo-600'
                                              : isDimmed
                                              ? 'opacity-45'
                                              : ''
                                          }`}
                                        >
                                          {seat.student ? (
                                            <>
                                              <div className="font-mono-num text-sm font-bold text-slate-950">
                                                {seat.student.nomor_peserta ?? '-'}
                                              </div>
                                              <div
                                                className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200"
                                                title={seat.student.nama}
                                              >
                                                {seat.student.nama}
                                              </div>
                                              <div className="font-mono-num text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                {seat.student.kelas} · {seat.student.jk}
                                              </div>
                                            </>
                                          ) : (
                                            <div className="flex h-full items-center justify-center py-2 text-xs font-bold text-amber-700">
                                              KOSONG
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset & Ulangi Distribusi?"
        message="Yakin ingin mengacak ulang pembagian peserta ke ruangan dengan seed acak baru? Susunan meja dan ruangan sebelumnya akan diganti."
        confirmLabel="Ya, Ulangi Distribusi"
        danger={false}
        onConfirm={handleConfirmResetAndRerun}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
};
