import { describe, expect, it } from 'vitest';
import { buildRoomSeatingPlan, suggestRoomLayout } from '../seating';
import { Room, Student } from '../types';

function makeMixedStudents(countL: number, countP: number): Student[] {
  const list: Student[] = [];
  let id = 1;
  for (let i = 0; i < countL; i++) {
    list.push({
      id: id++,
      event_id: 1,
      nomor_urut_excel: id,
      nisn: `001${id}`,
      nipd: `10${id}`,
      nama: `Putra ${i + 1}`,
      jk: 'L',
      kelas: i % 2 === 0 ? '7A' : '8B',
      nomor_peserta: `${i % 2 === 0 ? 7 : 8}${String(id).padStart(3, '0')}`,
      tingkat: i % 2 === 0 ? 7 : 8,
    });
  }
  for (let i = 0; i < countP; i++) {
    list.push({
      id: id++,
      event_id: 1,
      nomor_urut_excel: id,
      nisn: `002${id}`,
      nipd: `20${id}`,
      nama: `Putri ${i + 1}`,
      jk: 'P',
      kelas: i % 2 === 0 ? '7A' : '8B',
      nomor_peserta: `${i % 2 === 0 ? 7 : 8}${String(id).padStart(3, '0')}`,
      tingkat: i % 2 === 0 ? 7 : 8,
    });
  }
  return list;
}

