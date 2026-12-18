import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  DatabaseBackup,
  HelpCircle,
  LayoutDashboard,
  Printer,
  School,
  Users,
} from 'lucide-react';
import type {
  DistributionResult,
  EventSummary,
  ExamEvent,
  Room,
  RoomSeatingPlan,
  Schedule,
  Student,
  SubjectConfig,
} from '../shared/types';
import { api, SchoolSettingWithImages } from './api';
import { ActivityLogsView } from './components/ActivityLogsView';
import { BackupRestoreView } from './components/BackupRestoreView';
import { DashboardView } from './components/DashboardView';
import { HelpGuideView } from './components/HelpGuideView';
import { MasterStudentsView } from './components/MasterStudentsView';
import { PraktikCardView } from './components/PraktikCardView';
import { RekapSkenarioView } from './components/RekapSkenarioView';
import { SchoolSettingsView } from './components/SchoolSettingsView';
import { ActiveViewId, StepSidebar } from './components/StepSidebar';
import { Step1EventView } from './components/steps/Step1EventView';
import { Step2ImportView } from './components/steps/Step2ImportView';
import { Step3NumberingView } from './components/steps/Step3NumberingView';
import { Step4RoomsView } from './components/steps/Step4RoomsView';
import { ClassStatRow, Step5ClassesView } from './components/steps/Step5ClassesView';
import { Step6DistributionView } from './components/steps/Step6DistributionView';
import { Step7ScheduleView } from './components/steps/Step7ScheduleView';
import { Step8PrintView } from './components/steps/Step8PrintView';

