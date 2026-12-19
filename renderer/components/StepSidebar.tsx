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
  Settings,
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
  | 'step1'
  | 'step2'
  | 'step3'
  | 'step4'
  | 'step5'
  | 'step6'
  | 'step7'
  | 'step8'
  | 'skenario'
  | 'praktik'
  | 'school'
  | 'backup'
  | 'logs'
  | 'settings'
  | 'help';

interface StepSidebarProps {
  activeView: ActiveViewId;
  onSelectView: (view: ActiveViewId) => void;
  events: ExamEvent[];
  activeEventId: number | null;
  onSelectEvent: (id: number) => void;
  wizard: WizardStatus | null;
  compact?: boolean;
}

export const StepSidebar: React.FC<StepSidebarProps> = ({
  activeView,
  onSelectView,
  events,
  activeEventId,
  onSelectEvent,
  wizard,
  compact = false,
}) => {
  const workflowSteps: Array<{
    id: ActiveViewId;
    stepNum: number;
    label: string;
    done: boolean;
    icon: React.ReactNode;
  }> = [
    {
      id: 'step1',
      stepNum: 1,
      label: 'Event Ujian',
      done: Boolean(wizard?.step1_event),
      icon: <CalendarDays className="h-4 w-4" />,
    },
    {
      id: 'step2',
      stepNum: 2,
      label: 'Peserta Event',
      done: Boolean(wizard?.step2_students),
      icon: <Users className="h-4 w-4" />,
    },
    {
      id: 'step3',
      stepNum: 3,
      label: 'Nomor Peserta',
      done: Boolean(wizard?.step3_numbering),
      icon: <Tag className="h-4 w-4" />,
    },
    {
      id: 'step4',
      stepNum: 4,
      label: 'Ruangan',
      done: Boolean(wizard?.step4_rooms),
      icon: <Building2 className="h-4 w-4" />,
    },
    {
      id: 'step5',
      stepNum: 5,
      label: 'Reguler & Santri',
      done: Boolean(wizard?.step5_classes),
      icon: <SlidersHorizontal className="h-4 w-4" />,
    },
    {
      id: 'step6',
      stepNum: 6,
      label: 'Distribusi & Denah',
      done: Boolean(wizard?.step6_distribution),
      icon: <Shuffle className="h-4 w-4" />,
    },
    {
      id: 'step7',
      stepNum: 7,
      label: 'Jadwal Ujian',
      done: Boolean(wizard?.step7_schedule),
      icon: <Sparkles className="h-4 w-4" />,
    },
    {
      id: 'step8',
      stepNum: 8,
      label: 'Cetak Dokumen',
      done: Boolean(wizard?.step8_ready),
      icon: <Printer className="h-4 w-4" />,
    },
  ];

  const outputItems: Array<{ id: ActiveViewId; label: string; icon: React.ReactNode }> = [
    { id: 'skenario', label: 'Rekap Skenario', icon: <Table2 className="h-4 w-4" /> },
    { id: 'praktik', label: 'Kartu Praktik', icon: <IdCard className="h-4 w-4" /> },
  ];

  const settingItems: Array<{ id: ActiveViewId; label: string; icon: React.ReactNode }> = [
    { id: 'school', label: 'Profil Sekolah', icon: <School className="h-4 w-4" /> },
    { id: 'backup', label: 'Backup & Restore', icon: <DatabaseBackup className="h-4 w-4" /> },
    { id: 'logs', label: 'Log Aktivitas', icon: <History className="h-4 w-4" /> },
    { id: 'settings', label: 'Preferensi', icon: <Settings className="h-4 w-4" /> },
    { id: 'help', label: 'Panduan', icon: <HelpCircle className="h-4 w-4" /> },
  ];

  const itemClass = (isActive: boolean) =>
    `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
      isActive
        ? 'bg-indigo-600 font-semibold text-white'
        : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
    }`;

  return (
    <aside
      className={`app-sidebar no-print flex h-full shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 ${
        compact ? 'w-[224px]' : 'w-[248px]'
      }`}
    >
      {/* Brand Header */}
      <div className="shrink-0 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <svg
            viewBox="0 0 36 36"
            className="h-8 w-8 shrink-0"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <rect width="36" height="36" rx="9" fill="#4F46E5" />
            <path d="M9 12L18 7L27 12L18 17L9 12Z" fill="#FFFFFF" />
            <path d="M12 15.5V22.5C12 24.5 14.7 26 18 26C21.3 26 24 24.5 24 22.5V15.5L18 18.8L12 15.5Z" fill="#C7D2FE" />
          </svg>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              SIMPU Ujian
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Manajemen Ujian
            </div>
          </div>
        </div>

        {/* Active Event Switcher */}
        <div className="mt-3">
          <select
            id="active-event-select"
            aria-label="Event ujian aktif"
            value={activeEventId ?? ''}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (val) onSelectEvent(val);
            }}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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

      {/* Scrollable Sequential Navigation */}
      <nav className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {/* Ringkasan & Data Induk */}
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => onSelectView('dashboard')}
            className={itemClass(activeView === 'dashboard')}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span className="truncate">Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectView('master')}
            className={itemClass(activeView === 'master')}
          >
            <Database className="h-4 w-4 shrink-0" />
            <span className="truncate">Master Siswa</span>
          </button>
        </div>

        {/* Alur Ujian 1 -> 8 */}
        <div>
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            Alur Ujian
          </div>
          <div className="space-y-0.5">
            {workflowSteps.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-indigo-600 font-semibold text-white'
                      : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : item.done
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {item.stepNum}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.done ? (
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                  ) : (
                    <Clock
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-white/60' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Output Tambahan */}
        <div>
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            Output Tambahan
          </div>
          <div className="space-y-0.5">
            {outputItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={itemClass(activeView === item.id)}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Pengaturan */}
        <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            Pengaturan
          </div>
          <div className="space-y-0.5">
            {settingItems.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectView(u.id)}
                className={itemClass(activeView === u.id)}
              >
                <span className="shrink-0">{u.icon}</span>
                <span className="truncate">{u.label}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>
    </aside>
  );
};
