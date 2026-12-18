import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { runDistribution } from '../distribution';
import { exportSkenarioMatrixToExcel } from '../excel';
import { generateSkenarioPdf } from '../pdfGenerator';
import { buildSkenarioMatrix } from '../skenario';
import type { ExamEvent, Room, SchoolSetting, Student, Tingkat } from '../types';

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
    nama: `Ruang ${String(idx + 1).padStart(2, '0')}`,
    kapasitas,
    urutan: idx + 1,
    layout_rows: null,
    layout_cols: null,
  }));
}

describe('Rekap Skenario Pembagian Ruang (Matriks, Excel, PDF)', () => {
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

  const rooms = makeRooms([
    34, 35, 34, 33, 32, 32, 35, 34, 36, 36,
    36, 31, 36, 34, 34, 40, 31, 40, 38, 40,
    39, 25, 26, 47, 40,
  ]);
  const specialClasses = new Set(['7H', '7I', '8H', '9H']);
  const distribution = runDistribution({ students, rooms, specialClasses, seed: 202612 });
  const matrix = buildSkenarioMatrix({ students, rooms, distribution, specialClasses });

  it('membangun matriks 25 kelas x 25 ruang dengan total 878 konsisten dan paritas valid', () => {
    expect(distribution.success).toBe(true);
    expect(matrix.classes).toHaveLength(25);
    expect(matrix.rows).toHaveLength(25);
    expect(matrix.grandTotalStudents).toBe(878);
    expect(matrix.grandTotalDistributed).toBe(878);
    expect(matrix.unassignedCount).toBe(0);

    const regulerSum = matrix.rows
      .filter((r) => r.grup === 'REGULER')
      .reduce((acc, r) => acc + r.totalPeserta, 0);
    const khususSum = matrix.rows
      .filter((r) => r.grup === 'KHUSUS')
      .reduce((acc, r) => acc + r.totalPeserta, 0);

    expect(regulerSum).toBe(740);
    expect(khususSum).toBe(138);

    const col7H = matrix.classes.find((c) => c.kelas === '7H');
    expect(col7H?.total).toBe(25);
    expect(col7H?.totalL).toBe(25);
    expect(col7H?.totalP).toBe(0);
    expect(col7H?.distributedTotal).toBe(25);

    for (const row of matrix.rows) {
      expect(row.isParityValid).toBe(true);
      expect(row.totalL + row.totalP).toBe(row.totalPeserta);
      const activeClassCount = Object.values(row.cells).filter((c) => c.count > 0).length;
      expect(activeClassCount).toBe(2);
    }
  });

  it('menghasilkan Excel Skenario 2 sheet (Detail L-P dan Ringkas) dengan merged headers', () => {
    const xlsxBytes = exportSkenarioMatrixToExcel(
      'ASAS Ganjil',
      'SKENARIO PEMBAGIAN RUANG ASAS GANJIL T.P 2026/2027',
      matrix
    );

    expect(xlsxBytes[0]).toBe(0x50); // 'P'
    expect(xlsxBytes[1]).toBe(0x4b); // 'K'

    const wb = XLSX.read(xlsxBytes, { type: 'array' });
    expect(wb.SheetNames).toEqual(['Skenario Detail L-P', 'Skenario Ringkas']);

    const wsDetail = wb.Sheets['Skenario Detail L-P'];
    const wsRingkas = wb.Sheets['Skenario Ringkas'];
    expect(wsDetail['!merges']?.length).toBeGreaterThan(20);
    expect(wsRingkas['!merges']?.length).toBeGreaterThan(3);

    const detailAoa = XLSX.utils.sheet_to_json<(string | number)[]>(wsDetail, { header: 1 });
    expect(detailAoa[0][0]).toContain('SKENARIO PEMBAGIAN RUANG');
    expect(detailAoa[1][0]).toBe('RUANG');
    expect(detailAoa[6][0]).toBe('01');
  });

  it('menghasilkan PDF A4 Landscape untuk format Detail L/P dan Ringkas', async () => {
    const event: ExamEvent = {
      id: 99,
      nama: 'ASAS Ganjil',
      jenis: 'ASAS',
      tahun_ajaran: '2026/2027',
      semester: 'Ganjil',
      tanggal_mulai: '2026-12-01',
      tanggal_selesai: '2026-12-05',
      status: 'AKTIF',
      distribution_seed: 202612,
      created_at: '2026-12-01',
    };
    const school: SchoolSetting = {
      id: 1,
      nama_sekolah: 'SMP Negeri Contoh',
      npsn: '20100001',
      alamat: 'Jl. Pendidikan No. 1',
      nama_kepsek: 'Kepala Sekolah, M.Pd',
      nip_kepsek: '197501012000011001',
      logo_path: '',
      kop_utuh_path: '',
      kop_mode: 'otomatis',
      ttd_kepsek_path: '',
    };

    const pdfDetail = await generateSkenarioPdf({
      event,
      school,
      matrix,
      mode: 'detail-lp',
    });
    const pdfRingkas = await generateSkenarioPdf({
      event,
      school,
      matrix,
      mode: 'ringkas',
    });

    const headerDetail = new TextDecoder().decode(pdfDetail.slice(0, 5));
    const headerRingkas = new TextDecoder().decode(pdfRingkas.slice(0, 5));
    expect(headerDetail).toBe('%PDF-');
    expect(headerRingkas).toBe('%PDF-');
    expect(pdfDetail.length).toBeGreaterThan(2000);
    expect(pdfRingkas.length).toBeGreaterThan(2000);
  });
});