describe('Penempatan Meja Zigzag & Layout Dinamis (Modul 8)', () => {
  it('menyarankan layout dinamis sesuai kapasitas (20 -> 5x4, 34 -> 9x4, 40 -> 5x8)', () => {
    const l20 = suggestRoomLayout(20);
    expect(l20.rows * l20.cols).toBeGreaterThanOrEqual(20);
    expect(l20.cols % 2).toBe(0);

    const l34 = suggestRoomLayout(34);
    expect(l34.rows * l34.cols).toBeGreaterThanOrEqual(34);
    expect(l34.cols % 2).toBe(0);

    const l40 = suggestRoomLayout(40);
    expect(l40.rows * l40.cols).toBeGreaterThanOrEqual(40);
    expect(l40.cols % 2).toBe(0);
    expect(l40.rows).toBe(5);
    expect(l40.cols).toBe(8);
  });

  it('menempatkan peserta dengan pola zigzag (baris ganjil LTR, baris genap RTL) dan JK sama per meja', () => {
    const room: Room = {
      id: 1,
      event_id: 1,
      nama: 'Ruang 1',
      kapasitas: 20,
      urutan: 1,
      layout_rows: null,
      layout_cols: null,
    };
    const students = makeMixedStudents(10, 10);
    const plan = buildRoomSeatingPlan(room, students);

    expect(plan.allSameGenderPerDesk).toBe(true);
    expect(plan.hasSingleDesk).toBe(false);
    expect(plan.desks).toHaveLength(10);

    // Cek pola zigzag: baris 1 LTR (deskCol 1, 2), baris 2 RTL (deskCol 2, 1)
    expect(plan.desks[0].row).toBe(1);
    expect(plan.desks[0].direction).toBe('LTR');
    expect(plan.desks[0].deskCol).toBe(1);
    expect(plan.desks[1].deskCol).toBe(2);

    expect(plan.desks[2].row).toBe(2);
    expect(plan.desks[2].direction).toBe('RTL');
    expect(plan.desks[2].deskCol).toBe(2);
    expect(plan.desks[3].deskCol).toBe(1);
  });

  it('menangani total peserta ganjil dengan tepat 1 meja tunggal tanpa mencampur L-P', () => {
    const room: Room = {
      id: 2,
      event_id: 1,
      nama: 'Ruang 2',
      kapasitas: 34,
      urutan: 2,
      layout_rows: null,
      layout_cols: null,
    };
    const students = makeMixedStudents(16, 17); // 33 total -> 16L (8 meja) + 17P (8 meja + 1 meja tunggal)
    const plan = buildRoomSeatingPlan(room, students);

    expect(plan.allSameGenderPerDesk).toBe(true);
    expect(plan.hasSingleDesk).toBe(true);
    const singleDesks = plan.desks.filter((d) => d.isSingleOccupant);
    expect(singleDesks).toHaveLength(1);
    expect(singleDesks[0].row).toBe(1);
    expect(singleDesks[0].mejaNo).toBe(1);
    expect(singleDesks[0].seats[1].isEmptySeat).toBe(true);
  });

  it('memasangkan 2 peserta berbeda kelas di setiap meja sambil menjaga JK sama, dan hanya menyamakan kelas jika stok habis', () => {
    const room: Room = {
      id: 3,
      event_id: 1,
      nama: 'Ruang 3',
      kapasitas: 24,
      urutan: 3,
      layout_rows: null,
      layout_cols: null,
    };

    // Kelas 7A: 6L, 4P; Kelas 8B: 4L, 6P -> total 10L, 10P (20 siswa, 10 meja)
    // Cross-class max L = min(6,4) = 4 meja (sisa 2L dari 7A -> 1 meja sama kelas)
    // Cross-class max P = min(4,6) = 4 meja (sisa 2P dari 8B -> 1 meja sama kelas)
    const students: Student[] = [];
    let id = 1;
    const pushStudents = (kelas: string, tingkat: 7 | 8, jk: 'L' | 'P', count: number) => {
      for (let i = 0; i < count; i++) {
        students.push({
          id: id++,
          event_id: 1,
          nomor_urut_excel: id,
          nisn: `00${id}`,
          nipd: `10${id}`,
          nama: `${kelas}-${jk}-${i + 1}`,
          jk,
          kelas,
          nomor_peserta: `${tingkat}${String(id).padStart(3, '0')}`,
          tingkat,
        });
      }
    };
    pushStudents('7A', 7, 'L', 6);
    pushStudents('7A', 7, 'P', 4);
    pushStudents('8B', 8, 'L', 4);
    pushStudents('8B', 8, 'P', 6);

    const plan = buildRoomSeatingPlan(room, students);
    expect(plan.allSameGenderPerDesk).toBe(true);
    expect(plan.hasSingleDesk).toBe(false);
    expect(plan.desks).toHaveLength(10);

    const sameClassDesks = plan.desks.filter(
      (d) => !d.isSingleOccupant && d.seats[0].student!.kelas === d.seats[1].student!.kelas
    );
    const crossClassDesks = plan.desks.filter(
      (d) => !d.isSingleOccupant && d.seats[0].student!.kelas !== d.seats[1].student!.kelas
    );

    expect(crossClassDesks).toHaveLength(8);
    expect(sameClassDesks).toHaveLength(2);

    // Cek orientasi visual zig-zag konsisten dengan Denah/Nomor Meja:
    // Baris ganjil (LTR): kelas kecil (7A) di kiri (col lebih kecil), kelas besar (8B) di kanan
    // Baris genap (RTL): kelas besar (8B) di kiri (col lebih kecil), kelas kecil (7A) di kanan
    for (const d of crossClassDesks) {
      const visualSeats = [...d.seats].sort((a, b) => a.col - b.col);
      if (d.direction === 'LTR') {
        expect(visualSeats[0].student!.kelas).toBe('7A');
        expect(visualSeats[1].student!.kelas).toBe('8B');
      } else {
        expect(visualSeats[0].student!.kelas).toBe('8B');
        expect(visualSeats[1].student!.kelas).toBe('7A');
      }
    }
  });

  it('menyusun denah ASAJ khusus 1 meja = 1 peserta urut nomor peserta dengan pola zigzag', () => {
    const room: Room = {
      id: 10,
      event_id: 1,
      nama: 'Ruang 01',
      kapasitas: 6,
      urutan: 1,
      layout_rows: 2,
      layout_cols: 3,
    };
    const asajStudents: Student[] = [
      { id: 3, event_id: 1, nomor_urut_excel: 3, nisn: '3', nipd: '3', nama: 'C', jk: 'P', kelas: '9B', nomor_peserta: '9003', tingkat: 9 },
      { id: 1, event_id: 1, nomor_urut_excel: 1, nisn: '1', nipd: '1', nama: 'A', jk: 'L', kelas: '9A', nomor_peserta: '9001', tingkat: 9 },
      { id: 5, event_id: 1, nomor_urut_excel: 5, nisn: '5', nipd: '5', nama: 'E', jk: 'L', kelas: '9C', nomor_peserta: '9005', tingkat: 9 },
      { id: 2, event_id: 1, nomor_urut_excel: 2, nisn: '2', nipd: '2', nama: 'B', jk: 'P', kelas: '9A', nomor_peserta: '9002', tingkat: 9 },
      { id: 4, event_id: 1, nomor_urut_excel: 4, nisn: '4', nipd: '4', nama: 'D', jk: 'L', kelas: '9B', nomor_peserta: '9004', tingkat: 9 },
    ];

    const plan = buildRoomSeatingPlan(room, asajStudents, 2, 3, true);
    expect(plan.singlePerDesk).toBe(true);
    expect(plan.desks).toHaveLength(5);
    expect(plan.desks.every((d) => d.isSingleOccupant && d.seats[1].isEmptySeat && d.seats[1].student === null)).toBe(true);
    expect(plan.desks.map((d) => d.seats[0].student?.nomor_peserta)).toEqual([
      '9001',
      '9002',
      '9003',
      '9004',
      '9005',
    ]);
    // Baris 1 LTR (deskCol 1, 2, 3), Baris 2 RTL (deskCol 3, 2)
    expect(plan.desks[0].direction).toBe('LTR');
    expect(plan.desks[0].deskCol).toBe(1);
    expect(plan.desks[3].row).toBe(2);
    expect(plan.desks[3].direction).toBe('RTL');
    expect(plan.desks[3].deskCol).toBe(3);
    expect(plan.desks[4].deskCol).toBe(2);
  });
});