export function App() {
  const [activeView, setActiveView] = useState<ActiveViewId>('dashboard');
  const [events, setEvents] = useState<ExamEvent[]>([]);
  const [activeEventId, setActiveEventId] = useState<number | null>(null);
  const [school, setSchool] = useState<SchoolSettingWithImages | null>(null);

  const [summary, setSummary] = useState<EventSummary | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassStatRow[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [distribution, setDistribution] = useState<DistributionResult | null>(null);
  const [seatingPlans, setSeatingPlans] = useState<RoomSeatingPlan[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [subjectConfigs, setSubjectConfigs] = useState<SubjectConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventLoading, setEventLoading] = useState(false);

  const loadGlobal = useCallback(async (preferEventId?: number | null) => {
    const [evList, schoolData] = await Promise.all([api.listEvents(), api.getSchoolSettings()]);
    setEvents(evList);
    setSchool(schoolData);

    let nextId = preferEventId ?? activeEventId;
    if (!nextId || !evList.some((e) => e.id === nextId)) {
      nextId = evList[0]?.id ?? null;
    }
    setActiveEventId(nextId);
    return nextId;
  }, [activeEventId]);

  const loadEventData = useCallback(async (eventId: number | null) => {
    if (!eventId) {
      setSummary(null);
      setStudents([]);
      setClasses([]);
      setRooms([]);
      setDistribution(null);
      setSeatingPlans([]);
      setSchedules([]);
      setSubjectConfigs([]);
      return;
    }

    const [sum, stu, cls, rm, dist, seat, sch, subCfg] = await Promise.all([
      api.getEventSummary(eventId),
      api.listStudents(eventId),
      api.listClasses(eventId),
      api.listRooms(eventId),
      api.getDistribution(eventId),
      api.getSeatingPlans(eventId),
      api.listSchedules(eventId),
      api.listSubjectConfigs(eventId),
    ]);

    setSummary(sum);
    setStudents(stu);
    setClasses(cls);
    setRooms(rm);
    setDistribution(dist);
    setSeatingPlans(seat);
    setSchedules(sch);
    setSubjectConfigs(subCfg);
  }, []);

  const refreshAll = useCallback(async (overrideEventId?: number | null) => {
    setEventLoading(true);
    try {
      const id = await loadGlobal(overrideEventId);
      await loadEventData(id);
    } finally {
      setEventLoading(false);
    }
  }, [loadGlobal, loadEventData]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const id = await loadGlobal();
        if (mounted) await loadEventData(id);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectEvent = async (id: number) => {
    setActiveEventId(id);
    setEventLoading(true);
    try {
      await loadEventData(id);
    } finally {
      setEventLoading(false);
    }
  };

  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;

  const viewTitleMap: Record<ActiveViewId, string> = {
    dashboard: 'Ringkasan Dashboard',
    master: 'Menu Utama / Master Siswa Tahunan',
    skenario: 'Rekap Skenario Pembagian Ruang',
    praktik: 'Menu Utama / Kartu Ujian Praktik (Kelas 9 • A6)',
    step1: 'Langkah 1 / Event Ujian',
    step2: 'Menu Utama / Peserta Event Aktif',
    step3: 'Langkah 2 / Nomor Peserta',
    step4: 'Langkah 3 / Ruangan & Kapasitas',
    step5: 'Langkah 4 / Reguler & Santri',
    step6: activeEvent?.jenis === 'ASAJ' ? 'Langkah 5 / Distribusi ASAJ & Denah 1 Meja' : 'Langkah 5 / Distribusi & Denah Zigzag',
    step7: 'Langkah 6 / Atur Jadwal Ujian',
    step8: 'Langkah 7 / Cetak Dokumen PDF',
    school: 'Pengaturan Kop & TTD Sekolah',
    backup: 'Backup & Restore Database',
    logs: 'Log Aktivitas Panitia',
    help: 'Bantuan & Panduan',
  };

  if (loading || !school) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
          </div>
          <h2 className="mt-4 text-base font-bold text-slate-900">Memuat SIMPU Ujian</h2>
          <p className="mt-1 text-xs text-slate-500">Menyiapkan data event, peserta, dan pengaturan sekolah...</p>
          <div className="mt-5 space-y-2">
            <div className="h-2.5 w-full rounded-full animate-shimmer" />
            <div className="mx-auto h-2.5 w-2/3 rounded-full animate-shimmer" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell flex h-screen overflow-hidden bg-slate-100/80 text-slate-900">
      <StepSidebar
        activeView={activeView}
        onSelectView={setActiveView}
        events={events}
        activeEventId={activeEventId}
        onSelectEvent={handleSelectEvent}
        wizard={summary?.wizard ?? null}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Fixed Light Top Bar */}
        <header className="no-print sticky top-0 z-20 flex shrink-0 items-center justify-between gap-6 border-b border-slate-200 bg-white px-6 py-3 text-slate-900 shadow-2xs">
          <div className="min-w-0 truncate text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {viewTitleMap[activeView]}
          </div>

          <nav className="hidden items-center gap-2 text-xs font-semibold lg:flex">
            <button
              type="button"
              onClick={() => setActiveView('dashboard')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'dashboard'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => setActiveView('step2')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'step2'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Data Peserta
            </button>
            <button
              type="button"
              onClick={() => setActiveView('school')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'school'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <School className="h-3.5 w-3.5" />
              {school.nama_sekolah}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('backup')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'backup'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <DatabaseBackup className="h-3.5 w-3.5" />
              Backup Data
            </button>
            <button
              type="button"
              onClick={() => setActiveView('help')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'help'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Bantuan
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('step8')}
              disabled={!activeEvent}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Dokumen
            </button>
          </div>
        </header>

        {/* Main Scrollable Content Area */}
        <main className="app-main-scroll custom-scrollbar relative min-h-0 w-full flex-1 overflow-y-auto p-4 sm:p-6">
          {eventLoading && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-800 shadow-2xs">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600 shrink-0" />
              <span>Memuat dan menyegarkan data event...</span>
            </div>
          )}
          {activeView === 'dashboard' && (
            <DashboardView
              summary={summary}
              distribution={distribution}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'master' && (
            <MasterStudentsView
              events={events}
              onRefreshApp={() => refreshAll()}
            />
          )}

          {activeView === 'skenario' && (
            <RekapSkenarioView
              event={activeEvent}
              students={students}
              rooms={rooms}
              classes={classes}
              distribution={distribution}
              onRefresh={refreshAll}
              onGoToStep6={() => setActiveView('step6')}
            />
          )}

          {activeView === 'praktik' && (
            <PraktikCardView activeEventId={activeEventId} school={school} />
          )}

          {activeView === 'step1' && (
            <Step1EventView
              events={events}
              activeEventId={activeEventId}
              onSelectEvent={handleSelectEvent}
              onRefresh={() => refreshAll()}
              onNextStep={() => setActiveView('step2')}
            />
          )}

          {activeView === 'step2' && activeEvent && (
            <Step2ImportView
              event={activeEvent}
              students={students}
              onRefresh={() => refreshAll(activeEvent.id)}
              onGoToStep5={() => setActiveView('step5')}
              onGoToStep3={() => setActiveView('step3')}
              onOpenMaster={() => setActiveView('master')}
            />
          )}

          {activeView === 'step3' && activeEvent && (
            <Step3NumberingView
              event={activeEvent}
              school={school}
              students={students}
              onRefresh={() => refreshAll(activeEvent.id)}
              onNextStep={() => setActiveView('step4')}
            />
          )}

          {activeView === 'step4' && activeEvent && (
            <Step4RoomsView
              event={activeEvent}
              rooms={rooms}
              students={students}
              onRefresh={() => refreshAll(activeEvent.id)}
              onNextStep={() => setActiveView('step5')}
            />
          )}

          {activeView === 'step5' && activeEvent && (
            <Step5ClassesView
              event={activeEvent}
              classes={classes}
              hasExistingDistribution={Boolean(distribution)}
              onRefresh={() => refreshAll(activeEvent.id)}
              onNextStep={() => setActiveView('step6')}
            />
          )}

          {activeView === 'step6' && activeEvent && (
            <Step6DistributionView
              event={activeEvent}
              students={students}
              rooms={rooms}
              classes={classes}
              distribution={distribution}
              seatingPlans={seatingPlans}
              onRefresh={() => refreshAll(activeEvent.id)}
              onGoToStep5={() => setActiveView('step5')}
              onNextStep={() => setActiveView('step7')}
            />
          )}

          {activeView === 'step7' && activeEvent && (
            <Step7ScheduleView
              event={activeEvent}
              schedules={schedules}
              subjectConfigs={subjectConfigs}
              classes={classes}
              onRefresh={() => refreshAll(activeEvent.id)}
              onNextStep={() => setActiveView('step8')}
            />
          )}

          {activeView === 'step8' && activeEvent && (
            <Step8PrintView
              event={activeEvent}
              school={school}
              students={students}
              rooms={rooms}
              classes={classes}
              schedules={schedules}
              distribution={distribution}
            />
          )}

          {!activeEvent &&
            ['step2', 'step3', 'step4', 'step5', 'step6', 'step7', 'step8'].includes(activeView) && (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-900 shadow-2xs">
                <CalendarDays className="mx-auto h-10 w-10 text-indigo-600" />
                <h2 className="mt-3 text-lg font-bold text-slate-900">Pilih atau Buat Event Terlebih Dahulu</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Belum ada event ujian yang aktif saat ini.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('step1')}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <CalendarDays className="h-4 w-4" />
                  Buka Langkah 1: Event Ujian
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

          {activeView === 'school' && (
            <SchoolSettingsView school={school} onRefresh={() => refreshAll()} />
          )}

          {activeView === 'backup' && (
            <BackupRestoreView onRestored={() => refreshAll()} />
          )}

          {activeView === 'logs' && <ActivityLogsView eventId={activeEventId} />}

          {activeView === 'help' && <HelpGuideView />}
        </main>
      </div>
    </div>
  );
}

export default App;
