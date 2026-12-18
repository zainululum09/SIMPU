import React from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Database,
  DatabaseBackup,
  HelpCircle,
  History,
  IdCard,
  LayoutDashboard,
  Printer,
  School,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Tag,
  Users,
} from 'lucide-react';
import type { ExamEvent, WizardStatus } from '../../shared/types';

export type ActiveViewId =
  | 'dashboard'
  | 'master'
  | 'skenario'
  | 'praktik'
  | 'step1'
  | 'step2'
  | 'step3'
  | 'step4'
  | 'step5'
  | 'step6'
  | 'step7'
  | 'step8'
  | 'school'
  | 'backup'
  | 'logs'
  | 'help';

interface StepSidebarProps {
  activeView: ActiveViewId;
  onSelectView: (view: ActiveViewId) => void;
  events: ExamEvent[];
  activeEventId: number | null;
  onSelectEvent: (id: number) => void;
  wizard: WizardStatus | null;
}

export const StepSidebar: React.FC<StepSidebarProps> = ({
  activeView,
  onSelectView,
  events,
  activeEventId,
  onSelectEvent,
  wizard,
}) => {
  const wizardItems: Array<{
    id: ActiveViewId;
    stepNum: number;
    label: string;
    done: boolean;
    icon: React.ReactNode;
  }> = [
    {
      id: 'step1',
      stepNum: 1,
      label: 'Buat / Pilih Event',
      done: Boolean(wizard?.step1_event),
      icon: <CalendarDays className="h-4 w-4" />,
    },
    {
      id: 'step3',
      stepNum: 2,
      label: 'Generate Nomor Peserta',
      done: Boolean(wizard?.step3_numbering),
      icon: <Tag className="h-4 w-4" />,
    },
    {
      id: 'step4',
      stepNum: 3,
      label: 'Atur Ruangan & Kapasitas',
      done: Boolean(wizard?.step4_rooms),
      icon: <Building2 className="h-4 w-4" />,
    },
    {
      id: 'step5',
      stepNum: 4,
      label: 'Atur Reguler & Santri (Opsional)',
      done: Boolean(wizard?.step5_classes),
      icon: <SlidersHorizontal className="h-4 w-4" />,
    },
    {
      id: 'step6',
      stepNum: 5,
      label: 'Distribusi & Denah Ruang',
      done: Boolean(wizard?.step6_distribution),
      icon: <Shuffle className="h-4 w-4" />,
    },
    {
      id: 'step7',
      stepNum: 6,
      label: 'Atur Jadwal Ujian',
      done: Boolean(wizard?.step7_schedule),
      icon: <Sparkles className="h-4 w-4" />,
    },
    {
      id: 'step8',
      stepNum: 7,
      label: 'Cetak Dokumen & Berkas',
      done: Boolean(wizard?.step8_ready),
      icon: <Printer className="h-4 w-4" />,
    },
  ];

  const utilityItems: Array<{ id: ActiveViewId; label: string; icon: React.ReactNode }> = [
    { id: 'school', label: 'Kop & Tanda Tangan Sekolah', icon: <School className="h-4 w-4" /> },
    { id: 'backup', label: 'Backup & Restore Data', icon: <DatabaseBackup className="h-4 w-4" /> },
    { id: 'logs', label: 'Log Aktivitas Panitia', icon: <History className="h-4 w-4" /> },
    { id: 'help', label: 'Bantuan & Panduan', icon: <HelpCircle className="h-4 w-4" /> },
  ];

  return (
    <aside className="app-sidebar no-print flex h-full w-[276px] shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white text-slate-800">
      {/* Brand Header (Pinned Top) */}
      <div className="shrink-0 border-b border-slate-200 bg-slate-50/90 px-5 py-4">
        <div className="flex items-center gap-3">
          <svg
            viewBox="0 0 36 36"
            className="h-9 w-9 shrink-0"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <rect width="36" height="36" rx="9" fill="#4F46E5" />
            <path d="M9 12L18 7L27 12L18 17L9 12Z" fill="#FFFFFF" />
            <path d="M12 15.5V22.5C12 24.5 14.7 26 18 26C21.3 26 24 24.5 24 22.5V15.5L18 18.8L12 15.5Z" fill="#C7D2FE" />
          </svg>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-slate-900">SIMPU Ujian</div>
            <div className="text-xs text-slate-500">Panitia Ujian Sekolah</div>
          </div>
        </div>

        {/* Event Selector */}
        <div className="mt-4">
          <label htmlFor="active-event-select" className="block text-xs font-semibold text-slate-600">
            Event Ujian Aktif
          </label>
          <select
            id="active-event-select"
            value={activeEventId ?? ''}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (val) onSelectEvent(val);
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
          >
            {events.length === 0 && <option value="">Belum ada event</option>}
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.nama} ({ev.jenis})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Independent Scrollable Navigation */}
      <nav className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-4">
        <div className="px-2 pb-1.5 text-xs font-semibold text-slate-400">
          Menu Utama
        </div>

        <button
          type="button"
          onClick={() => onSelectView('dashboard')}
          className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
            activeView === 'dashboard'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span className="truncate">Ringkasan Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView('master')}
          className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
            activeView === 'master'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Database className="h-4 w-4 shrink-0" />
          <span className="truncate">Master Siswa Tahunan</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView('step2')}
          className={`mb-1 flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
            activeView === 'step2'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <span className="flex min-w-0 items-center gap-3">
            <Users className="h-4 w-4 shrink-0" />
            <span className="truncate">Peserta Event Aktif</span>
          </span>
          {wizard?.step2_students && (
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${
                activeView === 'step2' ? 'text-emerald-200' : 'text-emerald-600'
              }`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectView('skenario')}
          className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
            activeView === 'skenario'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Table2 className="h-4 w-4 shrink-0" />
          <span className="truncate">Rekap Skenario Ruang</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView('praktik')}
          className={`mb-3 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
            activeView === 'praktik'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <IdCard className="h-4 w-4 shrink-0" />
          <span className="truncate">Kartu Ujian Praktik</span>
        </button>

        <div className="px-2 pb-1.5 pt-2 text-xs font-semibold text-slate-400">
          Alur Kerja
        </div>

        <div className="space-y-1">
          {wizardItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  isActive
                    ? 'bg-indigo-600 font-semibold text-white shadow-xs'
                    : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : item.done
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.stepNum}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className="shrink-0"
                  title={item.done ? 'Selesai' : 'Belum selesai'}
                  aria-label={item.done ? 'Selesai' : 'Belum selesai'}
                >
                  {item.done ? (
                    <CheckCircle2 className={`h-4 w-4 ${isActive ? 'text-emerald-200' : 'text-emerald-600'}`} />
                  ) : (
                    <Clock className={`h-4 w-4 ${isActive ? 'text-amber-200' : 'text-amber-500'}`} />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="my-4 border-t border-slate-200" />

        <div className="px-2 pb-1.5 text-xs font-semibold text-slate-400">
          Pengaturan &amp; Pemeliharaan
        </div>
        <div className="space-y-1">
          {utilityItems.map((u) => {
            const isActive = activeView === u.id;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectView(u.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  isActive
                    ? 'bg-indigo-600 font-semibold text-white shadow-xs'
                    : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="shrink-0">{u.icon}</span>
                <span className="truncate">{u.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </aside>
  );
};
