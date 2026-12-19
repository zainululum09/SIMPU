import React from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import type { Student } from '../../shared/types';

export function matchesStudentQuery(
  student: Pick<Student, 'nama' | 'kelas' | 'nisn' | 'nipd'> & { nomor_peserta?: string | null },
  rawQuery: string
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  return (
    student.nama.toLowerCase().includes(q) ||
    (student.nomor_peserta ?? '').toLowerCase().includes(q) ||
    student.nisn.toLowerCase().includes(q) ||
    student.nipd.toLowerCase().includes(q) ||
    student.kelas.toLowerCase().includes(q)
  );
}

interface QuickStudentSearchBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  placeholder?: string;
  matchCount: number;
  totalCount: number;
  hasActiveFilter?: boolean;
  onResetFilters?: () => void;
  children?: React.ReactNode;
  ariaLabel?: string;
}

export const QuickStudentSearchBar: React.FC<QuickStudentSearchBarProps> = ({
  query,
  onQueryChange,
  placeholder = 'Cari cepat peserta: nama, no. peserta, NISN, NIPD, atau kelas...',
  matchCount,
  totalCount,
  hasActiveFilter,
  onResetFilters,
  children,
  ariaLabel = 'Filter pencarian peserta ujian',
}) => {
  const isFiltered = hasActiveFilter ?? query.trim().length > 0;

  return (
    <div
      role="search"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="relative min-w-[240px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && query) {
              onQueryChange('');
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label="Hapus pencarian"
            title="Hapus pencarian"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}

      <div className="ml-auto flex items-center gap-2.5 text-xs">
        <span
          className={`font-mono-num font-semibold ${
            isFiltered
              ? matchCount > 0
                ? 'text-indigo-700'
                : 'text-red-600'
              : 'text-slate-500'
          }`}
        >
          {isFiltered ? `${matchCount} dari ${totalCount} peserta` : `${totalCount} peserta`}
        </span>

        {isFiltered && onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        )}
      </div>
    </div>
  );
};
