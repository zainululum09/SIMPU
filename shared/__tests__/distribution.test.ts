import { describe, expect, it } from 'vitest';
import { runDistribution } from '../distribution';
import { buildRoomSeatingPlan } from '../seating';
import { Room, Student, Tingkat } from '../types';

function makeStudents(
  classSpecs: Array<{ kelas: string; tingkat: Tingkat; countL: number; countP: number }>
): Student[] {
  const students: Student[] = [];
  let id = 1;
  for (const spec of classSpecs) {
    for (let i = 0; i < spec.countL; i++) {
      students.push({
        id: id++,
        event_id: 1,
        nomor_urut_excel: id,
        nisn: `007${String(id).padStart(7, '0')}`,
        nipd: `26${String(id).padStart(4, '0')}`,
        nama: `Siswa L ${spec.kelas} ${i + 1}`,
        jk: 'L',
        kelas: spec.kelas,
        nomor_peserta: `${spec.tingkat}${String(id).padStart(3, '0')}`,
        tingkat: spec.tingkat,
      });
    }
    for (let i = 0; i < spec.countP; i++) {
      students.push({
        id: id++,
        event_id: 1,
        nomor_urut_excel: id,
        nisn: `008${String(id).padStart(7, '0')}`,
        nipd: `26${String(id).padStart(4, '0')}`,
        nama: `Siswa P ${spec.kelas} ${i + 1}`,
        jk: 'P',
        kelas: spec.kelas,
        nomor_peserta: `${spec.tingkat}${String(id).padStart(3, '0')}`,
        tingkat: spec.tingkat,
      });
    }
  }
  return students;
}

function makeRooms(capacities: number[]): Room[] {
  return capacities.map((kapasitas, idx) => ({
    id: idx + 1,
    event_id: 1,
    nama: `Ruang ${idx + 1}`,
    kapasitas,
    urutan: idx + 1,
    layout_rows: null,
    layout_cols: null,
  }));
}

