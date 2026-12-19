import React from 'react';
import { Moon, RotateCcw, Sun, Type } from 'lucide-react';
import {
  DEFAULT_UI_PREFERENCES,
  UiDensity,
  UiFontSize,
  UiPreferences,
  UiTheme,
} from '../utils/preferences';

interface AppSettingsViewProps {
  prefs: UiPreferences;
  onChange: (next: UiPreferences) => void;
}

export const AppSettingsView: React.FC<AppSettingsViewProps> = ({ prefs, onChange }) => {
  const setTheme = (theme: UiTheme) => onChange({ ...prefs, theme });
  const setFontSize = (fontSize: UiFontSize) => onChange({ ...prefs, fontSize });
  const setDensity = (density: UiDensity) => onChange({ ...prefs, density });
  const setSidebarCompact = (sidebarCompact: boolean) => onChange({ ...prefs, sidebarCompact });

  const fontOptions: Array<{ value: UiFontSize; label: string; hint: string }> = [
    { value: 'small', label: 'Kecil', hint: '13.5 px' },
    { value: 'normal', label: 'Normal', hint: '15 px' },
    { value: 'large', label: 'Besar', hint: '16.5 px' },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Preferensi Aplikasi</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pengaturan disimpan otomatis di perangkat ini.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_UI_PREFERENCES })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <section className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {/* Theme */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Tema</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Mode tampilan terang atau gelap.
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                prefs.theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Terang
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                prefs.theme === 'dark'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Gelap
            </button>
          </div>
        </div>

        {/* Font Size */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ukuran Teks</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Sesuaikan skala huruf seluruh halaman.
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {fontOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFontSize(opt.value)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  prefs.fontSize === opt.value
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Type className="h-3 w-3" />
                {opt.label}
                <span className="font-mono-num text-[10px] opacity-80">{opt.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Density */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Kerapatan Ruang</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Jarak tepi area konten utama.
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setDensity('compact')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                prefs.density === 'compact'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Ringkas
            </button>
            <button
              type="button"
              onClick={() => setDensity('comfortable')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                prefs.density === 'comfortable'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Standar
            </button>
          </div>
        </div>

        {/* Sidebar Width */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Lebar Menu Samping</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Perkecil panel kiri agar ruang tabel lebih lega.
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSidebarCompact(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                prefs.sidebarCompact
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Ringkas
            </button>
            <button
              type="button"
              onClick={() => setSidebarCompact(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                !prefs.sidebarCompact
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Standar
            </button>
          </div>
        </div>
      </section>

      {/* Preview Note */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Contoh Tampilan</div>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Asesmen Sumatif Akhir Semester
          </div>
          <div className="font-mono-num text-xs text-slate-600 dark:text-slate-300">
            02-13-0207-001-8 · 32 siswa
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Pratinjau kertas PDF tetap ditampilkan dengan latar putih agar sesuai hasil cetak.
        </p>
      </div>
    </div>
  );
};
