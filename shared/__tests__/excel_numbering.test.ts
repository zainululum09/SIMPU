import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { exportEventDataToExcel, generateExcelTemplateBuffer, parseAndValidateExcel } from '../excel';
import { generateKartuPesertaPdf, generateLabelLjkPdf, generateLabelSoalPdf, generateDenahRuanganPdf } from '../pdfGenerator';
import { buildRoomSeatingPlan } from '../seating';
import { ExamEvent, Room, Schedule, SchoolSetting, Student } from '../types';
import { generateAsajParticipantNumbers, generateParticipantNumbers } from '../validation';

describe('Modul Import Excel, Penomoran 4 Digit & ASAJ, serta Generator PDF', () => {
  it('membuat template Excel sesuai jenis event (tanpa TTL untuk non-ASAJ, dengan TTL khusus ASAJ)', () => {
    const baseTemplate = generateExcelTemplateBuffer('ASAS');
    expect(baseTemplate.byteLength).toBeGreaterThan(500);

    const asasPreview = parseAndValidateExcel(baseTemplate, 'ASAS', [], true);
    expect(asasPreview.validCount).toBe(4);
    expect(asasPreview.errorCount).toBe(0);
    expect(asasPreview.rows[0].tempat_lahir).toBe('');

    const baseOnAsaj = parseAndValidateExcel(baseTemplate, 'ASAJ', [], true);
    expect(baseOnAsaj.validCount).toBe(1);
    expect(baseOnAsaj.errorCount).toBe(3);

    const asajTemplate = generateExcelTemplateBuffer('ASAJ');
    const asajPreview = parseAndValidateExcel(asajTemplate, 'ASAJ', [], true);
    expect(asajPreview.validCount).toBe(3);
    expect(asajPreview.errorCount).toBe(0);
    expect(asajPreview.rows[0].tempat_lahir).toBeTruthy();
    expect(asajPreview.rows[0].tanggal_lahir).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('mengekspor Excel data peserta dengan kolom Tempat/Tanggal Lahir hanya untuk ASAJ', () => {
    const students: Student[] = [
      {
        id: 1,
        event_id: 1,
        nomor_urut_excel: 1,
        nisn: '0115429114',
        nipd: '232407137',
        nama: 'Ahmad',
        jk: 'L',
        kelas: '9A',
        nomor_peserta: '02-13-0207-001-8',
        tingkat: 9,
        tempat_lahir: 'Bogor',
        tanggal_lahir: '2011-03-30',
      },
    ];
    const rooms: Room[] = [{ id: 1, event_id: 1, nama: 'Ruang 01', kapasitas: 20, urutan: 1, layout_rows: null, layout_cols: null }];
    const assignments = [{ student_id: 1, room_id: 1, meja_no: 1, kursi_no: 1 }];

    const asasBuf = exportEventDataToExcel('ASAS Ganjil', students, assignments, rooms, 'ASAS');
    const wbAsas = XLSX.read(asasBuf, { type: 'buffer' });
    const hdrAsas = (XLSX.utils.sheet_to_json<unknown[]>(wbAsas.Sheets[wbAsas.SheetNames[0]], { header: 1 })[0] ?? []) as string[];
    expect(hdrAsas).not.toContain('Tempat Lahir');
    expect(hdrAsas).not.toContain('Tanggal Lahir');

    const asajBuf = exportEventDataToExcel('ASAJ Genap', students, assignments, rooms, 'ASAJ');
    const wbAsaj = XLSX.read(asajBuf, { type: 'buffer' });
    const hdrAsaj = (XLSX.utils.sheet_to_json<unknown[]>(wbAsaj.Sheets[wbAsaj.SheetNames[0]], { header: 1 })[0] ?? []) as string[];
    expect(hdrAsaj).toContain('Tempat Lahir');
    expect(hdrAsaj).toContain('Tanggal Lahir');
  });

  it('mendukung kolom opsional Nomor Peserta, Tempat Lahir, dan Tanggal Lahir serta mendeteksi duplikat', async () => {
    const XLSX = await import('xlsx');

    // 1) Dengan kolom Nomor Peserta + Tempat Lahir + Tanggal Lahir (format ISO & DD/MM/YYYY)
    const wbWithNo = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet([
      ['Nomor', 'Nomor Peserta', 'NISN', 'NIPD', 'NAMA PESERTA', 'JK', 'KELAS', 'Tempat Lahir', 'Tanggal Lahir'],
      [1, '9001', '0091', '2401', 'Adi', 'L', '9A', 'Bogor', '2011-03-30'],
      [2, '', '0092', '2402', 'Budi', 'L', '9A', 'Depok', '15/08/2011'],
      [3, '9001', '0093', '2403', 'Citra', 'P', '9B', 'Jakarta', '2011-01-05'], // Duplikat nomor peserta!
    ]);
    XLSX.utils.book_append_sheet(wbWithNo, ws1, 'Peserta');
    const buf1 = new Uint8Array(XLSX.write(wbWithNo, { type: 'buffer', bookType: 'xlsx' }));
    const res1 = parseAndValidateExcel(buf1, 'ASAJ', [], true);
    expect(res1.validCount).toBe(2);
    expect(res1.errorCount).toBe(1);
    expect(res1.rows[0].nomor_peserta).toBe('9001');
    expect(res1.rows[0].tempat_lahir).toBe('Bogor');
    expect(res1.rows[0].tanggal_lahir).toBe('2011-03-30');
    expect(res1.rows[1].nomor_peserta).toBeNull();
    expect(res1.rows[1].tanggal_lahir).toBe('2011-08-15');
    expect(res1.rows[2].errors.some((e) => e.includes('Duplikat Nomor Peserta'))).toBe(true);

    // 2) Format lama 6 kolom tanpa Nomor Peserta dan TTL tetap valid
    const wbLegacy = XLSX.utils.book_new();
    const ws2 = XLSX.utils.aoa_to_sheet([
      ['Nomor', 'NISN', 'NIPD', 'NAMA PESERTA', 'JK', 'KELAS'],
      [1, '0094', '2404', 'Dewi', 'P', '9B'],
    ]);
    XLSX.utils.book_append_sheet(wbLegacy, ws2, 'Peserta');
    const buf2 = new Uint8Array(XLSX.write(wbLegacy, { type: 'buffer', bookType: 'xlsx' }));
    const res2 = parseAndValidateExcel(buf2, 'ASAJ', [], true);
    expect(res2.validCount).toBe(1);
    expect(res2.rows[0].nomor_peserta).toBeNull();
  });

  it('menghasilkan nomor peserta 4 digit unik dengan kelas khusus setelah kelas reguler di tingkat yang sama', () => {
    const students: Student[] = [
      { id: 1, event_id: 1, nomor_urut_excel: 1, nisn: '1', nipd: '1', nama: 'Zaki', jk: 'L', kelas: '7A', nomor_peserta: null, tingkat: 7 },
      { id: 2, event_id: 1, nomor_urut_excel: 2, nisn: '2', nipd: '2', nama: 'Adi', jk: 'L', kelas: '7A', nomor_peserta: null, tingkat: 7 },
      { id: 3, event_id: 1, nomor_urut_excel: 3, nisn: '3', nipd: '3', nama: 'Budi', jk: 'L', kelas: '7H', nomor_peserta: null, tingkat: 7 },
      { id: 4, event_id: 1, nomor_urut_excel: 4, nisn: '4', nipd: '4', nama: 'Citra', jk: 'P', kelas: '7B', nomor_peserta: null, tingkat: 7 },
    ];
    // 7H ditandai sebagai kelas khusus -> harus muncul setelah 7A dan 7B!
    const nums = generateParticipantNumbers(students, new Set(['7H']));
    const map = new Map(nums.map((n) => [n.id, n.nomor_peserta]));

    expect(map.get(2)).toBe('7001'); // 7A Adi
    expect(map.get(1)).toBe('7002'); // 7A Zaki
    expect(map.get(4)).toBe('7003'); // 7B Citra
    expect(map.get(3)).toBe('7004'); // 7H (Khusus) Budi
  });

  it('menghasilkan nomor peserta ASAJ berpola kode wilayah-sekolah-urut-kode unik (8,7,6,5,4,3,2,1,9 berulang)', () => {
    const students: Student[] = Array.from({ length: 10 }, (_, idx) => ({
      id: idx + 1,
      event_id: 1,
      nomor_urut_excel: idx + 1,
      nisn: `01154291${String(idx + 10)}`,
      nipd: `232407${String(idx + 1).padStart(3, '0')}`,
      nama: `Peserta ${String(idx + 1).padStart(2, '0')}`,
      jk: idx % 2 === 0 ? 'L' : 'P',
      kelas: idx === 0 ? '9K' : '9A', // 9K ditandai khusus -> harus paling akhir!
      nomor_peserta: null,
      tingkat: 9,
    }));

    const nums = generateAsajParticipantNumbers(students, new Set(['9K']), {
      kodeProvinsi: '02',
      kodeKabupaten: '13',
      kodeSekolah: '0207',
    });

    expect(nums.map((n) => n.nomor_peserta)).toEqual([
      '02-13-0207-001-8',
      '02-13-0207-002-7',
      '02-13-0207-003-6',
      '02-13-0207-004-5',
      '02-13-0207-005-4',
      '02-13-0207-006-3',
      '02-13-0207-007-2',
      '02-13-0207-008-1',
      '02-13-0207-009-9',
      '02-13-0207-010-8',
    ]);
    // Peserta kelas khusus 9K (id=1) harus berada pada nomor urut terakhir (010)
    expect(nums[9].id).toBe(1);

    const customNums = generateAsajParticipantNumbers(students.slice(0, 2), new Set(), {
      kodeProvinsi: '32',
      kodeKabupaten: '01',
      kodeSekolah: '0099',
    });
    expect(customNums[0].nomor_peserta).toBe('32-01-0099-001-8');
    expect(customNums[1].nomor_peserta).toBe('32-01-0099-002-7');
  });

  it('menghasilkan PDF Kartu A6, Label Soal, Label LJK, dan Denah tanpa error', async () => {
    const event: ExamEvent = {
      id: 1,
      nama: 'ASAS Ganjil 2026/2027',
      jenis: 'ASAS',
      tahun_ajaran: '2026/2027',
      semester: 'Ganjil',
      tanggal_mulai: '2026-12-07',
      tanggal_selesai: '2026-12-11',
      status: 'Aktif',
      distribution_seed: 123,
      created_at: '2026-12-01',
    };
    const school: SchoolSetting = {
      id: 1,
      nama_sekolah: 'SMP Negeri 1 Nusantara',
      alamat: 'Jl. Pendidikan No. 45',
      npsn: '20109988',
      logo_path: '',
      kop_utuh_path: '',
      kop_mode: 'otomatis',
      ttd_kepsek_path: '',
      nama_kepsek: 'Drs. Ahmad Fauzi',
      nip_kepsek: '196805121994031008',
    };
    const students: Student[] = [
      { id: 1, event_id: 1, nomor_urut_excel: 1, nisn: '0071', nipd: '2601', nama: 'Ahmad', jk: 'L', kelas: '7A', nomor_peserta: '7001', tingkat: 7 },
      { id: 2, event_id: 1, nomor_urut_excel: 2, nisn: '0072', nipd: '2602', nama: 'Budi', jk: 'L', kelas: '8A', nomor_peserta: '8001', tingkat: 8 },
    ];
    const schedules: Schedule[] = [
      { id: 1, event_id: 1, hari: 'Senin', tanggal: '2026-12-07', jam_ke: 1, waktu_mulai: '07:30', waktu_selesai: '09:00', tingkat: 7, mata_ujian: 'Matematika', durasi_menit: 90, target_grup: 'SEMUA', target_kelas: '' },
      { id: 2, event_id: 1, hari: 'Senin', tanggal: '2026-12-07', jam_ke: 1, waktu_mulai: '07:30', waktu_selesai: '09:00', tingkat: 8, mata_ujian: 'Bahasa Indonesia', durasi_menit: 90, target_grup: 'SEMUA', target_kelas: '' },
    ];
    const room: Room = { id: 1, event_id: 1, nama: 'Ruang 1', kapasitas: 20, urutan: 1, layout_rows: null, layout_cols: null };

    const kartuBytes = await generateKartuPesertaPdf({
      event,
      school,
      items: students.map((s) => ({ student: s, roomName: 'Ruang 1' })),
      schedules,
    });
    expect(kartuBytes.slice(0, 4)).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46])); // %PDF

    const soalBytes = await generateLabelSoalPdf({
      event,
      school,
      items: [
        {
          room,
          classCounts: [{ kelas: '7A', count: 1 }, { kelas: '8A', count: 1 }],
          totalPeserta: 2,
          hari: 'Senin',
          tanggal: '2026-12-07',
          jamKe: 1,
          waktu: '07:30 - 09:00',
          subjectsByTingkat: [
            { tingkat: 7, mataUjian: 'Matematika' },
            { tingkat: 8, mataUjian: 'Bahasa Indonesia' },
          ],
        },
      ],
    });
    expect(soalBytes.slice(0, 4)).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));

    const ljkBytes = await generateLabelLjkPdf({
      event,
      school,
      items: [{ room, classCounts: [{ kelas: '7A', count: 1 }, { kelas: '8A', count: 1 }], totalPeserta: 2 }],
    });
    expect(ljkBytes.slice(0, 4)).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));

    const plan = buildRoomSeatingPlan(room, students);
    const denahBytes = await generateDenahRuanganPdf({ event, school, plans: [plan] });
    expect(denahBytes.slice(0, 4)).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
  });
});