describe('Algoritma Distribusi Peserta (Modul 7)', () => {
  it('mendistribusikan kelas reguler dan kelas khusus dinamis secara terpisah & round-robin tepat 2 ruang per kelas', () => {
    const students = makeStudents([
      { kelas: '7A', tingkat: 7, countL: 16, countP: 16 },
      { kelas: '7B', tingkat: 7, countL: 15, countP: 17 },
      { kelas: '8A', tingkat: 8, countL: 17, countP: 15 },
      { kelas: '8B', tingkat: 8, countL: 14, countP: 18 },
      { kelas: '9A', tingkat: 9, countL: 18, countP: 14 },
      { kelas: '9B', tingkat: 9, countL: 16, countP: 16 },
      // Kelas khusus
      { kelas: '7H', tingkat: 7, countL: 13, countP: 13 },
      { kelas: '8H', tingkat: 8, countL: 14, countP: 12 },
      { kelas: '9H', tingkat: 9, countL: 11, countP: 15 },
    ]);

    // 6 reguler + 3 khusus = 9 ruangan dengan kapasitas bervariasi
    const rooms = makeRooms([36, 32, 34, 30, 32, 34, 28, 26, 28]);
    const special = new Set(['7H', '8H', '9H']);

    const res = runDistribution({ students, rooms, specialClasses: special, seed: 2026 });

    expect(res.success).toBe(true);
    expect(res.errors).toHaveLength(0);
    expect(res.assignments).toHaveLength(students.length);

    for (const rr of res.roomReports) {
      expect(rr.isExactTwoDifferentLevels).toBe(true);
      expect(rr.isNoMixedKhususReguler).toBe(true);
      expect(rr.isWithinCapacity).toBe(true);
      expect(rr.isParityValid).toBe(true);
    }

    for (const cr of res.classReports) {
      expect(cr.isExactTwoRooms).toBe(true);
    }
  });

  it('menangani kondisi tanpa kelas khusus sama sekali (semua reguler)', () => {
    const students = makeStudents([
      { kelas: '7A', tingkat: 7, countL: 15, countP: 15 },
      { kelas: '8A', tingkat: 8, countL: 15, countP: 15 },
      { kelas: '9A', tingkat: 9, countL: 15, countP: 15 },
    ]);
    const rooms = makeRooms([32, 32, 32]);
    const res = runDistribution({ students, rooms, specialClasses: new Set(), seed: 42 });

    expect(res.success).toBe(true);
    expect(res.roomReports.every((r) => r.grup === 'REGULER')).toBe(true);
    expect(res.classReports.every((c) => c.isExactTwoRooms)).toBe(true);
  });

  it('menghormati kapasitas berbeda antar ruangan & menangani total ganjil dengan peringatan', () => {
    // Total 29 + 26 + 30 = 85 siswa (ganjil!)
    const students = makeStudents([
      { kelas: '7A', tingkat: 7, countL: 17, countP: 12 }, // 29
      { kelas: '8A', tingkat: 8, countL: 11, countP: 15 }, // 26
      { kelas: '9A', tingkat: 9, countL: 15, countP: 15 }, // 30
    ]);
    // Kapasitas heterogen: 22, 35, 34 (total 91 >= 85)
    const rooms = makeRooms([22, 35, 34]);
    const res = runDistribution({ students, rooms, specialClasses: new Set(), seed: 101 });

    expect(res.success).toBe(true);
    for (const rr of res.roomReports) {
      expect(rr.totalPeserta).toBeLessThanOrEqual(rr.kapasitas);
      expect(rr.isParityValid).toBe(true);
    }
    expect(res.warnings.length).toBeGreaterThanOrEqual(1);
    expect(res.roomReports.some((r) => r.isOddTotalWarning)).toBe(true);
  });

  it('mengatasi komposisi JK ekstrem (mayoritas L atau P) dengan swap paritas otomatis', () => {
    const students = makeStudents([
      { kelas: '7A', tingkat: 7, countL: 25, countP: 5 },
      { kelas: '7B', tingkat: 7, countL: 24, countP: 6 },
      { kelas: '8A', tingkat: 8, countL: 3, countP: 27 },
      { kelas: '8B', tingkat: 8, countL: 4, countP: 26 },
      { kelas: '9A', tingkat: 9, countL: 21, countP: 9 },
      { kelas: '9B', tingkat: 9, countL: 7, countP: 23 },
    ]);
    const rooms = makeRooms([32, 32, 32, 32, 32, 32]);
    const res = runDistribution({ students, rooms, specialClasses: new Set(), seed: 777 });

    expect(res.success).toBe(true);
    for (const rr of res.roomReports) {
      expect(rr.isParityValid).toBe(true);
      expect(rr.countL % 2 === 1 && rr.countP % 2 === 1).toBe(false);
    }
  });

  it('menolak & memberi opsi mode fleksibel jika kelas khusus ganjil tidak seimbang', () => {
    // 7H, 7I, 8H -> 2 kelas tingkat 7 dan hanya 1 kelas tingkat 8 -> round-robin sempurna mustahil
    const students = makeStudents([
      { kelas: '7H', tingkat: 7, countL: 10, countP: 10 },
      { kelas: '7I', tingkat: 7, countL: 10, countP: 10 },
      { kelas: '8H', tingkat: 8, countL: 10, countP: 10 },
      { kelas: '7A', tingkat: 7, countL: 15, countP: 15 },
      { kelas: '8A', tingkat: 8, countL: 15, countP: 15 },
      { kelas: '9A', tingkat: 9, countL: 15, countP: 15 },
    ]);
    const rooms = makeRooms([24, 24, 24, 32, 32, 32]);
    const special = new Set(['7H', '7I', '8H']);

    const strictRes = runDistribution({
      students,
      rooms,
      specialClasses: special,
      seed: 1,
      allowFlexibleMode: false,
    });
    expect(strictRes.success).toBe(false);
    expect(strictRes.needsFlexibleOption).toBe(true);

    const flexRes = runDistribution({
      students,
      rooms,
      specialClasses: special,
      seed: 1,
      allowFlexibleMode: true,
    });
    expect(flexRes.success).toBe(true);
    expect(flexRes.flexibleModeUsed).toBe(true);
    for (const rr of flexRes.roomReports) {
      expect(rr.isExactTwoDifferentLevels).toBe(true);
      expect(rr.isNoMixedKhususReguler).toBe(true);
      expect(rr.isParityValid).toBe(true);
    }
  });

  it('meniru skenario penuh 878 peserta (25 kelas, 25 ruang tanpa sisa kursi, 7H dengan P=0, 4 kelas khusus)', () => {
    const students = makeStudents([
      { kelas: '7A', tingkat: 7, countL: 24, countP: 16 },
      { kelas: '7B', tingkat: 7, countL: 18, countP: 13 },
      { kelas: '7C', tingkat: 7, countL: 19, countP: 11 },
      { kelas: '7D', tingkat: 7, countL: 24, countP: 16 },
      { kelas: '7E', tingkat: 7, countL: 24, countP: 15 },
      { kelas: '7F', tingkat: 7, countL: 24, countP: 16 },
      { kelas: '7G', tingkat: 7, countL: 24, countP: 16 },
      { kelas: '7H', tingkat: 7, countL: 25, countP: 0 },
      { kelas: '7I', tingkat: 7, countL: 12, countP: 14 },
      { kelas: '8A', tingkat: 8, countL: 18, countP: 16 },
      { kelas: '8B', tingkat: 8, countL: 17, countP: 16 },
      { kelas: '8C', tingkat: 8, countL: 18, countP: 16 },
      { kelas: '8D', tingkat: 8, countL: 18, countP: 14 },
      { kelas: '8E', tingkat: 8, countL: 18, countP: 14 },
      { kelas: '8F', tingkat: 8, countL: 18, countP: 14 },
      { kelas: '8G', tingkat: 8, countL: 19, countP: 15 },
      { kelas: '8H', tingkat: 8, countL: 21, countP: 26 },
      { kelas: '9A', tingkat: 9, countL: 18, countP: 18 },
      { kelas: '9B', tingkat: 9, countL: 16, countP: 18 },
      { kelas: '9C', tingkat: 9, countL: 18, countP: 18 },
      { kelas: '9D', tingkat: 9, countL: 18, countP: 18 },
      { kelas: '9E', tingkat: 9, countL: 20, countP: 16 },
      { kelas: '9F', tingkat: 9, countL: 20, countP: 16 },
      { kelas: '9G', tingkat: 9, countL: 19, countP: 16 },
      { kelas: '9H', tingkat: 9, countL: 30, countP: 10 },
    ]);
    expect(students).toHaveLength(878);

    const rooms = makeRooms([
      34, 35, 34, 33, 32, 32, 35, 34, 36, 36,
      36, 31, 36, 34, 34, 40, 31, 40, 38, 40,
      39, 25, 26, 47, 40,
    ]);
    const special = new Set(['7H', '7I', '8H', '9H']);

    for (const seed of [202612, 1001, 5555, 8888]) {
      const res = runDistribution({ students, rooms, specialClasses: special, seed });
      expect(res.success).toBe(true);
      expect(res.errors).toHaveLength(0);
      expect(res.assignments).toHaveLength(878);
      expect(res.roomReports).toHaveLength(25);

      // Ruang 1..21 = REGULER, Ruang 22..25 = KHUSUS
      expect(res.roomReports.slice(0, 21).every((r) => r.grup === 'REGULER')).toBe(true);
      expect(res.roomReports.slice(21).every((r) => r.grup === 'KHUSUS')).toBe(true);

      for (const rr of res.roomReports) {
        expect(rr.isExactTwoDifferentLevels).toBe(true);
        expect(rr.isNoMixedKhususReguler).toBe(true);
        expect(rr.isWithinCapacity).toBe(true);
        expect(rr.isParityValid).toBe(true);
      }
      for (const cr of res.classReports) {
        expect(cr.isExactTwoRooms).toBe(true);
      }

      // Pastikan pemecahan setiap kelas seimbang (mendekati 50:50)
      const studentById = new Map(students.map((s) => [s.id, s]));
      const countsByClass = new Map<string, Map<number, number>>();
      for (const a of res.assignments) {
        const st = studentById.get(a.student_id)!;
        const rm = countsByClass.get(st.kelas) ?? new Map<number, number>();
        rm.set(a.room_id, (rm.get(a.room_id) ?? 0) + 1);
        countsByClass.set(st.kelas, rm);
      }

      for (const [kelas, roomMap] of countsByClass.entries()) {
        const counts = [...roomMap.values()];
        const total = counts.reduce((acc, n) => acc + n, 0);
        const diff = Math.max(...counts) - Math.min(...counts);
        if (special.has(kelas)) {
          // Grup KHUSUS punya kapasitas sangat asimetris (25, 26, 40, 47): setiap kelas tetap seimbang <= 36% selisih relatif
          expect(diff / total).toBeLessThanOrEqual(0.36);
        } else {
          // Grup REGULER mendekati 50:50 (selisih maksimal <= 4 siswa)
          expect(diff).toBeLessThanOrEqual(4);
        }
      }

      // Pastikan setiap meja memaksimalkan pasangan beda kelas sambil tetap menjaga JK sama
      for (const r of rooms) {
        const roomStudents = res.assignments
          .filter((a) => a.room_id === r.id)
          .map((a) => studentById.get(a.student_id)!);
        const plan = buildRoomSeatingPlan(r, roomStudents);
        expect(plan.allSameGenderPerDesk).toBe(true);

        const actualSameClassDesks = plan.desks.filter(
          (d) => !d.isSingleOccupant && d.seats[0].student!.kelas === d.seats[1].student!.kelas
        ).length;
        const classes = [...new Set(roomStudents.map((s) => s.kelas))];
        expect(classes).toHaveLength(2);
        const [c1, c2] = classes;
        const minUnavoidableSame =
          Math.floor(
            Math.abs(
              roomStudents.filter((s) => s.kelas === c1 && s.jk === 'L').length -
                roomStudents.filter((s) => s.kelas === c2 && s.jk === 'L').length
            ) / 2
          ) +
          Math.floor(
            Math.abs(
              roomStudents.filter((s) => s.kelas === c1 && s.jk === 'P').length -
                roomStudents.filter((s) => s.kelas === c2 && s.jk === 'P').length
            ) / 2
          );
        expect(actualSameClassDesks).toBe(minUnavoidableSame);
      }
    }
  });

  it('mendistribusikan peserta ASAJ secara berurutan mengikuti Nomor Peserta sesuai kapasitas ruangan', () => {
    // Acak urutan input siswa untuk memastikan pengurutan murni dari nomor_peserta
    const students: Student[] = [
      { id: 4, event_id: 1, nomor_urut_excel: 4, nisn: '0094', nipd: '2404', nama: 'Dedi', jk: 'L', kelas: '9B', nomor_peserta: '9004', tingkat: 9 },
      { id: 2, event_id: 1, nomor_urut_excel: 2, nisn: '0092', nipd: '2402', nama: 'Budi', jk: 'L', kelas: '9A', nomor_peserta: '9002', tingkat: 9 },
      { id: 5, event_id: 1, nomor_urut_excel: 5, nisn: '0095', nipd: '2405', nama: 'Eka', jk: 'P', kelas: '9C', nomor_peserta: '9005', tingkat: 9 },
      { id: 1, event_id: 1, nomor_urut_excel: 1, nisn: '0091', nipd: '2401', nama: 'Adi', jk: 'L', kelas: '9A', nomor_peserta: '9001', tingkat: 9 },
      { id: 3, event_id: 1, nomor_urut_excel: 3, nisn: '0093', nipd: '2403', nama: 'Citra', jk: 'P', kelas: '9B', nomor_peserta: '9003', tingkat: 9 },
    ];
    const rooms = makeRooms([2, 3]); // Ruang 1: 2 peserta, Ruang 2: 3 peserta

    const res = runDistribution({
      students,
      rooms,
      specialClasses: new Set(),
      seed: 99,
      eventJenis: 'ASAJ',
    });

    expect(res.success).toBe(true);
    expect(res.assignments).toHaveLength(5);

    const r1Ids = res.assignments.filter((a) => a.room_id === 1).map((a) => a.student_id);
    const r2Ids = res.assignments.filter((a) => a.room_id === 2).map((a) => a.student_id);
    expect(r1Ids).toEqual([1, 2]); // 9001, 9002
    expect(r2Ids).toEqual([3, 4, 5]); // 9003, 9004, 9005
  });
});
