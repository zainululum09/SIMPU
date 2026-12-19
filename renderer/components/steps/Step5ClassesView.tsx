import React, { useState } from 'react';
import { ArrowRight, Info, SlidersHorizontal } from 'lucide-react';
import type { ExamEvent, Tingkat } from '../../../shared/types';
import { api } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';

export interface ClassStatRow {
  kelas: string;
  tingkat: Tingkat;
  isKhusus: boolean;
  total: number;
  countL: number;
  countP: number;
}

interface Step5ClassesViewProps {
  event: ExamEvent;
  classes: ClassStatRow[];
  hasExistingDistribution: boolean;
  onRefresh: () => Promise<void>;
  onNextStep: () => void;
  onGoToStep5AfterReset?: () => void;
}

export const Step5ClassesView: React.FC<Step5ClassesViewProps> = ({
  event,
  classes,
  hasExistingDistribution,
  onRefresh,
  onNextStep,
}) => {
  const [pendingToggle, setPendingToggle] = useState<{ kelas: string; nextVal: boolean } | null>(null);
  const [savingKelas, setSavingKelas] = useState<string | null>(null);

  const applyToggle = async (kelas: string, isKhusus: boolean, resetDist: boolean) => {
    setSavingKelas(kelas);
    try {
      await api.toggleClassKhusus(event.id, kelas, isKhusus, resetDist);
      await onRefresh();
    } finally {
      setSavingKelas(null);
    }
  };

  const handleToggleClick = (row: ClassStatRow) => {
    const nextVal = !row.isKhusus;
    if (hasExistingDistribution) {
      setPendingToggle({ kelas: row.kelas, nextVal });
    } else {
      applyToggle(row.kelas, nextVal, false);
    }
  };

  const handleConfirmToggleAndReset = async () => {
    if (!pendingToggle) return;
    const { kelas, nextVal } = pendingToggle;
    setPendingToggle(null);
    await applyToggle(kelas, nextVal, true);
  };

  const specialList = classes.filter((c) => c.isKhusus);
  const regularList = classes.filter((c) => !c.isKhusus);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Langkah 5: Pengaturan Reguler &amp; Santri (Opsional)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Tandai kelas mana saja yang menjadi kelompok Santri. Jika tidak ada yang ditandai, semua kelas diperlakukan sebagai Reguler.
          </p>
        </div>
        <button
          type="button"
          onClick={onNextStep}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 whitespace-nowrap"
        >
          Lanjut ke Langkah 6: Distribusi Ruangan
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Explanation & Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-5 text-slate-900 dark:text-slate-100">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-violet-950">Grup Santri</span>
            <span className="font-mono-num text-lg font-bold text-violet-700">
              {specialList.length} kelas
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Kelas yang ditandai Santri hanya akan dipasangkan dengan sesama Santri dari tingkat berbeda.
          </p>
          <div className="mt-2 font-mono-num text-xs font-semibold text-violet-900">
            {specialList.length > 0 ? specialList.map((c) => c.kelas).join(', ') : 'Tidak ada (semua Reguler)'}
          </div>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-5 text-slate-900 dark:text-slate-100">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-sky-950">Grup Reguler</span>
            <span className="font-mono-num text-lg font-bold text-sky-700">
              {regularList.length} kelas
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Kelompok Reguler hanya dipasangkan dengan sesama Reguler dari tingkat berbeda dan tidak bercampur dengan Santri.
          </p>
          <div className="mt-2 font-mono-num text-xs font-semibold text-sky-900">
            {regularList.length > 0 ? regularList.map((c) => c.kelas).join(', ') : 'Tidak ada'}
          </div>
        </div>
      </div>

      {hasExistingDistribution && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <Info className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Distribusi ruangan sudah tersimpan untuk event ini. Mengubah status Santri/Reguler akan mereset distribusi agar Anda dapat menjalankan distribusi ulang dengan komposisi baru.
          </span>
        </div>
      )}

      {classes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          Belum ada kelas terdeteksi. Silakan import peserta di Langkah 2 terlebih dahulu.
        </div>
      ) : (
        <div className="space-y-6">
          {([7, 8, 9] as Tingkat[]).map((lvl) => {
            const levelClasses = classes.filter((c) => c.tingkat === lvl);
            if (levelClasses.length === 0) return null;

            return (
              <div key={lvl} className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Tingkat {lvl}</h2>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-num font-semibold">{levelClasses.length}</span> kelas terdeteksi
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {levelClasses.map((row) => (
                    <div
                      key={row.kelas}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors ${
                        row.isKhusus
                          ? 'border-violet-300 bg-violet-50/60 text-slate-900'
                          : 'border-slate-200 bg-slate-50/70 text-slate-900'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-lg font-bold text-slate-900 dark:text-slate-100">
                            {row.kelas}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                              row.isKhusus
                                ? 'bg-violet-100 text-violet-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {row.isKhusus ? 'Santri' : 'Reguler'}
                          </span>
                        </div>
                        <div className="mt-1 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                          {row.total} siswa (L: {row.countL}, P: {row.countP})
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={row.isKhusus}
                        disabled={savingKelas === row.kelas}
                        onClick={() => handleToggleClick(row)}
                        className={`relative inline-flex h-8 w-16 shrink-0 cursor-pointer items-center rounded-lg px-1 text-xs font-bold transition-colors ${
                          row.isKhusus
                            ? 'bg-violet-600 text-white justify-end hover:bg-violet-700'
                            : 'bg-slate-500 text-white justify-start hover:bg-slate-600'
                        }`}
                      >
                        <span className="px-1">{row.isKhusus ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingToggle)}
        title="Ulangi Distribusi Ruangan?"
        message={`Penandaan Santri/Reguler untuk ${pendingToggle?.kelas} akan mengubah komposisi pasangan ruangan. Hasil distribusi sebelumnya akan direset agar Anda dapat mendistribusikan ulang. Lanjutkan?`}
        confirmLabel="Ya, Ubah & Reset Distribusi"
        danger={false}
        onConfirm={handleConfirmToggleAndReset}
        onCancel={() => setPendingToggle(null)}
      />
    </div>
  );
};
