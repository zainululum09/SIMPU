import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Printer,
  Table2,
} from 'lucide-react';
import type { DistributionResult, EventSummary } from '../../shared/types';
import { api } from '../api';
import type { ActiveViewId } from './StepSidebar';

interface DashboardViewProps {
  summary: EventSummary | null;
  distribution: DistributionResult | null;
  onNavigate: (view: ActiveViewId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  summary,
  distribution,
  onNavigate,
}) => {
  if (!summary) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Selamat Datang di SIMPU
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Belum ada data event maupun peserta. Mulai dengan mengisi Master Siswa atau membuat event ujian pertama.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('master')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Database className="h-3.5 w-3.5" />
            Isi Master Siswa
          </button>
          <button
            type="button"
            onClick={() => onNavigate('step1')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Buat Event Ujian
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  const { event, wizard } = summary;
  const isAsaj = event.jenis === 'ASAJ';
  const steps = [
    { id: 'step1' as ActiveViewId, num: 1, title: 'Event Ujian', desc: `${event.jenis} · ${event.semester} ${event.tahun_ajaran}`, done: wizard.step1_event },
    { id: 'step2' as ActiveViewId, num: 2, title: 'Peserta Event', desc: `${summary.totalStudents} siswa · ${summary.totalClasses} kelas`, done: wizard.step2_students },
    { id: 'step3' as ActiveViewId, num: 3, title: 'Nomor Peserta', desc: `${summary.numberedStudents}/${summary.totalStudents} bernomor`, done: wizard.step3_numbering },
    { id: 'step4' as ActiveViewId, num: 4, title: 'Ruangan', desc: `${summary.totalRooms} ruang · ${summary.totalCapacity} kursi`, done: wizard.step4_rooms },
    { id: 'step5' as ActiveViewId, num: 5, title: 'Reguler & Santri', desc: isAsaj ? 'Opsional untuk ASAJ' : `${summary.specialClasses} kelas Santri`, done: wizard.step5_classes },
    { id: 'step6' as ActiveViewId, num: 6, title: 'Distribusi & Denah', desc: `${summary.assignedStudents}/${summary.totalStudents} ditempatkan`, done: wizard.step6_distribution },
    { id: 'step7' as ActiveViewId, num: 7, title: 'Jadwal Ujian', desc: `${summary.scheduleCount} sesi`, done: wizard.step7_schedule },
    { id: 'step8' as ActiveViewId, num: 8, title: 'Cetak Dokumen', desc: isAsaj ? 'Kartu ASAJ, Daftar, Denah, LJK' : 'Kartu A6, Daftar, Denah, LJK', done: wizard.step8_ready },
  ];

  const nextIncomplete = steps.find((s) => !s.done) ?? steps[steps.length - 1];
  const completedCount = steps.filter((s) => s.done).length;
  const capacityOk = summary.totalCapacity >= summary.totalStudents;

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">{event.jenis}</span>
            <span aria-hidden="true">·</span>
            <span>{event.tahun_ajaran}</span>
            <span aria-hidden="true">·</span>
            <span>{event.semester}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{event.tanggal_mulai} – {event.tanggal_selesai}</span>
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {event.nama}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {distribution && (
            <button
              type="button"
              onClick={() => onNavigate('skenario')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Table2 className="h-3.5 w-3.5" />
              Skenario
            </button>
          )}
          {summary.totalStudents > 0 && (
            <button
              type="button"
              onClick={() => api.exportEventExcel(event.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(nextIncomplete.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            {completedCount === steps.length ? (
              <>
                <Printer className="h-3.5 w-3.5" />
                Cetak
              </>
            ) : (
              <>
                Lanjut: {nextIncomplete.num}. {nextIncomplete.title}
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4-column Clean KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Peserta</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            {summary.totalStudents}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.totalClasses} kelas · {summary.specialClasses} Santri
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Kapasitas Ruang</div>
          <div
            className={`mt-1 font-mono-num text-2xl font-bold ${
              capacityOk ? 'text-slate-900 dark:text-slate-100' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {summary.totalCapacity}
          </div>
          <div
            className={`mt-0.5 text-xs ${
              capacityOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {summary.totalRooms} ruang ·{' '}
            {capacityOk
              ? `+${summary.totalCapacity - summary.totalStudents} kursi`
              : `-${summary.totalStudents - summary.totalCapacity} kursi`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Distribusi</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            {summary.assignedStudents}
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">/{summary.totalStudents}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {distribution
              ? distribution.success
                ? isAsaj
                  ? 'Urut No. Peserta'
                  : `${distribution.warnings.length} ganjil`
                : `${distribution.errors.length} kendala`
              : 'Belum diproses'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Progres</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            {completedCount}
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">/{steps.length}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.scheduleCount} jadwal ujian
          </div>
        </div>
      </div>

      {/* Sequential 1..8 Progress List */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Urutan Pengerjaan</h2>
          <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
            {completedCount} / {steps.length} selesai
          </span>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0 dark:divide-slate-800">
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onNavigate(s.id)}
              className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono-num text-xs font-bold ${
                    s.done
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {s.num}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {s.title}
                  </div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {s.desc}
                  </div>
                </div>
              </div>
              {s.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Clock className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
