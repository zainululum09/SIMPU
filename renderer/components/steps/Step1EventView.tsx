import React, { useState } from 'react';
import { ArrowRight, CalendarDays, Check, Copy, Edit3, Plus, Save, Trash2, X } from 'lucide-react';
import type { EventJenis, ExamEvent } from '../../../shared/types';
import { api } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';

interface Step1EventViewProps {
  events: ExamEvent[];
  activeEventId: number | null;
  onSelectEvent: (id: number) => void;
  onRefresh: () => Promise<void>;
  onNextStep: () => void;
}

const JENIS_OPTIONS: Array<{ value: EventJenis; label: string }> = [
  { value: 'ASTS', label: 'ASTS (Asesmen Sumatif Tengah Semester)' },
  { value: 'ASAS', label: 'ASAS (Asesmen Sumatif Akhir Semester)' },
  { value: 'ASAT', label: 'ASAT (Asesmen Sumatif Akhir Tahun)' },
  { value: 'ASAJ', label: 'ASAJ (Asesmen Sumatif Akhir Jenjang - Khusus Kelas 9)' },
];

export const Step1EventView: React.FC<Step1EventViewProps> = ({
  events,
  activeEventId,
  onSelectEvent,
  onRefresh,
  onNextStep,
}) => {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nama, setNama] = useState('');
  const [jenis, setJenis] = useState<EventJenis>('ASAS');
  const [tahunAjaran, setTahunAjaran] = useState('2026/2027');
  const [semester, setSemester] = useState('Ganjil');
  const [tanggalMulai, setTanggalMulai] = useState('2026-12-07');
  const [tanggalSelesai, setTanggalSelesai] = useState('2026-12-11');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExamEvent | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setNama('');
    setJenis('ASAS');
    setTahunAjaran('2026/2027');
    setSemester('Ganjil');
    setTanggalMulai('2026-12-07');
    setTanggalSelesai('2026-12-11');
    setErrorMsg(null);
  };

  const handleStartEdit = (ev: ExamEvent) => {
    setEditingId(ev.id);
    setNama(ev.nama);
    setJenis(ev.jenis);
    setTahunAjaran(ev.tahun_ajaran);
    setSemester(ev.jenis === 'ASAJ' ? 'Genap' : ev.semester);
    setTanggalMulai(ev.tanggal_mulai);
    setTanggalSelesai(ev.tanggal_selesai);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) {
      setErrorMsg('Nama event wajib diisi.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const resolvedSemester = jenis === 'ASAJ' ? 'Genap' : semester;
      if (editingId) {
        await api.updateEvent(editingId, {
          nama,
          jenis,
          tahun_ajaran: tahunAjaran,
          semester: resolvedSemester,
          tanggal_mulai: tanggalMulai,
          tanggal_selesai: tanggalSelesai,
        });
        await onRefresh();
        resetForm();
      } else {
        const created = await api.createEvent({
          nama,
          jenis,
          tahun_ajaran: tahunAjaran,
          semester: resolvedSemester,
          tanggal_mulai: tanggalMulai,
          tanggal_selesai: tanggalSelesai,
        });
        await onRefresh();
        onSelectEvent(created.id);
        resetForm();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: number) => {
    const dup = await api.duplicateEvent(id);
    await onRefresh();
    onSelectEvent(dup.id);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await api.deleteEvent(deleteTarget.id);
    setDeleteTarget(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Langkah 1: Buat atau Pilih Event Ujian</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Setiap event menyimpan peserta, ruangan, kelompok Santri, jadwal, dan hasil distribusi secara terpisah.
          </p>
        </div>
        {activeEventId && (
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
          >
            Lanjut ke Langkah 2: Import Peserta
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Form Buat / Edit Event */}
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingId ? 'Ubah Detail Event' : 'Buat Event Ujian Baru'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 rounded-md bg-slate-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <X className="h-3.5 w-3.5" />
                Batal Edit
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Nama Event Ujian</label>
              <input
                type="text"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Contoh: ASAS Semester Genap 2026/2027"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Jenis Ujian</label>
              <select
                value={jenis}
                onChange={(e) => {
                  const nextJenis = e.target.value as EventJenis;
                  setJenis(nextJenis);
                  if (nextJenis === 'ASAJ') {
                    setSemester('Genap');
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
              >
                {JENIS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {jenis === 'ASAJ' && (
                <p className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-900">
                  Khusus ASAJ: otomatis Semester Genap, hanya menerima peserta tingkat 9, distribusi berurutan sesuai Nomor Peserta, 1 meja untuk 1 peserta, serta mendukung pas foto &amp; tempat/tanggal lahir siswa.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Tahun Ajaran</label>
                <input
                  type="text"
                  value={tahunAjaran}
                  onChange={(e) => setTahunAjaran(e.target.value)}
                  placeholder="2026/2027"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Semester</label>
                <select
                  value={jenis === 'ASAJ' ? 'Genap' : semester}
                  onChange={(e) => setSemester(e.target.value)}
                  disabled={jenis === 'ASAJ'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 dark:border-slate-700"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
                {jenis === 'ASAJ' && (
                  <p className="mt-1 text-[11px] font-medium text-indigo-700">
                    Otomatis Semester Genap untuk ASAJ.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Tanggal Mulai</label>
                <input
                  type="date"
                  value={tanggalMulai}
                  onChange={(e) => setTanggalMulai(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Tanggal Selesai</label>
                <input
                  type="date"
                  value={tanggalSelesai}
                  onChange={(e) => setTanggalSelesai(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-800 focus:outline-none dark:border-slate-700"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editingId ? 'Simpan Perubahan Event' : 'Buat Event Baru'}
            </button>
          </div>
        </form>

        {/* Daftar Event */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-700 dark:bg-slate-900">
          <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            Daftar Event Tersimpan ({events.length})
          </h2>

          {events.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada event ujian. Silakan buat event pertama melalui formulir di samping.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {events.map((ev) => {
                const isActive = ev.id === activeEventId;
                return (
                  <div
                    key={ev.id}
                    className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 text-slate-900 transition-colors ${
                      isActive
                        ? 'border-indigo-300 bg-indigo-50/70'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={`rounded border px-2 py-0.5 font-bold ${
                            isActive
                              ? 'border-indigo-200 bg-white text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {ev.jenis}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>TA {ev.tahun_ajaran}</span>
                        <span aria-hidden="true">·</span>
                        <span>Semester {ev.semester}</span>
                      </div>
                      <div className="mt-1.5 truncate text-base font-bold text-slate-900 dark:text-slate-100">{ev.nama}</div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                        <CalendarDays className="h-3.5 w-3.5 text-indigo-600" />
                        <span className="font-mono-num">
                          {ev.tanggal_mulai} s/d {ev.tanggal_selesai}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isActive ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">
                          <Check className="h-4 w-4" />
                          Sedang Aktif
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectEvent(ev.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Pilih Event Ini
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleStartEdit(ev)}
                        className="rounded-lg bg-amber-500 p-2 text-slate-950 hover:bg-amber-400"
                        title="Edit event"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(ev.id)}
                        className="rounded-lg bg-indigo-500 p-2 text-white hover:bg-indigo-400"
                        title="Duplikat event"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ev)}
                        className="rounded-lg bg-rose-600 p-2 text-white hover:bg-rose-500"
                        title="Hapus event"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Event Ujian?"
        message={`Yakin ingin menghapus "${deleteTarget?.nama}"? Semua data peserta, ruangan, jadwal, dan distribusi di event ini akan ikut terhapus permanen.`}
        confirmLabel="Ya, Hapus Event"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
