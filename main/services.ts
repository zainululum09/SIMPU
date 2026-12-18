import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import { runDistribution } from '../shared/distribution';
import {
  exportArchiveWorkbookToExcel,
  exportEventDataToExcel,
  exportSkenarioMatrixToExcel,
  generateExcelTemplateBuffer,
  generateScheduleExcelTemplateBuffer,
  parseAndValidateExcel,
  parseAndValidateScheduleExcel,
} from '../shared/excel';
import {
  DaftarHadirSessionInput,
  generateBeritaAcaraPdf,
  generateDaftarHadirPdf,
  generateDaftarPesertaPdf,
  generateDenahRuanganPdf,
  generateKartuPesertaPdf,
  generateKartuPraktikPdf,
  generateLabelLjkPdf,
  generateLabelSoalPdf,
  generateLjkPdf,
  generateNomorMejaPdf,
  generatePanduanPanitiaPdf,
  generateSkenarioPdf,
  PdfAssets,
  RoomLabelInfo,
  RoomRosterInput,
  SoalLabelItem,
  StudentCardInput,
} from '../shared/pdfGenerator';
import { buildRoomSeatingPlan, extractSeatAssignments } from '../shared/seating';
import { buildSkenarioMatrix, SkenarioMatrix } from '../shared/skenario';
import {
  ActivityLog,
  BackupFileInfo,
  ClassOccurrenceReport,
  ClassSetting,
  DistributionResult,
  EventJenis,
  EventSummary,
  ExamEvent,
  ExcelImportRow,
  ExcelPreviewResult,
  HariUjian,
  MasterClassStats,
  MasterStudent,
  MasterSyncResult,
  PraktikConfig,
  PraktikDataState,
  PraktikEventSourceInfo,
  PraktikImportedStudent,
  Room,
  RoomAssignment,
  RoomClassBreakdown,
  RoomClassMappingInput,
  RoomDistributionReport,
  RoomSeatingPlan,
  Schedule,
  ScheduleExcelImportRow,
  ScheduleExcelPreviewResult,
  SchoolSetting,
  Student,
  StudentPhotoZipResult,
  SubjectConfig,
  SubjectTargetGrup,
  Tingkat,
  WizardStatus,
} from '../shared/types';
import {
  calculateEndTime,
  compareKelas,
  deriveHariFromTanggal,
  doesTargetApplyToStudent,
  formatTargetLabel,
  generateAsajParticipantNumbers,
  generateParticipantNumbers,
  normalizeGender,
  parseKelas,
  parseTargetKelas,
  validateKelasForEvent,
} from '../shared/validation';
import { createManualBackup, listBackups, restoreDatabaseFromFile } from './backup';
import { ExamDatabase } from './database';

export class ExamService {
  constructor(public readonly examDb: ExamDatabase) {}

  private get db() {
    return this.examDb.db;
  }

  // ===================== EVENTS =====================

  public listEvents(): ExamEvent[] {
    return this.db.prepare('SELECT * FROM events ORDER BY id DESC').all() as ExamEvent[];
  }

  public getEventById(id: number): ExamEvent | undefined {
    return this.db.prepare('SELECT * FROM events WHERE id = ?').get(id) as ExamEvent | undefined;
  }

  public getEventSummary(eventId: number): EventSummary | null {
    const event = this.getEventById(eventId);
    if (!event) return null;

    const totalStudents = (
      this.db.prepare('SELECT COUNT(*) as c FROM students WHERE event_id = ?').get(eventId) as { c: number }
    ).c;
    const numberedStudents = (
      this.db
        .prepare("SELECT COUNT(*) as c FROM students WHERE event_id = ? AND nomor_peserta IS NOT NULL AND nomor_peserta != ''")
        .get(eventId) as { c: number }
    ).c;
    const totalClasses = (
      this.db.prepare('SELECT COUNT(DISTINCT kelas) as c FROM students WHERE event_id = ?').get(eventId) as { c: number }
    ).c;
    const specialClasses = (
      this.db.prepare('SELECT COUNT(*) as c FROM class_settings WHERE event_id = ? AND is_khusus = 1').get(eventId) as { c: number }
    ).c;
    const rooms = this.listRooms(eventId);
    const totalRooms = rooms.length;
    const totalCapacity = rooms.reduce((sum, r) => sum + r.kapasitas, 0);
    const assignedStudents = (
      this.db.prepare('SELECT COUNT(*) as c FROM room_assignments WHERE event_id = ?').get(eventId) as { c: number }
    ).c;
    const scheduleCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM schedules WHERE event_id = ?').get(eventId) as { c: number }
    ).c;

    const wizard: WizardStatus = {
      step1_event: true,
      step2_students: totalStudents > 0,
      step3_numbering: totalStudents > 0 && numberedStudents === totalStudents,
      step4_rooms: totalRooms > 0 && totalCapacity >= totalStudents,
      step5_classes: totalClasses > 0,
      step6_distribution: totalStudents > 0 && assignedStudents === totalStudents,
      step7_schedule: scheduleCount > 0,
      step8_ready: totalStudents > 0 && assignedStudents === totalStudents && scheduleCount > 0,
    };

