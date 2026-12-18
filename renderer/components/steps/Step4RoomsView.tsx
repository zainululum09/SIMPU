import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Layers, Plus, Trash2 } from 'lucide-react';
import type { ExamEvent, Room, Student } from '../../../shared/types';
import { api } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';

interface Step4RoomsViewProps {
  event: ExamEvent;
  rooms: Room[];
  students: Student[];
  onRefresh: () => Promise<void>;
  onNextStep: () => void;
}

export const Step4RoomsView: React.FC<Step4RoomsViewProps> = ({
  event,
  rooms,
  students,
  onRefresh,
  onNextStep,
}) => {
  const [newName, setNewName] = useState(`Ruang ${String(rooms.length + 1).padStart(2, '0')}`);
  const [newCap, setNewCap] = useState(32);
  const [batchCount, setBatchCount] = useState(5);
  const [batchCap, setBatchCap] = useState(32);
  const [deleteRoom, setDeleteRoom] = useState<Room | null>(null);

  const totalCapacity = rooms.reduce((sum, r) => sum + r.kapasitas, 0);
  const totalStudents = students.length;
  const isEnough = totalCapacity >= totalStudents && rooms.length > 0;

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await api.createRoom(event.id, { nama: newName.trim(), kapasitas: Number(newCap) || 30 });
    await onRefresh();
    setNewName(`Ruang ${String(rooms.length + 2).padStart(2, '0')}`);
  };

  const handleBatchAdd = async () => {
    if (batchCount < 1) return;
    await api.batchCreateRooms(event.id, Number(batchCount), Number(batchCap) || 30);
    await onRefresh();
  };

  const handleCapacityChange = async (room: Room, capStr: string) => {
    const val = parseInt(capStr, 10);
    if (isNaN(val) || val < 2) return;
    await api.updateRoom(room.id, { kapasitas: val });
    await onRefresh();
  };

  const handleNameChange = async (room: Room, nama: string) => {
    if (!nama.trim()) return;
    await api.updateRoom(room.id, { nama: nama.trim() });
    await onRefresh();
  };

  const handleConfirmDelete = async () => {
    if (!deleteRoom) return;
    await api.deleteRoom(deleteRoom.id);
    setDeleteRoom(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Langkah 4: Atur Ruangan & Kapasitas</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kapasitas tiap ruangan boleh berbeda-beda sesuai kondisi ruang kelas sebenarnya.
          </p>
        </div>
        <button
          type="button"
          onClick={onNextStep}
          disabled={rooms.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
        >
          Lanjut ke Langkah 5: Reguler &amp; Santri
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Capacity Check Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${
          isEnough
            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
            : 'border-rose-200 bg-rose-50 text-rose-950'
        }`}
      >
        <div className="flex items-center gap-3">
          {isEnough ? (
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-6 w-6 shrink-0 text-rose-600" />
          )}
          <div>
            <div className="text-sm font-bold">
              {isEnough
                ? 'Total kapasitas ruangan mencukupi seluruh peserta.'
                : 'Peringatan: Total kapasitas belum mencukupi seluruh peserta!'}
            </div>
            <div className={`mt-0.5 text-xs ${isEnough ? 'text-emerald-800' : 'text-rose-800'}`}>
              Jumlah Ruangan: <span className="font-mono-num font-bold">{rooms.length}</span> · Total Kapasitas:{' '}
              <span className="font-mono-num font-bold">{totalCapacity}</span> kursi · Total Peserta:{' '}
              <span className="font-mono-num font-bold">{totalStudents}</span> siswa
            </div>
          </div>
        </div>
        <div className={`font-mono-num text-lg font-bold ${isEnough ? 'text-emerald-800' : 'text-rose-800'}`}>
          {totalCapacity >= totalStudents
            ? `Sisa +${totalCapacity - totalStudents} kursi`
            : `Kurang ${totalStudents - totalCapacity} kursi`}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Add Forms */}
        <div className="space-y-5 lg:col-span-4">
          <form onSubmit={handleAddSingle} className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
            <h2 className="text-base font-bold text-slate-900">Tambah 1 Ruangan</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">Nama Ruangan</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Contoh: Ruang 01"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Kapasitas (Kursi)</label>
                <input
                  type="number"
                  min={2}
                  max={80}
                  value={newCap}
                  onChange={(e) => setNewCap(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Tambah Ruangan
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
            <h2 className="text-base font-bold text-slate-900">Tambah Banyak Ruangan Sekaligus</h2>
            <p className="mt-1 text-xs text-slate-600">
              Membuat Ruang {String(rooms.length + 1).padStart(2, '0')} s/d Ruang {String(rooms.length + batchCount).padStart(2, '0')} secara otomatis, lalu kapasitas tiap ruang bisa diubah di tabel.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Jumlah Ruang</label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={batchCount}
                  onChange={(e) => setBatchCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Kapasitas Awal</label>
                <input
                  type="number"
                  min={2}
                  max={80}
                  value={batchCap}
                  onChange={(e) => setBatchCap(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleBatchAdd}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Layers className="h-4 w-4" />
              Buat {batchCount} Ruangan
            </button>
          </div>
        </div>

        {/* Rooms Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
            Daftar Ruangan Ujian ({rooms.length})
          </h2>

          {rooms.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Belum ada ruangan. Tambahkan ruangan melalui form di sebelah kiri.
            </div>
          ) : (
            <div className="mt-4 max-h-[500px] overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Urutan</th>
                    <th className="px-3 py-2.5">Nama Ruangan</th>
                    <th className="px-3 py-2.5">Kapasitas (Peserta)</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rooms.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono-num text-slate-500">{r.urutan}</td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          defaultValue={r.nama}
                          onBlur={(e) => {
                            if (e.target.value !== r.nama) handleNameChange(r, e.target.value);
                          }}
                          className="w-full max-w-[200px] rounded border border-slate-200 px-2.5 py-1.5 text-sm font-medium focus:border-blue-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={2}
                          max={80}
                          defaultValue={r.kapasitas}
                          onBlur={(e) => {
                            if (Number(e.target.value) !== r.kapasitas) {
                              handleCapacityChange(r, e.target.value);
                            }
                          }}
                          className="w-24 rounded border border-slate-200 px-2.5 py-1.5 font-mono-num text-sm font-semibold focus:border-blue-800 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteRoom(r)}
                          className="rounded-lg bg-rose-600 p-1.5 text-white hover:bg-rose-700"
                          title="Hapus ruangan"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteRoom)}
        title="Hapus Ruangan?"
        message={`Yakin ingin menghapus "${deleteRoom?.nama}"? Jika sudah ada pembagian peserta di ruangan ini, penempatan di ruangan tersebut akan ikut terhapus.`}
        confirmLabel="Ya, Hapus Ruangan"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteRoom(null)}
      />
    </div>
  );
};
