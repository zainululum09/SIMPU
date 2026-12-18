import React from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Printer,
  Shuffle,
  Table2,
  Users,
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
      <div className="rounded-xl bg-gradient-to-br from-indigo-700 to-slate-800 p-10 text-center text-white shadow-sm">
        <h2 className="text-xl font-bold text-white">Belum Ada Event Ujian</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-indigo-100">
          Mulai dengan membuat event ujian baru (misalnya ASAS Semester Ganjil, ASTS, atau ASAJ) pada Langkah 1.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('step1')}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-xs hover:bg-amber-300"
        >
          Buka Langkah 1: Buat Event
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const { event, wizard } = summary;
  const isAsaj = event.jenis === 'ASAJ';
  const steps = [
    { id: 'step1' as ActiveViewId, num: 1, title: 'Buat / Pilih Event', desc: `${event.nama} · ${event.jenis}`, done: wizard.step1_event },
    { id: 'step3' as ActiveViewId, num: 2, title: 'Nomor Peserta', desc: `${summary.numberedStudents}/${summary.totalStudents} peserta bernomor`, done: wizard.step3_numbering },
    { id: 'step4' as ActiveViewId, num: 3, title: 'Atur Ruangan & Kapasitas', desc: `${summary.totalRooms} ruang · ${summary.totalCapacity} kursi`, done: wizard.step4_rooms },
    { id: 'step5' as ActiveViewId, num: 4, title: 'Atur Reguler & Santri (Opsional)', desc: isAsaj ? 'Tidak wajib untuk ASAJ (distribusi berurutan)' : `${summary.specialClasses} Santri dari ${summary.totalClasses} kelas`, done: wizard.step5_classes },
    { id: 'step6' as ActiveViewId, num: 5, title: isAsaj ? 'Distribusi ASAJ & Denah 1 Meja' : 'Distribusi & Denah Ruang', desc: `${summary.assignedStudents} peserta sudah ditempatkan`, done: wizard.step6_distribution },
    { id: 'step7' as ActiveViewId, num: 6, title: 'Atur Jadwal Ujian', desc: `${summary.scheduleCount} sesi mata ujian`, done: wizard.step7_schedule },
    { id: 'step8' as ActiveViewId, num: 7, title: 'Cetak Dokumen Panitia', desc: isAsaj ? 'Kartu Berfoto, Label, Daftar Hadir, Denah 1 Meja' : 'Kartu A6, Label 1/3 A4, Daftar Hadir, Denah', done: wizard.step8_ready },
  ];

  const nextIncomplete = !wizard.step2_students
    ? { id: 'step2' as ActiveViewId, title: 'Import & Data Peserta' }
    : (steps.find((s) => !s.done) ?? steps[steps.length - 1]);
  const completedCount = steps.filter((s) => s.done).length;
  const capacityOk = summary.totalCapacity >= summary.totalStudents;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-gradient-to-r from-indigo-700 to-indigo-800 p-6 text-white shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-indigo-100">
            <span className="rounded bg-indigo-950/60 px-2 py-0.5 font-bold text-amber-300">{event.jenis}</span>
            <span aria-hidden="true">·</span>
            <span>Tahun Ajaran {event.tahun_ajaran}</span>
            <span aria-hidden="true">·</span>
            <span>Semester {event.semester}</span>
            <span aria-hidden="true">·</span>
            <span>{event.tanggal_mulai} s/d {event.tanggal_selesai}</span>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">{event.nama}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {distribution && (
            <button
              type="button"
              onClick={() => onNavigate('skenario')}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-sky-500 whitespace-nowrap shrink-0"
            >
              <Table2 className="h-4 w-4" />
              Rekap Skenario Ruang
            </button>
          )}
          {summary.totalStudents > 0 && (
            <button
              type="button"
              onClick={() => api.exportEventExcel(event.id)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Export Data Excel
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(nextIncomplete.id)}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-xs hover:bg-amber-300 whitespace-nowrap shrink-0"
          >
            {completedCount === steps.length ? 'Buka Pusat Cetak Dokumen' : `Lanjut: ${nextIncomplete.title}`}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 4-column Colored KPI strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl bg-indigo-700 p-5 text-white shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-100">
            <span>Total Peserta</span>
            <Users className="h-4 w-4 text-indigo-200" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-white">
            {summary.totalStudents}
          </div>
          <div className="mt-1 text-xs font-medium text-indigo-100">
            {summary.totalClasses} kelas · {summary.specialClasses} Santri
          </div>
        </div>

        <div
          className={`rounded-xl p-5 text-white shadow-sm ${
            capacityOk ? 'bg-emerald-700' : 'bg-rose-700'
          }`}
        >
          <div
            className={`flex items-center justify-between text-xs font-semibold ${
              capacityOk ? 'text-emerald-100' : 'text-rose-100'
            }`}
          >
            <span>Kapasitas Ruangan</span>
            <Building2 className={`h-4 w-4 ${capacityOk ? 'text-emerald-200' : 'text-rose-200'}`} />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-white">
            {summary.totalCapacity}
          </div>
          <div className={`mt-1 text-xs font-medium ${capacityOk ? 'text-emerald-100' : 'text-rose-100'}`}>
            {summary.totalRooms} ruang ·{' '}
            {capacityOk
              ? `Surplus ${summary.totalCapacity - summary.totalStudents} kursi`
              : `Kurang ${summary.totalStudents - summary.totalCapacity} kursi`}
          </div>
        </div>

        <div className="rounded-xl bg-sky-700 p-5 text-white shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-sky-100">
            <span>Status Distribusi</span>
            <Shuffle className="h-4 w-4 text-sky-200" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-white">
            {summary.assignedStudents}
            <span className="text-base font-normal text-sky-200">/{summary.totalStudents}</span>
          </div>
          <div className="mt-1 text-xs font-medium text-sky-100">
            {distribution
              ? distribution.success
                ? isAsaj
                  ? 'Valid · Urut No. Peserta (1 Meja/Peserta)'
                  : `Valid · ${distribution.warnings.length} catatan ganjil`
                : `${distribution.errors.length} kendala ditemukan`
              : 'Belum didistribusikan'}
          </div>
        </div>

        <div className="rounded-xl bg-violet-700 p-5 text-white shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-violet-100">
            <span>Kesiapan Cetak</span>
            <Printer className="h-4 w-4 text-violet-200" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-white">
            {completedCount}
            <span className="text-base font-normal text-violet-200">/{steps.length}</span>
          </div>
          <div className="mt-1 text-xs font-medium text-violet-100">
            {summary.scheduleCount} jadwal ujian tersimpan
          </div>
        </div>
      </div>

      {/* Wizard Step Overview Grid */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Panduan Langkah Panitia</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Kelola peserta di menu Import &amp; Data Peserta, lalu selesaikan langkah-langkah alur kerja di bawah ini.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('step2')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Kelola &amp; Import Peserta ({summary.totalStudents})
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onNavigate(s.id)}
              className={`flex items-center justify-between gap-4 rounded-xl p-4 text-left text-white shadow-xs transition-colors ${
                s.done
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-slate-800 hover:bg-slate-900'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono-num text-sm font-bold ${
                    s.done
                      ? 'bg-emerald-900/60 text-white'
                      : 'bg-amber-400 text-slate-950'
                  }`}
                >
                  {s.num}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{s.title}</div>
                  <div
                    className={`truncate text-xs ${
                      s.done ? 'text-emerald-100' : 'text-slate-300'
                    }`}
                  >
                    {s.desc}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {s.done ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-100">
                    <CheckCircle2 className="h-4 w-4 text-emerald-200" />
                    Selesai
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                    <Clock className="h-4 w-4 text-amber-300" />
                    Belum
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
