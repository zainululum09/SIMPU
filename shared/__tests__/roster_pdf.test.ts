import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  generateDaftarHadirPdf,
  generateDaftarPesertaPdf,
  generateDenahRuanganPdf,
  generateKartuPesertaPdf,
  generateLabelLjkPdf,
  generateLabelSoalPdf,
  generateNomorMejaPdf,
} from '../pdfGenerator';
import { buildRoomSeatingPlan } from '../seating';
import type { ExamEvent, Room, Schedule, SchoolSetting, Student } from '../types';
import { formatRoomCodeTwoDigits, formatRoomNameTwoDigits } from '../validation';

// Valid 1x1 transparent PNG bytes for testing embedded kop_utuh & logo
const SAMPLE_PNG_BYTES = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
  )
);

const SAMPLE_EVENT: ExamEvent = {
  id: 1,
  nama: 'ASESMEN SUMATIF AKHIR SEMESTER (ASAS) GANJIL',
  jenis: 'ASAS',
  tahun_ajaran: '2026 - 2027',
  semester: 'Ganjil',
  tanggal_mulai: '2026-12-07',
  tanggal_selesai: '2026-12-12',
  status: 'siap',
  distribution_seed: 1,
  created_at: '2026-11-01T00:00:00Z',
};

const SAMPLE_SCHOOL: SchoolSetting = {
  id: 1,
  nama_sekolah: 'SMP NEGERI 1 CONTOH',
  alamat: 'Jl. Pendidikan No. 10',
  npsn: '20200001',
  logo_path: '',
  kop_utuh_path: '',
  kop_mode: 'otomatis',
  ttd_kepsek_path: '',
  nama_kepsek: 'Drs. Budi Santoso',
  nip_kepsek: '197001011998011001',
};

function makeRoomStudents(count: number): Student[] {
  const result: Student[] = [];
  for (let i = 0; i < count; i++) {
    const isFemale = i >= Math.floor(count / 2);
    const kelas = i % 2 === 0 ? '7A' : '8B';
    result.push({
      id: i + 1,
      event_id: 1,
      nomor_urut_excel: i + 1,
      nisn: `01234567${String(i + 1).padStart(2, '0')}`,
      nipd: `262707${String(i + 1).padStart(3, '0')}`,
      nama: `Peserta Uji ${i + 1}`,
      jk: isFemale ? 'P' : 'L',
      kelas,
      nomor_peserta: `${kelas.startsWith('7') ? '7' : '8'}${String(i + 1).padStart(3, '0')}`,
      tingkat: kelas.startsWith('7') ? 7 : 8,
    });
  }
  return result;
}