    return {
      event,
      totalStudents,
      numberedStudents,
      totalClasses,
      specialClasses,
      totalRooms,
      totalCapacity,
      assignedStudents,
      scheduleCount,
      wizard,
    };
  }

  public createEvent(input: {
    nama: string;
    jenis: EventJenis;
    tahun_ajaran: string;
    semester: string;
    tanggal_mulai: string;
    tanggal_selesai: string;
    status?: string;
    jam1_mulai?: string;
    jam2_mulai?: string;
    jam3_mulai?: string;
    durasi_default?: number;
  }): ExamEvent {
    const jam1 = (input.jam1_mulai || '07:30').trim();
    const jam2 = (input.jam2_mulai || '09:15').trim();
    const jam3 = (input.jam3_mulai || '11:00').trim();
    const durasiDefault = Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)));
    const resolvedSemester = input.jenis === 'ASAJ' ? 'Genap' : input.semester.trim();

    const info = this.db
      .prepare(
        `INSERT INTO events (nama, jenis, tahun_ajaran, semester, tanggal_mulai, tanggal_selesai, status, jam1_mulai, jam2_mulai, jam3_mulai, durasi_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.nama.trim(),
        input.jenis,
        input.tahun_ajaran.trim(),
        resolvedSemester,
        input.tanggal_mulai,
        input.tanggal_selesai,
        input.status ?? 'Aktif',
        jam1,
        jam2,
        jam3,
        durasiDefault
      );
    const created = this.getEventById(Number(info.lastInsertRowid))!;
    this.examDb.logActivity(created.id, 'BUAT_EVENT', `Membuat event baru: ${created.nama} (${created.jenis})`);
    return created;
  }

  public updateEvent(
    id: number,
    input: Partial<{
      nama: string;
      jenis: EventJenis;
      tahun_ajaran: string;
      semester: string;
      tanggal_mulai: string;
      tanggal_selesai: string;
      status: string;
      jam1_mulai: string;
      jam2_mulai: string;
      jam3_mulai: string;
      durasi_default: number;
    }>
  ): ExamEvent {
    const existing = this.getEventById(id);
    if (!existing) throw new Error('Event tidak ditemukan.');

    const nextJenis = input.jenis ?? existing.jenis;
    const nextSemester =
      nextJenis === 'ASAJ' ? 'Genap' : (input.semester?.trim() ?? existing.semester);

    const jam1 = input.jam1_mulai !== undefined ? input.jam1_mulai.trim() : (existing.jam1_mulai || '07:30');
    const jam2 = input.jam2_mulai !== undefined ? input.jam2_mulai.trim() : (existing.jam2_mulai || '09:15');
    const jam3 = input.jam3_mulai !== undefined ? input.jam3_mulai.trim() : (existing.jam3_mulai || '11:00');
    const durasiDefault =
      input.durasi_default !== undefined
        ? Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)))
        : (existing.durasi_default || 90);

    this.db
      .prepare(
        `UPDATE events SET nama = ?, jenis = ?, tahun_ajaran = ?, semester = ?, tanggal_mulai = ?, tanggal_selesai = ?, status = ?, jam1_mulai = ?, jam2_mulai = ?, jam3_mulai = ?, durasi_default = ?
         WHERE id = ?`
      )
      .run(
        input.nama?.trim() ?? existing.nama,
        nextJenis,
        input.tahun_ajaran?.trim() ?? existing.tahun_ajaran,
        nextSemester,
        input.tanggal_mulai ?? existing.tanggal_mulai,
        input.tanggal_selesai ?? existing.tanggal_selesai,
        input.status ?? existing.status,
        jam1,
        jam2,
        jam3,
        durasiDefault,
        id
      );

    const updated = this.getEventById(id)!;
    this.examDb.logActivity(id, 'UBAH_EVENT', `Memperbarui detail event: ${updated.nama}`);
    return updated;
  }

  public duplicateEvent(sourceId: number): ExamEvent {
    const src = this.getEventById(sourceId);
    if (!src) throw new Error('Event sumber tidak ditemukan.');

    const tx = this.db.transaction(() => {
      const info = this.db
        .prepare(
          `INSERT INTO events (nama, jenis, tahun_ajaran, semester, tanggal_mulai, tanggal_selesai, status, distribution_seed, jam1_mulai, jam2_mulai, jam3_mulai, durasi_default)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `${src.nama} (Salinan)`,
          src.jenis,
          src.tahun_ajaran,
          src.semester,
          src.tanggal_mulai,
          src.tanggal_selesai,
          'Draft',
          Math.floor(Date.now() % 1000000),
          src.jam1_mulai || '07:30',
          src.jam2_mulai || '09:15',
          src.jam3_mulai || '11:00',
          src.durasi_default || 90
        );
      const newId = Number(info.lastInsertRowid);

      const students = this.listStudents(sourceId);
      const insStu = this.db.prepare(
        `INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of students) {
        insStu.run(
          newId,
          s.nomor_urut_excel,
          s.nisn,
          s.nipd,
          s.nama,
          s.jk,
          s.kelas,
          s.nomor_peserta,
          s.tingkat,
          s.tempat_lahir ?? '',
          s.tanggal_lahir ?? '',
          s.foto_path ?? ''
        );
      }

      const classSettings = this.listClassSettingsRaw(sourceId);
      const insCls = this.db.prepare(
        'INSERT INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, ?)'
      );
      for (const c of classSettings) {
        insCls.run(newId, c.kelas, c.is_khusus);
      }

      const rooms = this.listRooms(sourceId);
      const insRoom = this.db.prepare(
        'INSERT INTO rooms (event_id, nama, kapasitas, urutan, layout_rows, layout_cols) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const r of rooms) {
        insRoom.run(newId, r.nama, r.kapasitas, r.urutan, r.layout_rows, r.layout_cols);
      }

      const schedules = this.listSchedules(sourceId);
      const insSch = this.db.prepare(
        `INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const sc of schedules) {
        insSch.run(
          newId,
          sc.hari,
          sc.tanggal,
          sc.jam_ke,
          sc.waktu_mulai,
          sc.waktu_selesai,
          sc.tingkat,
          sc.mata_ujian,
          sc.durasi_menit,
          sc.target_grup ?? 'SEMUA',
          sc.target_kelas ?? ''
        );
      }

      const subjectConfigs = this.listSubjectConfigs(sourceId);
      const insSub = this.db.prepare(
        `INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const sub of subjectConfigs) {
        insSub.run(
          newId,
          sub.tingkat,
          sub.mata_ujian,
          sub.durasi_default,
          sub.target_grup ?? 'SEMUA',
          sub.target_kelas ?? ''
        );
      }

      this.examDb.logActivity(newId, 'DUPLIKAT_EVENT', `Menduplikasi event dari "${src.nama}"`);
      return this.getEventById(newId)!;
    });

    return tx();
  }

  public deleteEvent(id: number): void {
    const existing = this.getEventById(id);
    if (!existing) return;
    this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
    this.examDb.logActivity(null, 'HAPUS_EVENT', `Menghapus event "${existing.nama}"`);
  }

  // ===================== SCHOOL SETTINGS & UPLOADS =====================

  public getSchoolSettings(): SchoolSetting {
    const row = this.db.prepare('SELECT * FROM school_settings WHERE id = 1').get() as SchoolSetting;
    return {
      ...row,
      logo_kiri_path: row.logo_kiri_path ?? '',
      kop_utuh_path: row.kop_utuh_path ?? '',
      kop_mode: row.kop_mode === 'utuh' ? 'utuh' : 'otomatis',
      lokasi_pengesahan: row.lokasi_pengesahan ?? '',
      tanggal_pengesahan: row.tanggal_pengesahan ?? '',
      label_bg_header: /^#[0-9A-Fa-f]{6}$/.test(row.label_bg_header ?? '') ? row.label_bg_header : '#FFFF00',
      label_bg_accent: /^#[0-9A-Fa-f]{6}$/.test(row.label_bg_accent ?? '') ? row.label_bg_accent : '#9BC2E6',
      kode_provinsi: (row.kode_provinsi ?? '').trim() || '02',
      kode_kabupaten: (row.kode_kabupaten ?? '').trim() || '13',
      kode_sekolah: (row.kode_sekolah ?? '').trim() || '0207',
    };
  }

  public updateSchoolSettings(input: Partial<SchoolSetting>): SchoolSetting {
    const cur = this.getSchoolSettings();
    const nextKopMode =
      input.kop_mode === 'utuh' ? 'utuh' : input.kop_mode === 'otomatis' ? 'otomatis' : cur.kop_mode;
    const nextBgHeader =
      input.label_bg_header && /^#[0-9A-Fa-f]{6}$/.test(input.label_bg_header.trim())
        ? input.label_bg_header.trim().toUpperCase()
        : cur.label_bg_header || '#FFFF00';
    const nextBgAccent =
      input.label_bg_accent && /^#[0-9A-Fa-f]{6}$/.test(input.label_bg_accent.trim())
        ? input.label_bg_accent.trim().toUpperCase()
        : cur.label_bg_accent || '#9BC2E6';
    const nextProv =
      input.kode_provinsi !== undefined
        ? (input.kode_provinsi.trim() || '02')
        : (cur.kode_provinsi || '02');
    const nextKab =
      input.kode_kabupaten !== undefined
        ? (input.kode_kabupaten.trim() || '13')
        : (cur.kode_kabupaten || '13');
    const nextSek =
      input.kode_sekolah !== undefined
        ? (input.kode_sekolah.trim() || '0207')
        : (cur.kode_sekolah || '0207');
    const nextNipKepsek =
      input.nip_kepsek !== undefined ? input.nip_kepsek.trim() : cur.nip_kepsek;
    const nextNuptkKepsek =
      input.nuptk_kepsek !== undefined
        ? input.nuptk_kepsek.trim()
        : (cur.nuptk_kepsek ?? '');
    this.db
      .prepare(
        `UPDATE school_settings SET nama_sekolah = ?, alamat = ?, npsn = ?, logo_path = ?, logo_kiri_path = ?, kop_utuh_path = ?, kop_mode = ?, ttd_kepsek_path = ?, nama_kepsek = ?, nip_kepsek = ?, nuptk_kepsek = ?, lokasi_pengesahan = ?, tanggal_pengesahan = ?, label_bg_header = ?, label_bg_accent = ?, kode_provinsi = ?, kode_kabupaten = ?, kode_sekolah = ?
         WHERE id = 1`
      )
      .run(
        input.nama_sekolah ?? cur.nama_sekolah,
        input.alamat ?? cur.alamat,
        input.npsn ?? cur.npsn,
        input.logo_path ?? cur.logo_path,
        input.logo_kiri_path ?? cur.logo_kiri_path ?? '',
        input.kop_utuh_path ?? cur.kop_utuh_path,
        nextKopMode,
        input.ttd_kepsek_path ?? cur.ttd_kepsek_path,
        input.nama_kepsek ?? cur.nama_kepsek,
        nextNipKepsek,
        nextNuptkKepsek,
        input.lokasi_pengesahan ?? cur.lokasi_pengesahan ?? '',
        input.tanggal_pengesahan ?? cur.tanggal_pengesahan ?? '',
        nextBgHeader,
        nextBgAccent,
        nextProv,
        nextKab,
        nextSek
      );
    this.examDb.logActivity(null, 'PENGATURAN_SEKOLAH', 'Memperbarui profil & kop sekolah');
    this.examDb.checkpoint();
    return this.getSchoolSettings();
  }

  public saveUploadImage(
    kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh',
    filename: string,
    base64Data: string
  ): SchoolSetting {
    const cleaned = base64Data.replace(/^data:image\/\w+;base64,/, '');
    const lowerExt = path.extname(filename).toLowerCase();
    const ext = lowerExt === '.jpg' || lowerExt === '.jpeg' ? '.jpg' : '.png';
    const destName = `${kind}_${Date.now()}${ext}`;
    const destPath = path.join(this.examDb.uploadsDir, destName);
    fs.writeFileSync(destPath, Buffer.from(cleaned, 'base64'));

    const cur = this.getSchoolSettings();
    if (kind === 'logo') {
      return this.updateSchoolSettings({ ...cur, logo_path: destName });
    }
    if (kind === 'logo_kiri') {
      return this.updateSchoolSettings({ ...cur, logo_kiri_path: destName });
    }
    if (kind === 'kop_utuh') {
      return this.updateSchoolSettings({ ...cur, kop_utuh_path: destName, kop_mode: 'utuh' });
    }
    return this.updateSchoolSettings({ ...cur, ttd_kepsek_path: destName });
  }

  public deleteUploadImage(kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh'): SchoolSetting {
    const cur = this.getSchoolSettings();
    const targetRel =
      kind === 'logo'
        ? cur.logo_path
        : kind === 'logo_kiri'
        ? (cur.logo_kiri_path ?? '')
        : kind === 'kop_utuh'
        ? cur.kop_utuh_path
        : cur.ttd_kepsek_path;
    if (targetRel) {
      const full = path.join(this.examDb.uploadsDir, path.basename(targetRel));
      if (fs.existsSync(full)) {
        try {
          fs.unlinkSync(full);
        } catch {
          // ignore unlink issues
        }
      }
    }
    if (kind === 'logo') {
      return this.updateSchoolSettings({ ...cur, logo_path: '' });
    }
    if (kind === 'logo_kiri') {
      return this.updateSchoolSettings({ ...cur, logo_kiri_path: '' });
    }
    if (kind === 'kop_utuh') {
      return this.updateSchoolSettings({ ...cur, kop_utuh_path: '', kop_mode: 'otomatis' });
    }
    return this.updateSchoolSettings({ ...cur, ttd_kepsek_path: '' });
  }

  public getUploadImageDataUrl(relName: string): string | null {
    if (!relName) return null;
    const full = path.join(this.examDb.uploadsDir, path.basename(relName));
    if (!fs.existsSync(full)) return null;
    const bytes = fs.readFileSync(full);
    const ext = path.extname(full).toLowerCase();
    const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
    return `data:${mime};base64,${bytes.toString('base64')}`;
  }

  private getPdfAssets(): PdfAssets {
    const school = this.getSchoolSettings();
    const readRel = (rel: string): Uint8Array | null => {
      if (!rel) return null;
      const full = path.join(this.examDb.uploadsDir, path.basename(rel));
      if (!fs.existsSync(full)) return null;
      return new Uint8Array(fs.readFileSync(full));
    };
    return {
      logoBytes: readRel(school.logo_path),
      logoKiriBytes: readRel(school.logo_kiri_path ?? ''),
      kopUtuhBytes: readRel(school.kop_utuh_path),
      ttdBytes: readRel(school.ttd_kepsek_path),
    };
  }

  // ===================== STUDENTS & EXCEL IMPORT =====================

  public listStudents(eventId: number): Student[] {
    const rows = this.db.prepare('SELECT * FROM students WHERE event_id = ?').all(eventId) as Student[];
    return rows.sort(
      (a, b) =>
        compareKelas(a.kelas, b.kelas) ||
        a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' })
    );
  }

  public previewExcel(
    eventId: number,
    fileBuffer: Uint8Array,
    replaceExisting: boolean
  ): ExcelPreviewResult {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const existing = this.listStudents(eventId);
    return parseAndValidateExcel(fileBuffer, ev.jenis, existing, replaceExisting);
  }

  public commitExcelImport(
    eventId: number,
    validRows: ExcelImportRow[],
    replaceExisting: boolean
  ): { importedCount: number } {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const rowsToInsert = validRows.filter((r) => r.isValid && r.jk && r.tingkat);

    const tx = this.db.transaction(() => {
      if (replaceExisting) {
        this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
        this.db.prepare('DELETE FROM students WHERE event_id = ?').run(eventId);
      }

      const ins = this.db.prepare(
        `INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`
      );
      for (const r of rowsToInsert) {
        const cleanNp = r.nomor_peserta && r.nomor_peserta.trim() ? r.nomor_peserta.trim() : null;
        ins.run(
          eventId,
          r.nomor_urut_excel,
          r.nisn,
          r.nipd,
          r.nama,
          r.jk,
          r.kelas,
          cleanNp,
          r.tingkat,
          (r.tempat_lahir ?? '').trim(),
          (r.tanggal_lahir ?? '').trim()
        );
      }

      this.syncClassSettings(eventId);
      this.examDb.logActivity(
        eventId,
        'IMPORT_PESERTA',
        `Mengimpor ${rowsToInsert.length} peserta (${replaceExisting ? 'ganti data lama' : 'tambah peserta'})`
      );
    });

    tx();
    return { importedCount: rowsToInsert.length };
  }

  public clearEventStudents(eventId: number): void {
    this.db.transaction(() => {
      const existing = this.listStudents(eventId);
      this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
      this.db.prepare('DELETE FROM class_settings WHERE event_id = ?').run(eventId);
      this.db.prepare('DELETE FROM students WHERE event_id = ?').run(eventId);
      for (const s of existing) {
        if (s.foto_path) {
          this.removeStudentPhotoFile(s.foto_path);
        }
      }
      this.examDb.logActivity(eventId, 'HAPUS_PESERTA', 'Menghapus seluruh daftar peserta event');
    })();
  }

  public createStudent(
    eventId: number,
    input: {
      nama: string;
      kelas: string;
      jk: string;
      nisn?: string;
      nipd?: string;
      nomor_peserta?: string | null;
      tempat_lahir?: string;
      tanggal_lahir?: string;
    }
  ): Student {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const nama = (input.nama ?? '').trim();
    if (!nama) throw new Error('Nama peserta wajib diisi.');

    const jk = normalizeGender(input.jk);
    if (!jk) throw new Error('Jenis kelamin harus L atau P.');

    const parsedKelas = parseKelas(input.kelas);
    const kelasErr = validateKelasForEvent(parsedKelas.tingkat, ev.jenis);
    if (kelasErr || !parsedKelas.tingkat) {
      throw new Error(kelasErr || 'Format kelas tidak valid.');
    }

    const nisn = (input.nisn ?? '').trim();
    const nipd = (input.nipd ?? '').trim();
    const nomorPeserta =
      input.nomor_peserta && input.nomor_peserta.trim() ? input.nomor_peserta.trim() : null;
    const tempatLahir = (input.tempat_lahir ?? '').trim();
    const tanggalLahir = (input.tanggal_lahir ?? '').trim();

    if (nisn) {
      const dupNisn = this.db
        .prepare('SELECT id FROM students WHERE event_id = ? AND nisn = ?')
        .get(eventId, nisn) as { id: number } | undefined;
      if (dupNisn) {
        throw new Error(`NISN "${nisn}" sudah terdaftar pada event ini.`);
      }
    }

    if (nomorPeserta) {
      const dupNp = this.db
        .prepare('SELECT id FROM students WHERE event_id = ? AND nomor_peserta = ?')
        .get(eventId, nomorPeserta) as { id: number } | undefined;
      if (dupNp) {
        throw new Error(`Nomor Peserta "${nomorPeserta}" sudah dipakai peserta lain.`);
      }
    }

    const createdId = this.db.transaction(() => {
      const maxSeqRow = this.db
        .prepare('SELECT COALESCE(MAX(nomor_urut_excel), 0) as m FROM students WHERE event_id = ?')
        .get(eventId) as { m: number };
      const nextUrut = (maxSeqRow?.m ?? 0) + 1;

      const info = this.db
        .prepare(
          `INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`
        )
        .run(
          eventId,
          nextUrut,
          nisn,
          nipd,
          nama,
          jk,
          parsedKelas.kelas,
          nomorPeserta,
          parsedKelas.tingkat,
          tempatLahir,
          tanggalLahir
        );

      this.syncClassSettings(eventId);
      this.examDb.logActivity(
        eventId,
        'TAMBAH_PESERTA',
        `Menambahkan peserta "${nama}" (${parsedKelas.kelas})`
      );
      return Number(info.lastInsertRowid);
    })();

    return this.db.prepare('SELECT * FROM students WHERE id = ?').get(createdId) as Student;
  }

  public updateStudent(
    eventId: number,
    studentId: number,
    input: {
      nama: string;
      kelas: string;
      jk: string;
      nisn?: string;
      nipd?: string;
      nomor_peserta?: string | null;
      tempat_lahir?: string;
      tanggal_lahir?: string;
    }
  ): Student {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const existing = this.db
      .prepare('SELECT * FROM students WHERE id = ? AND event_id = ?')
      .get(studentId, eventId) as Student | undefined;
    if (!existing) throw new Error('Peserta tidak ditemukan.');

    const nama = (input.nama ?? '').trim();
    if (!nama) throw new Error('Nama peserta wajib diisi.');

    const jk = normalizeGender(input.jk);
    if (!jk) throw new Error('Jenis kelamin harus L atau P.');

    const parsedKelas = parseKelas(input.kelas);
    const kelasErr = validateKelasForEvent(parsedKelas.tingkat, ev.jenis);
    if (kelasErr || !parsedKelas.tingkat) {
      throw new Error(kelasErr || 'Format kelas tidak valid.');
    }

    const nisn = (input.nisn ?? '').trim();
    const nipd = (input.nipd ?? '').trim();
    const nomorPeserta =
      input.nomor_peserta && input.nomor_peserta.trim() ? input.nomor_peserta.trim() : null;
    const tempatLahir = (input.tempat_lahir ?? '').trim();
    const tanggalLahir = (input.tanggal_lahir ?? '').trim();

    if (nisn) {
      const dupNisn = this.db
        .prepare('SELECT id FROM students WHERE event_id = ? AND nisn = ? AND id != ?')
        .get(eventId, nisn, studentId) as { id: number } | undefined;
      if (dupNisn) {
        throw new Error(`NISN "${nisn}" sudah terdaftar pada peserta lain.`);
      }
    }

    if (nomorPeserta) {
      const dupNp = this.db
        .prepare('SELECT id FROM students WHERE event_id = ? AND nomor_peserta = ? AND id != ?')
        .get(eventId, nomorPeserta, studentId) as { id: number } | undefined;
      if (dupNp) {
        throw new Error(`Nomor Peserta "${nomorPeserta}" sudah dipakai peserta lain.`);
      }
    }

    this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE students
           SET nisn = ?, nipd = ?, nama = ?, jk = ?, kelas = ?, nomor_peserta = ?, tingkat = ?, tempat_lahir = ?, tanggal_lahir = ?
           WHERE id = ? AND event_id = ?`
        )
        .run(
          nisn,
          nipd,
          nama,
          jk,
          parsedKelas.kelas,
          nomorPeserta,
          parsedKelas.tingkat,
          tempatLahir,
          tanggalLahir,
          studentId,
          eventId
        );

      this.syncClassSettings(eventId);
      this.examDb.logActivity(
        eventId,
        'EDIT_PESERTA',
        `Memperbarui data peserta "${nama}" (${parsedKelas.kelas})`
      );
    })();

    return this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId) as Student;
  }

  public deleteStudents(eventId: number, studentIds: number[]): { deletedCount: number } {
    const cleanIds = Array.from(
      new Set(studentIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
    );
    if (cleanIds.length === 0) return { deletedCount: 0 };

    const deletedCount = this.db.transaction(() => {
      let totalDeleted = 0;
      const chunkSize = 400;
      for (let i = 0; i < cleanIds.length; i += chunkSize) {
        const chunk = cleanIds.slice(i, i + chunkSize);
        const placeholders = chunk.map(() => '?').join(',');
        const targets = this.db
          .prepare(`SELECT id, foto_path FROM students WHERE event_id = ? AND id IN (${placeholders})`)
          .all(eventId, ...chunk) as Array<{ id: number; foto_path: string }>;

        this.db
          .prepare(`DELETE FROM room_assignments WHERE event_id = ? AND student_id IN (${placeholders})`)
          .run(eventId, ...chunk);
        const info = this.db
          .prepare(`DELETE FROM students WHERE event_id = ? AND id IN (${placeholders})`)
          .run(eventId, ...chunk);
        totalDeleted += info.changes;

        for (const t of targets) {
          this.removeStudentPhotoFile(t.foto_path);
        }
      }

      this.syncClassSettings(eventId);
      if (totalDeleted > 0) {
        this.examDb.logActivity(
          eventId,
          'HAPUS_PESERTA',
          `Menghapus ${totalDeleted} peserta terpilih dari event`
        );
      }
      return totalDeleted;
    })();

    return { deletedCount };
  }

  // ===================== STUDENT PHOTOS =====================

  private detectImageExt(bytes: Buffer): '.jpg' | '.png' | null {
    if (bytes.length < 8) return null;
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return '.jpg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return '.png';
    return null;
  }

  private removeStudentPhotoFile(fotoPath?: string): void {
    if (!fotoPath) return;
    const base = path.basename(fotoPath);
    const usedInStudents = (
      this.db.prepare('SELECT COUNT(*) as c FROM students WHERE foto_path = ?').get(base) as { c: number }
    ).c;
    const usedInMaster = (
      this.db.prepare('SELECT COUNT(*) as c FROM master_students WHERE foto_path = ?').get(base) as { c: number }
    ).c;
    if (usedInStudents > 0 || usedInMaster > 0) return;

    const full = path.join(this.examDb.photosDir, base);
    if (fs.existsSync(full)) {
      try {
        fs.unlinkSync(full);
      } catch {
        // ignore unlink errors
      }
    }
  }

  public getStudentPhotosMap(eventId: number): Record<number, string> {
    const students = this.listStudents(eventId);
    const out: Record<number, string> = {};
    for (const s of students) {
      if (!s.foto_path) continue;
      const full = path.join(this.examDb.photosDir, path.basename(s.foto_path));
      if (!fs.existsSync(full)) continue;
      try {
        const bytes = fs.readFileSync(full);
        const ext = path.extname(full).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
        out[s.id] = `data:${mime};base64,${bytes.toString('base64')}`;
      } catch {
        // skip unreadable file
      }
    }
    return out;
  }

  public saveStudentPhoto(
    eventId: number,
    studentId: number,
    _filename: string,
    base64Data: string
  ): Student {
    const stu = this.db
      .prepare('SELECT * FROM students WHERE id = ? AND event_id = ?')
      .get(studentId, eventId) as Student | undefined;
    if (!stu) throw new Error('Peserta tidak ditemukan.');

    const cleaned = base64Data.replace(/^data:image\/[^;]+;base64,/, '');
    const bytes = Buffer.from(cleaned, 'base64');
    const ext = this.detectImageExt(bytes);
    if (!ext) {
      throw new Error('Format file foto harus gambar JPG atau PNG yang valid.');
    }

    this.removeStudentPhotoFile(stu.foto_path);
    const destName = `photo_ev${eventId}_stu${studentId}_${Date.now()}${ext}`;
    const destPath = path.join(this.examDb.photosDir, destName);
    fs.writeFileSync(destPath, bytes);

    this.db.prepare('UPDATE students SET foto_path = ? WHERE id = ? AND event_id = ?').run(destName, studentId, eventId);
    this.examDb.logActivity(eventId, 'UPLOAD_FOTO_SISWA', `Mengunggah pas foto untuk ${stu.nama} (${stu.nisn})`);
    return this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId) as Student;
  }

  public deleteStudentPhoto(eventId: number, studentId: number): Student {
    const stu = this.db
      .prepare('SELECT * FROM students WHERE id = ? AND event_id = ?')
      .get(studentId, eventId) as Student | undefined;
    if (!stu) throw new Error('Peserta tidak ditemukan.');

    this.removeStudentPhotoFile(stu.foto_path);
    this.db.prepare("UPDATE students SET foto_path = '' WHERE id = ? AND event_id = ?").run(studentId, eventId);
    this.examDb.logActivity(eventId, 'HAPUS_FOTO_SISWA', `Menghapus pas foto ${stu.nama} (${stu.nisn})`);
    return this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId) as Student;
  }

  public importStudentPhotosZip(eventId: number, zipBase64: string): StudentPhotoZipResult {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const cleaned = zipBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleaned, 'base64');
    let zip: AdmZip;
    try {
      zip = new AdmZip(buf);
    } catch {
      throw new Error('File ZIP tidak valid atau rusak.');
    }

    const students = this.listStudents(eventId);
    const byNisn = new Map<string, Student>();
    for (const s of students) {
      const key = s.nisn.trim();
      if (key) byNisn.set(key, s);
    }

    const matchedStudentIds: number[] = [];
    const unmatchedFiles: Array<{ filename: string; reason: string }> = [];
    const updates: Array<{ stu: Student; destName: string }> = [];

    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      if (entry.entryName.includes('__MACOSX')) continue;
      const base = path.basename(entry.entryName);
      if (!base || base.startsWith('.')) continue;

      if (!/\.jpg$/i.test(base)) {
        unmatchedFiles.push({
          filename: base,
          reason: 'Nama file wajib berformat nisn.jpg (ekstensi .jpg)',
        });
        continue;
      }

      const nisnKey = base.replace(/\.jpg$/i, '').trim();
      const student = byNisn.get(nisnKey);
      if (!student) {
        unmatchedFiles.push({
          filename: base,
          reason: `NISN "${nisnKey}" tidak ditemukan di event ini`,
        });
        continue;
      }

      const bytes = entry.getData();
      const ext = this.detectImageExt(bytes);
      if (!ext) {
        unmatchedFiles.push({
          filename: base,
          reason: 'Isi file bukan gambar JPG/PNG yang valid',
        });
        continue;
      }

      this.removeStudentPhotoFile(student.foto_path);
      const destName = `photo_ev${eventId}_stu${student.id}_${Date.now()}${ext}`;
      fs.writeFileSync(path.join(this.examDb.photosDir, destName), bytes);
      updates.push({ stu: student, destName });
      matchedStudentIds.push(student.id);
    }

    if (updates.length > 0) {
      const updStmt = this.db.prepare('UPDATE students SET foto_path = ? WHERE id = ? AND event_id = ?');
      this.db.transaction(() => {
        for (const u of updates) {
          updStmt.run(u.destName, u.stu.id, eventId);
        }
        this.examDb.logActivity(
          eventId,
          'UPLOAD_FOTO_ZIP',
          `Upload massal ZIP pas foto: ${updates.length} cocok, ${unmatchedFiles.length} dilewati`
        );
      })();
    }

    return {
      uploadedCount: updates.length,
      matchedStudentIds,
      unmatchedFiles,
    };
  }

  public syncClassSettings(eventId: number): void {
    const distinctClasses = (
      this.db.prepare('SELECT DISTINCT kelas FROM students WHERE event_id = ?').all(eventId) as Array<{ kelas: string }>
    ).map((r) => r.kelas);

    const existing = this.listClassSettingsRaw(eventId);
    const existingSet = new Set(existing.map((c) => c.kelas));
    const currentSet = new Set(distinctClasses);

    const ins = this.db.prepare('INSERT OR IGNORE INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, 0)');
    for (const k of distinctClasses) {
      if (!existingSet.has(k)) {
        ins.run(eventId, k);
      }
    }

    const del = this.db.prepare('DELETE FROM class_settings WHERE event_id = ? AND kelas = ?');
    for (const c of existing) {
      if (!currentSet.has(c.kelas)) {
        del.run(eventId, c.kelas);
      }
    }
  }

  // ===================== NUMBERING =====================

  public generateNumbers(
    eventId: number,
    config?: { kodeProvinsi?: string; kodeKabupaten?: string; kodeSekolah?: string }
  ): { count: number } {
    const ev = this.getEventById(eventId);
    const students = this.listStudents(eventId);
    const specialSet = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );

    const isAsaj = ev?.jenis === 'ASAJ';
    const school = this.getSchoolSettings();
    const kodeProvinsi = (config?.kodeProvinsi ?? school.kode_provinsi ?? '02').trim() || '02';
    const kodeKabupaten = (config?.kodeKabupaten ?? school.kode_kabupaten ?? '13').trim() || '13';
    const kodeSekolah = (config?.kodeSekolah ?? school.kode_sekolah ?? '0207').trim() || '0207';

    const updates = isAsaj
      ? generateAsajParticipantNumbers(students, specialSet, {
          kodeProvinsi,
          kodeKabupaten,
          kodeSekolah,
        })
      : generateParticipantNumbers(students, specialSet);

    const tx = this.db.transaction(() => {
      if (isAsaj && config && (config.kodeProvinsi !== undefined || config.kodeKabupaten !== undefined || config.kodeSekolah !== undefined)) {
        this.db
          .prepare('UPDATE school_settings SET kode_provinsi = ?, kode_kabupaten = ?, kode_sekolah = ? WHERE id = 1')
          .run(kodeProvinsi, kodeKabupaten, kodeSekolah);
      }
      const stmt = this.db.prepare('UPDATE students SET nomor_peserta = ? WHERE id = ? AND event_id = ?');
      for (const u of updates) {
        stmt.run(u.nomor_peserta, u.id, eventId);
      }
      this.examDb.logActivity(
        eventId,
        'GENERATE_NOMOR',
        isAsaj
          ? `Menetapkan nomor peserta ASAJ (${kodeProvinsi}-${kodeKabupaten}-${kodeSekolah}-...) untuk ${updates.length} siswa`
          : `Menetapkan nomor peserta 4 digit untuk ${updates.length} siswa`
      );
    });
    tx();
    return { count: updates.length };
  }

  // ===================== CLASS SETTINGS =====================

  private listClassSettingsRaw(eventId: number): ClassSetting[] {
    return this.db.prepare('SELECT * FROM class_settings WHERE event_id = ?').all(eventId) as ClassSetting[];
  }

  public listClassesWithStats(eventId: number): Array<{
    kelas: string;
    tingkat: Tingkat;
    isKhusus: boolean;
    total: number;
    countL: number;
    countP: number;
  }> {
    this.syncClassSettings(eventId);
    const settings = this.listClassSettingsRaw(eventId);
    const specialMap = new Map(settings.map((s) => [s.kelas, s.is_khusus === 1]));
    const students = this.listStudents(eventId);

    const map = new Map<
      string,
      { kelas: string; tingkat: Tingkat; isKhusus: boolean; total: number; countL: number; countP: number }
    >();

    for (const s of students) {
      const entry = map.get(s.kelas) ?? {
        kelas: s.kelas,
        tingkat: s.tingkat,
        isKhusus: specialMap.get(s.kelas) ?? false,
        total: 0,
        countL: 0,
        countP: 0,
      };
      entry.total++;
      if (s.jk === 'L') entry.countL++;
      else entry.countP++;
      map.set(s.kelas, entry);
    }

    return Array.from(map.values()).sort((a, b) => compareKelas(a.kelas, b.kelas));
  }

  public setClassKhusus(
    eventId: number,
    kelas: string,
    isKhusus: boolean,
    resetDistributionIfExists: boolean
  ): { distributionCleared: boolean } {
    let distributionCleared = false;
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, ?)
           ON CONFLICT(event_id, kelas) DO UPDATE SET is_khusus = excluded.is_khusus`
        )
        .run(eventId, kelas, isKhusus ? 1 : 0);

      if (resetDistributionIfExists) {
        const res = this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
        distributionCleared = res.changes > 0;
      }

      this.examDb.logActivity(
        eventId,
        'KELAS_KHUSUS',
        `Mengubah kelas ${kelas} menjadi ${isKhusus ? 'Santri' : 'Reguler'}`
      );
    });
    tx();
    return { distributionCleared };
  }

  // ===================== ROOMS =====================

  public listRooms(eventId: number): Room[] {
    return this.db
      .prepare('SELECT * FROM rooms WHERE event_id = ? ORDER BY urutan ASC, id ASC')
      .all(eventId) as Room[];
  }

  public createRoom(eventId: number, input: { nama: string; kapasitas: number; urutan?: number }): Room {
    const rooms = this.listRooms(eventId);
    const nextUrutan = input.urutan ?? (rooms.length > 0 ? Math.max(...rooms.map((r) => r.urutan)) + 1 : 1);
    const cap = Math.max(1, Math.floor(input.kapasitas));
    const info = this.db
      .prepare('INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)')
      .run(eventId, input.nama.trim(), cap, nextUrutan);
    this.examDb.logActivity(eventId, 'TAMBAH_RUANG', `Menambah ruangan ${input.nama.trim()} (kapasitas ${cap})`);
    return this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(Number(info.lastInsertRowid)) as Room;
  }

  public batchCreateRooms(eventId: number, count: number, defaultCapacity: number): Room[] {
    const existing = this.listRooms(eventId);
    const startIdx = existing.length + 1;
    const cap = Math.max(1, Math.floor(defaultCapacity));
    const tx = this.db.transaction(() => {
      const stmt = this.db.prepare('INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)');
      for (let i = 0; i < count; i++) {
        const num = startIdx + i;
        stmt.run(eventId, `Ruang ${String(num).padStart(2, '0')}`, cap, num);
      }
      this.examDb.logActivity(eventId, 'TAMBAH_RUANG_MASAL', `Menambah ${count} ruangan sekaligus (kapasitas ${cap})`);
    });
    tx();
    return this.listRooms(eventId);
  }

  public generateRoomsFromClassMapping(
    eventId: number,
    mappings: RoomClassMappingInput[]
  ): Room[] {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const rows = this.db
      .prepare('SELECT kelas, COUNT(*) as cnt FROM students WHERE event_id = ? GROUP BY kelas')
      .all(eventId) as Array<{ kelas: string; cnt: number }>;
    const countMap = new Map<string, number>(rows.map((r) => [r.kelas, r.cnt]));

    const normalized = mappings
      .map((m) => {
        const urutan = Math.max(1, Math.floor(Number(m.urutan) || 1));
        const classes = Array.from(
          new Set((m.classes ?? []).map((c) => c.trim()).filter(Boolean))
        );
        const classSum = classes.reduce((sum, k) => sum + (countMap.get(k) ?? 0), 0);
        const explicitCap =
          m.kapasitas !== undefined && Number.isFinite(Number(m.kapasitas)) && Number(m.kapasitas) >= 1
            ? Math.floor(Number(m.kapasitas))
            : undefined;

        if (classes.length === 0 && explicitCap === undefined) {
          return null;
        }
        const kapasitas = Math.max(1, explicitCap ?? classSum);
        const nama = (m.nama ?? '').trim() || `Ruang ${String(urutan).padStart(2, '0')}`;
        return { urutan, nama, classes, kapasitas };
      })
      .filter((x): x is { urutan: number; nama: string; classes: string[]; kapasitas: number } => x !== null)
      .sort((a, b) => a.urutan - b.urutan);

    if (normalized.length === 0) {
      throw new Error('Pilih minimal 1 pemetaan kelas menjadi ruangan.');
    }

    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
      this.db.prepare('DELETE FROM rooms WHERE event_id = ?').run(eventId);
      const stmt = this.db.prepare(
        'INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)'
      );
      for (const item of normalized) {
        stmt.run(eventId, item.nama, item.kapasitas, item.urutan);
      }
      const totalMappedClasses = normalized.reduce((sum, item) => sum + item.classes.length, 0);
      this.examDb.logActivity(
        eventId,
        'BUAT_RUANG_DARI_KELAS',
        `Membuat ${normalized.length} ruangan dari pemetaan ${totalMappedClasses} kelas (kapasitas otomatis dari jumlah siswa)`
      );
    });
    tx();
    return this.listRooms(eventId);
  }

  public updateRoom(
    id: number,
    input: Partial<{ nama: string; kapasitas: number; urutan: number; layout_rows: number | null; layout_cols: number | null }>
  ): Room {
    const cur = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as Room | undefined;
    if (!cur) throw new Error('Ruangan tidak ditemukan.');
    this.db
      .prepare('UPDATE rooms SET nama = ?, kapasitas = ?, urutan = ?, layout_rows = ?, layout_cols = ? WHERE id = ?')
      .run(
        input.nama?.trim() ?? cur.nama,
        input.kapasitas !== undefined ? Math.max(1, Math.floor(input.kapasitas)) : cur.kapasitas,
        input.urutan ?? cur.urutan,
        input.layout_rows !== undefined ? input.layout_rows : cur.layout_rows,
        input.layout_cols !== undefined ? input.layout_cols : cur.layout_cols,
        id
      );
    return this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as Room;
  }

  public deleteRoom(id: number): void {
    const cur = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as Room | undefined;
    if (!cur) return;
    this.db.prepare('DELETE FROM room_assignments WHERE room_id = ?').run(id);
    this.db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
    this.examDb.logActivity(cur.event_id, 'HAPUS_RUANG', `Menghapus ruangan ${cur.nama}`);
  }

  // ===================== DISTRIBUTION & SEATING =====================

  public executeDistribution(
    eventId: number,
    seed?: number,
    allowFlexibleMode = false
  ): DistributionResult {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const usedSeed = seed ?? Math.floor(100000 + Math.random() * 899999);
    const students = this.listStudents(eventId);
    const rooms = this.listRooms(eventId);
    const specialClasses = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );
    const isAsaj = ev.jenis === 'ASAJ';

    const result = runDistribution({
      students,
      rooms,
      specialClasses,
      seed: usedSeed,
      allowFlexibleMode,
      eventJenis: ev.jenis,
    });

    if (!result.success) {
      return result;
    }

    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE events SET distribution_seed = ? WHERE id = ?').run(usedSeed, eventId);
      this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);

      const ins = this.db.prepare(
        `INSERT INTO room_assignments (event_id, student_id, room_id, meja_no, kursi_no)
         VALUES (?, ?, ?, ?, ?)`
      );

      const studentMap = new Map(students.map((s) => [s.id, s]));
      for (const room of rooms) {
        const roomAssignments = result.assignments.filter((a) => a.room_id === room.id);
        const roomStudents = roomAssignments.map((a) => studentMap.get(a.student_id)!).filter(Boolean);
        const plan = buildRoomSeatingPlan(room, roomStudents, undefined, undefined, isAsaj);
        const seatUpdates = extractSeatAssignments(plan);
        const seatByStu = new Map(seatUpdates.map((u) => [u.student_id, u]));

        for (const a of roomAssignments) {
          const seat = seatByStu.get(a.student_id);
          ins.run(eventId, a.student_id, room.id, seat?.meja_no ?? null, seat?.kursi_no ?? null);
        }
      }

      this.examDb.logActivity(
        eventId,
        'DISTRIBUSI_RUANG',
        isAsaj
          ? `Distribusi ASAJ berurutan nomor peserta (${students.length} peserta ke ${result.roomReports.length} ruangan, 1 meja/peserta)`
          : `Distribusi ${students.length} peserta ke ${result.roomReports.length} ruangan (seed: ${usedSeed}, swap paritas: ${result.swapStats.swapsPerformed})`
      );
    });
    tx();

    return this.getSavedDistributionReport(eventId) ?? result;
  }

  public resetDistribution(eventId: number): void {
    this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
    this.examDb.logActivity(eventId, 'RESET_DISTRIBUSI', 'Mereset hasil distribusi ruangan');
  }

  public getSavedDistributionReport(eventId: number): DistributionResult | null {
    const ev = this.getEventById(eventId);
    if (!ev) return null;

    const isAsaj = ev.jenis === 'ASAJ';
    const assignments = this.db
      .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
      .all(eventId) as RoomAssignment[];
    if (assignments.length === 0) return null;

    const students = this.listStudents(eventId);
    const rooms = this.listRooms(eventId);
    const specialSet = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );

    const stuMap = new Map(students.map((s) => [s.id, s]));
    const byRoom = new Map<number, Student[]>();
    for (const a of assignments) {
      const s = stuMap.get(a.student_id);
      if (!s) continue;
      const list = byRoom.get(a.room_id) ?? [];
      list.push(s);
      byRoom.set(a.room_id, list);
    }

    const roomReports: RoomDistributionReport[] = [];
    const classRoomMap = new Map<string, string[]>();
    const warnings: string[] = [];
    const errors: string[] = [];

    for (const room of rooms) {
      const list = byRoom.get(room.id) ?? [];
      if (list.length === 0) continue;

      const breakdownMap = new Map<string, RoomClassBreakdown>();
      for (const s of list) {
        const cur = breakdownMap.get(s.kelas) ?? {
          kelas: s.kelas,
          tingkat: s.tingkat,
          isKhusus: specialSet.has(s.kelas),
          count: 0,
          countL: 0,
          countP: 0,
        };
        cur.count++;
        if (s.jk === 'L') cur.countL++;
        else cur.countP++;
        breakdownMap.set(s.kelas, cur);
      }

      const classes = Array.from(breakdownMap.values()).sort((a, b) => compareKelas(a.kelas, b.kelas));
      for (const c of classes) {
        const arr = classRoomMap.get(c.kelas) ?? [];
        arr.push(room.nama);
        classRoomMap.set(c.kelas, arr);
      }

      const levels = new Set(classes.map((c) => c.tingkat));
      const isExactTwoDifferentLevels = isAsaj ? true : classes.length === 2 && levels.size === 2;
      const spFlags = new Set(classes.map((c) => c.isKhusus));
      const isNoMixedKhususReguler = isAsaj ? true : spFlags.size <= 1;
      const totalPeserta = list.length;
      const countL = list.filter((s) => s.jk === 'L').length;
      const countP = list.filter((s) => s.jk === 'P').length;
      const isWithinCapacity = totalPeserta <= room.kapasitas;
      const isParityValid = isAsaj ? true : !(countL % 2 === 1 && countP % 2 === 1);
      const isOddTotalWarning = isAsaj ? false : totalPeserta % 2 === 1;

      const issues: string[] = [];
      if (!isExactTwoDifferentLevels) issues.push('Harus tepat 2 kelas berbeda tingkat.');
      if (!isNoMixedKhususReguler) issues.push('Kelas khusus & reguler tercampur.');
      if (!isWithinCapacity) issues.push('Melebihi kapasitas ruangan.');
      if (!isParityValid) issues.push('Paritas L ganjil dan P ganjil bersamaan.');

      if (isOddTotalWarning) {
        warnings.push(`${room.nama} berjumlah ganjil (${totalPeserta} peserta), 1 peserta menempati meja sendirian.`);
      }
      errors.push(...issues.map((i) => `${room.nama}: ${i}`));

      roomReports.push({
        roomId: room.id,
        roomName: room.nama,
        kapasitas: room.kapasitas,
        totalPeserta,
        countL,
        countP,
        grup: classes.every((c) => c.isKhusus) && classes.length > 0 ? 'KHUSUS' : 'REGULER',
        classes,
        isExactTwoDifferentLevels,
        isNoMixedKhususReguler,
        isWithinCapacity,
        isParityValid,
        isOddTotalWarning,
        issues,
      });
    }

    const distinctClasses = Array.from(new Set(students.map((s) => s.kelas))).sort(compareKelas);
    const classReports: ClassOccurrenceReport[] = distinctClasses.map((kelas) => {
      const list = students.filter((s) => s.kelas === kelas);
      const rNames = classRoomMap.get(kelas) ?? [];
      return {
        kelas,
        tingkat: list[0].tingkat,
        isKhusus: specialSet.has(kelas),
        totalStudents: list.length,
        roomNames: rNames,
        occurrenceCount: rNames.length,
        isExactTwoRooms: isAsaj ? true : rNames.length === 2,
      };
    });

    return {
      success: errors.length === 0,
      seed: ev.distribution_seed,
      flexibleModeUsed: isAsaj ? false : classReports.some((c) => !c.isExactTwoRooms),
      assignments: assignments.map((a) => ({
        student_id: a.student_id,
        room_id: a.room_id,
        meja_no: a.meja_no,
        kursi_no: a.kursi_no,
      })),
      roomReports,
      classReports,
      errors,
      warnings,
      suggestions: [],
      swapStats: { attempts: 0, swapsPerformed: 0 },
    };
  }

  public getRoomSeatingPlans(eventId: number, roomId?: number): RoomSeatingPlan[] {
    const ev = this.getEventById(eventId);
    const isAsaj = ev?.jenis === 'ASAJ';
    const rooms = this.listRooms(eventId).filter((r) => !roomId || r.id === roomId);
    const students = this.listStudents(eventId);
    const stuMap = new Map(students.map((s) => [s.id, s]));
    const assignments = this.db
      .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
      .all(eventId) as RoomAssignment[];

    const plans: RoomSeatingPlan[] = [];
    for (const room of rooms) {
      const roomAssign = assignments.filter((a) => a.room_id === room.id);
      if (roomAssign.length === 0) continue;
      const roomStudents = roomAssign.map((a) => stuMap.get(a.student_id)!).filter(Boolean);
      plans.push(buildRoomSeatingPlan(room, roomStudents, undefined, undefined, isAsaj));
    }
    return plans;
  }

  public updateRoomLayout(eventId: number, roomId: number, rows: number | null, cols: number | null): RoomSeatingPlan | null {
    this.updateRoom(roomId, { layout_rows: rows, layout_cols: cols });
    const plans = this.getRoomSeatingPlans(eventId, roomId);
    const plan = plans[0] ?? null;
    if (plan) {
      const updates = extractSeatAssignments(plan);
      const stmt = this.db.prepare(
        'UPDATE room_assignments SET meja_no = ?, kursi_no = ? WHERE event_id = ? AND student_id = ?'
      );
      this.db.transaction(() => {
        for (const u of updates) {
          stmt.run(u.meja_no, u.kursi_no, eventId, u.student_id);
        }
      })();
    }
    return plan;
  }

  public updateAllRoomLayouts(eventId: number, rows: number | null, cols: number | null): RoomSeatingPlan[] {
    const rooms = this.listRooms(eventId);
    if (rooms.length === 0) return [];

    this.db.transaction(() => {
      this.db
        .prepare('UPDATE rooms SET layout_rows = ?, layout_cols = ? WHERE event_id = ?')
        .run(rows, cols, eventId);

      const plans = this.getRoomSeatingPlans(eventId);
      const stmt = this.db.prepare(
        'UPDATE room_assignments SET meja_no = ?, kursi_no = ? WHERE event_id = ? AND student_id = ?'
      );
      for (const plan of plans) {
        const updates = extractSeatAssignments(plan);
        for (const u of updates) {
          stmt.run(u.meja_no, u.kursi_no, eventId, u.student_id);
        }
      }
      this.examDb.logActivity(
        eventId,
        'ATUR_DENAH_SEMUA',
        rows && cols
          ? `Menerapkan layout denah ${rows}×${cols} ke semua ruangan (${rooms.length} ruang)`
          : `Mereset layout denah ke otomatis untuk semua ruangan (${rooms.length} ruang)`
      );
    })();

    return this.getRoomSeatingPlans(eventId);
  }

  // ===================== SCHEDULES & SUBJECT CONFIGS =====================

  private normalizeTarget(
    targetGrup?: SubjectTargetGrup,
    targetKelas?: string,
    restrictTingkat?: Tingkat
  ): { target_grup: SubjectTargetGrup; target_kelas: string } {
    const grup: SubjectTargetGrup =
      targetGrup === 'REGULER' || targetGrup === 'KHUSUS' || targetGrup === 'CUSTOM'
        ? targetGrup
        : 'SEMUA';
    if (grup === 'CUSTOM') {
      let classes = parseTargetKelas(targetKelas);
      if (restrictTingkat !== undefined) {
        classes = classes.filter((c) => parseKelas(c).tingkat === restrictTingkat);
      }
      if (classes.length === 0) {
        throw new Error(
          restrictTingkat
            ? `Pilih minimal satu kelas Tingkat ${restrictTingkat} untuk target Kelas Tertentu.`
            : 'Pilih minimal satu kelas untuk target Kelas Tertentu.'
        );
      }
      return { target_grup: 'CUSTOM', target_kelas: classes.join(',') };
    }
    return { target_grup: grup, target_kelas: '' };
  }

  public listSchedules(eventId: number): Schedule[] {
    return this.db
      .prepare('SELECT * FROM schedules WHERE event_id = ? ORDER BY tanggal ASC, jam_ke ASC, tingkat ASC, id ASC')
      .all(eventId) as Schedule[];
  }

  public listSubjectConfigs(eventId: number): SubjectConfig[] {
    return this.db
      .prepare('SELECT * FROM subject_configs WHERE event_id = ? ORDER BY tingkat ASC, mata_ujian ASC')
      .all(eventId) as SubjectConfig[];
  }

  public upsertSubjectConfig(
    eventId: number,
    input: {
      mata_ujian: string;
      durasi_default: number;
      tingkats: Tingkat[];
      target_grup?: SubjectTargetGrup;
      target_kelas?: string;
      syncSchedules?: boolean;
    }
  ): SubjectConfig[] {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const mapel = input.mata_ujian.trim();
    if (!mapel) throw new Error('Nama mata pelajaran wajib diisi.');
    const durasi = Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)));
    const tingkats = Array.from(new Set(input.tingkats)).filter(
      (t): t is Tingkat => t === 7 || t === 8 || t === 9
    );
    if (tingkats.length === 0) throw new Error('Pilih minimal satu tingkat.');

    if (input.target_grup === 'CUSTOM' && parseTargetKelas(input.target_kelas).length === 0) {
      throw new Error('Pilih minimal satu kelas untuk target Kelas Tertentu.');
    }

    const saved: SubjectConfig[] = [];
    this.db.transaction(() => {
      const stmt = this.db.prepare(
        `INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, tingkat, mata_ujian) DO UPDATE SET
           durasi_default = excluded.durasi_default,
           target_grup = excluded.target_grup,
           target_kelas = excluded.target_kelas`
      );
      for (const t of tingkats) {
        const target = this.normalizeTarget(
          input.target_grup,
          input.target_kelas,
          tingkats.length === 1 ? t : undefined
        );
        const levelTargetKelas =
          target.target_grup === 'CUSTOM'
            ? parseTargetKelas(target.target_kelas)
                .filter((c) => parseKelas(c).tingkat === t)
                .join(',')
            : '';
        if (target.target_grup === 'CUSTOM' && !levelTargetKelas) {
          continue;
        }
        stmt.run(eventId, t, mapel, durasi, target.target_grup, levelTargetKelas);

        if (input.syncSchedules) {
          const matching = this.db
            .prepare(
              'SELECT * FROM schedules WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)'
            )
            .all(eventId, t, mapel) as Schedule[];
          const updSch = this.db.prepare(
            `UPDATE schedules SET durasi_menit = ?, waktu_selesai = ?, target_grup = ?, target_kelas = ? WHERE id = ?`
          );
          for (const sc of matching) {
            updSch.run(
              durasi,
              calculateEndTime(sc.waktu_mulai, durasi),
              target.target_grup,
              levelTargetKelas,
              sc.id
            );
          }
        }

        const row = this.db
          .prepare('SELECT * FROM subject_configs WHERE event_id = ? AND tingkat = ? AND mata_ujian = ?')
          .get(eventId, t, mapel) as SubjectConfig | undefined;
        if (row) saved.push(row);
      }

      if (saved.length === 0) {
        throw new Error('Kelas terpilih tidak cocok dengan tingkat mata pelajaran.');
      }

      this.examDb.logActivity(
        eventId,
        'ATUR_MAPEL',
        `Mengatur mapel "${mapel}" (Tingkat ${tingkats.join(', ')}) berlaku untuk ${formatTargetLabel(input.target_grup, input.target_kelas)}`
      );
    })();

    return saved;
  }

  public updateSubjectConfig(
    id: number,
    input: Partial<{
      mata_ujian: string;
      durasi_default: number;
      tingkat: Tingkat;
      target_grup: SubjectTargetGrup;
      target_kelas: string;
      syncSchedules: boolean;
    }>
  ): SubjectConfig {
    const cur = this.db.prepare('SELECT * FROM subject_configs WHERE id = ?').get(id) as
      | SubjectConfig
      | undefined;
    if (!cur) throw new Error('Data mata pelajaran tidak ditemukan.');

    const nextTingkat = input.tingkat ?? cur.tingkat;
    const nextMapel = input.mata_ujian !== undefined ? input.mata_ujian.trim() : cur.mata_ujian;
    if (!nextMapel) throw new Error('Nama mata pelajaran wajib diisi.');
    const nextDurasi =
      input.durasi_default !== undefined
        ? Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)))
        : cur.durasi_default;
    const target = this.normalizeTarget(
      input.target_grup ?? cur.target_grup,
      input.target_kelas !== undefined ? input.target_kelas : cur.target_kelas,
      nextTingkat
    );

    this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE subject_configs
           SET tingkat = ?, mata_ujian = ?, durasi_default = ?, target_grup = ?, target_kelas = ?
           WHERE id = ?`
        )
        .run(nextTingkat, nextMapel, nextDurasi, target.target_grup, target.target_kelas, id);

      if (input.syncSchedules) {
        const matching = this.db
          .prepare(
            'SELECT * FROM schedules WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)'
          )
          .all(cur.event_id, cur.tingkat, cur.mata_ujian) as Schedule[];
        const updSch = this.db.prepare(
          `UPDATE schedules
           SET tingkat = ?, mata_ujian = ?, durasi_menit = ?, waktu_selesai = ?, target_grup = ?, target_kelas = ?
           WHERE id = ?`
        );
        for (const sc of matching) {
          updSch.run(
            nextTingkat,
            nextMapel,
            nextDurasi,
            calculateEndTime(sc.waktu_mulai, nextDurasi),
            target.target_grup,
            target.target_kelas,
            sc.id
          );
        }
      }

      this.examDb.logActivity(
        cur.event_id,
        'UBAH_MAPEL',
        `Memperbarui mapel "${nextMapel}" (Tingkat ${nextTingkat}) berlaku untuk ${formatTargetLabel(target.target_grup, target.target_kelas)}`
      );
    })();

    return this.db.prepare('SELECT * FROM subject_configs WHERE id = ?').get(id) as SubjectConfig;
  }

  public deleteSubjectConfig(id: number): void {
    const cur = this.db.prepare('SELECT * FROM subject_configs WHERE id = ?').get(id) as
      | SubjectConfig
      | undefined;
    if (!cur) return;
    this.db.prepare('DELETE FROM subject_configs WHERE id = ?').run(id);
    this.examDb.logActivity(
      cur.event_id,
      'HAPUS_MAPEL',
      `Menghapus konfigurasi mapel "${cur.mata_ujian}" Tingkat ${cur.tingkat}`
    );
  }

  private getStartTimeForJam(event: ExamEvent | undefined, jamKe: number, fallback?: string): string {
    if (jamKe === 1) return event?.jam1_mulai || fallback || '07:30';
    if (jamKe === 2) return event?.jam2_mulai || fallback || '09:15';
    if (jamKe === 3) return event?.jam3_mulai || fallback || '11:00';
    return fallback || event?.jam3_mulai || '07:30';
  }

  public updateEventScheduleTiming(
    eventId: number,
    input: {
      jam1_mulai: string;
      jam2_mulai: string;
      jam3_mulai: string;
      durasi_default: number;
      applyToExisting?: boolean;
    }
  ): ExamEvent {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
    const jam1 = (input.jam1_mulai || '').trim();
    const jam2 = (input.jam2_mulai || '').trim();
    const jam3 = (input.jam3_mulai || '').trim();
    if (!timeRe.test(jam1) || !timeRe.test(jam2) || !timeRe.test(jam3)) {
      throw new Error('Format jam mulai harus HH:MM (contoh 07:30).');
    }
    const durasi = Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)));

    this.db.transaction(() => {
      this.db
        .prepare(
          'UPDATE events SET jam1_mulai = ?, jam2_mulai = ?, jam3_mulai = ?, durasi_default = ? WHERE id = ?'
        )
        .run(jam1, jam2, jam3, durasi, eventId);

      if (input.applyToExisting !== false) {
        this.db.prepare('UPDATE subject_configs SET durasi_default = ? WHERE event_id = ?').run(durasi, eventId);
        const existingSchedules = this.listSchedules(eventId);
        const updSch = this.db.prepare(
          'UPDATE schedules SET waktu_mulai = ?, durasi_menit = ?, waktu_selesai = ? WHERE id = ?'
        );
        for (const sc of existingSchedules) {
          const nextMulai =
            sc.jam_ke === 1
              ? jam1
              : sc.jam_ke === 2
              ? jam2
              : sc.jam_ke === 3
              ? jam3
              : sc.waktu_mulai;
          updSch.run(nextMulai, durasi, calculateEndTime(nextMulai, durasi), sc.id);
        }
      }

      this.examDb.logActivity(
        eventId,
        'REFERENSI_WAKTU_JADWAL',
        `Mengatur referensi waktu global: Jam 1 (${jam1}), Jam 2 (${jam2}), Jam 3 (${jam3}), Durasi ${durasi} menit`
      );
    })();

    return this.getEventById(eventId)!;
  }

  public createSchedule(
    eventId: number,
    input: {
      hari?: HariUjian;
      tanggal: string;
      jam_ke: number;
      waktu_mulai?: string;
      tingkat: Tingkat;
      mata_ujian: string;
      durasi_menit?: number;
      target_grup?: SubjectTargetGrup;
      target_kelas?: string;
    }
  ): Schedule {
    const mapel = input.mata_ujian.trim();
    if (!mapel) throw new Error('Mata pelajaran wajib diisi.');
    if (!input.tanggal) throw new Error('Tanggal ujian wajib diisi.');

    const ev = this.getEventById(eventId);
    const resolvedHari = deriveHariFromTanggal(input.tanggal) || input.hari || 'Senin';
    const waktuMulai =
      input.waktu_mulai && input.waktu_mulai.trim()
        ? input.waktu_mulai.trim()
        : this.getStartTimeForJam(ev, input.jam_ke);
    const durasiMenit =
      input.durasi_menit && input.durasi_menit > 0
        ? Math.max(10, Math.min(360, Math.round(input.durasi_menit)))
        : (ev?.durasi_default || 90);
    const waktuSelesai = calculateEndTime(waktuMulai, durasiMenit);

    let rawGrup = input.target_grup;
    let rawKelas = input.target_kelas;
    if (!rawGrup) {
      const existingCfg = this.db
        .prepare(
          'SELECT * FROM subject_configs WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)'
        )
        .get(eventId, input.tingkat, mapel) as SubjectConfig | undefined;
      if (existingCfg) {
        rawGrup = existingCfg.target_grup;
        rawKelas = existingCfg.target_kelas;
      }
    }
    const target = this.normalizeTarget(rawGrup, rawKelas, input.tingkat);

    const info = this.db
      .prepare(
        `INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        eventId,
        resolvedHari,
        input.tanggal,
        input.jam_ke,
        waktuMulai,
        waktuSelesai,
        input.tingkat,
        mapel,
        durasiMenit,
        target.target_grup,
        target.target_kelas
      );

    this.db
      .prepare(
        `INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, tingkat, mata_ujian) DO UPDATE SET
           durasi_default = excluded.durasi_default,
           target_grup = excluded.target_grup,
           target_kelas = excluded.target_kelas`
      )
      .run(eventId, input.tingkat, mapel, durasiMenit, target.target_grup, target.target_kelas);

    this.examDb.logActivity(
      eventId,
      'TAMBAH_JADWAL',
      `Menambah jadwal ${resolvedHari} (${input.tanggal}) jam ke-${input.jam_ke} Tingkat ${input.tingkat}: ${mapel} [${formatTargetLabel(target.target_grup, target.target_kelas)}]`
    );
    return this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(Number(info.lastInsertRowid)) as Schedule;
  }

  public updateSchedule(
    id: number,
    input: Partial<{
      hari: HariUjian;
      tanggal: string;
      jam_ke: number;
      waktu_mulai: string;
      tingkat: Tingkat;
      mata_ujian: string;
      durasi_menit: number;
      target_grup: SubjectTargetGrup;
      target_kelas: string;
      followSameDay: boolean;
      syncAllTingkatOnDate: boolean;
    }>
  ): Schedule {
    const cur = this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as Schedule | undefined;
    if (!cur) throw new Error('Jadwal tidak ditemukan.');

    const ev = this.getEventById(cur.event_id);
    const tanggal = input.tanggal ?? cur.tanggal;
    const hari = deriveHariFromTanggal(tanggal) ?? input.hari ?? cur.hari;
    const nextJamKe = input.jam_ke ?? cur.jam_ke;
    const waktuMulai =
      input.waktu_mulai && input.waktu_mulai.trim()
        ? input.waktu_mulai.trim()
        : input.jam_ke !== undefined && input.jam_ke !== cur.jam_ke
        ? this.getStartTimeForJam(ev, nextJamKe, cur.waktu_mulai)
        : cur.waktu_mulai;
    const durasi = input.durasi_menit ?? cur.durasi_menit;
    const waktuSelesai = calculateEndTime(waktuMulai, durasi);
    const tingkat = input.tingkat ?? cur.tingkat;
    const mapel = input.mata_ujian?.trim() ?? cur.mata_ujian;

    let rawGrup = input.target_grup;
    let rawKelas = input.target_kelas;
    if (rawGrup === undefined) {
      if (input.mata_ujian !== undefined || input.tingkat !== undefined) {
        const cfg = this.db
          .prepare(
            'SELECT * FROM subject_configs WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)'
          )
          .get(cur.event_id, tingkat, mapel) as SubjectConfig | undefined;
        if (cfg) {
          rawGrup = cfg.target_grup;
          rawKelas = cfg.target_kelas;
        }
      }
      if (rawGrup === undefined) {
        rawGrup = cur.target_grup;
        rawKelas = cur.target_kelas;
      }
    }

    const target = this.normalizeTarget(
      rawGrup,
      rawKelas !== undefined ? rawKelas : cur.target_kelas,
      tingkat
    );

    const dateOrDayChanged = tanggal !== cur.tanggal || hari !== cur.hari;
    const shouldFollowSameDay = cur.jam_ke === 1 && dateOrDayChanged && input.followSameDay !== false;

    this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE schedules
           SET hari = ?, tanggal = ?, jam_ke = ?, waktu_mulai = ?, waktu_selesai = ?, tingkat = ?, mata_ujian = ?, durasi_menit = ?, target_grup = ?, target_kelas = ?
           WHERE id = ?`
        )
        .run(
          hari,
          tanggal,
          nextJamKe,
          waktuMulai,
          waktuSelesai,
          tingkat,
          mapel,
          durasi,
          target.target_grup,
          target.target_kelas,
          id
        );

      if (shouldFollowSameDay) {
        if (input.syncAllTingkatOnDate) {
          this.db
            .prepare(
              `UPDATE schedules SET hari = ?, tanggal = ?
               WHERE event_id = ? AND tanggal = ? AND id != ?`
            )
            .run(hari, tanggal, cur.event_id, cur.tanggal, id);
        } else {
          this.db
            .prepare(
              `UPDATE schedules SET hari = ?, tanggal = ?
               WHERE event_id = ? AND tanggal = ? AND tingkat = ? AND jam_ke > 1`
            )
            .run(hari, tanggal, cur.event_id, cur.tanggal, cur.tingkat);
        }
      }
    })();

    return this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as Schedule;
  }

  public shiftDaySchedulesDate(
    eventId: number,
    oldTanggal: string,
    newTanggal: string,
    newHari?: HariUjian
  ): { updatedCount: number; hari: HariUjian } {
    const cleanOld = (oldTanggal ?? '').trim();
    const cleanNew = (newTanggal ?? '').trim();
    if (!cleanOld || !cleanNew) {
      throw new Error('Tanggal lama dan tanggal baru wajib diisi.');
    }
    const resolvedHari = newHari || deriveHariFromTanggal(cleanNew) || 'Senin';
    const info = this.db
      .prepare('UPDATE schedules SET tanggal = ?, hari = ? WHERE event_id = ? AND tanggal = ?')
      .run(cleanNew, resolvedHari, eventId, cleanOld);
    this.examDb.logActivity(
      eventId,
      'UBAH_TANGGAL_JADWAL',
      `Mengubah tanggal jadwal ${cleanOld} menjadi ${resolvedHari}, ${cleanNew} (${info.changes} sesi)`
    );
    return { updatedCount: info.changes, hari: resolvedHari };
  }

  public deleteSchedule(id: number): void {
    this.db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  }

  public clearSchedules(eventId: number): void {
    this.db.prepare('DELETE FROM schedules WHERE event_id = ?').run(eventId);
    this.examDb.logActivity(eventId, 'HAPUS_SEMUA_JADWAL', 'Menghapus seluruh detail jadwal ujian event');
  }

  public getScheduleTemplateExcel(): Uint8Array {
    return generateScheduleExcelTemplateBuffer();
  }

  public previewScheduleExcel(eventId: number, fileBuffer: Uint8Array): ScheduleExcelPreviewResult {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const existingConfigs = this.listSubjectConfigs(eventId);
    return parseAndValidateScheduleExcel(fileBuffer, ev.jenis, existingConfigs);
  }

  public commitScheduleExcelImport(
    eventId: number,
    rows: ScheduleExcelImportRow[],
    replaceExisting: boolean
  ): { importedCount: number } {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const validRows = rows.filter((r) => r.isValid && r.tingkat && r.hari);
    if (validRows.length === 0) {
      throw new Error('Tidak ada baris jadwal valid untuk diimpor.');
    }

    this.db.transaction(() => {
      if (replaceExisting) {
        this.db.prepare('DELETE FROM schedules WHERE event_id = ?').run(eventId);
      }

      const insSch = this.db.prepare(
        `INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const upsertSub = this.db.prepare(
        `INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, tingkat, mata_ujian) DO UPDATE SET
           durasi_default = excluded.durasi_default,
           target_grup = excluded.target_grup,
           target_kelas = excluded.target_kelas`
      );

      for (const r of validRows) {
        const tingkat = r.tingkat!;
        const target = this.normalizeTarget(r.target_grup, r.target_kelas, tingkat);
        const endTime = calculateEndTime(r.waktu_mulai, r.durasi_menit);
        insSch.run(
          eventId,
          r.hari!,
          r.tanggal,
          r.jam_ke,
          r.waktu_mulai,
          endTime,
          tingkat,
          r.mata_ujian.trim(),
          r.durasi_menit,
          target.target_grup,
          target.target_kelas
        );
        upsertSub.run(
          eventId,
          tingkat,
          r.mata_ujian.trim(),
          r.durasi_menit,
          target.target_grup,
          target.target_kelas
        );
      }

      this.examDb.logActivity(
        eventId,
        'IMPORT_JADWAL',
        `Mengimpor ${validRows.length} entri jadwal ujian dari Excel (${replaceExisting ? 'ganti jadwal lama' : 'tambah jadwal'})`
      );
    })();

    return { importedCount: validRows.length };
  }

  // ===================== LOGS & BACKUP =====================

  public listActivityLogs(eventId?: number | null): ActivityLog[] {
    if (eventId) {
      return this.db
        .prepare('SELECT * FROM activity_logs WHERE event_id = ? OR event_id IS NULL ORDER BY id DESC LIMIT 200')
        .all(eventId) as ActivityLog[];
    }
    return this.db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 200').all() as ActivityLog[];
  }

  public listBackupFiles(): BackupFileInfo[] {
    return listBackups(this.examDb);
  }

  public async backupNow(targetPath?: string): Promise<string> {
    return createManualBackup(this.examDb, targetPath);
  }

  public async restoreBackup(sourceDbPath: string): Promise<void> {
    return restoreDatabaseFromFile(this.examDb, sourceDbPath);
  }

  // ===================== EXCEL & PDF EXPORTS =====================

  public getTemplateExcel(eventJenis?: EventJenis): Uint8Array {
    return generateExcelTemplateBuffer(eventJenis);
  }

  public exportEventExcel(eventId: number): Uint8Array {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const students = this.listStudents(eventId);
    const rooms = this.listRooms(eventId);
    const assignments = this.db
      .prepare('SELECT student_id, room_id, meja_no, kursi_no FROM room_assignments WHERE event_id = ?')
      .all(eventId) as Array<{ student_id: number; room_id: number; meja_no: number | null; kursi_no: number | null }>;
    this.examDb.logActivity(eventId, 'EXPORT_EXCEL', `Mengekspor data peserta ke Excel (${students.length} baris)`);
    return exportEventDataToExcel(ev.nama, students, assignments, rooms, ev.jenis);
  }

  private getRoomRosters(eventId: number, roomId?: number): Array<{ room: Room; students: Student[] }> {
    const rooms = this.listRooms(eventId).filter((r) => !roomId || r.id === roomId);
    const students = this.listStudents(eventId);
    const stuMap = new Map(students.map((s) => [s.id, s]));
    const assignments = this.db
      .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
      .all(eventId) as RoomAssignment[];

    const result: Array<{ room: Room; students: Student[] }> = [];
    for (const room of rooms) {
      const rStudents = assignments
        .filter((a) => a.room_id === room.id)
        .map((a) => stuMap.get(a.student_id)!)
        .filter(Boolean);
      if (rStudents.length > 0) {
        result.push({ room, students: rStudents });
      }
    }
    return result;
  }

  private getStudentPhotoBytesMap(eventId: number): Map<number, Uint8Array | null> {
    const students = this.listStudents(eventId);
    const photoCache = new Map<string, Uint8Array | null>();
    const map = new Map<number, Uint8Array | null>();

    for (const s of students) {
      if (!s.foto_path) {
        map.set(s.id, null);
        continue;
      }
      const base = path.basename(s.foto_path);
      if (photoCache.has(base)) {
        map.set(s.id, photoCache.get(base) ?? null);
        continue;
      }
      const full = path.join(this.examDb.photosDir, base);
      let bytes: Uint8Array | null = null;
      if (fs.existsSync(full)) {
        try {
          bytes = new Uint8Array(fs.readFileSync(full));
        } catch {
          bytes = null;
        }
      }
      photoCache.set(base, bytes);
      map.set(s.id, bytes);
    }

    return map;
  }

  public async generateKartuPdf(
    eventId: number,
    filter: { mode: 'all' | 'room' | 'class'; roomId?: number; kelas?: string }
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const schedules = this.listSchedules(eventId);
    const students = this.listStudents(eventId);
    const rooms = this.listRooms(eventId);
    const roomMap = new Map(rooms.map((r) => [r.id, r.nama]));
    const assignments = this.db
      .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
      .all(eventId) as RoomAssignment[];
    const assignMap = new Map(assignments.map((a) => [a.student_id, a.room_id]));

    let filtered = students;
    if (filter.mode === 'room' && filter.roomId) {
      filtered = students.filter((s) => assignMap.get(s.id) === filter.roomId);
    } else if (filter.mode === 'class' && filter.kelas) {
      filtered = students.filter((s) => s.kelas === filter.kelas);
    }

    const specialClasses = this.listClassSettingsRaw(eventId)
      .filter((c) => c.is_khusus === 1)
      .map((c) => c.kelas);

    const photoMap = this.getStudentPhotoBytesMap(eventId);

    const items: StudentCardInput[] = filtered.map((s) => {
      const rId = assignMap.get(s.id);
      return {
        student: s,
        roomName: rId ? (roomMap.get(rId) ?? 'Belum Diatur') : 'Belum Diatur',
        photoBytes: photoMap.get(s.id) ?? null,
      };
    });

    const bytes = await generateKartuPesertaPdf({
      event: ev,
      school,
      items,
      schedules,
      specialClasses,
      assets: this.getPdfAssets(),
    });
    this.examDb.logActivity(eventId, 'CETAK_KARTU', `Mencetak PDF Kartu Peserta (${items.length} kartu)`);
    return bytes;
  }

  public async generateLabelSoalPdfForEvent(
    eventId: number,
    roomId?: number,
    colorOpts?: { bgHeader?: string; bgAccent?: string }
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = {
      ...this.getSchoolSettings(),
      ...(colorOpts?.bgHeader ? { label_bg_header: colorOpts.bgHeader } : {}),
      ...(colorOpts?.bgAccent ? { label_bg_accent: colorOpts.bgAccent } : {}),
    };
    const schedules = this.listSchedules(eventId);
    const rosters = this.getRoomRosters(eventId, roomId);
    const specialSet = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );

    // Group schedules by (tanggal, jam_ke, waktu_mulai, waktu_selesai) so non-uniform times keep separate labels
    const slotMap = new Map<
      string,
      { hari: string; tanggal: string; jamKe: number; waktuMulai: string; waktuSelesai: string; entries: Schedule[] }
    >();
    for (const sc of schedules) {
      const key = `${sc.tanggal}|${sc.jam_ke}|${sc.waktu_mulai}|${sc.waktu_selesai}`;
      const cur = slotMap.get(key) ?? {
        hari: sc.hari,
        tanggal: sc.tanggal,
        jamKe: sc.jam_ke,
        waktuMulai: sc.waktu_mulai,
        waktuSelesai: sc.waktu_selesai,
        entries: [],
      };
      cur.entries.push(sc);
      slotMap.set(key, cur);
    }

    const items: SoalLabelItem[] = [];
    for (const slot of Array.from(slotMap.values()).sort(
      (a, b) =>
        a.tanggal.localeCompare(b.tanggal) ||
        a.jamKe - b.jamKe ||
        a.waktuMulai.localeCompare(b.waktuMulai)
    )) {
      for (const { room, students } of rosters) {
        const applicable = slot.entries.filter((sc) =>
          students.some((st) =>
            doesTargetApplyToStudent(sc.target_grup, sc.target_kelas, sc.tingkat, st, specialSet)
          )
        );
        if (applicable.length === 0) continue;

        const classCountsMap = new Map<string, number>();
        for (const s of students) {
          classCountsMap.set(s.kelas, (classCountsMap.get(s.kelas) ?? 0) + 1);
        }
        const classCounts = Array.from(classCountsMap.entries())
          .sort((a, b) => compareKelas(a[0], b[0]))
          .map(([kelas, count]) => ({ kelas, count }));

        const subjectsByTingkat = [...applicable]
          .sort((a, b) => a.tingkat - b.tingkat || a.id - b.id)
          .map((sc) => ({
            tingkat: sc.tingkat,
            mataUjian: sc.mata_ujian,
            targetLabel:
              sc.target_grup && sc.target_grup !== 'SEMUA'
                ? formatTargetLabel(sc.target_grup, sc.target_kelas)
                : undefined,
          }));

        items.push({
          room,
          classCounts,
          totalPeserta: students.length,
          hari: slot.hari,
          tanggal: slot.tanggal,
          jamKe: slot.jamKe,
          waktu: slot.waktuMulai && slot.waktuSelesai ? `${slot.waktuMulai} - ${slot.waktuSelesai}` : '-',
          subjectsByTingkat,
        });
      }
    }

    const bytes = await generateLabelSoalPdf({ event: ev, school, items });
    this.examDb.logActivity(eventId, 'CETAK_LABEL_SOAL', `Mencetak PDF Label Soal (${items.length} label)`);
    return bytes;
  }

  public async generateLabelLjkPdfForEvent(
    eventId: number,
    roomId?: number,
    colorOpts?: { bgHeader?: string; bgAccent?: string }
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = {
      ...this.getSchoolSettings(),
      ...(colorOpts?.bgHeader ? { label_bg_header: colorOpts.bgHeader } : {}),
      ...(colorOpts?.bgAccent ? { label_bg_accent: colorOpts.bgAccent } : {}),
    };
    const rosters = this.getRoomRosters(eventId, roomId);

    const items: RoomLabelInfo[] = rosters.map(({ room, students }) => {
      const classCountsMap = new Map<string, number>();
      for (const s of students) {
        classCountsMap.set(s.kelas, (classCountsMap.get(s.kelas) ?? 0) + 1);
      }
      return {
        room,
        classCounts: Array.from(classCountsMap.entries())
          .sort((a, b) => compareKelas(a[0], b[0]))
          .map(([kelas, count]) => ({ kelas, count })),
        totalPeserta: students.length,
      };
    });

    const bytes = await generateLabelLjkPdf({ event: ev, school, items });
    this.examDb.logActivity(eventId, 'CETAK_LABEL_LJK', `Mencetak PDF Label Amplop LJK (${items.length} label)`);
    return bytes;
  }

  public async generateDaftarPesertaPdfForEvent(eventId: number, roomId?: number): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const rosters = this.getRoomRosters(eventId, roomId);
    const bytes = await generateDaftarPesertaPdf({
      event: ev,
      school,
      rooms: rosters,
      assets: this.getPdfAssets(),
    });
    this.examDb.logActivity(eventId, 'CETAK_DAFTAR_PESERTA', `Mencetak PDF Daftar Peserta (${rosters.length} ruangan)`);
    return bytes;
  }

  private buildDaftarHadirJamSessions(
    eventId: number,
    roomId?: number,
    filter?: { hari?: string; tanggal?: string; jamKe?: number }
  ): DaftarHadirSessionInput[] {
    const rosters = this.getRoomRosters(eventId, roomId);
    const specialSet = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );
    const allSchedules = [...this.listSchedules(eventId)].sort(
      (a, b) => a.tanggal.localeCompare(b.tanggal) || a.jam_ke - b.jam_ke || a.tingkat - b.tingkat
    );

    const filterHari = (filter?.hari ?? '').trim().toLowerCase();
    const filterTgl = (filter?.tanggal ?? '').trim();
    const filterJam = filter?.jamKe;

    const slotMap = new Map<string, Schedule[]>();
    for (const sc of allSchedules) {
      if (filterTgl && sc.tanggal !== filterTgl) continue;
      if (!filterTgl && filterHari && sc.hari.toLowerCase() !== filterHari) continue;
      if (filterJam !== undefined && sc.jam_ke !== filterJam) continue;

      const key = `${sc.tanggal}|${sc.hari}|${sc.jam_ke}`;
      const list = slotMap.get(key) ?? [];
      list.push(sc);
      slotMap.set(key, list);
    }

    const sessions: DaftarHadirSessionInput[] = [];
    for (const slotSchedules of slotMap.values()) {
      const first = slotSchedules[0];
      const slotRooms: RoomRosterInput[] = [];

      for (const r of rosters) {
        const eligibleStudents = r.students.filter((st) =>
          slotSchedules.some((s) =>
            doesTargetApplyToStudent(s.target_grup, s.target_kelas, s.tingkat, st, specialSet)
          )
        );
        if (eligibleStudents.length === 0) continue;

        const roomSubjects = Array.from(
          new Set(
            slotSchedules
              .filter((s) =>
                eligibleStudents.some((st) =>
                  doesTargetApplyToStudent(s.target_grup, s.target_kelas, s.tingkat, st, specialSet)
                )
              )
              .map((s) => s.mata_ujian.trim())
              .filter(Boolean)
          )
        );

        slotRooms.push({
          room: r.room,
          students: eligibleStudents,
          mataUjianLabel: roomSubjects.join(', '),
        });
      }

      if (slotRooms.length === 0) continue;

      const starts = slotSchedules.map((s) => s.waktu_mulai).filter(Boolean).sort();
      const ends = slotSchedules.map((s) => s.waktu_selesai).filter(Boolean).sort();
      const waktu =
        starts.length > 0 && ends.length > 0 ? `${starts[0]}-${ends[ends.length - 1]}` : '';
      const slotSubjects = Array.from(new Set(slotSchedules.map((s) => s.mata_ujian.trim()).filter(Boolean)));

      sessions.push({
        hari: first.hari,
        tanggal: first.tanggal,
        jamKe: first.jam_ke,
        waktu,
        mataUjianLabel: slotSubjects.join(', '),
        rooms: slotRooms,
      });
    }

    return sessions;
  }

  public async generateDaftarHadirPdfForEvent(
    eventId: number,
    hari = '',
    tanggal = '',
    roomId?: number,
    options?: { mode?: 'kosong' | 'semua'; jamKe?: number }
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const rosters = this.getRoomRosters(eventId, roomId);
    const cleanHari = (hari ?? '').trim();
    const cleanTanggal = (tanggal ?? '').trim();
    const hasDateOrDay = Boolean(cleanHari || cleanTanggal);

    const requestedMode =
      options?.mode ?? (hasDateOrDay || options?.jamKe !== undefined ? 'semua' : 'kosong');

    if (requestedMode === 'kosong') {
      const bytes = await generateDaftarHadirPdf({
        event: ev,
        school,
        rooms: rosters,
        hari: '',
        tanggal: '',
        assets: this.getPdfAssets(),
      });
      this.examDb.logActivity(
        eventId,
        'CETAK_DAFTAR_HADIR',
        `Mencetak PDF Daftar Hadir Kosong (Manual) (${rosters.length} ruangan)`
      );
      return bytes;
    }

    const sessions = this.buildDaftarHadirJamSessions(
      eventId,
      roomId,
      hasDateOrDay || options?.jamKe !== undefined
        ? { hari: cleanHari, tanggal: cleanTanggal, jamKe: options?.jamKe }
        : undefined
    );

    if (sessions.length === 0) {
      throw new Error('Jadwal ujian belum diatur atau belum ada peserta terdaftar pada jam/hari tersebut.');
    }

    const bytes = await generateDaftarHadirPdf({
      event: ev,
      school,
      sessions,
      assets: this.getPdfAssets(),
    });
    const totalPagesScope =
      sessions.length === 1
        ? `${sessions[0].hari} (${sessions[0].tanggal}) Jam ke-${sessions[0].jamKe}`
        : `Semua Hari & Jam (${sessions.length} sesi)`;
    this.examDb.logActivity(
      eventId,
      'CETAK_DAFTAR_HADIR',
      `Mencetak PDF Daftar Hadir ${totalPagesScope}`
    );
    return bytes;
  }

  public async generateNomorMejaPdfForEvent(eventId: number, roomId?: number): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const plans = this.getRoomSeatingPlans(eventId, roomId);
    const school = this.getSchoolSettings();
    const assets = this.getPdfAssets();
    const photoMap = this.getStudentPhotoBytesMap(eventId);
    const bytes = await generateNomorMejaPdf({
      event: ev,
      plans,
      school,
      assets,
      photoMap,
    });
    this.examDb.logActivity(eventId, 'CETAK_NOMOR_MEJA', `Mencetak PDF Label Nomor Meja (${plans.length} ruangan)`);
    return bytes;
  }

  public async generateDenahPdfForEvent(eventId: number, roomId?: number): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const plans = this.getRoomSeatingPlans(eventId, roomId);
    const photoMap = ev.jenis === 'ASAJ' ? this.getStudentPhotoBytesMap(eventId) : undefined;
    const bytes = await generateDenahRuanganPdf({ event: ev, school, plans, photoMap });
    this.examDb.logActivity(eventId, 'CETAK_DENAH', `Mencetak PDF Denah Tempat Duduk (${plans.length} ruangan)`);
    return bytes;
  }

  public async generateBeritaAcaraPdfForEvent(eventId: number): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const assets = this.getPdfAssets();
    const bytes = await generateBeritaAcaraPdf({ event: ev, school, assets });
    this.examDb.logActivity(eventId, 'CETAK_BERITA_ACARA', `Mencetak PDF Berita Acara (${ev.jenis} TA ${ev.tahun_ajaran})`);
    return bytes;
  }

  public async generateLjkPdfForEvent(
    eventId: number,
    options?: { soalCount?: 20 | 40 }
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const assets = this.getPdfAssets();
    const soalCount: 20 | 40 =
      options?.soalCount === 20 || options?.soalCount === 40
        ? options.soalCount
        : ev.jenis === 'ASTS'
        ? 20
        : 40;
    const bytes = await generateLjkPdf({ event: ev, school, assets, soalCount });
    this.examDb.logActivity(
      eventId,
      'CETAK_LJK',
      `Mencetak PDF LJK Exam Reader (${ev.jenis} TA ${ev.tahun_ajaran}, ${soalCount} soal PG)`
    );
    return bytes;
  }

  public async generatePanduanPdf(): Promise<Uint8Array> {
    return generatePanduanPanitiaPdf();
  }

  public getSkenarioMatrix(eventId: number): SkenarioMatrix {
    const students = this.listStudents(eventId);
    const rooms = this.listRooms(eventId);
    const distribution = this.getSavedDistributionReport(eventId);
    const specialClasses = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );
    return buildSkenarioMatrix({ students, rooms, distribution, specialClasses });
  }

  public exportSkenarioExcel(eventId: number): Uint8Array {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const matrix = this.getSkenarioMatrix(eventId);
    const title = `SKENARIO PEMBAGIAN RUANG ${ev.jenis} ${ev.semester.toUpperCase()} T.P ${ev.tahun_ajaran}`;
    this.examDb.logActivity(eventId, 'EXPORT_SKENARIO_EXCEL', `Mengekspor Rekap Skenario Ruang ke Excel`);
    return exportSkenarioMatrixToExcel(ev.nama, title, matrix);
  }

  public async generateSkenarioPdfForEvent(
    eventId: number,
    mode: 'detail-lp' | 'ringkas'
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const school = this.getSchoolSettings();
    const matrix = this.getSkenarioMatrix(eventId);
    const bytes = await generateSkenarioPdf({ event: ev, school, matrix, mode });
    this.examDb.logActivity(
      eventId,
      'CETAK_SKENARIO',
      `Mencetak PDF Rekap Skenario Ruang (${mode === 'detail-lp' ? 'Detail L/P' : 'Ringkas'})`
    );
    return bytes;
  }

  public exportArchiveWorkbookExcel(eventId: number): Uint8Array {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');
    const students = this.listStudents(eventId);
    const rooms = this.listRooms(eventId);
    const assignments = this.db
      .prepare('SELECT student_id, room_id, meja_no, kursi_no FROM room_assignments WHERE event_id = ?')
      .all(eventId) as Array<{
      student_id: number;
      room_id: number;
      meja_no: number | null;
      kursi_no: number | null;
    }>;
    const matrix = this.getSkenarioMatrix(eventId);
    const skenarioTitle = `SKENARIO PEMBAGIAN RUANG ${ev.jenis} ${ev.semester.toUpperCase()} T.P ${ev.tahun_ajaran}`;
    this.examDb.logActivity(
      eventId,
      'EXPORT_ARSIP_EXCEL',
      'Mengekspor Excel Arsip (Data Peserta + Skenario Detail L+P + Skenario Ringkas)'
    );
    return exportArchiveWorkbookToExcel({
      eventName: ev.nama,
      skenarioTitle,
      students,
      rooms,
      assignments,
      matrix,
    });
  }

  public async generateAllDocumentsZipForEvent(
    eventId: number,
    colorOpts?: { bgHeader?: string; bgAccent?: string }
  ): Promise<Uint8Array> {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const students = this.listStudents(eventId);
    const rosters = this.getRoomRosters(eventId);
    const schedules = this.listSchedules(eventId);
    const plans = this.getRoomSeatingPlans(eventId);
    const distribution = this.getSavedDistributionReport(eventId);

    const zip = new AdmZip();
    let addedCount = 0;
    const addFile = (entryName: string, bytes: Uint8Array) => {
      zip.addFile(entryName, Buffer.from(bytes));
      addedCount++;
    };

    if (students.length > 0) {
      const arsipExcelBytes = this.exportArchiveWorkbookExcel(eventId);
      addFile(`00_Arsip_Data_dan_Skenario_${ev.jenis}.xlsx`, arsipExcelBytes);

      const kartuBytes = await this.generateKartuPdf(eventId, { mode: 'all' });
      addFile(`01_Kartu_Peserta_${ev.jenis}.pdf`, kartuBytes);
    }

    if (rosters.length > 0 && schedules.length > 0) {
      const soalBytes = await this.generateLabelSoalPdfForEvent(eventId, undefined, colorOpts);
      addFile(`02_Label_Amplop_Soal_${ev.jenis}.pdf`, soalBytes);
    }

    if (rosters.length > 0) {
      const ljkBytes = await this.generateLabelLjkPdfForEvent(eventId, undefined, colorOpts);
      addFile(`03_Label_Amplop_LJK_${ev.jenis}.pdf`, ljkBytes);

      const pesertaBytes = await this.generateDaftarPesertaPdfForEvent(eventId);
      addFile(`04_Daftar_Peserta_Ruangan_${ev.jenis}.pdf`, pesertaBytes);

      const hadirKosongBytes = await this.generateDaftarHadirPdfForEvent(eventId, '', '', undefined, {
        mode: 'kosong',
      });
      addFile(`05_Daftar_Hadir/Daftar_Hadir_Kosong_Manual_${ev.jenis}.pdf`, hadirKosongBytes);

      const jamSessions = this.buildDaftarHadirJamSessions(eventId);
      const school = this.getSchoolSettings();
      const assets = this.getPdfAssets();
      for (let i = 0; i < jamSessions.length; i++) {
        const sess = jamSessions[i];
        const safeHari = sess.hari.replace(/[^a-zA-Z0-9_-]/g, '');
        const safeTgl = sess.tanggal.replace(/[^0-9-]/g, '');
        const jamNum = sess.jamKe ?? 1;
        const hadirJamBytes = await generateDaftarHadirPdf({
          event: ev,
          school,
          sessions: [sess],
          assets,
        });
        addFile(
          `05_Daftar_Hadir/Daftar_Hadir_${String(i + 1).padStart(2, '0')}_${safeHari}_${safeTgl}_Jam_${jamNum}.pdf`,
          hadirJamBytes
        );
      }
    }

    if (plans.length > 0) {
      const mejaBytes = await this.generateNomorMejaPdfForEvent(eventId);
      addFile(`06_Nomor_Meja_${ev.jenis}.pdf`, mejaBytes);

      const denahBytes = await this.generateDenahPdfForEvent(eventId);
      addFile(`07_Denah_Tempat_Duduk_${ev.jenis}.pdf`, denahBytes);
    }

    if (distribution) {
      const skenDetailBytes = await this.generateSkenarioPdfForEvent(eventId, 'detail-lp');
      addFile(`08_Skenario_Detail_LP_${ev.jenis}.pdf`, skenDetailBytes);

      const skenRingkasBytes = await this.generateSkenarioPdfForEvent(eventId, 'ringkas');
      addFile(`09_Skenario_Ringkas_${ev.jenis}.pdf`, skenRingkasBytes);
    }

    const beritaAcaraBytes = await this.generateBeritaAcaraPdfForEvent(eventId);
    addFile(`10_Berita_Acara_${ev.jenis}.pdf`, beritaAcaraBytes);

    const ljkExamBytes = await this.generateLjkPdfForEvent(eventId);
    addFile(`11_LJK_${ev.jenis}.pdf`, ljkExamBytes);

    if (addedCount === 0) {
      throw new Error('Belum ada data peserta, ruangan, atau jadwal yang siap dicetak.');
    }

    this.examDb.logActivity(
      eventId,
      'CETAK_MASSAL_ZIP',
      `Mengunduh bundel arsip dokumen (${addedCount} file PDF & Excel dalam ZIP)`
    );
    return new Uint8Array(zip.toBuffer());
  }

  public createSkenarioPresetEvent(): ExamEvent {
    const classSpecs: Array<{ kelas: string; tingkat: Tingkat; isKhusus: boolean; countL: number; countP: number }> = [
      { kelas: '7A', tingkat: 7, isKhusus: false, countL: 24, countP: 16 },
      { kelas: '7B', tingkat: 7, isKhusus: false, countL: 18, countP: 13 },
      { kelas: '7C', tingkat: 7, isKhusus: false, countL: 19, countP: 11 },
      { kelas: '7D', tingkat: 7, isKhusus: false, countL: 24, countP: 16 },
      { kelas: '7E', tingkat: 7, isKhusus: false, countL: 24, countP: 15 },
      { kelas: '7F', tingkat: 7, isKhusus: false, countL: 24, countP: 16 },
      { kelas: '7G', tingkat: 7, isKhusus: false, countL: 24, countP: 16 },
      { kelas: '7H', tingkat: 7, isKhusus: true, countL: 25, countP: 0 },
      { kelas: '7I', tingkat: 7, isKhusus: true, countL: 12, countP: 14 },
      { kelas: '8A', tingkat: 8, isKhusus: false, countL: 18, countP: 16 },
      { kelas: '8B', tingkat: 8, isKhusus: false, countL: 17, countP: 16 },
      { kelas: '8C', tingkat: 8, isKhusus: false, countL: 18, countP: 16 },
      { kelas: '8D', tingkat: 8, isKhusus: false, countL: 18, countP: 14 },
      { kelas: '8E', tingkat: 8, isKhusus: false, countL: 18, countP: 14 },
      { kelas: '8F', tingkat: 8, isKhusus: false, countL: 18, countP: 14 },
      { kelas: '8G', tingkat: 8, isKhusus: false, countL: 19, countP: 15 },
      { kelas: '8H', tingkat: 8, isKhusus: true, countL: 21, countP: 26 },
      { kelas: '9A', tingkat: 9, isKhusus: false, countL: 18, countP: 18 },
      { kelas: '9B', tingkat: 9, isKhusus: false, countL: 16, countP: 18 },
      { kelas: '9C', tingkat: 9, isKhusus: false, countL: 18, countP: 18 },
      { kelas: '9D', tingkat: 9, isKhusus: false, countL: 18, countP: 18 },
      { kelas: '9E', tingkat: 9, isKhusus: false, countL: 20, countP: 16 },
      { kelas: '9F', tingkat: 9, isKhusus: false, countL: 20, countP: 16 },
      { kelas: '9G', tingkat: 9, isKhusus: false, countL: 19, countP: 16 },
      { kelas: '9H', tingkat: 9, isKhusus: true, countL: 30, countP: 10 },
    ];

    const roomCaps = [
      34, 35, 34, 33, 32, 32, 35, 34, 36, 36,
      36, 31, 36, 34, 34, 40, 31, 40, 38, 40,
      39, 25, 26, 47, 40,
    ];

    const firstNamesL = [
      'Ahmad', 'Bagas', 'Cahyo', 'Dimas', 'Eko', 'Fajar', 'Galih', 'Hendra',
      'Irfan', 'Joko', 'Kurnia', 'Lukman', 'Maulana', 'Naufal', 'Omar', 'Pratama',
      'Rafi', 'Satria', 'Taufik', 'Wahyu', 'Yusuf', 'Zaky',
    ];
    const firstNamesP = [
      'Aisyah', 'Bunga', 'Citra', 'Dewi', 'Eka', 'Fitri', 'Gita', 'Hana',
      'Indah', 'Jelita', 'Kartika', 'Lestari', 'Maya', 'Nadia', 'Putri', 'Rahma',
      'Sari', 'Tiara', 'Umi', 'Vina', 'Wulan', 'Zahra',
    ];
    const lastNames = [
      'Pratama', 'Saputra', 'Wijaya', 'Hidayat', 'Kusuma', 'Permana', 'Nugroho',
      'Santoso', 'Ramadhan', 'Utami', 'Rahayu', 'Wibowo', 'Setiawan', 'Puspita',
    ];

    const eventId = this.db.transaction(() => {
      const evInfo = this.db
        .prepare(
          `INSERT INTO events (nama, jenis, tahun_ajaran, semester, tanggal_mulai, tanggal_selesai, status, distribution_seed)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'Simulasi Skenario ASAS Ganjil (878 Peserta)',
          'ASAS',
          '2026/2027',
          'Ganjil',
          '2026-12-07',
          '2026-12-11',
          'Aktif',
          202612
        );
      const newEventId = Number(evInfo.lastInsertRowid);

      const insStu = this.db.prepare(
        `INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`
      );
      const insCls = this.db.prepare(
        'INSERT INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, ?)'
      );

      let seq = 1;
      for (const cfg of classSpecs) {
        insCls.run(newEventId, cfg.kelas, cfg.isKhusus ? 1 : 0);
        for (let i = 0; i < cfg.countL; i++) {
          const fn = firstNamesL[(seq + i) % firstNamesL.length];
          const ln = lastNames[(seq * 3 + i) % lastNames.length];
          const nisn = `00${cfg.tingkat}${String(200000 + seq).slice(-7)}`;
          const nipd = `${26 - (9 - cfg.tingkat)}${String(seq).padStart(4, '0')}`;
          insStu.run(newEventId, seq, nisn, nipd, `${fn} ${ln} ${cfg.kelas}`, 'L', cfg.kelas, cfg.tingkat);
          seq++;
        }
        for (let i = 0; i < cfg.countP; i++) {
          const fn = firstNamesP[(seq + i) % firstNamesP.length];
          const ln = lastNames[(seq * 5 + i) % lastNames.length];
          const nisn = `00${cfg.tingkat}${String(200000 + seq).slice(-7)}`;
          const nipd = `${26 - (9 - cfg.tingkat)}${String(seq).padStart(4, '0')}`;
          insStu.run(newEventId, seq, nisn, nipd, `${fn} ${ln} ${cfg.kelas}`, 'P', cfg.kelas, cfg.tingkat);
          seq++;
        }
      }

      const allStudents = this.listStudents(newEventId);
      const specialSet = new Set(classSpecs.filter((c) => c.isKhusus).map((c) => c.kelas));
      const numbered = generateParticipantNumbers(allStudents, specialSet);
      const updNum = this.db.prepare('UPDATE students SET nomor_peserta = ? WHERE id = ?');
      for (const n of numbered) {
        updNum.run(n.nomor_peserta, n.id);
      }

      const insRoom = this.db.prepare(
        'INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)'
      );
      roomCaps.forEach((cap, idx) => {
        insRoom.run(newEventId, `Ruang ${String(idx + 1).padStart(2, '0')}`, cap, idx + 1);
      });

      return newEventId;
    })();

    this.executeDistribution(eventId, 202612, false);
    this.examDb.logActivity(
      eventId,
      'SIMULASI_SKENARIO',
      'Membuat simulasi skenario 878 peserta, 25 kelas (7H, 7I, 8H, 9H Santri), dan 25 ruangan.'
    );
    return this.getEventById(eventId)!;
  }

  // ===================== KARTU UJIAN PRAKTIK (KELAS 9) =====================

  public static readonly DEFAULT_PRAKTIK_SUBJECTS: string[] = [
    'PKKa',
    'Ilmu Pengetahuan Alam',
    'Ilmu Pengetahuan Islam',
    'PJOK',
    'BTA',
    'Bahasa Indonesia',
    'Bahasa Inggris',
    'Informatika',
    'SBKP',
  ];

  private getDefaultPraktikConfig(): PraktikConfig {
    const school = this.getSchoolSettings();
    const events = this.listEvents();
    const asajEvent = events.find((e) => e.jenis === 'ASAJ') ?? events[0];
    return {
      tahunAjaran: asajEvent?.tahun_ajaran || '2025 - 2026',
      lokasiPengesahan: school.lokasi_pengesahan || 'Bogor',
      tanggalPengesahan: school.tanggal_pengesahan || new Date().toISOString().slice(0, 10),
      subjects: [...ExamService.DEFAULT_PRAKTIK_SUBJECTS],
    };
  }

  public getPraktikConfig(): PraktikConfig {
    const fallback = this.getDefaultPraktikConfig();
    const row = this.db
      .prepare("SELECT value FROM app_meta WHERE key = 'praktik_config'")
      .get() as { value: string } | undefined;
    if (!row?.value) return fallback;
    try {
      const parsed = JSON.parse(row.value) as Partial<PraktikConfig>;
      const subjects = Array.isArray(parsed.subjects)
        ? parsed.subjects.map((s) => String(s ?? '').trim()).filter(Boolean)
        : fallback.subjects;
      return {
        tahunAjaran:
          typeof parsed.tahunAjaran === 'string' && parsed.tahunAjaran.trim()
            ? parsed.tahunAjaran.trim()
            : fallback.tahunAjaran,
        lokasiPengesahan:
          typeof parsed.lokasiPengesahan === 'string'
            ? parsed.lokasiPengesahan.trim()
            : fallback.lokasiPengesahan,
        tanggalPengesahan:
          typeof parsed.tanggalPengesahan === 'string' && parsed.tanggalPengesahan.trim()
            ? parsed.tanggalPengesahan.trim()
            : fallback.tanggalPengesahan,
        subjects,
      };
    } catch {
      return fallback;
    }
  }

  public savePraktikConfig(input: Partial<PraktikConfig>): PraktikConfig {
    const current = this.getPraktikConfig();
    const subjects = Array.isArray(input.subjects)
      ? input.subjects.map((s) => String(s ?? '').trim()).filter(Boolean)
      : current.subjects;

    const next: PraktikConfig = {
      tahunAjaran:
        input.tahunAjaran !== undefined
          ? String(input.tahunAjaran ?? '').trim() || current.tahunAjaran
          : current.tahunAjaran,
      lokasiPengesahan:
        input.lokasiPengesahan !== undefined
          ? String(input.lokasiPengesahan ?? '').trim()
          : current.lokasiPengesahan,
      tanggalPengesahan:
        input.tanggalPengesahan !== undefined
          ? String(input.tanggalPengesahan ?? '').trim()
          : current.tanggalPengesahan,
      subjects,
    };

    this.db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('praktik_config', ?)")
      .run(JSON.stringify(next));
    this.examDb.logActivity(
      null,
      'SIMPAN_PRAKTIK_CONFIG',
      `Menyimpan pengaturan Kartu Ujian Praktik (${next.subjects.length} mapel)`
    );
    return next;
  }

  public listPraktikImportedStudents(): PraktikImportedStudent[] {
    const rows = this.db
      .prepare('SELECT * FROM praktik_students ORDER BY kelas ASC, nama ASC, id ASC')
      .all() as PraktikImportedStudent[];
    return rows.sort(
      (a, b) =>
        compareKelas(a.kelas, b.kelas) ||
        a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) ||
        a.id - b.id
    );
  }

  public listPraktikEventSources(): PraktikEventSourceInfo[] {
    const events = this.listEvents();
    const out: PraktikEventSourceInfo[] = [];
    for (const ev of events) {
      const grade9 = this.db
        .prepare('SELECT kelas FROM students WHERE event_id = ? AND tingkat = 9')
        .all(ev.id) as Array<{ kelas: string }>;
      if (grade9.length === 0) continue;
      const classes = Array.from(new Set(grade9.map((r) => r.kelas))).sort(compareKelas);
      out.push({
        eventId: ev.id,
        nama: ev.nama,
        jenis: ev.jenis,
        tahun_ajaran: ev.tahun_ajaran,
        grade9Count: grade9.length,
        classes,
      });
    }
    return out;
  }

  public getPraktikState(): PraktikDataState {
    const masterGrade9 = this.listMasterStudents().filter((s) => s.tingkat === 9);
    const masterGrade9Classes = Array.from(new Set(masterGrade9.map((s) => s.kelas))).sort(compareKelas);
    return {
      config: this.getPraktikConfig(),
      eventSources: this.listPraktikEventSources(),
      importedStudents: this.listPraktikImportedStudents(),
      masterGrade9Count: masterGrade9.length,
      masterGrade9Classes,
      defaultSubjects: [...ExamService.DEFAULT_PRAKTIK_SUBJECTS],
    };
  }

  public previewPraktikExcel(fileBuffer: Uint8Array, replaceExisting = true): ExcelPreviewResult {
    const existingAsStudents: Student[] = this.listPraktikImportedStudents().map((s) => ({
      ...s,
      event_id: 0,
      tingkat: 9,
      foto_path: '',
    }));
    // Validasi ketat Kelas 9 menggunakan aturan ASAJ
    return parseAndValidateExcel(fileBuffer, 'ASAJ', existingAsStudents, replaceExisting);
  }

  public commitPraktikExcelImport(
    validRows: ExcelImportRow[],
    replaceExisting = true
  ): { importedCount: number } {
    const rowsToInsert = validRows.filter((r) => r.isValid && r.jk && r.tingkat === 9);

    this.db.transaction(() => {
      if (replaceExisting) {
        this.db.prepare('DELETE FROM praktik_students').run();
      }
      const ins = this.db.prepare(
        `INSERT INTO praktik_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tempat_lahir, tanggal_lahir)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of rowsToInsert) {
        const cleanNp = r.nomor_peserta && r.nomor_peserta.trim() ? r.nomor_peserta.trim() : null;
        ins.run(
          r.nomor_urut_excel,
          r.nisn,
          r.nipd,
          r.nama,
          r.jk,
          r.kelas,
          cleanNp,
          (r.tempat_lahir ?? '').trim(),
          (r.tanggal_lahir ?? '').trim()
        );
      }
      this.examDb.logActivity(
        null,
        'IMPORT_PRAKTIK_KELAS9',
        `Mengimpor ${rowsToInsert.length} peserta Kelas 9 untuk Kartu Ujian Praktik`
      );
    })();

    return { importedCount: rowsToInsert.length };
  }

  public clearPraktikStudents(): void {
    this.db.prepare('DELETE FROM praktik_students').run();
    this.examDb.logActivity(
      null,
      'HAPUS_PRAKTIK_KELAS9',
      'Menghapus data peserta Kelas 9 hasil import Ujian Praktik'
    );
  }

  public generatePraktikNumbers(config?: {
    kodeProvinsi?: string;
    kodeKabupaten?: string;
    kodeSekolah?: string;
  }): { count: number } {
    const imported = this.listPraktikImportedStudents();
    if (imported.length === 0) {
      throw new Error('Belum ada data peserta Kelas 9 pada modul Ujian Praktik.');
    }
    const school = this.getSchoolSettings();
    const asStudents: Student[] = imported.map((s) => ({
      ...s,
      event_id: 0,
      tingkat: 9,
      foto_path: '',
    }));
    const generated = generateAsajParticipantNumbers(asStudents, new Set<string>(), {
      kodeProvinsi: config?.kodeProvinsi ?? school.kode_provinsi,
      kodeKabupaten: config?.kodeKabupaten ?? school.kode_kabupaten,
      kodeSekolah: config?.kodeSekolah ?? school.kode_sekolah,
    });
    const upd = this.db.prepare('UPDATE praktik_students SET nomor_peserta = ? WHERE id = ?');
    this.db.transaction(() => {
      for (const item of generated) {
        upd.run(item.nomor_peserta, item.id);
      }
    })();
    this.examDb.logActivity(
      null,
      'GENERATE_NOMOR_PRAKTIK',
      `Generate Nomor Peserta US Praktik untuk ${generated.length} siswa Kelas 9`
    );
    return { count: generated.length };
  }

  public async generateKartuPraktikPdfForModule(options: {
    sourceType: 'event' | 'imported' | 'master';
    eventId?: number;
    kelasFilter?: string;
  }): Promise<Uint8Array> {
    const config = this.getPraktikConfig();
    if (config.subjects.length === 0) {
      throw new Error('Daftar mata pelajaran ujian praktik belum diatur.');
    }

    let rawStudents: Array<Pick<Student, 'nama' | 'kelas' | 'nisn' | 'nipd' | 'nomor_peserta'>> = [];
    if (options.sourceType === 'imported') {
      rawStudents = this.listPraktikImportedStudents();
    } else if (options.sourceType === 'master') {
      const master9 = this.listMasterStudents().filter((s) => s.tingkat === 9);
      // Coba cocokan nomor_peserta dari event ASAJ (jika ada) berdasarkan NISN agar nomor ujian terisi otomatis
      const asajEvent = this.listEvents().find((e) => e.jenis === 'ASAJ');
      const asajNumByNisn = new Map<string, string>();
      if (asajEvent) {
        for (const st of this.listStudents(asajEvent.id)) {
          if (st.nisn && st.nomor_peserta) {
            asajNumByNisn.set(st.nisn.trim(), st.nomor_peserta);
          }
        }
      }
      rawStudents = master9.map((m) => ({
        nama: m.nama,
        kelas: m.kelas,
        nisn: m.nisn,
        nipd: m.nipd,
        nomor_peserta: (m.nisn && asajNumByNisn.get(m.nisn.trim())) || null,
      }));
    } else {
      const targetEventId = options.eventId ?? this.listPraktikEventSources()[0]?.eventId;
      if (!targetEventId) {
        throw new Error('Belum ada event di database yang memiliki peserta Kelas 9.');
      }
      rawStudents = this.listStudents(targetEventId).filter((s) => s.tingkat === 9);
    }

    const cleanKelas = (options.kelasFilter ?? '').trim().toUpperCase();
    const filtered = cleanKelas && cleanKelas !== 'SEMUA'
      ? rawStudents.filter((s) => s.kelas.trim().toUpperCase() === cleanKelas)
      : rawStudents;

    if (filtered.length === 0) {
      throw new Error('Tidak ada peserta Kelas 9 yang sesuai dengan sumber/filter terpilih.');
    }

    const sorted = [...filtered].sort(
      (a, b) =>
        compareKelas(a.kelas, b.kelas) ||
        a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' })
    );

    const school = this.getSchoolSettings();
    const assets = this.getPdfAssets();
    const bytes = await generateKartuPraktikPdf({
      tahunAjaran: config.tahunAjaran,
      lokasiPengesahan: config.lokasiPengesahan,
      tanggalPengesahan: config.tanggalPengesahan,
      school,
      students: sorted,
      subjects: config.subjects,
      assets,
    });

    this.examDb.logActivity(
      options.sourceType === 'event' ? (options.eventId ?? null) : null,
      'CETAK_KARTU_PRAKTIK',
      `Mencetak PDF Kartu Ujian Praktik A6 (${sorted.length} peserta Kelas 9, ${config.subjects.length} mapel)`
    );

    return bytes;
  }

  // ===================== MASTER SISWA TAHUNAN (SOLUSI #2) =====================

  public backfillMasterFromLatestEventIfNeeded(): number {
    const flag = this.db
      .prepare("SELECT value FROM app_meta WHERE key = 'master_backfill_done'")
      .get() as { value: string } | undefined;
    if (flag?.value === '1') return 0;

    const existingCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM master_students').get() as { c: number }
    ).c;
    if (existingCount > 0) {
      this.db
        .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('master_backfill_done', '1')")
        .run();
      return 0;
    }

    const events = this.listEvents();
    let bestEventId: number | null = null;
    for (const ev of events) {
      const cnt = (
        this.db.prepare('SELECT COUNT(*) as c FROM students WHERE event_id = ?').get(ev.id) as { c: number }
      ).c;
      if (cnt > 0 && ev.jenis !== 'ASAJ') {
        bestEventId = ev.id;
        break;
      }
      if (cnt > 0 && bestEventId === null) {
        bestEventId = ev.id;
      }
    }

    this.db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('master_backfill_done', '1')")
      .run();

    if (!bestEventId) return 0;
    const res = this.pullMasterFromEvent(bestEventId, false);
    return res.importedCount;
  }

  public listMasterStudents(): MasterStudent[] {
    const rows = this.db.prepare('SELECT * FROM master_students').all() as MasterStudent[];
    return rows.sort(
      (a, b) =>
        compareKelas(a.kelas, b.kelas) ||
        a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) ||
        a.id - b.id
    );
  }

  public listMasterClassesWithStats(): MasterClassStats[] {
    const students = this.listMasterStudents();
    const map = new Map<string, MasterClassStats>();
    for (const s of students) {
      const cur = map.get(s.kelas) ?? {
        kelas: s.kelas,
        tingkat: s.tingkat,
        isKhusus: s.is_khusus === 1,
        total: 0,
        countL: 0,
        countP: 0,
      };
      if (s.is_khusus === 1) cur.isKhusus = true;
      cur.total++;
      if (s.jk === 'L') cur.countL++;
      else cur.countP++;
      map.set(s.kelas, cur);
    }
    return Array.from(map.values()).sort((a, b) => compareKelas(a.kelas, b.kelas));
  }

  public toggleMasterClassKhusus(kelas: string, isKhusus: boolean): void {
    const val = isKhusus ? 1 : 0;
    this.db.prepare('UPDATE master_students SET is_khusus = ? WHERE kelas = ?').run(val, kelas);
    this.examDb.logActivity(
      null,
      'UBAH_KELAS_MASTER',
      `Mengatur kelas ${kelas} di Master Siswa menjadi ${isKhusus ? 'Santri' : 'Reguler'}`
    );
  }

  public previewMasterExcel(fileBuffer: Uint8Array, replaceExisting: boolean): ExcelPreviewResult {
    const existingAsStudents: Student[] = this.listMasterStudents().map((s) => ({
      ...s,
      event_id: 0,
      nomor_peserta: null,
    }));
    // Terima Tingkat 7, 8, 9 secara lengkap
    return parseAndValidateExcel(fileBuffer, 'ASAS', existingAsStudents, replaceExisting);
  }

  public commitMasterExcelImport(
    validRows: ExcelImportRow[],
    replaceExisting: boolean
  ): { importedCount: number } {
    const rowsToInsert = validRows.filter((r) => r.isValid && r.jk && r.tingkat);

    this.db.transaction(() => {
      const existingKhususMap = new Map<string, number>();
      for (const m of this.listMasterStudents()) {
        if (m.is_khusus === 1) existingKhususMap.set(m.kelas, 1);
      }
      const prevPhotos = replaceExisting ? this.listMasterStudents().map((s) => s.foto_path).filter(Boolean) : [];

      if (replaceExisting) {
        this.db.prepare('DELETE FROM master_students').run();
      }

      const ins = this.db.prepare(
        `INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`
      );
      for (const r of rowsToInsert) {
        ins.run(
          r.nomor_urut_excel,
          r.nisn,
          r.nipd,
          r.nama,
          r.jk,
          r.kelas,
          r.tingkat,
          existingKhususMap.get(r.kelas) ?? 0,
          (r.tempat_lahir ?? '').trim(),
          (r.tanggal_lahir ?? '').trim()
        );
      }

      for (const fp of prevPhotos) {
        this.removeStudentPhotoFile(fp);
      }

      this.examDb.logActivity(
        null,
        'IMPORT_MASTER_SISWA',
        `Mengimpor ${rowsToInsert.length} siswa ke Master Siswa (${replaceExisting ? 'ganti data lama' : 'tambah mutasi masuk'})`
      );
    })();

    return { importedCount: rowsToInsert.length };
  }

  public createMasterStudent(input: {
    nama: string;
    kelas: string;
    jk: string;
    nisn?: string;
    nipd?: string;
    tempat_lahir?: string;
    tanggal_lahir?: string;
    is_khusus?: boolean;
  }): MasterStudent {
    const nama = (input.nama ?? '').trim();
    if (!nama) throw new Error('Nama siswa wajib diisi.');
    const jk = normalizeGender(input.jk);
    if (!jk) throw new Error('Jenis kelamin harus L atau P.');
    const parsedKelas = parseKelas(input.kelas);
    const kelasErr = validateKelasForEvent(parsedKelas.tingkat, 'ASAS');
    if (kelasErr || !parsedKelas.tingkat) {
      throw new Error(kelasErr || 'Format kelas tidak valid.');
    }

    const nisn = (input.nisn ?? '').trim();
    const nipd = (input.nipd ?? '').trim();
    if (nisn) {
      const dup = this.db.prepare('SELECT id FROM master_students WHERE nisn = ?').get(nisn);
      if (dup) throw new Error(`NISN "${nisn}" sudah terdaftar di Master Siswa.`);
    }

    const existingClassRow = this.db
      .prepare('SELECT is_khusus FROM master_students WHERE kelas = ? LIMIT 1')
      .get(parsedKelas.kelas) as { is_khusus: number } | undefined;
    const isKhususInt =
      input.is_khusus !== undefined
        ? input.is_khusus
          ? 1
          : 0
        : existingClassRow?.is_khusus ?? 0;

    const maxSeqRow = this.db
      .prepare('SELECT COALESCE(MAX(nomor_urut_excel), 0) as m FROM master_students')
      .get() as { m: number };
    const nextUrut = (maxSeqRow?.m ?? 0) + 1;

    const info = this.db
      .prepare(
        `INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`
      )
      .run(
        nextUrut,
        nisn,
        nipd,
        nama,
        jk,
        parsedKelas.kelas,
        parsedKelas.tingkat,
        isKhususInt,
        (input.tempat_lahir ?? '').trim(),
        (input.tanggal_lahir ?? '').trim()
      );

    this.examDb.logActivity(null, 'TAMBAH_MASTER_SISWA', `Menambahkan siswa mutasi masuk "${nama}" (${parsedKelas.kelas})`);
    return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(Number(info.lastInsertRowid)) as MasterStudent;
  }

  public updateMasterStudent(
    id: number,
    input: {
      nama: string;
      kelas: string;
      jk: string;
      nisn?: string;
      nipd?: string;
      tempat_lahir?: string;
      tanggal_lahir?: string;
    }
  ): MasterStudent {
    const existing = this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(id) as MasterStudent | undefined;
    if (!existing) throw new Error('Siswa tidak ditemukan di Master Siswa.');

    const nama = (input.nama ?? '').trim();
    if (!nama) throw new Error('Nama siswa wajib diisi.');
    const jk = normalizeGender(input.jk);
    if (!jk) throw new Error('Jenis kelamin harus L atau P.');
    const parsedKelas = parseKelas(input.kelas);
    const kelasErr = validateKelasForEvent(parsedKelas.tingkat, 'ASAS');
    if (kelasErr || !parsedKelas.tingkat) {
      throw new Error(kelasErr || 'Format kelas tidak valid.');
    }

    const nisn = (input.nisn ?? '').trim();
    const nipd = (input.nipd ?? '').trim();
    if (nisn) {
      const dup = this.db.prepare('SELECT id FROM master_students WHERE nisn = ? AND id != ?').get(nisn, id);
      if (dup) throw new Error(`NISN "${nisn}" sudah dipakai siswa lain di Master Siswa.`);
    }

    this.db
      .prepare(
        `UPDATE master_students
         SET nisn = ?, nipd = ?, nama = ?, jk = ?, kelas = ?, tingkat = ?, tempat_lahir = ?, tanggal_lahir = ?
         WHERE id = ?`
      )
      .run(
        nisn,
        nipd,
        nama,
        jk,
        parsedKelas.kelas,
        parsedKelas.tingkat,
        (input.tempat_lahir ?? '').trim(),
        (input.tanggal_lahir ?? '').trim(),
        id
      );

    this.examDb.logActivity(null, 'EDIT_MASTER_SISWA', `Memperbarui siswa Master "${nama}" (${parsedKelas.kelas})`);
    return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(id) as MasterStudent;
  }

  public deleteMasterStudents(ids: number[]): { deletedCount: number } {
    const cleanIds = Array.from(
      new Set(ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
    );
    if (cleanIds.length === 0) return { deletedCount: 0 };

    const deletedCount = this.db.transaction(() => {
      let total = 0;
      const chunkSize = 400;
      for (let i = 0; i < cleanIds.length; i += chunkSize) {
        const chunk = cleanIds.slice(i, i + chunkSize);
        const placeholders = chunk.map(() => '?').join(',');
        const targets = this.db
          .prepare(`SELECT id, foto_path FROM master_students WHERE id IN (${placeholders})`)
          .all(...chunk) as Array<{ id: number; foto_path: string }>;
        const info = this.db
          .prepare(`DELETE FROM master_students WHERE id IN (${placeholders})`)
          .run(...chunk);
        total += info.changes;
        for (const t of targets) {
          this.removeStudentPhotoFile(t.foto_path);
        }
      }
      if (total > 0) {
        this.examDb.logActivity(null, 'HAPUS_MASTER_SISWA', `Menghapus ${total} siswa dari Master Siswa (mutasi keluar)`);
      }
      return total;
    })();

    return { deletedCount };
  }

  public clearMasterStudents(): void {
    this.db.transaction(() => {
      const existing = this.listMasterStudents();
      this.db.prepare('DELETE FROM master_students').run();
      for (const s of existing) {
        this.removeStudentPhotoFile(s.foto_path);
      }
      this.examDb.logActivity(null, 'HAPUS_SEMUA_MASTER', 'Menghapus seluruh data Master Siswa');
    })();
  }

  public getMasterStudentPhotosMap(): Record<number, string> {
    const students = this.listMasterStudents();
    const out: Record<number, string> = {};
    for (const s of students) {
      if (!s.foto_path) continue;
      const full = path.join(this.examDb.photosDir, path.basename(s.foto_path));
      if (!fs.existsSync(full)) continue;
      try {
        const bytes = fs.readFileSync(full);
        const ext = path.extname(full).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
        out[s.id] = `data:${mime};base64,${bytes.toString('base64')}`;
      } catch {
        // skip
      }
    }
    return out;
  }

  public saveMasterStudentPhoto(studentId: number, _filename: string, base64Data: string): MasterStudent {
    const stu = this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId) as MasterStudent | undefined;
    if (!stu) throw new Error('Siswa tidak ditemukan di Master Siswa.');

    const cleaned = base64Data.replace(/^data:image\/[^;]+;base64,/, '');
    const bytes = Buffer.from(cleaned, 'base64');
    const ext = this.detectImageExt(bytes);
    if (!ext) throw new Error('Format file foto harus gambar JPG atau PNG yang valid.');

    const oldPath = stu.foto_path;
    const destName = `photo_master_stu${studentId}_${Date.now()}${ext}`;
    fs.writeFileSync(path.join(this.examDb.photosDir, destName), bytes);
    this.db.prepare('UPDATE master_students SET foto_path = ? WHERE id = ?').run(destName, studentId);
    this.removeStudentPhotoFile(oldPath);

    this.examDb.logActivity(null, 'UPLOAD_FOTO_MASTER', `Mengunggah pas foto Master untuk ${stu.nama} (${stu.nisn})`);
    return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId) as MasterStudent;
  }

  public deleteMasterStudentPhoto(studentId: number): MasterStudent {
    const stu = this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId) as MasterStudent | undefined;
    if (!stu) throw new Error('Siswa tidak ditemukan di Master Siswa.');

    const oldPath = stu.foto_path;
    this.db.prepare("UPDATE master_students SET foto_path = '' WHERE id = ?").run(studentId);
    this.removeStudentPhotoFile(oldPath);
    this.examDb.logActivity(null, 'HAPUS_FOTO_MASTER', `Menghapus pas foto Master ${stu.nama}`);
    return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId) as MasterStudent;
  }

  public importMasterStudentPhotosZip(zipBase64: string): StudentPhotoZipResult {
    const cleaned = zipBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleaned, 'base64');
    let zip: AdmZip;
    try {
      zip = new AdmZip(buf);
    } catch {
      throw new Error('File ZIP tidak valid atau rusak.');
    }

    const students = this.listMasterStudents();
    const byNisn = new Map<string, MasterStudent>();
    for (const s of students) {
      const key = s.nisn.trim();
      if (key) byNisn.set(key, s);
    }

    const matchedStudentIds: number[] = [];
    const unmatchedFiles: Array<{ filename: string; reason: string }> = [];
    const updates: Array<{ stu: MasterStudent; destName: string; oldPath: string }> = [];

    for (const entry of zip.getEntries()) {
      if (entry.isDirectory || entry.entryName.includes('__MACOSX')) continue;
      const base = path.basename(entry.entryName);
      if (!base || base.startsWith('.')) continue;

      if (!/\.jpg$/i.test(base)) {
        unmatchedFiles.push({ filename: base, reason: 'Nama file wajib berformat nisn.jpg (ekstensi .jpg)' });
        continue;
      }

      const nisnKey = base.replace(/\.jpg$/i, '').trim();
      const student = byNisn.get(nisnKey);
      if (!student) {
        unmatchedFiles.push({ filename: base, reason: `NISN "${nisnKey}" tidak ditemukan di Master Siswa` });
        continue;
      }

      const bytes = entry.getData();
      const ext = this.detectImageExt(bytes);
      if (!ext) {
        unmatchedFiles.push({ filename: base, reason: 'Isi file bukan gambar JPG/PNG yang valid' });
        continue;
      }

      const destName = `photo_master_stu${student.id}_${Date.now()}${ext}`;
      fs.writeFileSync(path.join(this.examDb.photosDir, destName), bytes);
      updates.push({ stu: student, destName, oldPath: student.foto_path });
      matchedStudentIds.push(student.id);
    }

    if (updates.length > 0) {
      const updStmt = this.db.prepare('UPDATE master_students SET foto_path = ? WHERE id = ?');
      this.db.transaction(() => {
        for (const u of updates) {
          updStmt.run(u.destName, u.stu.id);
          this.removeStudentPhotoFile(u.oldPath);
        }
        this.examDb.logActivity(
          null,
          'UPLOAD_FOTO_ZIP_MASTER',
          `Upload massal ZIP pas foto Master: ${updates.length} cocok, ${unmatchedFiles.length} dilewati`
        );
      })();
    }

    return {
      uploadedCount: updates.length,
      matchedStudentIds,
      unmatchedFiles,
    };
  }

  public pullMasterFromEvent(eventId: number, replaceExisting = true): { importedCount: number } {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event sumber tidak ditemukan.');
    const students = this.listStudents(eventId);
    if (students.length === 0) throw new Error('Event sumber belum memiliki data peserta.');

    const specialSet = new Set(
      this.listClassSettingsRaw(eventId)
        .filter((c) => c.is_khusus === 1)
        .map((c) => c.kelas)
    );

    this.db.transaction(() => {
      const oldPhotos = replaceExisting ? this.listMasterStudents().map((s) => s.foto_path).filter(Boolean) : [];
      if (replaceExisting) {
        this.db.prepare('DELETE FROM master_students').run();
      }
      const ins = this.db.prepare(
        `INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of students) {
        ins.run(
          s.nomor_urut_excel,
          s.nisn,
          s.nipd,
          s.nama,
          s.jk,
          s.kelas,
          s.tingkat,
          specialSet.has(s.kelas) ? 1 : 0,
          s.tempat_lahir ?? '',
          s.tanggal_lahir ?? '',
          s.foto_path ?? ''
        );
      }
      for (const fp of oldPhotos) {
        this.removeStudentPhotoFile(fp);
      }
      this.examDb.logActivity(
        eventId,
        'SALIN_EVENT_KE_MASTER',
        `Menyalin ${students.length} siswa dari "${ev.nama}" ke Master Siswa`
      );
    })();

    return { importedCount: students.length };
  }

  public syncEventStudentsFromMaster(eventId: number): MasterSyncResult {
    const ev = this.getEventById(eventId);
    if (!ev) throw new Error('Event tidak ditemukan.');

    const allMaster = this.listMasterStudents();
    const eligibleMaster = ev.jenis === 'ASAJ'
      ? allMaster.filter((m) => m.tingkat === 9)
      : allMaster;

    if (eligibleMaster.length === 0) {
      throw new Error(
        ev.jenis === 'ASAJ'
          ? 'Belum ada siswa Kelas 9 di Master Siswa. Silakan isi Master Siswa terlebih dahulu.'
          : 'Master Siswa masih kosong. Silakan import Excel di menu Master Siswa terlebih dahulu.'
      );
    }

    const identityKey = (s: { nisn: string; nipd: string; nama: string; kelas: string }) => {
      const nisn = (s.nisn || '').trim();
      if (nisn) return `NISN:${nisn}`;
      const nipd = (s.nipd || '').trim();
      if (nipd) return `NIPD:${nipd}`;
      return `NAMA:${s.nama.trim().toUpperCase()}|${s.kelas.trim().toUpperCase()}`;
    };

    const result = this.db.transaction(() => {
      const existing = this.listStudents(eventId);
      const existingByKey = new Map<string, Student>();
      for (const ex of existing) {
        existingByKey.set(identityKey(ex), ex);
      }

      const masterByKey = new Map<string, MasterStudent>();
      for (const m of eligibleMaster) {
        masterByKey.set(identityKey(m), m);
      }

      let addedCount = 0;
      let updatedCount = 0;
      let removedCount = 0;

      const updStmt = this.db.prepare(
        `UPDATE students
         SET nomor_urut_excel = ?, nisn = ?, nipd = ?, nama = ?, jk = ?, kelas = ?, tingkat = ?, tempat_lahir = ?, tanggal_lahir = ?, foto_path = CASE WHEN ? != '' THEN ? ELSE foto_path END
         WHERE id = ? AND event_id = ?`
      );
      const insStmt = this.db.prepare(
        `INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
      );

      for (const m of eligibleMaster) {
        const key = identityKey(m);
        const match = existingByKey.get(key);
        if (match) {
          const mf = m.foto_path ?? '';
          updStmt.run(
            m.nomor_urut_excel,
            m.nisn,
            m.nipd,
            m.nama,
            m.jk,
            m.kelas,
            m.tingkat,
            m.tempat_lahir ?? '',
            m.tanggal_lahir ?? '',
            mf,
            mf,
            match.id,
            eventId
          );
          updatedCount++;
        } else {
          insStmt.run(
            eventId,
            m.nomor_urut_excel,
            m.nisn,
            m.nipd,
            m.nama,
            m.jk,
            m.kelas,
            m.tingkat,
            m.tempat_lahir ?? '',
            m.tanggal_lahir ?? '',
            m.foto_path ?? ''
          );
          addedCount++;
        }
      }

      const removedPhotos: string[] = [];
      for (const ex of existing) {
        const key = identityKey(ex);
        if (!masterByKey.has(key)) {
          this.db.prepare('DELETE FROM room_assignments WHERE event_id = ? AND student_id = ?').run(eventId, ex.id);
          this.db.prepare('DELETE FROM students WHERE id = ? AND event_id = ?').run(ex.id, eventId);
          if (ex.foto_path) removedPhotos.push(ex.foto_path);
          removedCount++;
        }
      }

      for (const fp of removedPhotos) {
        this.removeStudentPhotoFile(fp);
      }

      // Sinkronkan daftar kelas & flag Santri/Khusus dari Master
      this.syncClassSettings(eventId);
      const updKhusus = this.db.prepare(
        'UPDATE class_settings SET is_khusus = ? WHERE event_id = ? AND kelas = ?'
      );
      const masterKhususMap = new Map<string, number>();
      for (const m of eligibleMaster) {
        if (m.is_khusus === 1) masterKhususMap.set(m.kelas, 1);
        else if (!masterKhususMap.has(m.kelas)) masterKhususMap.set(m.kelas, 0);
      }
      for (const [kelas, isK] of masterKhususMap.entries()) {
        updKhusus.run(isK, eventId, kelas);
      }

      const totalCount = (
        this.db.prepare('SELECT COUNT(*) as c FROM students WHERE event_id = ?').get(eventId) as { c: number }
      ).c;

      this.examDb.logActivity(
        eventId,
        'SINKRON_MASTER_SISWA',
        `Sinkronisasi Master Siswa ke "${ev.nama}": +${addedCount} masuk, ${updatedCount} diperbarui, -${removedCount} keluar (total ${totalCount} peserta)`
      );

      return { addedCount, updatedCount, removedCount, totalCount };
    })();

    return result;
  }
}
