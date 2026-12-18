import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  Shuffle,
  Table2,
  X,
} from 'lucide-react';
import { buildSkenarioMatrix } from '../../shared/skenario';
import type { DistributionResult, ExamEvent, Room, Student, Tingkat } from '../../shared/types';
import { api, triggerBrowserDownload } from '../api';
import type { ClassStatRow } from './steps/Step5ClassesView';

interface RekapSkenarioViewProps {
  event: ExamEvent | null;
  students: Student[];
  rooms: Room[];
  classes: ClassStatRow[];
  distribution: DistributionResult | null;
  onSelectEvent?: (eventId: number) => Promise<void>;
  onRefresh: (overrideEventId?: number | null) => Promise<void>;
  onGoToStep6?: () => void;
  embedded?: boolean;
}

export const RekapSkenarioView: React.FC<RekapSkenarioViewProps> = ({
  event,
  students,
  rooms,
  classes,
  distribution,
  onRefresh,
  onGoToStep6,
  embedded = false,
}) => {
  const [mode, setMode] = useState<'detail-lp' | 'ringkas'>('detail-lp');
  const [tingkatFilter, setTingkatFilter] = useState<'ALL' | Tingkat>('ALL');
  const [grupFilter, setGrupFilter] = useState<'ALL' | 'REGULER' | 'KHUSUS'>('ALL');
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [selectedKelas, setSelectedKelas] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState<string>('');

  const specialClasses = useMemo(
    () => new Set(classes.filter((c) => c.isKhusus).map((c) => c.kelas)),
    [classes]
  );

  const matrix = useMemo(
    () => buildSkenarioMatrix({ students, rooms, distribution, specialClasses }),
    [students, rooms, distribution, specialClasses]
  );

  const visibleClasses = useMemo(() => {
    if (tingkatFilter === 'ALL') return matrix.classes;
    return matrix.classes.filter((c) => c.tingkat === tingkatFilter);
  }, [matrix.classes, tingkatFilter]);

  const visibleRows = useMemo(() => {
    if (grupFilter === 'ALL') return matrix.rows;
    return matrix.rows.filter((r) => r.grup === grupFilter);
  }, [matrix.rows, grupFilter]);

  const selectedRoom = useMemo(
    () => matrix.rows.find((r) => r.roomId === selectedRoomId) ?? null,
    [matrix.rows, selectedRoomId]
  );

  const selectedClassInfo = useMemo(() => {
    if (!selectedKelas) return null;
    const col = matrix.classes.find((c) => c.kelas === selectedKelas);
    if (!col) return null;
    const assignedRooms = matrix.rows
      .filter((r) => (r.cells[selectedKelas]?.count ?? 0) > 0)
      .map((r) => ({
        roomCode: r.roomCode,
        roomName: r.roomName,
        cell: r.cells[selectedKelas],
      }));
    return { col, assignedRooms };
  }, [matrix, selectedKelas]);

  const handleCreatePreset = async () => {
    setBusyAction('preset');
    setErrorMsg(null);
    try {
      const created = await api.createSkenarioPreset();
      await onRefresh(created.id);
    } catch (e: any) {
      setErrorMsg(e.message || 'Gagal membuat simulasi skenario.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePdf = async (action: 'preview' | 'download', pdfMode: 'detail-lp' | 'ringkas') => {
    if (!event) return;
    setBusyAction(`${action}-${pdfMode}`);
    setErrorMsg(null);
    try {
      const blob = await api.fetchPdfBlob('skenario', event.id, { mode: pdfMode });
      const label = pdfMode === 'detail-lp' ? 'Detail_LP' : 'Ringkas';
      if (action === 'download') {
        triggerBrowserDownload(blob, `Skenario_Pembagian_Ruang_${event.jenis}_${label}.pdf`);
      } else {
        if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
        setPdfPreviewTitle(
          `Pratinjau Skenario Pembagian Ruang (${pdfMode === 'detail-lp' ? 'Detail L/P' : 'Ringkas'})`
        );
        setPdfPreviewUrl(URL.createObjectURL(blob));
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Gagal membuat PDF Skenario.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExcel = async () => {
    if (!event) return;
    setBusyAction('excel');
    setErrorMsg(null);
    try {
      await api.exportSkenarioExcel(event.id);
    } catch (e: any) {
      setErrorMsg(e.message || 'Gagal mengekspor Excel Skenario.');
    } finally {
      setBusyAction(null);
    }
  };

  if (!event) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-900">
        <Table2 className="mx-auto h-10 w-10 text-indigo-600" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Belum Ada Event Aktif</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          Muat simulasi skenario 878 peserta (25 kelas, 25 ruangan) atau buat event baru di Langkah 1.
        </p>
        <button
          type="button"
          onClick={handleCreatePreset}
          disabled={busyAction !== null}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
        >
          <FlaskConical className="h-4 w-4" />
          {busyAction === 'preset'
            ? 'Membuat Simulasi Skenario...'
            : 'Muat Simulasi Skenario (878 Peserta · 25 Ruang)'}
        </button>
      </div>
    );
  }

  const titleText = `SKENARIO PEMBAGIAN RUANG ${event.jenis} ${event.semester.toUpperCase()} T.P ${event.tahun_ajaran}`;

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      {!embedded && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Rekap Skenario Pembagian Ruang</h1>
            <p className="mt-1 text-sm text-slate-600">
              Matriks pembagian peserta per ruang dan kelas (format Detail L/P dan Ringkas per Kelas) beserta verifikasi total dan paritas L/P.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCreatePreset}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {busyAction === 'preset' ? 'Menyiapkan 878 Peserta...' : 'Simulasi Skenario 878 Peserta'}
            </button>
            <button
              type="button"
              onClick={handleExcel}
              disabled={busyAction !== null || matrix.rows.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {busyAction === 'excel' ? 'Mengekspor...' : 'Export Excel (.xlsx)'}
            </button>
            <button
              type="button"
              onClick={() => handlePdf('preview', mode)}
              disabled={busyAction !== null || matrix.rows.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" />
              Pratinjau PDF
            </button>
            <button
              type="button"
              onClick={() => handlePdf('download', mode)}
              disabled={busyAction !== null || matrix.rows.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {busyAction?.startsWith('download') ? 'Membuat PDF...' : 'Unduh PDF Skenario'}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {!distribution || matrix.rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-900">
          <Shuffle className="mx-auto h-9 w-9 text-indigo-600" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            Distribusi Ruangan Belum Dijalankan untuk Event Ini
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600">
            Jalankan proses distribusi di Langkah 6 terlebih dahulu, atau muat simulasi skenario 878 peserta (25 kelas, 25 ruangan) untuk melihat matriks lengkapnya.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {onGoToStep6 && (
              <button
                type="button"
                onClick={onGoToStep6}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Buka Langkah 6: Proses Distribusi
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCreatePreset}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
            >
              <FlaskConical className="h-4 w-4" />
              {busyAction === 'preset' ? 'Memproses...' : 'Muat Simulasi Skenario 878 Peserta'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Compact Verification & Controls Toolbar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Format Switcher */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setMode('detail-lp')}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'detail-lp'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    Format Detail L / P
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('ringkas')}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'ringkas'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    Format Ringkas per Kelas
                  </button>
                </div>

                {/* Level Filter */}
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['ALL', 7, 8, 9] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setTingkatFilter(lvl)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        tingkatFilter === lvl
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {lvl === 'ALL' ? 'Semua Tingkat' : `Kelas ${lvl}`}
                    </button>
                  ))}
                </div>

                {/* Group Filter */}
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['ALL', 'REGULER', 'KHUSUS'] as const).map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setGrupFilter(grp)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        grupFilter === grp
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {grp === 'ALL' ? 'Semua Ruang' : grp === 'REGULER' ? 'Reguler' : 'Santri'}
                    </button>
                  ))}
                </div>
              </div>

              {embedded && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExcel}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePdf('preview', mode)}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Pratinjau PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePdf('download', mode)}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh PDF
                  </button>
                </div>
              )}
            </div>

            {/* Clean Unboxed Metadata Verification Strip */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">
                  <span className="font-mono-num">{matrix.grandTotalDistributed}</span>/{' '}
                  <span className="font-mono-num">{matrix.grandTotalStudents}</span> peserta terdistribusi
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  L: {matrix.grandTotalL} / P: {matrix.grandTotalP}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{matrix.rows.length} ruang</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {matrix.classes.length} kelas ({specialClasses.size} Santri)
                </span>
              </div>

              <div className="flex items-center gap-3">
                {distribution.success ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Semua aturan round-robin & paritas terpenuhi
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {distribution.errors.length} catatan validasi
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Inspector Line when Room or Class is clicked */}
          {(selectedRoom || selectedClassInfo) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-950">
              {selectedRoom && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-indigo-900">
                    {selectedRoom.roomName} (Kode {selectedRoom.roomCode})
                  </span>
                  <span aria-hidden="true" className="text-indigo-300">·</span>
                  <span>Grup {selectedRoom.grup === 'KHUSUS' ? 'Santri' : 'Reguler'}</span>
                  <span aria-hidden="true" className="text-indigo-300">·</span>
                  <span className="font-mono-num text-indigo-800">
                    {Object.entries(selectedRoom.cells)
                      .filter(([, c]) => c.count > 0)
                      .map(([k, c]) => `${k}: ${c.count} (${c.countL}L, ${c.countP}P)`)
                      .join(' + ')}
                  </span>
                  <span aria-hidden="true" className="text-indigo-300">·</span>
                  <span className="font-mono-num font-bold text-indigo-950">
                    Total {selectedRoom.totalPeserta}/{selectedRoom.kapasitas} ({selectedRoom.totalL}L,{' '}
                    {selectedRoom.totalP}P)
                  </span>
                </div>
              )}

              {selectedClassInfo && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-indigo-900">
                    Kelas {selectedClassInfo.col.kelas} (
                    {selectedClassInfo.col.isKhusus ? 'Santri' : 'Reguler'})
                  </span>
                  <span aria-hidden="true" className="text-indigo-300">·</span>
                  <span className="font-mono-num">
                    Total {selectedClassInfo.col.total} ({selectedClassInfo.col.totalL}L,{' '}
                    {selectedClassInfo.col.totalP}P)
                  </span>
                  <span aria-hidden="true" className="text-indigo-300">·</span>
                  <span className="font-mono-num text-indigo-800">
                    Terbagi ke {selectedClassInfo.assignedRooms.length} ruang:{' '}
                    {selectedClassInfo.assignedRooms
                      .map(
                        (ar) =>
                          `R.${ar.roomCode} (${ar.cell.countL}L, ${ar.cell.countP}P = ${ar.cell.count})`
                      )
                      .join(' & ')}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedRoomId(null);
                  setSelectedKelas(null);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
              >
                <X className="h-3.5 w-3.5" />
                Bersihkan sorotan
              </button>
            </div>
          )}

          {/* Matrix Table Container */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-center text-sm font-bold tracking-wide text-slate-900">
                {titleText}
              </h2>
              <div className="text-xs text-slate-500">
                Klik baris ruang atau kolom kelas untuk menyorot pasangan penempatannya
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border-2 border-slate-800">
              <table className="w-full border-collapse text-center text-[11px] font-mono-num">
                <thead>
                  {/* Row 1: RUANG | KELAS | JUMLAH */}
                  <tr className="bg-slate-50 text-slate-900">
                    <th
                      rowSpan={mode === 'detail-lp' ? 5 : 4}
                      className="sticky left-0 z-20 min-w-[54px] border border-slate-400 bg-slate-100 px-2 py-1.5 font-bold"
                    >
                      RUANG
                    </th>
                    {visibleClasses.length > 0 && (
                      <th
                        colSpan={mode === 'detail-lp' ? visibleClasses.length * 2 : visibleClasses.length}
                        className="border border-slate-400 bg-slate-50 px-2 py-1 font-bold tracking-wide"
                      >
                        KELAS
                      </th>
                    )}
                    <th
                      colSpan={2}
                      rowSpan={2}
                      className="sticky right-0 z-20 min-w-[96px] border border-slate-400 bg-slate-100 px-2 py-1 font-bold"
                    >
                      JUMLAH
                    </th>
                  </tr>

                  {/* Row 2: Class Names */}
                  <tr className="bg-white text-slate-900">
                    {visibleClasses.map((cls) => {
                      const isSel = selectedKelas === cls.kelas;
                      return (
                        <th
                          key={cls.kelas}
                          colSpan={mode === 'detail-lp' ? 2 : 1}
                          onClick={() => {
                            setSelectedRoomId(null);
                            setSelectedKelas((prev) => (prev === cls.kelas ? null : cls.kelas));
                          }}
                          title={`Kelas ${cls.kelas} (${cls.isKhusus ? 'Santri' : 'Reguler'}) — Klik untuk sorot`}
                          className={`cursor-pointer border border-slate-400 px-1.5 py-1 font-bold transition-colors ${
                            isSel
                              ? 'bg-indigo-600 text-white'
                              : cls.isKhusus
                              ? 'bg-purple-50 text-purple-950 hover:bg-purple-100'
                              : 'bg-white hover:bg-slate-100'
                          }`}
                        >
                          {cls.kelas}
                        </th>
                      );
                    })}
                  </tr>

                  {/* Row 3: Total per Class + Grand Total */}
                  <tr className="bg-white text-slate-900">
                    {visibleClasses.map((cls) => (
                      <th
                        key={`${cls.kelas}-tot`}
                        colSpan={mode === 'detail-lp' ? 2 : 1}
                        className={`border border-slate-400 px-1 py-0.5 font-bold ${
                          cls.isKhusus ? 'bg-purple-50/50' : ''
                        }`}
                      >
                        {cls.total}
                      </th>
                    ))}
                    <th
                      colSpan={2}
                      className="sticky right-0 z-10 border border-slate-400 bg-white px-2 py-0.5 font-bold"
                    >
                      {matrix.grandTotalStudents}
                    </th>
                  </tr>

                  {/* Row 4 & 5: Detail L/P vs Ringkas verification row */}
                  {mode === 'detail-lp' ? (
                    <>
                      <tr className="bg-slate-50 text-slate-700">
                        {visibleClasses.map((cls) => (
                          <React.Fragment key={`${cls.kelas}-lp`}>
                            <th className="min-w-[24px] border border-slate-400 px-1 py-0.5 font-semibold">
                              L
                            </th>
                            <th className="min-w-[24px] border border-slate-400 px-1 py-0.5 font-semibold">
                              P
                            </th>
                          </React.Fragment>
                        ))}
                        <th
                          colSpan={2}
                          className="sticky right-0 z-10 border border-slate-400 bg-slate-50 px-1 py-0.5 text-[10px] font-semibold text-slate-500"
                        >
                          R / Total
                        </th>
                      </tr>
                      <tr className="border-b-2 border-slate-800 bg-white text-slate-900">
                        {visibleClasses.map((cls) => (
                          <React.Fragment key={`${cls.kelas}-lptot`}>
                            <th
                              className={`border border-slate-400 px-1 py-0.5 font-bold ${
                                cls.isKhusus ? 'bg-purple-50/40' : ''
                              }`}
                            >
                              {cls.totalL}
                            </th>
                            <th
                              className={`border border-slate-400 px-1 py-0.5 font-bold ${
                                cls.isKhusus ? 'bg-purple-50/40' : ''
                              }`}
                            >
                              {cls.totalP}
                            </th>
                          </React.Fragment>
                        ))}
                        <th
                          colSpan={2}
                          className="sticky right-0 z-10 border border-slate-400 bg-white px-2 py-0.5 font-bold"
                        >
                          {matrix.grandTotalDistributed}
                        </th>
                      </tr>
                    </>
                  ) : (
                    <tr className="border-b-2 border-slate-800 bg-white text-slate-900">
                      {visibleClasses.map((cls) => (
                        <th
                          key={`${cls.kelas}-dist`}
                          className={`min-w-[34px] border border-slate-400 px-1 py-0.5 font-bold ${
                            cls.isKhusus ? 'bg-purple-50/40' : ''
                          }`}
                        >
                          {cls.distributedTotal}
                        </th>
                      ))}
                      <th
                        colSpan={2}
                        className="sticky right-0 z-10 border border-slate-400 bg-white px-2 py-0.5 font-bold"
                      >
                        {matrix.grandTotalDistributed}
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody>
                  {visibleRows.map((row, rIdx) => {
                    const isRowSelected = selectedRoomId === row.roomId;
                    const isHighlightedByClass =
                      selectedKelas !== null && (row.cells[selectedKelas]?.count ?? 0) > 0;

                    return (
                      <tr
                        key={row.roomId}
                        onClick={() => {
                          setSelectedKelas(null);
                          setSelectedRoomId((prev) => (prev === row.roomId ? null : row.roomId));
                        }}
                        className={`cursor-pointer transition-colors ${
                          isRowSelected
                            ? 'bg-blue-50'
                            : isHighlightedByClass
                            ? 'bg-blue-50/60'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td
                          className={`sticky left-0 z-10 border border-slate-400 px-2 py-1 font-bold ${
                            isRowSelected
                              ? 'bg-indigo-600 text-white'
                              : row.grup === 'KHUSUS'
                              ? 'bg-purple-50 text-purple-950'
                              : 'bg-white text-slate-900'
                          }`}
                          title={`${row.roomName} · Kapasitas ${row.kapasitas}`}
                        >
                          {row.roomCode}
                        </td>

                        {visibleClasses.map((cls) => {
                          const cell = row.cells[cls.kelas];
                          const hasStudents = Boolean(cell && cell.count > 0);
                          const isColSelected = selectedKelas === cls.kelas;
                          const highlightCell =
                            hasStudents && (isRowSelected || isColSelected);

                          if (mode === 'detail-lp') {
                            return (
                              <React.Fragment key={`${row.roomId}-${cls.kelas}`}>
                                <td
                                  className={`border border-slate-300 px-1 py-1 ${
                                    highlightCell
                                      ? 'bg-blue-100 font-bold text-blue-950'
                                      : isColSelected
                                      ? 'bg-blue-50/50'
                                      : hasStudents
                                      ? 'bg-slate-50/70 font-semibold text-slate-900'
                                      : ''
                                  }`}
                                >
                                  {hasStudents ? cell.countL : ''}
                                </td>
                                <td
                                  className={`border border-slate-300 px-1 py-1 ${
                                    highlightCell
                                      ? 'bg-blue-100 font-bold text-blue-950'
                                      : isColSelected
                                      ? 'bg-blue-50/50'
                                      : hasStudents
                                      ? 'bg-slate-50/70 font-semibold text-slate-900'
                                      : ''
                                  }`}
                                >
                                  {hasStudents ? cell.countP : ''}
                                </td>
                              </React.Fragment>
                            );
                          }

                          return (
                            <td
                              key={`${row.roomId}-${cls.kelas}`}
                              className={`border border-slate-300 px-1 py-1 ${
                                highlightCell
                                  ? 'bg-blue-100 font-bold text-blue-950'
                                  : isColSelected
                                  ? 'bg-blue-50/50'
                                  : hasStudents
                                  ? 'bg-slate-50/70 font-semibold text-slate-900'
                                  : ''
                              }`}
                            >
                              {hasStudents ? cell.count : ''}
                            </td>
                          );
                        })}

                        {/* Room Total (warm peach matching PDF) */}
                        <td
                          className="sticky right-[48px] z-10 min-w-[44px] border border-slate-400 bg-amber-50 px-1.5 py-1 font-bold text-slate-900"
                          title={`Terisi ${row.totalPeserta} dari kapasitas ${row.kapasitas}`}
                        >
                          {row.totalPeserta}
                        </td>

                        {/* Grand Total merged column (warm amber matching PDF) */}
                        {rIdx === 0 && (
                          <td
                            rowSpan={visibleRows.length}
                            className="sticky right-0 z-10 min-w-[52px] border border-slate-400 bg-amber-200/80 px-2 py-2 text-base font-bold text-slate-900"
                          >
                            {grupFilter === 'ALL'
                              ? matrix.grandTotalDistributed
                              : visibleRows.reduce((s, r) => s + r.totalPeserta, 0)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div>
                Keterangan: Kolom/baris berlatar ungu lembut menandakan grup Santri (terpisah dari Reguler).
              </div>
              <div>
                Aturan Skenario: 2 kelas beda tingkat per ruang · tiap kelas di 2 ruang · tidak ada L ganjil & P ganjil bersamaan.
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modal Preview PDF */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/70 p-4 sm:p-6">
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">{pdfPreviewTitle}</h3>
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
              className="w-full flex-1 border-0 bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
