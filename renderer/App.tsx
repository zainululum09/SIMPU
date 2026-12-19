import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Moon,
  Printer,
  Settings,
  Sun,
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
import { AppSettingsView } from './components/AppSettingsView';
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
import {
  applyUiPreferences,
  loadUiPreferences,
  saveUiPreferences,
  UiPreferences,
} from './utils/preferences';

export function App() {
  const [activeView, setActiveView] = useState<ActiveViewId>('dashboard');
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPreferences());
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

  const updateUiPrefs = useCallback((next: UiPreferences) => {
    setUiPrefs(next);
    saveUiPreferences(next);
    applyUiPreferences(next);
  }, []);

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
    dashboard: 'Dashboard',
    master: 'Master Siswa',
    step1: '1. Event Ujian',
    step2: '2. Peserta Event',
    step3: '3. Nomor Peserta',
    step4: '4. Ruangan',
    step5: '5. Reguler & Santri',
    step6: activeEvent?.jenis === 'ASAJ' ? '6. Distribusi & Denah ASAJ' : '6. Distribusi & Denah',
    step7: '7. Jadwal Ujian',
    step8: '8. Cetak Dokumen',
    skenario: 'Rekap Skenario',
    praktik: 'Kartu Praktik (A6)',
    school: 'Profil Sekolah',
    backup: 'Backup & Restore',
    logs: 'Log Aktivitas',
    settings: 'Preferensi Aplikasi',
    help: 'Panduan',
  };

  if (loading || !school) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 dark:bg-slate-900">
        <div className="w-full max-w-xs rounded-xl border border-slate-200 bg-white p-7 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600 dark:border-indigo-900 dark:border-t-indigo-400" />
          </div>
          <h2 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">Memuat SIMPU</h2>
          <div className="mt-4 space-y-2">
            <div className="h-2 w-full rounded-full animate-shimmer" />
            <div className="mx-auto h-2 w-2/3 rounded-full animate-shimmer" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell flex h-screen overflow-hidden bg-slate-100/80 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <StepSidebar
        activeView={activeView}
        onSelectView={setActiveView}
        events={events}
        activeEventId={activeEventId}
        onSelectEvent={handleSelectEvent}
        wizard={summary?.wizard ?? null}
        compact={uiPrefs.sidebarCompact}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Minimal Top Bar */}
        <header className="no-print sticky top-0 z-20 flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-2.5 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
          <div className="flex min-w-0 items-center gap-2 text-sm font-bold tracking-tight whitespace-nowrap">
            <span className="truncate">{viewTitleMap[activeView]}</span>
            {activeEvent && activeView.startsWith('step') && (
              <>
                <span className="text-slate-300 dark:text-slate-600">/</span>
                <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                  {activeEvent.nama}
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() =>
                updateUiPrefs({
                  ...uiPrefs,
                  theme: uiPrefs.theme === 'dark' ? 'light' : 'dark',
                })
              }
              title={uiPrefs.theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              aria-label={uiPrefs.theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {uiPrefs.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              title="Preferensi Aplikasi"
              aria-label="Preferensi Aplikasi"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                activeView === 'settings'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('step8')}
              disabled={!activeEvent}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak
            </button>
          </div>
        </header>

        {/* Main Scrollable Content Area */}
        <main className="app-main-scroll custom-scrollbar relative min-h-0 w-full flex-1 overflow-y-auto p-4 sm:p-6">
          {eventLoading && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200">
              <div className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600 dark:border-indigo-800 dark:border-t-indigo-400" />
              <span>Memuat data...</span>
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

          {activeView === 'skenario' && (
            <RekapSkenarioView
              event={activeEvent}
              students={students}
              rooms={rooms}
              classes={classes}
              distribution={distribution}
              onRefresh={refreshAll}
              onGoToStep6={() => setActiveView('step6')}
              onGoToStep1={() => setActiveView('step1')}
            />
          )}

          {activeView === 'praktik' && (
            <PraktikCardView activeEventId={activeEventId} school={school} />
          )}

          {!activeEvent &&
            ['step2', 'step3', 'step4', 'step5', 'step6', 'step7', 'step8'].includes(activeView) && (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <CalendarDays className="mx-auto h-9 w-9 text-indigo-600 dark:text-indigo-400" />
                <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
                  Belum Ada Event Aktif
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Buat event ujian terlebih dahulu di langkah 1.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('step1')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Buat Event
                  <ArrowRight className="h-3.5 w-3.5" />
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

          {activeView === 'settings' && (
            <AppSettingsView prefs={uiPrefs} onChange={updateUiPrefs} />
          )}

          {activeView === 'help' && <HelpGuideView />}
        </main>
      </div>
    </div>
  );
}

export default App;