describe('Format PDF Daftar Peserta, Daftar Hadir, Nomor Meja & Kop Utuh (Modul 10 & 12)', () => {
  it('menghasilkan 1 halaman untuk ruang <= 40 peserta dan 2 halaman untuk ruang 47 peserta pada Daftar Peserta', async () => {
    const rooms: { room: Room; students: Student[] }[] = [
      {
        room: { id: 1, event_id: 1, nama: 'Ruang 01', kapasitas: 40, urutan: 1, layout_rows: 5, layout_cols: 8 },
        students: makeRoomStudents(34),
      },
      {
        room: { id: 24, event_id: 1, nama: 'Ruang 24', kapasitas: 48, urutan: 24, layout_rows: 6, layout_cols: 8 },
        students: makeRoomStudents(47),
      },
    ];

    const bytes = await generateDaftarPesertaPdf({
      event: SAMPLE_EVENT,
      school: SAMPLE_SCHOOL,
      rooms,
    });

    expect(bytes.length).toBeGreaterThan(1000);
    expect(Buffer.from(bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  it('menghasilkan Daftar Hadir valid untuk mode terisi maupun mode kosong (manual/fotokopi)', async () => {
    const rooms: { room: Room; students: Student[] }[] = [
      {
        room: { id: 1, event_id: 1, nama: 'Ruang 01', kapasitas: 40, urutan: 1, layout_rows: 5, layout_cols: 8 },
        students: makeRoomStudents(34),
      },
      {
        room: { id: 24, event_id: 1, nama: 'Ruang 24', kapasitas: 48, urutan: 24, layout_rows: 6, layout_cols: 8 },
        students: makeRoomStudents(47),
      },
    ];

    const bytesFilled = await generateDaftarHadirPdf({
      event: SAMPLE_EVENT,
      school: SAMPLE_SCHOOL,
      rooms,
      hari: 'Senin',
      tanggal: '2026-12-07',
      mataUjianLabel: 'Bahasa Indonesia, Pendidikan Pancasila',
    });

    const bytesBlank = await generateDaftarHadirPdf({
      event: SAMPLE_EVENT,
      school: SAMPLE_SCHOOL,
      rooms: [rooms[0]],
      hari: '',
      tanggal: '',
    });

    const docFilled = await PDFDocument.load(bytesFilled);
    const docBlank = await PDFDocument.load(bytesBlank);
    expect(docFilled.getPageCount()).toBe(3);
    expect(docBlank.getPageCount()).toBe(1);
  });

  it('menghasilkan Nomor Meja simpel 20 meja per halaman A4 per ruangan (dan memisah halaman jika >20 meja)', async () => {
    const room1: Room = { id: 1, event_id: 1, nama: 'Ruang 01', kapasitas: 34, urutan: 1, layout_rows: null, layout_cols: null };
    const room24: Room = { id: 24, event_id: 1, nama: 'Ruang 24', kapasitas: 48, urutan: 24, layout_rows: 6, layout_cols: 8 };

    const plan1 = buildRoomSeatingPlan(room1, makeRoomStudents(34)); // 17 desks -> 1 page
    const plan24 = buildRoomSeatingPlan(room24, makeRoomStudents(47)); // 24 desks -> 2 pages

    const bytes = await generateNomorMejaPdf({
      event: SAMPLE_EVENT,
      plans: [plan1, plan24],
    });

    expect(Buffer.from(bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
  });

  it('mendukung mode Kop Utuh (full gambar) dan fallback aman saat gambar belum tersedia', async () => {
    const schoolUtuh: SchoolSetting = {
      ...SAMPLE_SCHOOL,
      kop_mode: 'utuh',
      kop_utuh_path: 'kop_utuh_test.png',
    };
    const students = makeRoomStudents(4);
    const rooms = [
      {
        room: { id: 1, event_id: 1, nama: 'Ruang 01', kapasitas: 20, urutan: 1, layout_rows: 5, layout_cols: 4 },
        students,
      },
    ];

    const kartuBytes = await generateKartuPesertaPdf({
      event: SAMPLE_EVENT,
      school: schoolUtuh,
      items: students.map((student) => ({ student, roomName: 'Ruang 01' })),
      schedules: [],
      assets: { kopUtuhBytes: SAMPLE_PNG_BYTES },
    });
    const pesertaBytes = await generateDaftarPesertaPdf({
      event: SAMPLE_EVENT,
      school: schoolUtuh,
      rooms,
      assets: { kopUtuhBytes: SAMPLE_PNG_BYTES },
    });
    const hadirFallbackBytes = await generateDaftarHadirPdf({
      event: SAMPLE_EVENT,
      school: schoolUtuh,
      rooms,
      hari: '',
      tanggal: '',
      assets: { kopUtuhBytes: null },
    });

    expect((await PDFDocument.load(kartuBytes)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(pesertaBytes)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(hadirFallbackBytes)).getPageCount()).toBe(1);
  });

  it('menghasilkan Label Amplop Soal dan Label Amplop LJK ukuran landscape 19 x 8,5 cm (Times New Roman)', async () => {
    const MM = 2.83464567;
    const expectedWidth = 190 * MM;
    const expectedHeight = 85 * MM;
    const sampleRoom: Room = {
      id: 1,
      event_id: 1,
      nama: 'Ruang 01',
      kapasitas: 32,
      urutan: 1,
      layout_rows: 4,
      layout_cols: 8,
    };

    const customColoredSchool: SchoolSetting = {
      ...SAMPLE_SCHOOL,
      label_bg_header: '#FFFF00',
      label_bg_accent: '#9BC2E6',
    };

    const soalBytes = await generateLabelSoalPdf({
      event: SAMPLE_EVENT,
      school: customColoredSchool,
      items: [
        {
          room: sampleRoom,
          classCounts: [
            { kelas: '8C', count: 16 },
            { kelas: '9A', count: 18 },
          ],
          totalPeserta: 34,
          hari: 'Senin',
          tanggal: '2026-12-07',
          jamKe: 1,
          waktu: '08:00 - 09:30',
          subjectsByTingkat: [
            { tingkat: 8, mataUjian: 'PEND. AGAMA ISLAM & BUDI PEKERTI' },
            { tingkat: 9, mataUjian: 'PEND. AGAMA ISLAM & BUDI PEKERTI' },
          ],
        },
      ],
    });

    const ljkBytes = await generateLabelLjkPdf({
      event: SAMPLE_EVENT,
      school: {
        ...SAMPLE_SCHOOL,
        label_bg_header: '#1E3A8A',
        label_bg_accent: '#DBEAFE',
      },
      items: [
        {
          room: sampleRoom,
          classCounts: [
            { kelas: '8C', count: 16 },
            { kelas: '9A', count: 18 },
          ],
          totalPeserta: 34,
        },
      ],
    });

    const soalDoc = await PDFDocument.load(soalBytes);
    const ljkDoc = await PDFDocument.load(ljkBytes);

    expect(soalDoc.getPageCount()).toBe(1);
    expect(ljkDoc.getPageCount()).toBe(1);

    const soalSize = soalDoc.getPage(0).getSize();
    const ljkSize = ljkDoc.getPage(0).getSize();

    expect(soalSize.width).toBeCloseTo(expectedWidth, 1);
    expect(soalSize.height).toBeCloseTo(expectedHeight, 1);
    expect(ljkSize.width).toBeCloseTo(expectedWidth, 1);
    expect(ljkSize.height).toBeCloseTo(expectedHeight, 1);
  });

  it('membulatkan baris Daftar Peserta & Daftar Hadir genap ke atas (misal 33 peserta -> 34 baris) dan format ruang 2 digit', async () => {
    expect(formatRoomCodeTwoDigits('Ruang 1')).toBe('01');
    expect(formatRoomCodeTwoDigits('Ruang 2')).toBe('02');
    expect(formatRoomCodeTwoDigits('Ruang 10')).toBe('10');
    expect(formatRoomNameTwoDigits('Ruang 1')).toBe('Ruang 01');
    expect(formatRoomNameTwoDigits('Ruang 12')).toBe('Ruang 12');

    const roomOdd: { room: Room; students: Student[] } = {
      room: { id: 1, event_id: 1, nama: 'Ruang 1', kapasitas: 36, urutan: 1, layout_rows: 5, layout_cols: 8 },
      students: makeRoomStudents(33),
    };

    const pesertaBytes = await generateDaftarPesertaPdf({
      event: SAMPLE_EVENT,
      school: SAMPLE_SCHOOL,
      rooms: [roomOdd],
    });
    const hadirBytes = await generateDaftarHadirPdf({
      event: SAMPLE_EVENT,
      school: SAMPLE_SCHOOL,
      rooms: [roomOdd],
      hari: 'Senin',
      tanggal: '2026-12-07',
    });
    const kartuBytes = await generateKartuPesertaPdf({
      event: SAMPLE_EVENT,
      school: SAMPLE_SCHOOL,
      items: [{ student: roomOdd.students[0], roomName: 'Ruang 1' }],
      schedules: [],
      assets: { ttdBytes: SAMPLE_PNG_BYTES },
    });

    expect((await PDFDocument.load(pesertaBytes)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(hadirBytes)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(kartuBytes)).getPageCount()).toBe(1);
  });

  it('menghasilkan Kartu Peserta dengan jadwal multi-hari, Kop Utuh, TTD Kepsek serta Denah Tempat Duduk PDF landscape', async () => {
    const schoolFull: SchoolSetting = {
      ...SAMPLE_SCHOOL,
      kop_mode: 'utuh',
      kop_utuh_path: 'kop.png',
      ttd_kepsek_path: 'ttd.png',
      lokasi_pengesahan: 'Bogor',
      tanggal_pengesahan: '2026-11-30',
    };
    const room1: Room = { id: 1, event_id: 1, nama: 'Ruang 1', kapasitas: 40, urutan: 1, layout_rows: 5, layout_cols: 8 };
    const students = makeRoomStudents(12);
    const schedules: Schedule[] = [
      {
        id: 1,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-12-07',
        jam_ke: 1,
        waktu_mulai: '08:00',
        waktu_selesai: '09:30',
        durasi_menit: 90,
        tingkat: 7,
        mata_ujian: 'Pend. Agama Islam',
        target_grup: 'SEMUA',
        target_kelas: '',
      },
      {
        id: 2,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-12-07',
        jam_ke: 2,
        waktu_mulai: '10:00',
        waktu_selesai: '11:30',
        durasi_menit: 90,
        tingkat: 7,
        mata_ujian: 'Bahasa Inggris',
        target_grup: 'SEMUA',
        target_kelas: '',
      },
      {
        id: 3,
        event_id: 1,
        hari: 'Selasa',
        tanggal: '2026-12-08',
        jam_ke: 1,
        waktu_mulai: '08:00',
        waktu_selesai: '09:30',
        durasi_menit: 90,
        tingkat: 7,
        mata_ujian: 'Matematika',
        target_grup: 'SEMUA',
        target_kelas: '',
      },
    ];

    const kartuBytes = await generateKartuPesertaPdf({
      event: SAMPLE_EVENT,
      school: schoolFull,
      items: students.slice(0, 4).map((student) => ({ student, roomName: 'Ruang 1' })),
      schedules,
      assets: { kopUtuhBytes: SAMPLE_PNG_BYTES, ttdBytes: SAMPLE_PNG_BYTES },
    });

    const plan = buildRoomSeatingPlan(room1, students);
    const denahBytes = await generateDenahRuanganPdf({
      event: SAMPLE_EVENT,
      school: schoolFull,
      plans: [plan],
    });

    const kartuDoc = await PDFDocument.load(kartuBytes);
    const denahDoc = await PDFDocument.load(denahBytes);
    expect(kartuDoc.getPageCount()).toBe(1);
    expect(denahDoc.getPageCount()).toBe(1);

    const denahSize = denahDoc.getPage(0).getSize();
    expect(denahSize.width).toBeGreaterThan(denahSize.height);
  });

  it('menghasilkan PDF khusus ASAJ (Kartu 10x7 cm berfoto 2x3, Nomor Meja 10x7 cm 8/halaman & Denah ASAJ)', async () => {
    const asajEvent: ExamEvent = {
      ...SAMPLE_EVENT,
      nama: 'ASESMEN SUMATIF AKHIR JENJANG (ASAJ)',
      jenis: 'ASAJ',
    };
    const asajSchool: SchoolSetting = {
      ...SAMPLE_SCHOOL,
      kode_provinsi: '02',
      kode_kabupaten: '13',
      kode_sekolah: '0207',
      lokasi_pengesahan: 'Bogor',
      tanggal_pengesahan: '2026-05-11',
      nip_kepsek: '',
      nuptk_kepsek: '5760762663200022',
    };
    const room1: Room = {
      id: 1,
      event_id: 1,
      nama: 'Ruang 01',
      kapasitas: 20,
      urutan: 1,
      layout_rows: 4,
      layout_cols: 5,
    };
    const students: Student[] = Array.from({ length: 9 }, (_, i) => ({
      id: 101 + i,
      event_id: 1,
      nomor_urut_excel: i + 1,
      nisn: `011542911${i}`,
      nipd: `23240713${i}`,
      nama: `Siswa ASAJ ${i + 1}`,
      jk: i % 2 === 0 ? 'L' : 'P',
      kelas: '9A',
      nomor_peserta: `02-13-0207-00${i + 1}-${['8', '7', '6', '5', '4', '3', '2', '1', '9'][i]}`,
      tingkat: 9,
      tempat_lahir: 'Bogor',
      tanggal_lahir: '2011-03-30',
    }));
    const schedules: Schedule[] = [
      {
        id: 1,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-05-18',
        jam_ke: 1,
        waktu_mulai: '08:00',
        waktu_selesai: '09:30',
        durasi_menit: 90,
        tingkat: 9,
        mata_ujian: 'Pend. Agama Islam',
        target_grup: 'SEMUA',
        target_kelas: '',
      },
      {
        id: 2,
        event_id: 1,
        hari: 'Senin',
        tanggal: '2026-05-18',
        jam_ke: 2,
        waktu_mulai: '10:00',
        waktu_selesai: '12:00',
        durasi_menit: 120,
        tingkat: 9,
        mata_ujian: 'Bahasa Indonesia',
        target_grup: 'SEMUA',
        target_kelas: '',
      },
    ];

    const photoMap = new Map<number, Uint8Array | null>(
      students.map((s, idx) => [s.id, idx === 0 ? SAMPLE_PNG_BYTES : null])
    );

    // 5 kartu ASAJ -> 2 halaman (maksimal 4 kartu lipat 20x7 cm per halaman A4)
    const kartuAsajBytes = await generateKartuPesertaPdf({
      event: asajEvent,
      school: asajSchool,
      items: students.slice(0, 5).map((student, idx) => ({
        student,
        roomName: 'Ruang 01',
        photoBytes: idx === 0 ? SAMPLE_PNG_BYTES : null,
      })),
      schedules,
      assets: {
        logoBytes: SAMPLE_PNG_BYTES,
        logoKiriBytes: SAMPLE_PNG_BYTES,
        ttdBytes: SAMPLE_PNG_BYTES,
      },
    });

    // 9 meja ASAJ -> 2 halaman (maksimal 8 panel 10x7 cm per halaman A4)
    const asajPlan = buildRoomSeatingPlan(room1, students, 4, 5, true);
    const nomorMejaAsajBytes = await generateNomorMejaPdf({
      event: asajEvent,
      plans: [asajPlan],
      school: asajSchool,
      assets: {
        logoBytes: SAMPLE_PNG_BYTES,
        logoKiriBytes: SAMPLE_PNG_BYTES,
        ttdBytes: SAMPLE_PNG_BYTES,
      },
      photoMap,
    });
    const denahAsajBytes = await generateDenahRuanganPdf({
      event: asajEvent,
      school: asajSchool,
      plans: [asajPlan],
      photoMap,
    });

    const daftarPesertaAsajBytes = await generateDaftarPesertaPdf({
      event: asajEvent,
      school: { ...asajSchool, kop_mode: 'utuh', kop_utuh_path: 'kop.png' },
      rooms: [{ room: room1, students }],
      assets: { kopUtuhBytes: SAMPLE_PNG_BYTES, ttdBytes: SAMPLE_PNG_BYTES },
    });

    const daftarHadirAsajBytes = await generateDaftarHadirPdf({
      event: asajEvent,
      school: { ...asajSchool, kop_mode: 'utuh', kop_utuh_path: 'kop.png' },
      rooms: [{ room: room1, students }],
      hari: '',
      tanggal: '',
      assets: { kopUtuhBytes: SAMPLE_PNG_BYTES },
    });

    const denahDoc = await PDFDocument.load(denahAsajBytes);
    const denahSize = denahDoc.getPage(0).getSize();

    expect((await PDFDocument.load(kartuAsajBytes)).getPageCount()).toBe(2);
    expect((await PDFDocument.load(nomorMejaAsajBytes)).getPageCount()).toBe(2);
    expect(denahDoc.getPageCount()).toBe(1);
    expect(denahSize.height).toBeGreaterThan(denahSize.width); // ASAJ Denah A4 Portrait
    expect((await PDFDocument.load(daftarPesertaAsajBytes)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(daftarHadirAsajBytes)).getPageCount()).toBe(1);
  });

  it('merender Daftar Hadir 40 peserta dengan Kop Utuh rata kiri 3cm & dummy pas foto tanpa error', async () => {
    const schoolUtuh: SchoolSetting = {
      ...SAMPLE_SCHOOL,
      kop_mode: 'utuh',
      kop_utuh_path: 'kop.png',
    };
    const hadir40Bytes = await generateDaftarHadirPdf({
      event: SAMPLE_EVENT,
      school: schoolUtuh,
      rooms: [
        {
          room: { id: 1, event_id: 1, nama: 'Ruang 1', kapasitas: 40, urutan: 1, layout_rows: 5, layout_cols: 8 },
          students: makeRoomStudents(40),
        },
      ],
      hari: 'Senin',
      tanggal: '2026-12-07',
      mataUjianLabel: 'Matematika',
      assets: { kopUtuhBytes: SAMPLE_PNG_BYTES },
    });
    expect((await PDFDocument.load(hadir40Bytes)).getPageCount()).toBe(1);
  });
});

