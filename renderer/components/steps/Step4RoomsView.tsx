import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { ExamEvent, Room, RoomClassMappingInput, Student } from '../../../shared/types';
import { compareKelas } from '../../../shared/validation';
import { api } from '../../api';
import { ConfirmDialog } from '../ConfirmDialog';

interface Step4RoomsViewProps {
  event: ExamEvent;
  rooms: Room[];
  students: Student[];
  onRefresh: () => Promise<void>;
  onNextStep: () => void;
}

type MappingMode = 'class-to-room' | 'room-to-class';

interface ClassSummaryRow {
  kelas: string;
  tingkat: number;
  total: number;
  countL: number;
  countP: number;
}

export const Step4RoomsView: React.FC<Step4RoomsViewProps> = ({
  event,
  rooms,
  students,
  onRefresh,
  onNextStep,
}) => {
  const [mappingMode, setMappingMode] = useState<MappingMode>('class-to-room');
  const [classToRoom, setClassToRoom] = useState<Record<string, number | null>>({});
  const [roomCapOverrides, setRoomCapOverrides] = useState<Record<number, number | undefined>>({});
  const [roomNameOverrides, setRoomNameOverrides] = useState<Record<number, string | undefined>>({});
  const [extraRoomSlots, setExtraRoomSlots] = useState(0);

  const [applyingMapping, setApplyingMapping] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newName, setNewName] = useState(`Ruang ${String(rooms.length + 1).padStart(2, '0')}`);
  const [newCap, setNewCap] = useState(32);
  const [batchCount, setBatchCount] = useState(5);
  const [batchCap, setBatchCap] = useState(32);
  const [deleteRoom, setDeleteRoom] = useState<Room | null>(null);

  // Summarize student counts per class directly from imported/managed student list
  const classStats = useMemo<ClassSummaryRow[]>(() => {
    const map = new Map<string, ClassSummaryRow>();
    for (const s of students) {
      const entry = map.get(s.kelas) ?? {
        kelas: s.kelas,
        tingkat: s.tingkat,
        total: 0,
        countL: 0,
        countP: 0,
      };
      entry.total += 1;
      if (s.jk === 'L') entry.countL += 1;
      else entry.countP += 1;
      map.set(s.kelas, entry);
    }
    return Array.from(map.values()).sort((a, b) => compareKelas(a.kelas, b.kelas));
  }, [students]);

  const classCountMap = useMemo(
    () => new Map(classStats.map((c) => [c.kelas, c.total])),
    [classStats]
  );

  // Reset sequential 1-to-1 defaults when switching events or when classes first load
  useEffect(() => {
    setClassToRoom((prev) => {
      const next: Record<string, number | null> = {};
      let nextRoomIdx = 1;
      const usedNums = new Set<number>();

      // Preserve valid existing assignments for current classes if event matches
      for (const cls of classStats) {
        if (Object.prototype.hasOwnProperty.call(prev, cls.kelas)) {
          const val = prev[cls.kelas];
          next[cls.kelas] = val;
          if (val !== null && val > 0) usedNums.add(val);
        }
      }

      for (const cls of classStats) {
        if (!Object.prototype.hasOwnProperty.call(next, cls.kelas)) {
          while (usedNums.has(nextRoomIdx)) nextRoomIdx += 1;
          next[cls.kelas] = nextRoomIdx;
          usedNums.add(nextRoomIdx);
        }
      }
      return next;
    });
  }, [classStats]);

  // Clear mapping overrides when active event changes
  useEffect(() => {
    setClassToRoom(() => {
      const init: Record<string, number | null> = {};
      classStats.forEach((cls, idx) => {
        init[cls.kelas] = idx + 1;
      });
      return init;
    });
    setRoomCapOverrides({});
    setRoomNameOverrides({});
    setExtraRoomSlots(0);
    setFeedbackMsg(null);
    setErrorMsg(null);
  }, [event.id]);

  useEffect(() => {
    setNewName(`Ruang ${String(rooms.length + 1).padStart(2, '0')}`);
  }, [rooms.length]);

  const handleResetOneToOne = () => {
    const fresh: Record<string, number | null> = {};
    classStats.forEach((cls, idx) => {
      fresh[cls.kelas] = idx + 1;
    });
    setClassToRoom(fresh);
    setRoomCapOverrides({});
    setRoomNameOverrides({});
    setExtraRoomSlots(0);
    setErrorMsg(null);
    setFeedbackMsg(null);
  };

  // Compute room -> assigned classes map
  const roomToClasses = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const cls of classStats) {
      const rNum = classToRoom[cls.kelas];
      if (rNum && rNum > 0) {
        const list = map.get(rNum) ?? [];
        list.push(cls.kelas);
        map.set(rNum, list);
      }
    }
    return map;
  }, [classStats, classToRoom]);

  const maxAssignedRoomNum = useMemo(() => {
    let maxN = 0;
    for (const val of Object.values(classToRoom)) {
      if (val && val > maxN) maxN = val;
    }
    for (const key of Object.keys(roomCapOverrides)) {
      const n = Number(key);
      if (n > maxN) maxN = n;
    }
    return maxN;
  }, [classToRoom, roomCapOverrides]);

  const selectableRoomCount = Math.max(classStats.length + 2, maxAssignedRoomNum + 1);
  const roomSlotCount = Math.max(classStats.length, maxAssignedRoomNum) + extraRoomSlots;

  const getAutoRoomCapacity = (roomNum: number): number => {
    const assigned = roomToClasses.get(roomNum) ?? [];
    return assigned.reduce((sum, k) => sum + (classCountMap.get(k) ?? 0), 0);
  };

  const getEffectiveRoomCapacity = (roomNum: number): number => {
    const override = roomCapOverrides[roomNum];
    if (override !== undefined && Number.isFinite(override) && override >= 1) {
      return Math.floor(override);
    }
    return getAutoRoomCapacity(roomNum);
  };

  const getEffectiveRoomName = (roomNum: number): string => {
    const custom = roomNameOverrides[roomNum];
    if (custom !== undefined && custom.trim()) return custom.trim();
    return `Ruang ${String(roomNum).padStart(2, '0')}`;
  };

  // Build final RoomClassMappingInput[] payload from active mapping state
  const generatedMappings = useMemo<RoomClassMappingInput[]>(() => {
    const roomNums = new Set<number>();
    for (const rNum of roomToClasses.keys()) {
      roomNums.add(rNum);
    }
    for (const [k, cap] of Object.entries(roomCapOverrides)) {
      const n = Number(k);
      if (n > 0 && cap !== undefined && cap >= 1) {
        roomNums.add(n);
      }
    }
    return Array.from(roomNums)
      .sort((a, b) => a - b)
      .map((roomNum) => {
        const classes = roomToClasses.get(roomNum) ?? [];
        const kapasitas = Math.max(1, getEffectiveRoomCapacity(roomNum));
        return {
          urutan: roomNum,
          nama: getEffectiveRoomName(roomNum),
          classes,
          kapasitas,
        };
      })
      .filter((m) => m.classes.length > 0 || (roomCapOverrides[m.urutan] ?? 0) >= 1);
  }, [roomToClasses, roomCapOverrides, roomNameOverrides, classCountMap]);

  const mappingTotalRooms = generatedMappings.length;
  const mappingTotalCapacity = generatedMappings.reduce(
    (sum, m) => sum + (m.kapasitas ?? 0),
    0
  );

  // Assign a class to a room in Class -> Room mode
  const handleClassAssignRoom = (kelas: string, roomStr: string) => {
    const nextRoom = roomStr === '' ? null : Number(roomStr);
    setClassToRoom((prev) => ({
      ...prev,
      [kelas]: nextRoom && nextRoom > 0 ? nextRoom : null,
    }));
    setFeedbackMsg(null);
    setErrorMsg(null);
  };

  // Assign (or swap) a class into a room slot in Room -> Class mode
  const handleRoomPickClass = (targetRoomNum: number, chosenKelas: string) => {
    setClassToRoom((prev) => {
      const next = { ...prev };
      const currentInTarget = Object.entries(next)
        .filter(([, rNum]) => rNum === targetRoomNum)
        .map(([k]) => k);

      if (!chosenKelas) {
        for (const k of currentInTarget) {
          next[k] = null;
        }
        return next;
      }

      const oldRoomOfChosen = next[chosenKelas] ?? null;
      // Swap cleanly if target room currently holds a single class and chosen class had a room
      if (currentInTarget.length === 1 && currentInTarget[0] !== chosenKelas) {
        next[currentInTarget[0]] = oldRoomOfChosen;
      } else {
        for (const k of currentInTarget) {
          if (k !== chosenKelas) next[k] = null;
        }
      }
      next[chosenKelas] = targetRoomNum;
      return next;
    });
    setFeedbackMsg(null);
    setErrorMsg(null);
  };

  const handleRoomCapacityOverride = (roomNum: number, valueStr: string) => {
    if (valueStr.trim() === '') {
      setRoomCapOverrides((prev) => {
        const next = { ...prev };
        delete next[roomNum];
        return next;
      });
      return;
    }
    const val = parseInt(valueStr, 10);
    if (isNaN(val) || val < 1) return;
    setRoomCapOverrides((prev) => ({ ...prev, [roomNum]: val }));
  };

  const executeApplyMapping = async () => {
    if (generatedMappings.length === 0) {
      setErrorMsg('Pilih minimal 1 pemetaan kelas menjadi ruangan terlebih dahulu.');
      return;
    }
    setApplyingMapping(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const created = await api.generateRoomsFromClasses(event.id, generatedMappings);
      setConfirmReplaceOpen(false);
      await onRefresh();
      setFeedbackMsg(
        `Berhasil membuat ${created.length} ruangan (${created.reduce((s, r) => s + r.kapasitas, 0)} kursi) berdasarkan pemetaan kelas. Kapasitas tetap bebas diubah di tabel Daftar Ruangan.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message ?? 'Gagal membuat ruangan dari pemetaan kelas.');
    } finally {
      setApplyingMapping(false);
    }
  };

  const handleApplyMappingClick = () => {
    if (generatedMappings.length === 0) {
      setErrorMsg('Pilih minimal 1 pemetaan kelas menjadi ruangan terlebih dahulu.');
      return;
    }
    if (rooms.length > 0) {
      setConfirmReplaceOpen(true);
    } else {
      void executeApplyMapping();
    }
  };

  const totalCapacity = rooms.reduce((sum, r) => sum + r.kapasitas, 0);
  const totalStudents = students.length;
  const isEnough = totalCapacity >= totalStudents && rooms.length > 0;

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setErrorMsg(null);
    const created = await api.createRoom(event.id, {
      nama: newName.trim(),
      kapasitas: Math.max(1, Number(newCap) || 30),
    });
    await onRefresh();
    setFeedbackMsg(`Ruangan "${created.nama}" (${created.kapasitas} kursi) berhasil ditambahkan.`);
  };

  const handleBatchAdd = async () => {
    if (batchCount < 1) return;
    setErrorMsg(null);
    await api.batchCreateRooms(event.id, Number(batchCount), Math.max(1, Number(batchCap) || 30));
    await onRefresh();
    setFeedbackMsg(`Berhasil menambahkan ${batchCount} ruangan baru tanpa terikat kelas tertentu.`);
  };

  const handleCapacityChange = async (room: Room, capStr: string) => {
    const val = parseInt(capStr, 10);
    if (isNaN(val) || val < 1) return;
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
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Langkah 3: Atur Ruangan &amp; Kapasitas</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ambil kapasitas ruangan langsung dari jumlah siswa per kelas hasil import, tentukan pemetaan kelas ke nomor ruang (atau sebaliknya), lalu ubah kapasitas kapan saja secara bebas.
          </p>
        </div>
        <button
          type="button"
          onClick={onNextStep}
          disabled={rooms.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
        >
          Lanjut: Reguler &amp; Santri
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
              {rooms.length === 0
                ? 'Belum ada ruangan aktif. Gunakan pemetaan otomatis di bawah untuk langsung membuat ruangan dari data kelas.'
                : isEnough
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

      {feedbackMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Automatic Class <-> Room Capacity Mapper */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Pemetaan Otomatis Kelas ↔ Ruangan (dari Jumlah Siswa)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Kapasitas ruangan diambil otomatis dari jumlah siswa tiap kelas. Anda cukup menentukan kelas menjadi ruang berapa (atau sebaliknya), dan kapasitas tetap bisa diedit bebas.
              </p>
            </div>
          </div>

          {classStats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setMappingMode('class-to-room')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mappingMode === 'class-to-room'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Kelas → Ruang
                </button>
                <button
                  type="button"
                  onClick={() => setMappingMode('room-to-class')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mappingMode === 'room-to-class'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Ruang → Kelas
                </button>
              </div>

              <button
                type="button"
                onClick={handleResetOneToOne}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60"
                title="Kembalikan pemetaan berurutan 1 kelas = 1 ruang"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Urutan 1:1
              </button>
            </div>
          )}
        </div>

        {classStats.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada data siswa terdeteksi. Impor atau tambahkan peserta terlebih dahulu di menu{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">Import &amp; Data Peserta</span> agar jumlah siswa per kelas terisi otomatis, atau tambah ruangan manual di bagian bawah.
          </div>
        ) : (
          <>
            <div className="mt-4 max-h-[380px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
              {mappingMode === 'class-to-room' ? (
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Kelas</th>
                      <th className="px-3 py-2.5">Jumlah Siswa</th>
                      <th className="px-3 py-2.5">Jadikan Ruang</th>
                      <th className="px-3 py-2.5">Kapasitas Ruang (Bisa Diubah)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {classStats.map((cls) => {
                      const assignedRoomNum = classToRoom[cls.kelas] ?? null;
                      const autoRoomCap = assignedRoomNum ? getAutoRoomCapacity(assignedRoomNum) : 0;
                      const effectiveRoomCap = assignedRoomNum ? getEffectiveRoomCapacity(assignedRoomNum) : 0;
                      const mates = assignedRoomNum ? roomToClasses.get(assignedRoomNum) ?? [] : [];
                      return (
                        <tr key={cls.kelas} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">{cls.kelas}</td>
                          <td className="px-3 py-2 font-mono-num text-xs text-slate-700 dark:text-slate-300">
                            <span className="font-bold text-slate-900 dark:text-slate-100">{cls.total}</span> siswa
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span>{cls.countL}L / {cls.countP}P</span>
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={assignedRoomNum ?? ''}
                              onChange={(e) => handleClassAssignRoom(cls.kelas, e.target.value)}
                              className="w-full max-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <option value="">Tidak dijadikan ruang</option>
                              {Array.from({ length: selectableRoomCount }, (_, i) => i + 1).map((num) => (
                                <option key={num} value={num}>
                                  {getEffectiveRoomName(num)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            {assignedRoomNum ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  key={`map-cap-${assignedRoomNum}-${effectiveRoomCap}`}
                                  type="number"
                                  min={1}
                                  max={200}
                                  defaultValue={effectiveRoomCap}
                                  onBlur={(e) => handleRoomCapacityOverride(assignedRoomNum, e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      (e.target as HTMLInputElement).blur();
                                    }
                                  }}
                                  className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono-num text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  kursi
                                  {mates.length > 1
                                    ? ` (gabungan ${mates.join(' + ')} = ${autoRoomCap})`
                                    : effectiveRoomCap !== autoRoomCap
                                    ? ` (asal kelas ${autoRoomCap})`
                                    : ''}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">Dilewati</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Nomor &amp; Nama Ruang</th>
                      <th className="px-3 py-2.5">Ambil Jumlah Siswa dari Kelas</th>
                      <th className="px-3 py-2.5">Kapasitas Ruang (Bisa Diubah)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {Array.from({ length: roomSlotCount }, (_, idx) => idx + 1).map((roomNum) => {
                      const assignedClasses = roomToClasses.get(roomNum) ?? [];
                      const primaryClass = assignedClasses[0] ?? '';
                      const autoCap = getAutoRoomCapacity(roomNum);
                      const effectiveCap = getEffectiveRoomCapacity(roomNum);
                      const customName = getEffectiveRoomName(roomNum);
                      return (
                        <tr key={roomNum} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <span className="w-6 font-mono-num text-xs font-semibold text-slate-400">
                                #{roomNum}
                              </span>
                              <input
                                type="text"
                                value={roomNameOverrides[roomNum] ?? customName}
                                onChange={(e) =>
                                  setRoomNameOverrides((prev) => ({ ...prev, [roomNum]: e.target.value }))
                                }
                                className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {assignedClasses.length > 1 ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-indigo-700">
                                  Gabungan: {assignedClasses.join(' + ')} ({autoCap} siswa)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRoomPickClass(roomNum, '')}
                                  className="text-xs font-semibold text-rose-600 hover:underline"
                                >
                                  Kosongkan
                                </button>
                              </div>
                            ) : (
                              <select
                                value={primaryClass}
                                onChange={(e) => handleRoomPickClass(roomNum, e.target.value)}
                                className="w-full max-w-[260px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              >
                                <option value="">-- Kosong / Tidak diambil --</option>
                                {classStats.map((cls) => {
                                  const ownerRoom = classToRoom[cls.kelas];
                                  const ownerLabel =
                                    ownerRoom && ownerRoom !== roomNum
                                      ? ` · saat ini R${String(ownerRoom).padStart(2, '0')}`
                                      : '';
                                  return (
                                    <option key={cls.kelas} value={cls.kelas}>
                                      {cls.kelas} ({cls.total} siswa{ownerLabel})
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <input
                                key={`slot-cap-${roomNum}-${effectiveCap}`}
                                type="number"
                                min={1}
                                max={200}
                                defaultValue={effectiveCap > 0 ? effectiveCap : ''}
                                placeholder="0"
                                onBlur={(e) => handleRoomCapacityOverride(roomNum, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono-num text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              />
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                kursi
                                {autoCap > 0 && effectiveCap !== autoCap ? ` (asal ${autoCap})` : ''}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Hasil Pemetaan: <strong className="font-mono-num text-slate-900 dark:text-slate-100">{mappingTotalRooms} ruang</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Total Kapasitas: <strong className="font-mono-num text-slate-900 dark:text-slate-100">{mappingTotalCapacity} kursi</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-semibold ${
                    mappingTotalCapacity >= totalStudents ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {mappingTotalCapacity >= totalStudents
                    ? `Mencukupi ${totalStudents} siswa (+${mappingTotalCapacity - totalStudents})`
                    : `Kurang ${totalStudents - mappingTotalCapacity} kursi`}
                </span>
                {mappingMode === 'room-to-class' && (
                  <button
                    type="button"
                    onClick={() => setExtraRoomSlots((n) => n + 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Slot Ruang
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleApplyMappingClick}
                disabled={applyingMapping || mappingTotalRooms === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" />
                {applyingMapping
                  ? 'Menyimpan Ruangan...'
                  : rooms.length > 0
                  ? `Terapkan & Ganti Daftar Ruangan (${mappingTotalRooms})`
                  : `Buat ${mappingTotalRooms} Ruangan Sekarang`}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Always-Visible Manual Add Forms + Active Rooms Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Manual Add Forms (No class required) */}
        <div className="space-y-5 lg:col-span-4">
          <form onSubmit={handleAddSingle} className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Tambah 1 Ruangan</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Tambahkan ruangan bebas tanpa harus memilih kelas terlebih dahulu.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Nama Ruangan</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Contoh: Ruang 01"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Kapasitas (Kursi)</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={newCap}
                  onChange={(e) => setNewCap(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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

          <div className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Tambah Banyak Ruangan Sekaligus</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Membuat Ruang {String(rooms.length + 1).padStart(2, '0')} s/d Ruang {String(rooms.length + batchCount).padStart(2, '0')} secara langsung tanpa menentukan kelas, lalu kapasitas tiap ruang bisa diubah di tabel.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Jumlah Ruang</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={batchCount}
                  onChange={(e) => setBatchCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Kapasitas Awal</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={batchCap}
                  onChange={(e) => setBatchCap(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleBatchAdd}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Layers className="h-4 w-4" />
              Buat {batchCount} Ruangan
            </button>
          </div>
        </div>

        {/* Right Active Rooms Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 lg:col-span-8 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Daftar Ruangan Ujian Aktif ({rooms.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Nama ruangan dan kapasitas di tabel ini selalu bebas diubah kapan saja (tekan Enter atau klik di luar kotak untuk menyimpan).
            </p>
          </div>

          {rooms.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada ruangan aktif. Gunakan pemetaan otomatis kelas di atas atau tambahkan ruangan langsung melalui form di sebelah kiri.
            </div>
          ) : (
            <div className="mt-4 max-h-[500px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Urutan</th>
                    <th className="px-3 py-2.5">Nama Ruangan</th>
                    <th className="px-3 py-2.5">Kapasitas (Peserta)</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rooms.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="px-3 py-2 font-mono-num text-slate-500 dark:text-slate-400">{r.urutan}</td>
                      <td className="px-3 py-2">
                        <input
                          key={`room-name-${r.id}-${r.nama}`}
                          type="text"
                          defaultValue={r.nama}
                          onBlur={(e) => {
                            if (e.target.value.trim() && e.target.value.trim() !== r.nama) {
                              void handleNameChange(r, e.target.value);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-full max-w-[220px] rounded border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          key={`room-cap-${r.id}-${r.kapasitas}`}
                          type="number"
                          min={1}
                          max={200}
                          defaultValue={r.kapasitas}
                          onBlur={(e) => {
                            const parsed = parseInt(e.target.value, 10);
                            if (!isNaN(parsed) && parsed !== r.kapasitas) {
                              void handleCapacityChange(r, e.target.value);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-24 rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-sm font-semibold focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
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
        open={confirmReplaceOpen}
        title="Ganti Daftar Ruangan dari Pemetaan Kelas?"
        message={`Daftar ${rooms.length} ruangan yang ada saat ini (beserta pembagian tempat duduk bila sudah ada) akan diganti menjadi ${mappingTotalRooms} ruangan baru sesuai pemetaan kelas. Setelah dibuat, kapasitas tetap bisa diubah manual.`}
        confirmLabel={applyingMapping ? 'Memproses...' : 'Ya, Terapkan Pemetaan'}
        onConfirm={() => {
          void executeApplyMapping();
        }}
        onCancel={() => setConfirmReplaceOpen(false)}
      />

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
