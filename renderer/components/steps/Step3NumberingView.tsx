import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Info, RefreshCw, RotateCcw, Tag } from 'lucide-react';
import type { ExamEvent, Student } from '../../../shared/types';
import { api, SchoolSettingWithImages } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';
import { matchesStudentQuery, QuickStudentSearchBar } from '../QuickStudentSearchBar';

interface Step3NumberingViewProps {
  event: ExamEvent;
  school: SchoolSettingWithImages;
  students: Student[];
  onRefresh: () => Promise<void>;
  onNextStep: () => void;
}

export const Step3NumberingView: React.FC<Step3NumberingViewProps> = ({
  event,
  school,
  students,
  onRefresh,
  onNextStep,
}) => {
  const isAsaj = event.jenis === 'ASAJ';
  const [searchTerm, setSearchTerm] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [kodeProvinsi, setKodeProvinsi] = useState(school.kode_provinsi || '02');
  const [kodeKabupaten, setKodeKabupaten] = useState(school.kode_kabupaten || '13');
  const [kodeSekolah, setKodeSekolah] = useState(school.kode_sekolah || '0207');

  useEffect(() => {
    setKodeProvinsi(school.kode_provinsi || '02');
    setKodeKabupaten(school.kode_kabupaten || '13');
    setKodeSekolah(school.kode_sekolah || '0207');
  }, [school.kode_provinsi, school.kode_kabupaten, school.kode_sekolah]);

  const numberedCount = useMemo(
    () => students.filter((s) => Boolean(s.nomor_peserta && s.nomor_peserta.trim())).length,
    [students]
  );
  const alreadyNumbered = numberedCount > 0;

  const uniqueClasses = useMemo(
    () =>
      Array.from(
        new Set(
          students
            .filter((s) => levelFilter === 'ALL' || String(s.tingkat) === levelFilter)
            .map((s) => s.kelas)
        )
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [students, levelFilter]
  );

  const hasActiveFilter =
    searchTerm.trim().length > 0 ||
    levelFilter !== 'ALL' ||
    classFilter !== 'ALL' ||
    genderFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setLevelFilter('ALL');
    setClassFilter('ALL');
    setGenderFilter('ALL');
  };

  const visibleStudents = useMemo(() => {
    const filtered = students.filter((s) => {
      if (levelFilter !== 'ALL' && String(s.tingkat) !== levelFilter) return false;
      if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
      if (genderFilter !== 'ALL' && s.jk !== genderFilter) return false;
      return matchesStudentQuery(s, searchTerm);
    });
    return [...filtered].sort((a, b) =>
      (a.nomor_peserta ?? '9999').localeCompare(b.nomor_peserta ?? '9999', undefined, { numeric: true })
    );
  }, [students, levelFilter, classFilter, genderFilter, searchTerm]);

  const runGenerate = async () => {
    setConfirmOpen(false);
    setLoading(true);
    setInfoMsg(null);
    try {
      const res = isAsaj
        ? await api.generateNumbers(event.id, {
            kodeProvinsi: kodeProvinsi.trim() || '02',
            kodeKabupaten: kodeKabupaten.trim() || '13',
            kodeSekolah: kodeSekolah.trim() || '0207',
          })
        : await api.generateNumbers(event.id);
      await onRefresh();
      setInfoMsg(
        isAsaj
          ? `Berhasil menetapkan nomor peserta ASAJ (${kodeProvinsi || '02'}-${kodeKabupaten || '13'}-${kodeSekolah || '0207'}-001-8 ...) untuk ${res.count} peserta.`
          : `Berhasil menetapkan nomor peserta 4 digit unik untuk ${res.count} peserta.`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleClickGenerate = () => {
    if (alreadyNumbered) {
      setConfirmOpen(true);
    } else {
      runGenerate();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Langkah 3: Nomor Peserta Ujian</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isAsaj ? (
              <>
                Khusus ASAJ menghasilkan format{' '}
                <span className="font-mono-num font-semibold text-indigo-700">
                  [Prov]-[Kab]-[Sekolah]-[001..]-[Unik]
                </span>{' '}
                dengan kode unik berurutan menurun <span className="font-mono-num font-semibold">8,7,6,5,4,3,2,1,9</span> (atau gunakan nomor yang sudah diimpor dari Excel).
              </>
            ) : (
              <>
                Jika kolom <span className="font-semibold text-slate-800 dark:text-slate-200">Nomor Peserta</span> sudah diisi di Excel, Anda dapat langsung menggunakannya tanpa generate ulang, atau klik tombol di samping untuk membuat otomatis pola{' '}
                <span className="font-mono-num font-semibold">[Tingkat][001..]</span>.
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleClickGenerate}
            disabled={students.length === 0 || loading}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />
            ) : alreadyNumbered ? (
              <RefreshCw className="h-4 w-4" />
            ) : (
              <Tag className="h-4 w-4" />
            )}
            {loading
              ? 'Memproses...'
              : alreadyNumbered
              ? 'Generate Ulang Nomor Otomatis'
              : 'Generate Nomor Peserta'}
          </button>
          {alreadyNumbered && (
            <button
              type="button"
              onClick={onNextStep}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 whitespace-nowrap"
            >
              Lanjut ke Langkah 4: Ruangan
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {alreadyNumbered && !infoMsg && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium text-sky-900">
          <Info className="h-4 w-4 shrink-0 text-sky-600" />
          <span>
            Status Penomoran: <strong className="font-mono-num text-sky-950">{numberedCount}</strong> dari{' '}
            <strong className="font-mono-num text-sky-950">{students.length}</strong> peserta sudah memiliki Nomor Peserta (hasil import Excel atau generate sebelumnya).
          </span>
        </div>
      )}

      {infoMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span>{infoMsg}</span>
        </div>
      )}

      {isAsaj && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-5 text-slate-900 dark:text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pengaturan Kode Nomor Peserta ASAJ</h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Pola: Kode Provinsi - Kode Kab/Kota - Kode Sekolah - Nomor Urut (3 digit) - Kode Unik (8,7,6,5,4,3,2,1,9 berulang)
              </p>
            </div>
            <div className="rounded-lg border border-indigo-200 bg-white px-3.5 py-2 font-mono-num text-sm font-bold text-indigo-700 dark:bg-slate-900">
              {kodeProvinsi || '02'}-{kodeKabupaten || '13'}-{kodeSekolah || '0207'}-001-8
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Kode Provinsi</label>
              <input
                type="text"
                value={kodeProvinsi}
                onChange={(e) => setKodeProvinsi(e.target.value)}
                placeholder="02"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Kode Kabupaten / Kota</label>
              <input
                type="text"
                value={kodeKabupaten}
                onChange={(e) => setKodeKabupaten(e.target.value)}
                placeholder="13"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Kode Sekolah</label>
              <input
                type="text"
                value={kodeSekolah}
                onChange={(e) => setKodeSekolah(e.target.value)}
                placeholder="0207"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}

      {/* Summary per Tingkat */}
      <div className={`grid grid-cols-1 gap-4 ${isAsaj ? 'sm:grid-cols-1' : 'sm:grid-cols-3'}`}>
        {(isAsaj ? [9] : [7, 8, 9]).map((lvl) => {
          const list = students.filter((s) => s.tingkat === lvl);
          const nums = list
            .map((s) => s.nomor_peserta)
            .filter((n): n is string => Boolean(n && n.trim()))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
          return (
            <div key={lvl} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
              <div className="text-xs font-semibold text-indigo-700">Tingkat {lvl}</div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
                {list.length} peserta
              </div>
              <div className="mt-1 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                {nums.length > 0
                  ? `Rentang: ${nums[0]} s/d ${nums[nums.length - 1]}`
                  : 'Belum ada nomor peserta'}
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Student Search Filter Bar */}
      {students.length > 0 && (
        <QuickStudentSearchBar
          query={searchTerm}
          onQueryChange={setSearchTerm}
          matchCount={visibleStudents.length}
          totalCount={students.length}
          hasActiveFilter={hasActiveFilter}
          onResetFilters={resetFilters}
          ariaLabel="Pencarian cepat daftar nomor peserta"
        >
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter kelas"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <option value="ALL">Semua Kelas ({uniqueClasses.length})</option>
            {uniqueClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'ALL' | 'L' | 'P')}
            aria-label="Filter jenis kelamin"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <option value="ALL">Semua JK</option>
            <option value="L">Laki-laki (L)</option>
            <option value="P">Perempuan (P)</option>
          </select>
        </QuickStudentSearchBar>
      )}

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Daftar Nomor Peserta (<span className="font-mono-num">{visibleStudents.length}</span>)
          </h2>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {['ALL', '7', '8', '9'].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setLevelFilter(val);
                  setClassFilter('ALL');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  levelFilter === val
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {val === 'ALL' ? 'Semua Tingkat' : `Kelas ${val}`}
              </button>
            ))}
          </div>
        </div>

        {students.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Import peserta pada Langkah 2 terlebih dahulu sebelum mengatur nomor peserta.
          </div>
        ) : visibleStudents.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <div>Tidak ada peserta yang cocok dengan pencarian atau filter yang dipilih.</div>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter Pencarian
            </button>
          </div>
        ) : (
          <div className="mt-4 max-h-[420px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">No</th>
                  <th className="px-3 py-2.5">Nomor Peserta</th>
                  <th className="px-3 py-2.5">Nama Peserta</th>
                  <th className="px-3 py-2.5">Kelas</th>
                  <th className="px-3 py-2.5">JK</th>
                  <th className="px-3 py-2.5">NISN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleStudents.slice(0, 250).map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-3 py-2 font-mono-num text-xs text-slate-500 dark:text-slate-400">{idx + 1}</td>
                    <td className="px-3 py-2 font-mono-num text-base font-bold text-indigo-700">
                      {s.nomor_peserta ?? <span className="text-xs font-normal text-amber-600">Belum ada</span>}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{s.nama}</td>
                    <td className="px-3 py-2 font-mono-num">{s.kelas}</td>
                    <td className="px-3 py-2">{s.jk}</td>
                    <td className="px-3 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">{s.nisn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleStudents.length > 250 && (
              <div className="bg-slate-50 px-4 py-2 text-center text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                Menampilkan 250 dari {visibleStudents.length} peserta yang cocok. Gunakan pencarian atau filter untuk melihat data spesifik.
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Generate Ulang Nomor Peserta?"
        message="Nomor peserta yang sudah ada (termasuk dari import Excel) akan dihitung ulang sesuai urutan kelas dan abjad nama. Lanjutkan?"
        confirmLabel="Ya, Generate Ulang"
        danger={false}
        onConfirm={runGenerate}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
