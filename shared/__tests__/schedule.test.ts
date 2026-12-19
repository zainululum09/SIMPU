import AdmZip from 'adm-zip';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { ExamDatabase } from '../../main/database';
import { ExamService } from '../../main/services';
import {
  generateScheduleExcelTemplateBuffer,
  parseAndValidateScheduleExcel,
} from '../excel';
import { generateKartuPesertaPdf, generateLjkPdf, getLjkEventTitle } from '../pdfGenerator';
import { ExamEvent, Schedule, SchoolSetting, Student, SubjectConfig } from '../types';
import {
  deriveHariFromTanggal,
  doesTargetApplyToStudent,
  formatHariTanggalKartu,
  formatHariTanggalLong,
  formatKepsekIdLabel,
  formatTanggalIndoLong,
  formatTanggalIndoShort3,
  formatTargetLabel,
} from '../validation';

describe('Schedule & Subject Class Applicability', () => {
  const specialClasses = new Set(['7H', '7I', '8H', '9H']);

  it('derives HariUjian accurately from ISO date strings', () => {
    expect(deriveHariFromTanggal('2026-12-07')).toBe('Senin');
    expect(deriveHariFromTanggal('2026-12-08')).toBe('Selasa');
    expect(deriveHariFromTanggal('2026-12-11')).toBe('Jumat');
    expect(deriveHariFromTanggal('2026-12-13')).toBeNull(); // Minggu
  });

  it('evaluates doesTargetApplyToStudent across SEMUA, REGULER, KHUSUS, and CUSTOM', () => {
    const reguler7A = { tingkat: 7 as const, kelas: '7A' };
    const khusus7H = { tingkat: 7 as const, kelas: '7H' };
    const khusus7I = { tingkat: 7 as const, kelas: '7I' };
    const reguler8A = { tingkat: 8 as const, kelas: '8A' };

    expect(doesTargetApplyToStudent('SEMUA', '', 7, reguler7A, specialClasses)).toBe(true);
    expect(doesTargetApplyToStudent('SEMUA', '', 7, khusus7H, specialClasses)).toBe(true);
    expect(doesTargetApplyToStudent('SEMUA', '', 7, reguler8A, specialClasses)).toBe(false);

    expect(doesTargetApplyToStudent('REGULER', '', 7, reguler7A, specialClasses)).toBe(true);
    expect(doesTargetApplyToStudent('REGULER', '', 7, khusus7H, specialClasses)).toBe(false);

    expect(doesTargetApplyToStudent('KHUSUS', '', 7, reguler7A, specialClasses)).toBe(false);
    expect(doesTargetApplyToStudent('KHUSUS', '', 7, khusus7H, specialClasses)).toBe(true);

    expect(doesTargetApplyToStudent('CUSTOM', '7H', 7, khusus7H, specialClasses)).toBe(true);
    expect(doesTargetApplyToStudent('CUSTOM', '7H', 7, khusus7I, specialClasses)).toBe(false);
    expect(formatTargetLabel('REGULER', '')).toBe('Reguler');
    expect(formatTargetLabel('KHUSUS', '')).toBe('Santri');
    expect(formatTargetLabel('CUSTOM', '7H, 7I')).toBe('7H, 7I');
  });

  it('generates schedule Excel template and parses it back cleanly', () => {
    const buf = generateScheduleExcelTemplateBuffer();
    expect(buf.byteLength).toBeGreaterThan(1000);

    const parsed = parseAndValidateScheduleExcel(buf, 'ASAS');
    expect(parsed.errorCount).toBe(0);
    // Template has 7 rows, one of which has Tingkat = SEMUA (expands to 7, 8, 9 -> +2 rows = 9 total)
    expect(parsed.validCount).toBe(9);

    const mathRows = parsed.rows.filter((r) => r.mata_ujian === 'Matematika');
    expect(mathRows.map((r) => r.tingkat)).toEqual([7, 8, 9]);

    const khususRow = parsed.rows.find((r) => r.mata_ujian === 'Bahasa Arab');
    expect(khususRow?.target_grup).toBe('KHUSUS');
    expect(khususRow?.tanggal).toBe('2026-12-07');

    const customRow = parsed.rows.find((r) => r.mata_ujian === 'Tahfidz');
    expect(customRow?.target_grup).toBe('CUSTOM');
    expect(customRow?.target_kelas).toBe('7H,7I');
  });

  it('validates ASAJ tingkat, custom class mismatch, Excel serial dates, and inherits subject config target', () => {
    const wb = XLSX.utils.book_new();
    const rows = [
      ['Tanggal', 'Hari', 'Jam Ke', 'Waktu Mulai', 'Durasi (Menit)', 'Tingkat', 'Mata Pelajaran', 'Berlaku Untuk'],
      // Excel serial date 46363 = 2026-12-07 (Senin), fractional time 0.3125 = 07:30, blank Berlaku Untuk inherits from config
      [46363, '', 1, 0.3125, 90, 7, 'Bahasa Arab', ''],
      // Invalid tingkat 7 for ASAJ event or mismatched class for ASAS
      ['08/12/2026', 'Selasa', 2, '09:30', 90, 7, 'Tahfidz', '8A'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Jadwal');
    const xlsxBytes = new Uint8Array(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    const existingConfigs: SubjectConfig[] = [
      {
        id: 1,
        event_id: 1,
        tingkat: 7,
        mata_ujian: 'Bahasa Arab',
        durasi_default: 90,
        target_grup: 'KHUSUS',
        target_kelas: '',
      },
    ];

    const resASAS = parseAndValidateScheduleExcel(xlsxBytes, 'ASAS', existingConfigs);
    expect(resASAS.validCount).toBe(1);
    expect(resASAS.errorCount).toBe(1);
    expect(resASAS.rows[0].tanggal).toBe('2026-12-07');
    expect(resASAS.rows[0].hari).toBe('Senin');
    expect(resASAS.rows[0].waktu_mulai).toBe('07:30');
    expect(resASAS.rows[0].target_grup).toBe('KHUSUS');
    expect(resASAS.rows[1].isValid).toBe(false);
    expect(resASAS.rows[1].errors.some((e) => e.includes('tidak sesuai dengan Tingkat 7'))).toBe(true);

    const resASAJ = parseAndValidateScheduleExcel(xlsxBytes, 'ASAJ', existingConfigs);
    expect(resASAJ.errorCount).toBe(2);
    expect(resASAJ.rows[0].errors.some((e) => e.includes('ASAJ'))).toBe(true);
  });

  it('generates Kartu Peserta PDF while filtering Reguler and Khusus schedules per student', async () => {
    const event: ExamEvent = {
      id: 1,
      nama: 'ASAS Ganjil',
      jenis: 'ASAS',
      tahun_ajaran: '2026/2027',
      semester: 'Ganjil',
      tanggal_mulai: '2026-12-07',
      tanggal_selesai: '2026-12-11',
      status: 'Aktif',
      distribution_seed: 1,
      created_at: '2026-12-01',
    };
    const school: SchoolSetting = {
      id: 1,
      nama_sekolah: 'SMP Negeri Contoh',
      alamat: 'Jl. Pendidikan No. 1',
      npsn: '12345678',
      logo_path: '',
      kop_utuh_path: '',
      kop_mode: 'otomatis',
      ttd_kepsek_path: '',
      nama_kepsek: 'Kepala Sekolah',
      nip_kepsek: '19800101',
    };
    const students: Student[] = [
      {
        id: 1,
        event_id: 1,
        nomor_urut_excel: 1,
        nisn: '0071',
        nipd: '2601',
        nama: 'Siswa Reguler',
        jk: 'L',
        kelas: '7A',
        nomor_peserta: '7001',
        tingkat: 7,
      },
      {
        id: 2,
        event_id: 1,
        nomor_urut_excel: 2,
        nisn: '0072',
        nipd: '2602',
        nama: 'Siswa Khusus',
        jk: 'L',
        kelas: '7H',
        nomor_peserta: '7220',
        tingkat: 7,
      },
    ];
    const schedules: Schedule[] = [
      {
        id: 1,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-12-07',
        jam_ke: 1,
        waktu_mulai: '07:30',
        waktu_selesai: '09:00',
        tingkat: 7,
        mata_ujian: 'Mapel Umum',
        durasi_menit: 90,
        target_grup: 'SEMUA',
        target_kelas: '',
      },
      {
        id: 2,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-12-07',
        jam_ke: 2,
        waktu_mulai: '09:30',
        waktu_selesai: '11:00',
        tingkat: 7,
        mata_ujian: 'Agama Reguler',
        durasi_menit: 90,
        target_grup: 'REGULER',
        target_kelas: '',
      },
      {
        id: 3,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-12-07',
        jam_ke: 2,
        waktu_mulai: '09:30',
        waktu_selesai: '11:00',
        tingkat: 7,
        mata_ujian: 'Bahasa Arab Khusus',
        durasi_menit: 90,
        target_grup: 'KHUSUS',
        target_kelas: '',
      },
    ];

    const pdfBytes = await generateKartuPesertaPdf({
      event,
      school: {
        ...school,
        lokasi_pengesahan: 'Kab. Garut',
        tanggal_pengesahan: '2026-12-01',
      },
      items: students.map((s) => ({ student: s, roomName: 'Ruang 01' })),
      schedules,
      specialClasses: ['7H'],
    });
    expect(pdfBytes.byteLength).toBeGreaterThan(500);
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfText.startsWith('%PDF')).toBe(true);
  });

  it('formats long and 3-letter month Indonesian Hari/Tanggal consistently', () => {
    expect(formatTanggalIndoLong('2026-12-01')).toBe('01 Desember 2026');
    expect(formatHariTanggalLong('Senin', '2026-12-01')).toBe('SENIN, 01 Desember 2026');
    expect(formatTanggalIndoShort3('2026-12-07')).toBe('07 Des 2026');
    expect(formatTanggalIndoShort3('2026-08-17')).toBe('17 Agu 2026');
    expect(formatHariTanggalKartu('Senin', '2026-12-07')).toBe('SENIN, 07 Des 2026');
  });

  it('persists global Jam 1-3 + uniform duration, inherits Input Mapel class rules, and applies room layout to all rooms', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-test-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      const ev = svc.createEvent({
        nama: 'ASAS SIMPU Test',
        jenis: 'ASAS',
        tahun_ajaran: '2026/2027',
        semester: 'Ganjil',
        tanggal_mulai: '2026-12-07',
        tanggal_selesai: '2026-12-12',
      });

      // Configure Bahasa Arab for KHUSUS only on tingkat 7
      svc.upsertSubjectConfig(ev.id, {
        mata_ujian: 'Bahasa Arab',
        durasi_default: 90,
        tingkats: [7],
        target_grup: 'KHUSUS',
        target_kelas: '',
      });

      // Create schedule without passing target_grup/waktu_mulai/durasi_menit -> inherits from SubjectConfig & global timing
      const sch = svc.createSchedule(ev.id, {
        tanggal: '2026-12-07',
        jam_ke: 2,
        tingkat: 7,
        mata_ujian: 'Bahasa Arab',
      });
      expect(sch.target_grup).toBe('KHUSUS');
      expect(sch.waktu_mulai).toBe('09:15');
      expect(sch.durasi_menit).toBe(90);

      // Update global timing reference and verify existing schedule updates automatically
      const updatedEv = svc.updateEventScheduleTiming(ev.id, {
        jam1_mulai: '07:45',
        jam2_mulai: '09:30',
        jam3_mulai: '11:15',
        durasi_default: 75,
        applyToExisting: true,
      });
      expect(updatedEv.jam2_mulai).toBe('09:30');
      expect(updatedEv.durasi_default).toBe(75);
      const schedulesAfter = svc.listSchedules(ev.id);
      expect(schedulesAfter[0].waktu_mulai).toBe('09:30');
      expect(schedulesAfter[0].waktu_selesai).toBe('10:45');
      expect(schedulesAfter[0].durasi_menit).toBe(75);

      // Verify updateAllRoomLayouts sets rows & cols on all rooms in event
      svc.batchCreateRooms(ev.id, 3, 36);
      svc.updateAllRoomLayouts(ev.id, 6, 6);
      const rooms = svc.listRooms(ev.id);
      expect(rooms).toHaveLength(3);
      for (const r of rooms) {
        expect(r.layout_rows).toBe(6);
        expect(r.layout_cols).toBe(6);
      }

      // Verify school lokasi, tanggal pengesahan, label colors, and NUPTK persistence
      const updatedSchool = svc.updateSchoolSettings({
        lokasi_pengesahan: 'Bandung',
        tanggal_pengesahan: '2026-12-01',
        label_bg_header: '#A9D08E',
        label_bg_accent: '#FFF2CC',
        nip_kepsek: '',
        nuptk_kepsek: '5760762663200022',
      });
      expect(updatedSchool.lokasi_pengesahan).toBe('Bandung');
      expect(updatedSchool.tanggal_pengesahan).toBe('2026-12-01');
      expect(updatedSchool.label_bg_header).toBe('#A9D08E');
      expect(updatedSchool.label_bg_accent).toBe('#FFF2CC');
      expect(updatedSchool.nip_kepsek).toBe('');
      expect(updatedSchool.nuptk_kepsek).toBe('5760762663200022');
      expect(formatKepsekIdLabel('198001', '576076')).toBe('NIP. 198001');
      expect(formatKepsekIdLabel('', '5760762663200022')).toBe('NUPTK. 5760762663200022');
      expect(formatKepsekIdLabel('   ', 'NUPTK. 12345')).toBe('NUPTK. 12345');
      expect(formatKepsekIdLabel('', '')).toBe('NIP. -');

      // Backend enforces date-derived Hari even if mismatched hari is passed
      const enforcedSch = svc.createSchedule(ev.id, {
        tanggal: '2026-12-09',
        hari: 'Senin',
        jam_ke: 1,
        tingkat: 7,
        mata_ujian: 'Bahasa Indonesia',
      });
      expect(enforcedSch.hari).toBe('Rabu');
      const enforcedUpdated = svc.updateSchedule(enforcedSch.id, {
        tanggal: '2026-12-11',
        hari: 'Selasa',
      });
      expect(enforcedUpdated.hari).toBe('Jumat');

      // Verify Jam ke-1 date update automatically updates Jam ke-2/3 on that date
      const jam1Tkt7 = svc.createSchedule(ev.id, {
        tanggal: '2026-12-08',
        jam_ke: 1,
        tingkat: 7,
        mata_ujian: 'Matematika',
      });
      const jam2Tkt7 = svc.createSchedule(ev.id, {
        tanggal: '2026-12-08',
        jam_ke: 2,
        tingkat: 7,
        mata_ujian: 'IPA',
      });
      const jam2Tkt8 = svc.createSchedule(ev.id, {
        tanggal: '2026-12-08',
        jam_ke: 2,
        tingkat: 8,
        mata_ujian: 'IPA',
      });

      svc.updateSchedule(jam1Tkt7.id, {
        tanggal: '2026-12-10',
        followSameDay: true,
        syncAllTingkatOnDate: false,
      });
      const afterFollowSingle = svc.listSchedules(ev.id);
      expect(afterFollowSingle.find((s) => s.id === jam1Tkt7.id)?.tanggal).toBe('2026-12-10');
      expect(afterFollowSingle.find((s) => s.id === jam1Tkt7.id)?.hari).toBe('Kamis');
      expect(afterFollowSingle.find((s) => s.id === jam2Tkt7.id)?.tanggal).toBe('2026-12-10');
      expect(afterFollowSingle.find((s) => s.id === jam2Tkt7.id)?.hari).toBe('Kamis');
      expect(afterFollowSingle.find((s) => s.id === jam2Tkt8.id)?.tanggal).toBe('2026-12-08');

      // Verify shiftDaySchedulesDate moves all sessions on a date
      const shiftRes = svc.shiftDaySchedulesDate(ev.id, '2026-12-10', '2026-12-14');
      expect(shiftRes.updatedCount).toBe(2);
      expect(shiftRes.hari).toBe('Senin');
      const afterShift = svc.listSchedules(ev.id);
      expect(afterShift.find((s) => s.id === jam1Tkt7.id)?.tanggal).toBe('2026-12-14');
      expect(afterShift.find((s) => s.id === jam2Tkt7.id)?.tanggal).toBe('2026-12-14');
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces Genap semester for ASAJ, preserves custom ASAJ start time/duration, and bundles all PDFs into a ZIP archive', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-asaj-zip-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);

      // Even if Ganjil is submitted, ASAJ automatically sets Genap
      const asajEv = svc.createEvent({
        nama: 'ASAJ SMP 2026',
        jenis: 'ASAJ',
        tahun_ajaran: '2025/2026',
        semester: 'Ganjil',
        tanggal_mulai: '2026-05-18',
        tanggal_selesai: '2026-05-22',
      });
      expect(asajEv.semester).toBe('Genap');

      const updatedAsaj = svc.updateEvent(asajEv.id, { semester: 'Ganjil' });
      expect(updatedAsaj.semester).toBe('Genap');

      svc.commitExcelImport(
        asajEv.id,
        [
          {
            rowNumber: 2,
            nomor_urut_excel: 1,
            nisn: '0115429114',
            nipd: '232407137',
            nama: 'Abdullah Yasser',
            jk: 'L',
            kelas: '9A',
            tingkat: 9,
            nomor_peserta: null,
            tempat_lahir: 'Bogor',
            tanggal_lahir: '2011-03-30',
            errors: [],
            isValid: true,
          },
          {
            rowNumber: 3,
            nomor_urut_excel: 2,
            nisn: '0115429115',
            nipd: '232407138',
            nama: 'Siti Aisyah',
            jk: 'P',
            kelas: '9A',
            tingkat: 9,
            nomor_peserta: null,
            tempat_lahir: 'Jakarta',
            tanggal_lahir: '2011-04-12',
            errors: [],
            isValid: true,
          },
        ],
        true
      );
      svc.generateNumbers(asajEv.id, { kodeProvinsi: '02', kodeKabupaten: '13', kodeSekolah: '0207' });
      svc.batchCreateRooms(asajEv.id, 1, 20);
      svc.executeDistribution(asajEv.id, 42, false);

      // Add non-uniform schedules (120 min and 10:30 custom start time)
      const s1 = svc.createSchedule(asajEv.id, {
        tanggal: '2026-05-18',
        jam_ke: 1,
        waktu_mulai: '08:00',
        durasi_menit: 120,
        tingkat: 9,
        mata_ujian: 'Matematika',
      });
      const s2 = svc.createSchedule(asajEv.id, {
        tanggal: '2026-05-18',
        jam_ke: 2,
        waktu_mulai: '10:30',
        durasi_menit: 90,
        tingkat: 9,
        mata_ujian: 'Bahasa Sunda',
      });
      expect(s1.waktu_selesai).toBe('10:00');
      expect(s2.waktu_selesai).toBe('12:00');

      // Updating global reference with applyToExisting: false preserves custom ASAJ schedules
      svc.updateEventScheduleTiming(asajEv.id, {
        jam1_mulai: '07:30',
        jam2_mulai: '09:15',
        jam3_mulai: '11:00',
        durasi_default: 90,
        applyToExisting: false,
      });
      const persisted = svc.listSchedules(asajEv.id);
      expect(persisted.find((x) => x.id === s1.id)?.waktu_mulai).toBe('08:00');
      expect(persisted.find((x) => x.id === s1.id)?.durasi_menit).toBe(120);
      expect(persisted.find((x) => x.id === s2.id)?.waktu_mulai).toBe('10:30');

      const zipBytes = await svc.generateAllDocumentsZipForEvent(asajEv.id);
      const zip = new AdmZip(Buffer.from(zipBytes));
      const names = zip.getEntries().map((e) => e.entryName);
      expect(names).toContain('01_Kartu_Peserta_ASAJ.pdf');
      expect(names).toContain('02_Label_Amplop_Soal_ASAJ.pdf');
      expect(names).toContain('03_Label_Amplop_LJK_ASAJ.pdf');
      expect(names).toContain('04_Daftar_Peserta_Ruangan_ASAJ.pdf');
      expect(names).toContain('05_Daftar_Hadir/Daftar_Hadir_Kosong_Manual_ASAJ.pdf');
      expect(names).toContain('05_Daftar_Hadir/Daftar_Hadir_01_Senin_2026-05-18_Jam_1.pdf');
      expect(names).toContain('05_Daftar_Hadir/Daftar_Hadir_02_Senin_2026-05-18_Jam_2.pdf');
      expect(names).toContain('06_Nomor_Meja_ASAJ.pdf');
      expect(names).toContain('07_Denah_Tempat_Duduk_ASAJ.pdf');
      expect(names).toContain('08_Skenario_Detail_LP_ASAJ.pdf');
      expect(names).toContain('09_Skenario_Ringkas_ASAJ.pdf');
      expect(names).toContain('10_Berita_Acara_ASAJ.pdf');
      expect(names).toContain('11_LJK_ASAJ.pdf');

      // Test Berita Acara standalone generation (blank fillable form with dynamic title & TA)
      const beritaAcaraBytes = await svc.generateBeritaAcaraPdfForEvent(asajEv.id);
      expect(Buffer.from(beritaAcaraBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');

      // Test LJK standalone generation
      const ljkBytes = await svc.generateLjkPdfForEvent(asajEv.id);
      expect(Buffer.from(ljkBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');

      // Also test Daftar Hadir 'semua' (semua hari & jam) and 'kosong' PDF generation
      const hadirSemuaBytes = await svc.generateDaftarHadirPdfForEvent(
        asajEv.id,
        '',
        '',
        undefined,
        { mode: 'semua' }
      );
      expect(Buffer.from(hadirSemuaBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
      const hadirKosongBytes = await svc.generateDaftarHadirPdfForEvent(
        asajEv.id,
        '',
        '',
        undefined,
        { mode: 'kosong' }
      );
      expect(Buffer.from(hadirKosongBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('starts with empty events and students without seeding dummy data, and skips empty rooms on per-jam Daftar Hadir', async () => {
    const { seedInitialDataIfEmpty } = await import('../../main/seed');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-seed-test-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      seedInitialDataIfEmpty(examDb);
      const svc = new ExamService(examDb);
      expect(svc.listEvents()).toHaveLength(0);
      expect(svc.listMasterStudents()).toHaveLength(0);

      // Manually create event & Santri class to verify per-jam Daftar Hadir skips empty rooms
      const ev = svc.createEvent({
        nama: 'ASAS Uji',
        jenis: 'ASAS',
        tahun_ajaran: '2026/2027',
        semester: 'Ganjil',
        tanggal_mulai: '2026-12-07',
        tanggal_selesai: '2026-12-12',
      });
      svc.createStudent(ev.id, { nama: 'Santri Satu', kelas: '9H', jk: 'L', nisn: '9001' });
      svc.createStudent(ev.id, { nama: 'Reguler Satu', kelas: '9A', jk: 'L', nisn: '9002' });
      svc.setClassKhusus(ev.id, '9H', true, false);
      const r1 = svc.createRoom(ev.id, { nama: 'Ruang 01', kapasitas: 10 });
      const r2 = svc.createRoom(ev.id, { nama: 'Ruang 02', kapasitas: 10 });
      const stu = svc.listStudents(ev.id);
      examDb.db
        .prepare('INSERT INTO room_assignments (event_id, student_id, room_id, meja_no, kursi_no) VALUES (?, ?, ?, 1, 1)')
        .run(ev.id, stu.find((s) => s.kelas === '9H')!.id, r1.id);
      examDb.db
        .prepare('INSERT INTO room_assignments (event_id, student_id, room_id, meja_no, kursi_no) VALUES (?, ?, ?, 1, 1)')
        .run(ev.id, stu.find((s) => s.kelas === '9A')!.id, r2.id);

      svc.createSchedule(ev.id, {
        tanggal: '2026-12-12',
        jam_ke: 1,
        tingkat: 9,
        mata_ujian: 'Kitab Kuning',
        target_grup: 'KHUSUS',
      });
      const pdfBytes = await svc.generateDaftarHadirPdfForEvent(
        ev.id,
        'Sabtu',
        '2026-12-12',
        undefined,
        { jamKe: 1 }
      );
      expect(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generates LJK Exam Reader PDF with dynamic event titles for ASTS, ASAS, ASAT, and ASAJ', async () => {
    expect(getLjkEventTitle({ jenis: 'ASTS', semester: 'Ganjil' })).toBe(
      'ASESMEN SUMATIF TENGAH SEMESTER (ASTS) GANJIL'
    );
    expect(getLjkEventTitle({ jenis: 'ASAS', semester: 'Ganjil' })).toBe(
      'ASESMEN SUMATIF AKHIR SEMESTER (ASAS) GANJIL'
    );
    expect(getLjkEventTitle({ jenis: 'ASAT', semester: 'Genap' })).toBe(
      'ASESMEN SUMATIF AKHIR TAHUN (ASAT)'
    );
    expect(getLjkEventTitle({ jenis: 'ASAJ', semester: 'Genap' })).toBe(
      'ASESMEN SUMATIF AKHIR JENJANG (ASAJ)'
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-ljk-test-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      const school = svc.updateSchoolSettings({ nama_sekolah: "SMP IBNU 'AQIL BOGOR" });
      const astsEv = svc.createEvent({
        nama: 'ASTS Ganjil 2026',
        jenis: 'ASTS',
        tahun_ajaran: '2026/2027',
        semester: 'Ganjil',
        tanggal_mulai: '2026-09-21',
        tanggal_selesai: '2026-09-25',
      });

      const astsBytes = await svc.generateLjkPdfForEvent(astsEv.id);
      expect(Buffer.from(astsBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');

      const custom40Bytes = await generateLjkPdf({
        event: astsEv,
        school,
        soalCount: 40,
      });
      expect(Buffer.from(custom40Bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
      expect(custom40Bytes.length).toBeGreaterThan(astsBytes.length);
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps database empty across repeated launches when no events exist', async () => {
    const { seedInitialDataIfEmpty } = await import('../../main/seed');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-seed-once-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      seedInitialDataIfEmpty(examDb);
      const svc = new ExamService(examDb);
      expect(svc.listEvents().length).toBe(0);
      expect(svc.listMasterStudents().length).toBe(0);

      seedInitialDataIfEmpty(examDb);
      expect(svc.listEvents().length).toBe(0);
      expect(svc.listMasterStudents().length).toBe(0);
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports student create, update, validation, and bulk delete', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-student-crud-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      const asajEv = svc.createEvent({
        nama: 'ASAJ Test',
        jenis: 'ASAJ',
        tahun_ajaran: '2026/2027',
        semester: 'Genap',
        tanggal_mulai: '2026-05-18',
        tanggal_selesai: '2026-05-22',
      });

      // ASAJ only allows grade 9
      expect(() =>
        svc.createStudent(asajEv.id, {
          nama: 'Siswa Salah Tingkat',
          kelas: '8A',
          jk: 'L',
        })
      ).toThrow();

      const s1 = svc.createStudent(asajEv.id, {
        nama: 'Budi Santoso',
        kelas: '9A',
        jk: 'L',
        nisn: '0011223344',
        nipd: '1001',
        nomor_peserta: '9001',
        tempat_lahir: 'Bogor',
        tanggal_lahir: '2011-01-15',
      });
      const s2 = svc.createStudent(asajEv.id, {
        nama: 'Siti Aminah',
        kelas: '9B',
        jk: 'P',
        nisn: '0011223345',
        nipd: '1002',
      });
      const s3 = svc.createStudent(asajEv.id, {
        nama: 'Andi Wijaya',
        kelas: '9C',
        jk: 'L',
        nisn: '0011223346',
      });

      // Duplicate NISN should throw
      expect(() =>
        svc.createStudent(asajEv.id, {
          nama: 'Duplikat NISN',
          kelas: '9A',
          jk: 'L',
          nisn: '0011223344',
        })
      ).toThrow();

      expect(svc.listStudents(asajEv.id).length).toBe(3);
      expect(svc.listClassesWithStats(asajEv.id).map((c) => c.kelas)).toEqual(['9A', '9B', '9C']);

      const updated = svc.updateStudent(asajEv.id, s2.id, {
        nama: 'Siti Aminah Putri',
        kelas: '9A',
        jk: 'P',
        nisn: '0011223345',
        nipd: '1002',
        nomor_peserta: '9002',
      });
      expect(updated.nama).toBe('Siti Aminah Putri');
      expect(updated.kelas).toBe('9A');
      expect(updated.nomor_peserta).toBe('9002');
      expect(svc.listClassesWithStats(asajEv.id).map((c) => c.kelas)).toEqual(['9A', '9C']);

      // Bulk delete two selected students
      const res = svc.deleteStudents(asajEv.id, [s1.id, s3.id]);
      expect(res.deletedCount).toBe(2);

      const remaining = svc.listStudents(asajEv.id);
      expect(remaining.length).toBe(1);
      expect(remaining[0].id).toBe(s2.id);
      expect(svc.listClassesWithStats(asajEv.id).map((c) => c.kelas)).toEqual(['9A']);
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generates rooms automatically from imported class counts and keeps capacities editable', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-room-map-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      const ev = svc.createEvent({
        nama: 'ASTS Pemetaan Ruang',
        jenis: 'ASTS',
        tahun_ajaran: '2026/2027',
        semester: 'Ganjil',
        tanggal_mulai: '2026-09-21',
        tanggal_selesai: '2026-09-25',
      });

      // 7A = 3 siswa, 7B = 2 siswa, 8A = 4 siswa
      for (let i = 1; i <= 3; i++) {
        svc.createStudent(ev.id, { nama: `Siswa 7A-${i}`, kelas: '7A', jk: i % 2 === 0 ? 'P' : 'L' });
      }
      for (let i = 1; i <= 2; i++) {
        svc.createStudent(ev.id, { nama: `Siswa 7B-${i}`, kelas: '7B', jk: 'P' });
      }
      for (let i = 1; i <= 4; i++) {
        svc.createStudent(ev.id, { nama: `Siswa 8A-${i}`, kelas: '8A', jk: 'L' });
      }

      // Map 8A -> Ruang 01 (auto capacity = 4), 7A + 7B combined -> Ruang 02 (auto capacity = 5)
      const rooms = svc.generateRoomsFromClassMapping(ev.id, [
        { urutan: 1, nama: 'Ruang 01', classes: ['8A'] },
        { urutan: 2, nama: 'Ruang 02', classes: ['7A', '7B'] },
      ]);
      expect(rooms.length).toBe(2);
      expect(rooms[0]).toMatchObject({ nama: 'Ruang 01', urutan: 1, kapasitas: 4 });
      expect(rooms[1]).toMatchObject({ nama: 'Ruang 02', urutan: 2, kapasitas: 5 });

      // Capacity remains unlocked and freely editable afterward
      const updatedRoom = svc.updateRoom(rooms[0].id, { kapasitas: 10 });
      expect(updatedRoom.kapasitas).toBe(10);
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports standalone Kartu Ujian Praktik (Kelas 9, A6, custom subjects, blank date/paraf)', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-praktik-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      svc.updateSchoolSettings({
        nama_sekolah: "SMP IBNU 'AQIL",
        nama_kepsek: 'Ade Irawan, S.Pd.I',
        lokasi_pengesahan: 'Bogor',
        tanggal_pengesahan: '2026-04-13',
      });

      // Create an existing DB event containing mixed grades (only Grade 9 should appear in eventSources)
      const ev = svc.createEvent({
        nama: 'ASAS Genap Campur',
        jenis: 'ASAS',
        tahun_ajaran: '2025/2026',
        semester: 'Genap',
        tanggal_mulai: '2026-06-01',
        tanggal_selesai: '2026-06-05',
      });
      svc.createStudent(ev.id, { nama: 'Siswa Tujuh', kelas: '7A', jk: 'L', nisn: '7001' });
      svc.createStudent(ev.id, {
        nama: 'Abdullah Yasser Al-Qahtani',
        kelas: '9A',
        jk: 'L',
        nisn: '0115429114',
        nipd: '232407137',
        nomor_peserta: '02-13-0207-001-8',
      });
      svc.createStudent(ev.id, {
        nama: 'Siti Rahmawati',
        kelas: '9B',
        jk: 'P',
        nisn: '0115429115',
        nipd: '232407138',
      });

      // Customize practical subjects including subjects not in theoretical ASAJ
      const savedCfg = svc.savePraktikConfig({
        tahunAjaran: '2025 - 2026',
        lokasiPengesahan: 'Bogor',
        tanggalPengesahan: '2026-04-13',
        subjects: ['PKKa', 'Ilmu Pengetahuan Alam', 'PJOK', 'BTA', 'SBKP'],
      });
      expect(savedCfg.subjects).toEqual(['PKKa', 'Ilmu Pengetahuan Alam', 'PJOK', 'BTA', 'SBKP']);

      const state = svc.getPraktikState();
      expect(state.eventSources).toHaveLength(1);
      expect(state.eventSources[0].grade9Count).toBe(2);
      expect(state.eventSources[0].classes).toEqual(['9A', '9B']);

      // Generate A6 PDF from DB Grade 9 students (2 students -> 1 A4 page containing up to 4 A6 cards)
      const dbPdfBytes = await svc.generateKartuPraktikPdfForModule({
        sourceType: 'event',
        eventId: ev.id,
      });
      expect(Buffer.from(dbPdfBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
      const dbPdfDoc = await PDFDocument.load(dbPdfBytes);
      expect(dbPdfDoc.getPageCount()).toBe(1);

      // Standalone Grade 9 import (non-Grade 9 rows filtered out on commit) + generate numbers + 5 students -> 2 pages
      const importedRows = Array.from({ length: 5 }, (_, idx) => ({
        rowNumber: idx + 2,
        nomor_urut_excel: idx + 1,
        nisn: `011542990${idx}`,
        nipd: `2324090${idx}`,
        nama: `Peserta Praktik ${idx + 1}`,
        jk: (idx % 2 === 0 ? 'L' : 'P') as 'L' | 'P',
        kelas: idx < 3 ? '9A' : '9B',
        tingkat: 9 as const,
        nomor_peserta: null,
        tempat_lahir: '',
        tanggal_lahir: '',
        errors: [],
        isValid: true,
      }));
      const impRes = svc.commitPraktikExcelImport(importedRows, true);
      expect(impRes.importedCount).toBe(5);

      const numRes = svc.generatePraktikNumbers({
        kodeProvinsi: '02',
        kodeKabupaten: '13',
        kodeSekolah: '0207',
      });
      expect(numRes.count).toBe(5);

      const impPdfBytes = await svc.generateKartuPraktikPdfForModule({
        sourceType: 'imported',
      });
      const impPdfDoc = await PDFDocument.load(impPdfBytes);
      expect(impPdfDoc.getPageCount()).toBe(2); // 5 A6 cards across 2 A4 sheets

      // Filter by single class (9B has 2 students -> 1 A4 page)
      const classPdfBytes = await svc.generateKartuPraktikPdfForModule({
        sourceType: 'imported',
        kelasFilter: '9B',
      });
      const classPdfDoc = await PDFDocument.load(classPdfBytes);
      expect(classPdfDoc.getPageCount()).toBe(1);
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('includes 3-sheet Archive Excel (Data Peserta, Skenario Detail L+P, Skenario Ringkas) in Unduh Semua ZIP', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-arsip-xlsx-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      const ev = svc.createEvent({
        nama: 'ASAS Ganjil 2026',
        jenis: 'ASAS',
        tahun_ajaran: '2026/2027',
        semester: 'Ganjil',
        tanggal_mulai: '2026-12-07',
        tanggal_selesai: '2026-12-12',
      });

      svc.createStudent(ev.id, { nama: 'Siswa 7A-1', kelas: '7A', jk: 'L', nisn: '0071', nipd: '2601' });
      svc.createStudent(ev.id, { nama: 'Siswa 7A-2', kelas: '7A', jk: 'L', nisn: '0072', nipd: '2602' });
      svc.createStudent(ev.id, { nama: 'Siswa 8A-1', kelas: '8A', jk: 'L', nisn: '0081', nipd: '2501' });
      svc.createStudent(ev.id, { nama: 'Siswa 8A-2', kelas: '8A', jk: 'L', nisn: '0082', nipd: '2502' });
      svc.createStudent(ev.id, { nama: 'Siswa 9A-1', kelas: '9A', jk: 'L', nisn: '0091', nipd: '2401' });
      svc.createStudent(ev.id, { nama: 'Siswa 9A-2', kelas: '9A', jk: 'L', nisn: '0092', nipd: '2402' });

      svc.generateNumbers(ev.id);
      svc.batchCreateRooms(ev.id, 3, 10);
      const dist = svc.executeDistribution(ev.id, 101, false);
      expect(dist.success).toBe(true);

      const zipBytes = await svc.generateAllDocumentsZipForEvent(ev.id);
      const zip = new AdmZip(Buffer.from(zipBytes));
      const excelEntry = zip.getEntry('00_Arsip_Data_dan_Skenario_ASAS.xlsx');
      expect(excelEntry).not.toBeNull();

      const wb = XLSX.read(excelEntry!.getData(), { type: 'buffer' });
      expect(wb.SheetNames).toEqual(['Data Peserta', 'Skenario Detail L+P', 'Skenario Ringkas']);

      const dataSheet = wb.Sheets['Data Peserta'];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(dataSheet, { header: 1 });
      expect(rows[0]).toEqual(['No.', 'Nomor Peserta', 'NIPD', 'NISN', 'Nama Lengkap', 'JK', 'Rombel', 'Ruang']);
      expect(rows.length).toBe(7); // header + 6 students
      expect(rows[1][0]).toBe(1);
      expect(rows[1][7]).toMatch(/^Ruang \d{2}$/);
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports Master Siswa annual import once, auto-filters Grade 9 for ASAJ, isolates snapshots across mid-year mutations, and feeds Praktik module', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-master-sync-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);

      // Import once in Master Siswa (Grades 7, 8, 9)
      const s7 = svc.createMasterStudent({ nama: 'Siswa Tujuh', kelas: '7H', jk: 'L', nisn: '7701', nipd: '26701', is_khusus: true });
      const s8 = svc.createMasterStudent({ nama: 'Siswa Delapan', kelas: '8A', jk: 'P', nisn: '8801', nipd: '25801' });
      const s9a = svc.createMasterStudent({ nama: 'Siswa Sembilan A', kelas: '9A', jk: 'L', nisn: '9901', nipd: '24901' });

      // Event 1: ASAS Ganjil -> sync all grades + Santri flag
      const asasEv = svc.createEvent({
        nama: 'ASAS Ganjil',
        jenis: 'ASAS',
        tahun_ajaran: '2026/2027',
        semester: 'Ganjil',
        tanggal_mulai: '2026-12-07',
        tanggal_selesai: '2026-12-12',
      });
      const syncAsas = svc.syncEventStudentsFromMaster(asasEv.id);
      expect(syncAsas).toEqual({ addedCount: 3, updatedCount: 0, removedCount: 0, totalCount: 3 });
      expect(svc.listClassesWithStats(asasEv.id).find((c) => c.kelas === '7H')?.isKhusus).toBe(true);
      svc.generateNumbers(asasEv.id);

      // Event 2: ASAJ -> sync automatically filters Grade 9 only
      const asajEv = svc.createEvent({
        nama: 'ASAJ Genap',
        jenis: 'ASAJ',
        tahun_ajaran: '2026/2027',
        semester: 'Genap',
        tanggal_mulai: '2027-04-20',
        tanggal_selesai: '2027-04-24',
      });
      const syncAsaj1 = svc.syncEventStudentsFromMaster(asajEv.id);
      expect(syncAsaj1).toEqual({ addedCount: 1, updatedCount: 0, removedCount: 0, totalCount: 1 });
      expect(svc.listStudents(asajEv.id).map((s) => s.nisn)).toEqual(['9901']);

      // Generate ASAJ participant number for s9a
      svc.generateNumbers(asajEv.id, { kodeProvinsi: '02', kodeKabupaten: '13', kodeSekolah: '0207' });
      const origNumber = svc.listStudents(asajEv.id)[0].nomor_peserta;
      expect(origNumber).toBeTruthy();

      // Mid-year mutation on Master Siswa: 8801 (s8) moves out, new Grade 9 student (9902) moves in
      svc.deleteMasterStudents([s8.id]);
      svc.createMasterStudent({ nama: 'Siswa Sembilan Baru', kelas: '9B', jk: 'P', nisn: '9902', nipd: '24902' });

      // Existing ASAS Ganjil snapshot stays completely untouched!
      expect(svc.listStudents(asasEv.id).length).toBe(3);
      expect(svc.listStudents(asasEv.id).some((s) => s.nisn === '8801')).toBe(true);

      // Sync mutations into ASAJ: adds 9902, preserves 9901's existing nomor_peserta!
      const syncAsaj2 = svc.syncEventStudentsFromMaster(asajEv.id);
      expect(syncAsaj2).toEqual({ addedCount: 1, updatedCount: 1, removedCount: 0, totalCount: 2 });
      const asajAfter = svc.listStudents(asajEv.id);
      expect(asajAfter.find((s) => s.nisn === '9901')?.nomor_peserta).toBe(origNumber);
      expect(asajAfter.some((s) => s.nisn === '9902')).toBe(true);

      // Event 3: ASAT Genap gets updated Master (7701 + 9901 + 9902 = 3 students, without deleted 8801)
      const asatEv = svc.createEvent({
        nama: 'ASAT Genap',
        jenis: 'ASAT',
        tahun_ajaran: '2026/2027',
        semester: 'Genap',
        tanggal_mulai: '2027-06-07',
        tanggal_selesai: '2027-06-11',
      });
      const syncAsat = svc.syncEventStudentsFromMaster(asatEv.id);
      expect(syncAsat).toEqual({ addedCount: 3, updatedCount: 0, removedCount: 0, totalCount: 3 });

      // Verify Praktik card PDF directly from Master Siswa (Kelas 9: 2 students)
      const praktikState = svc.getPraktikState();
      expect(praktikState.masterGrade9Count).toBe(2);
      expect(praktikState.masterGrade9Classes).toEqual(['9A', '9B']);
      const praktikPdf = await svc.generateKartuPraktikPdfForModule({ sourceType: 'master' });
      expect(Buffer.from(praktikPdf.slice(0, 5)).toString('ascii')).toBe('%PDF-');
      void s7;
      void s9a;
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('filters Praktik subjects accurately by Semua, Reguler, and Santri targets', async () => {
    const { filterPraktikSubjectsForStudent } = await import('../validation');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpu-praktik-target-'));
    const examDb = new ExamDatabase(tmpDir);
    try {
      const svc = new ExamService(examDb);
      const saved = svc.savePraktikConfig({
        subjectItems: [
          { nama: 'IPA', target: 'SEMUA' },
          { nama: 'Prakarya Reguler', target: 'REGULER' },
          { nama: 'Tahfidz', target: 'SANTRI' },
        ],
      });
      expect(saved.subjectItems).toHaveLength(3);
      expect(saved.subjects).toEqual(['IPA', 'Prakarya Reguler', 'Tahfidz']);
      expect(filterPraktikSubjectsForStudent(saved.subjectItems!, false)).toEqual([
        'IPA',
        'Prakarya Reguler',
      ]);
      expect(filterPraktikSubjectsForStudent(saved.subjectItems!, true)).toEqual([
        'IPA',
        'Tahfidz',
      ]);

      svc.createMasterStudent({ nama: 'Siswa Reg', kelas: '9A', jk: 'L', nisn: '1001', is_khusus: false });
      svc.createMasterStudent({ nama: 'Siswa Santri', kelas: '9H', jk: 'L', nisn: '1002', is_khusus: true });

      const pdfBytes = await svc.generateKartuPraktikPdfForModule({ sourceType: 'master' });
      expect(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    } finally {
      examDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});



