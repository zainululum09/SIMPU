"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ExamService = void 0;
const adm_zip_1 = __importDefault(require("adm-zip"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const distribution_1 = require("../shared/distribution");
const excel_1 = require("../shared/excel");
const pdfGenerator_1 = require("../shared/pdfGenerator");
const seating_1 = require("../shared/seating");
const skenario_1 = require("../shared/skenario");
const validation_1 = require("../shared/validation");
const backup_1 = require("./backup");
class ExamService {
    examDb;
    constructor(examDb) {
        this.examDb = examDb;
    }
    get db() {
        return this.examDb.db;
    }
    // ===================== EVENTS =====================
    listEvents() {
        return this.db.prepare('SELECT * FROM events ORDER BY id DESC').all();
    }
    getEventById(id) {
        return this.db.prepare('SELECT * FROM events WHERE id = ?').get(id);
    }
    getEventSummary(eventId) {
        const event = this.getEventById(eventId);
        if (!event)
            return null;
        const totalStudents = this.db.prepare('SELECT COUNT(*) as c FROM students WHERE event_id = ?').get(eventId).c;
        const numberedStudents = this.db
            .prepare("SELECT COUNT(*) as c FROM students WHERE event_id = ? AND nomor_peserta IS NOT NULL AND nomor_peserta != ''")
            .get(eventId).c;
        const totalClasses = this.db.prepare('SELECT COUNT(DISTINCT kelas) as c FROM students WHERE event_id = ?').get(eventId).c;
        const specialClasses = this.db.prepare('SELECT COUNT(*) as c FROM class_settings WHERE event_id = ? AND is_khusus = 1').get(eventId).c;
        const rooms = this.listRooms(eventId);
        const totalRooms = rooms.length;
        const totalCapacity = rooms.reduce((sum, r) => sum + r.kapasitas, 0);
        const assignedStudents = this.db.prepare('SELECT COUNT(*) as c FROM room_assignments WHERE event_id = ?').get(eventId).c;
        const scheduleCount = this.db.prepare('SELECT COUNT(*) as c FROM schedules WHERE event_id = ?').get(eventId).c;
        const wizard = {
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
    createEvent(input) {
        const jam1 = (input.jam1_mulai || '07:30').trim();
        const jam2 = (input.jam2_mulai || '09:15').trim();
        const jam3 = (input.jam3_mulai || '11:00').trim();
        const durasiDefault = Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)));
        const resolvedSemester = input.jenis === 'ASAJ' ? 'Genap' : input.semester.trim();
        const info = this.db
            .prepare(`INSERT INTO events (nama, jenis, tahun_ajaran, semester, tanggal_mulai, tanggal_selesai, status, jam1_mulai, jam2_mulai, jam3_mulai, durasi_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(input.nama.trim(), input.jenis, input.tahun_ajaran.trim(), resolvedSemester, input.tanggal_mulai, input.tanggal_selesai, input.status ?? 'Aktif', jam1, jam2, jam3, durasiDefault);
        const created = this.getEventById(Number(info.lastInsertRowid));
        this.examDb.logActivity(created.id, 'BUAT_EVENT', `Membuat event baru: ${created.nama} (${created.jenis})`);
        return created;
    }
    updateEvent(id, input) {
        const existing = this.getEventById(id);
        if (!existing)
            throw new Error('Event tidak ditemukan.');
        const nextJenis = input.jenis ?? existing.jenis;
        const nextSemester = nextJenis === 'ASAJ' ? 'Genap' : (input.semester?.trim() ?? existing.semester);
        const jam1 = input.jam1_mulai !== undefined ? input.jam1_mulai.trim() : (existing.jam1_mulai || '07:30');
        const jam2 = input.jam2_mulai !== undefined ? input.jam2_mulai.trim() : (existing.jam2_mulai || '09:15');
        const jam3 = input.jam3_mulai !== undefined ? input.jam3_mulai.trim() : (existing.jam3_mulai || '11:00');
        const durasiDefault = input.durasi_default !== undefined
            ? Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)))
            : (existing.durasi_default || 90);
        this.db
            .prepare(`UPDATE events SET nama = ?, jenis = ?, tahun_ajaran = ?, semester = ?, tanggal_mulai = ?, tanggal_selesai = ?, status = ?, jam1_mulai = ?, jam2_mulai = ?, jam3_mulai = ?, durasi_default = ?
         WHERE id = ?`)
            .run(input.nama?.trim() ?? existing.nama, nextJenis, input.tahun_ajaran?.trim() ?? existing.tahun_ajaran, nextSemester, input.tanggal_mulai ?? existing.tanggal_mulai, input.tanggal_selesai ?? existing.tanggal_selesai, input.status ?? existing.status, jam1, jam2, jam3, durasiDefault, id);
        const updated = this.getEventById(id);
        this.examDb.logActivity(id, 'UBAH_EVENT', `Memperbarui detail event: ${updated.nama}`);
        return updated;
    }
    duplicateEvent(sourceId) {
        const src = this.getEventById(sourceId);
        if (!src)
            throw new Error('Event sumber tidak ditemukan.');
        const tx = this.db.transaction(() => {
            const info = this.db
                .prepare(`INSERT INTO events (nama, jenis, tahun_ajaran, semester, tanggal_mulai, tanggal_selesai, status, distribution_seed, jam1_mulai, jam2_mulai, jam3_mulai, durasi_default)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
                .run(`${src.nama} (Salinan)`, src.jenis, src.tahun_ajaran, src.semester, src.tanggal_mulai, src.tanggal_selesai, 'Draft', Math.floor(Date.now() % 1000000), src.jam1_mulai || '07:30', src.jam2_mulai || '09:15', src.jam3_mulai || '11:00', src.durasi_default || 90);
            const newId = Number(info.lastInsertRowid);
            const students = this.listStudents(sourceId);
            const insStu = this.db.prepare(`INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            for (const s of students) {
                insStu.run(newId, s.nomor_urut_excel, s.nisn, s.nipd, s.nama, s.jk, s.kelas, s.nomor_peserta, s.tingkat, s.tempat_lahir ?? '', s.tanggal_lahir ?? '', s.foto_path ?? '');
            }
            const classSettings = this.listClassSettingsRaw(sourceId);
            const insCls = this.db.prepare('INSERT INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, ?)');
            for (const c of classSettings) {
                insCls.run(newId, c.kelas, c.is_khusus);
            }
            const rooms = this.listRooms(sourceId);
            const insRoom = this.db.prepare('INSERT INTO rooms (event_id, nama, kapasitas, urutan, layout_rows, layout_cols) VALUES (?, ?, ?, ?, ?, ?)');
            for (const r of rooms) {
                insRoom.run(newId, r.nama, r.kapasitas, r.urutan, r.layout_rows, r.layout_cols);
            }
            const schedules = this.listSchedules(sourceId);
            const insSch = this.db.prepare(`INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            for (const sc of schedules) {
                insSch.run(newId, sc.hari, sc.tanggal, sc.jam_ke, sc.waktu_mulai, sc.waktu_selesai, sc.tingkat, sc.mata_ujian, sc.durasi_menit, sc.target_grup ?? 'SEMUA', sc.target_kelas ?? '');
            }
            const subjectConfigs = this.listSubjectConfigs(sourceId);
            const insSub = this.db.prepare(`INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)`);
            for (const sub of subjectConfigs) {
                insSub.run(newId, sub.tingkat, sub.mata_ujian, sub.durasi_default, sub.target_grup ?? 'SEMUA', sub.target_kelas ?? '');
            }
            this.examDb.logActivity(newId, 'DUPLIKAT_EVENT', `Menduplikasi event dari "${src.nama}"`);
            return this.getEventById(newId);
        });
        return tx();
    }
    deleteEvent(id) {
        const existing = this.getEventById(id);
        if (!existing)
            return;
        this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
        this.examDb.logActivity(null, 'HAPUS_EVENT', `Menghapus event "${existing.nama}"`);
    }
    // ===================== SCHOOL SETTINGS & UPLOADS =====================
    getSchoolSettings() {
        const row = this.db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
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
    updateSchoolSettings(input) {
        const cur = this.getSchoolSettings();
        const nextKopMode = input.kop_mode === 'utuh' ? 'utuh' : input.kop_mode === 'otomatis' ? 'otomatis' : cur.kop_mode;
        const nextBgHeader = input.label_bg_header && /^#[0-9A-Fa-f]{6}$/.test(input.label_bg_header.trim())
            ? input.label_bg_header.trim().toUpperCase()
            : cur.label_bg_header || '#FFFF00';
        const nextBgAccent = input.label_bg_accent && /^#[0-9A-Fa-f]{6}$/.test(input.label_bg_accent.trim())
            ? input.label_bg_accent.trim().toUpperCase()
            : cur.label_bg_accent || '#9BC2E6';
        const nextProv = input.kode_provinsi !== undefined
            ? (input.kode_provinsi.trim() || '02')
            : (cur.kode_provinsi || '02');
        const nextKab = input.kode_kabupaten !== undefined
            ? (input.kode_kabupaten.trim() || '13')
            : (cur.kode_kabupaten || '13');
        const nextSek = input.kode_sekolah !== undefined
            ? (input.kode_sekolah.trim() || '0207')
            : (cur.kode_sekolah || '0207');
        const nextNipKepsek = input.nip_kepsek !== undefined ? input.nip_kepsek.trim() : cur.nip_kepsek;
        const nextNuptkKepsek = input.nuptk_kepsek !== undefined
            ? input.nuptk_kepsek.trim()
            : (cur.nuptk_kepsek ?? '');
        this.db
            .prepare(`UPDATE school_settings SET nama_sekolah = ?, alamat = ?, npsn = ?, logo_path = ?, logo_kiri_path = ?, kop_utuh_path = ?, kop_mode = ?, ttd_kepsek_path = ?, nama_kepsek = ?, nip_kepsek = ?, nuptk_kepsek = ?, lokasi_pengesahan = ?, tanggal_pengesahan = ?, label_bg_header = ?, label_bg_accent = ?, kode_provinsi = ?, kode_kabupaten = ?, kode_sekolah = ?
         WHERE id = 1`)
            .run(input.nama_sekolah ?? cur.nama_sekolah, input.alamat ?? cur.alamat, input.npsn ?? cur.npsn, input.logo_path ?? cur.logo_path, input.logo_kiri_path ?? cur.logo_kiri_path ?? '', input.kop_utuh_path ?? cur.kop_utuh_path, nextKopMode, input.ttd_kepsek_path ?? cur.ttd_kepsek_path, input.nama_kepsek ?? cur.nama_kepsek, nextNipKepsek, nextNuptkKepsek, input.lokasi_pengesahan ?? cur.lokasi_pengesahan ?? '', input.tanggal_pengesahan ?? cur.tanggal_pengesahan ?? '', nextBgHeader, nextBgAccent, nextProv, nextKab, nextSek);
        this.examDb.logActivity(null, 'PENGATURAN_SEKOLAH', 'Memperbarui profil & kop sekolah');
        this.examDb.checkpoint();
        return this.getSchoolSettings();
    }
    saveUploadImage(kind, filename, base64Data) {
        const cleaned = base64Data.replace(/^data:image\/\w+;base64,/, '');
        const lowerExt = path_1.default.extname(filename).toLowerCase();
        const ext = lowerExt === '.jpg' || lowerExt === '.jpeg' ? '.jpg' : '.png';
        const destName = `${kind}_${Date.now()}${ext}`;
        const destPath = path_1.default.join(this.examDb.uploadsDir, destName);
        fs_1.default.writeFileSync(destPath, Buffer.from(cleaned, 'base64'));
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
    deleteUploadImage(kind) {
        const cur = this.getSchoolSettings();
        const targetRel = kind === 'logo'
            ? cur.logo_path
            : kind === 'logo_kiri'
                ? (cur.logo_kiri_path ?? '')
                : kind === 'kop_utuh'
                    ? cur.kop_utuh_path
                    : cur.ttd_kepsek_path;
        if (targetRel) {
            const full = path_1.default.join(this.examDb.uploadsDir, path_1.default.basename(targetRel));
            if (fs_1.default.existsSync(full)) {
                try {
                    fs_1.default.unlinkSync(full);
                }
                catch {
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
    getUploadImageDataUrl(relName) {
        if (!relName)
            return null;
        const full = path_1.default.join(this.examDb.uploadsDir, path_1.default.basename(relName));
        if (!fs_1.default.existsSync(full))
            return null;
        const bytes = fs_1.default.readFileSync(full);
        const ext = path_1.default.extname(full).toLowerCase();
        const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
        return `data:${mime};base64,${bytes.toString('base64')}`;
    }
    getPdfAssets() {
        const school = this.getSchoolSettings();
        const readRel = (rel) => {
            if (!rel)
                return null;
            const full = path_1.default.join(this.examDb.uploadsDir, path_1.default.basename(rel));
            if (!fs_1.default.existsSync(full))
                return null;
            return new Uint8Array(fs_1.default.readFileSync(full));
        };
        return {
            logoBytes: readRel(school.logo_path),
            logoKiriBytes: readRel(school.logo_kiri_path ?? ''),
            kopUtuhBytes: readRel(school.kop_utuh_path),
            ttdBytes: readRel(school.ttd_kepsek_path),
        };
    }
    // ===================== STUDENTS & EXCEL IMPORT =====================
    listStudents(eventId) {
        const rows = this.db.prepare('SELECT * FROM students WHERE event_id = ?').all(eventId);
        return rows.sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas) ||
            a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }));
    }
    previewExcel(eventId, fileBuffer, replaceExisting) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const existing = this.listStudents(eventId);
        return (0, excel_1.parseAndValidateExcel)(fileBuffer, ev.jenis, existing, replaceExisting);
    }
    commitExcelImport(eventId, validRows, replaceExisting) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const rowsToInsert = validRows.filter((r) => r.isValid && r.jk && r.tingkat);
        const tx = this.db.transaction(() => {
            if (replaceExisting) {
                this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
                this.db.prepare('DELETE FROM students WHERE event_id = ?').run(eventId);
            }
            const ins = this.db.prepare(`INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`);
            for (const r of rowsToInsert) {
                const cleanNp = r.nomor_peserta && r.nomor_peserta.trim() ? r.nomor_peserta.trim() : null;
                ins.run(eventId, r.nomor_urut_excel, r.nisn, r.nipd, r.nama, r.jk, r.kelas, cleanNp, r.tingkat, (r.tempat_lahir ?? '').trim(), (r.tanggal_lahir ?? '').trim());
            }
            this.syncClassSettings(eventId);
            this.examDb.logActivity(eventId, 'IMPORT_PESERTA', `Mengimpor ${rowsToInsert.length} peserta (${replaceExisting ? 'ganti data lama' : 'tambah peserta'})`);
        });
        tx();
        return { importedCount: rowsToInsert.length };
    }
    clearEventStudents(eventId) {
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
    createStudent(eventId, input) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const nama = (input.nama ?? '').trim();
        if (!nama)
            throw new Error('Nama peserta wajib diisi.');
        const jk = (0, validation_1.normalizeGender)(input.jk);
        if (!jk)
            throw new Error('Jenis kelamin harus L atau P.');
        const parsedKelas = (0, validation_1.parseKelas)(input.kelas);
        const kelasErr = (0, validation_1.validateKelasForEvent)(parsedKelas.tingkat, ev.jenis);
        if (kelasErr || !parsedKelas.tingkat) {
            throw new Error(kelasErr || 'Format kelas tidak valid.');
        }
        const nisn = (input.nisn ?? '').trim();
        const nipd = (input.nipd ?? '').trim();
        const nomorPeserta = input.nomor_peserta && input.nomor_peserta.trim() ? input.nomor_peserta.trim() : null;
        const tempatLahir = (input.tempat_lahir ?? '').trim();
        const tanggalLahir = (input.tanggal_lahir ?? '').trim();
        if (nisn) {
            const dupNisn = this.db
                .prepare('SELECT id FROM students WHERE event_id = ? AND nisn = ?')
                .get(eventId, nisn);
            if (dupNisn) {
                throw new Error(`NISN "${nisn}" sudah terdaftar pada event ini.`);
            }
        }
        if (nomorPeserta) {
            const dupNp = this.db
                .prepare('SELECT id FROM students WHERE event_id = ? AND nomor_peserta = ?')
                .get(eventId, nomorPeserta);
            if (dupNp) {
                throw new Error(`Nomor Peserta "${nomorPeserta}" sudah dipakai peserta lain.`);
            }
        }
        const createdId = this.db.transaction(() => {
            const maxSeqRow = this.db
                .prepare('SELECT COALESCE(MAX(nomor_urut_excel), 0) as m FROM students WHERE event_id = ?')
                .get(eventId);
            const nextUrut = (maxSeqRow?.m ?? 0) + 1;
            const info = this.db
                .prepare(`INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`)
                .run(eventId, nextUrut, nisn, nipd, nama, jk, parsedKelas.kelas, nomorPeserta, parsedKelas.tingkat, tempatLahir, tanggalLahir);
            this.syncClassSettings(eventId);
            this.examDb.logActivity(eventId, 'TAMBAH_PESERTA', `Menambahkan peserta "${nama}" (${parsedKelas.kelas})`);
            return Number(info.lastInsertRowid);
        })();
        return this.db.prepare('SELECT * FROM students WHERE id = ?').get(createdId);
    }
    updateStudent(eventId, studentId, input) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const existing = this.db
            .prepare('SELECT * FROM students WHERE id = ? AND event_id = ?')
            .get(studentId, eventId);
        if (!existing)
            throw new Error('Peserta tidak ditemukan.');
        const nama = (input.nama ?? '').trim();
        if (!nama)
            throw new Error('Nama peserta wajib diisi.');
        const jk = (0, validation_1.normalizeGender)(input.jk);
        if (!jk)
            throw new Error('Jenis kelamin harus L atau P.');
        const parsedKelas = (0, validation_1.parseKelas)(input.kelas);
        const kelasErr = (0, validation_1.validateKelasForEvent)(parsedKelas.tingkat, ev.jenis);
        if (kelasErr || !parsedKelas.tingkat) {
            throw new Error(kelasErr || 'Format kelas tidak valid.');
        }
        const nisn = (input.nisn ?? '').trim();
        const nipd = (input.nipd ?? '').trim();
        const nomorPeserta = input.nomor_peserta && input.nomor_peserta.trim() ? input.nomor_peserta.trim() : null;
        const tempatLahir = (input.tempat_lahir ?? '').trim();
        const tanggalLahir = (input.tanggal_lahir ?? '').trim();
        if (nisn) {
            const dupNisn = this.db
                .prepare('SELECT id FROM students WHERE event_id = ? AND nisn = ? AND id != ?')
                .get(eventId, nisn, studentId);
            if (dupNisn) {
                throw new Error(`NISN "${nisn}" sudah terdaftar pada peserta lain.`);
            }
        }
        if (nomorPeserta) {
            const dupNp = this.db
                .prepare('SELECT id FROM students WHERE event_id = ? AND nomor_peserta = ? AND id != ?')
                .get(eventId, nomorPeserta, studentId);
            if (dupNp) {
                throw new Error(`Nomor Peserta "${nomorPeserta}" sudah dipakai peserta lain.`);
            }
        }
        this.db.transaction(() => {
            this.db
                .prepare(`UPDATE students
           SET nisn = ?, nipd = ?, nama = ?, jk = ?, kelas = ?, nomor_peserta = ?, tingkat = ?, tempat_lahir = ?, tanggal_lahir = ?
           WHERE id = ? AND event_id = ?`)
                .run(nisn, nipd, nama, jk, parsedKelas.kelas, nomorPeserta, parsedKelas.tingkat, tempatLahir, tanggalLahir, studentId, eventId);
            this.syncClassSettings(eventId);
            this.examDb.logActivity(eventId, 'EDIT_PESERTA', `Memperbarui data peserta "${nama}" (${parsedKelas.kelas})`);
        })();
        return this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
    }
    deleteStudents(eventId, studentIds) {
        const cleanIds = Array.from(new Set(studentIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)));
        if (cleanIds.length === 0)
            return { deletedCount: 0 };
        const deletedCount = this.db.transaction(() => {
            let totalDeleted = 0;
            const chunkSize = 400;
            for (let i = 0; i < cleanIds.length; i += chunkSize) {
                const chunk = cleanIds.slice(i, i + chunkSize);
                const placeholders = chunk.map(() => '?').join(',');
                const targets = this.db
                    .prepare(`SELECT id, foto_path FROM students WHERE event_id = ? AND id IN (${placeholders})`)
                    .all(eventId, ...chunk);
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
                this.examDb.logActivity(eventId, 'HAPUS_PESERTA', `Menghapus ${totalDeleted} peserta terpilih dari event`);
            }
            return totalDeleted;
        })();
        return { deletedCount };
    }
    // ===================== STUDENT PHOTOS =====================
    detectImageExt(bytes) {
        if (bytes.length < 8)
            return null;
        if (bytes[0] === 0xff && bytes[1] === 0xd8)
            return '.jpg';
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
            return '.png';
        return null;
    }
    removeStudentPhotoFile(fotoPath) {
        if (!fotoPath)
            return;
        const base = path_1.default.basename(fotoPath);
        const usedInStudents = this.db.prepare('SELECT COUNT(*) as c FROM students WHERE foto_path = ?').get(base).c;
        const usedInMaster = this.db.prepare('SELECT COUNT(*) as c FROM master_students WHERE foto_path = ?').get(base).c;
        if (usedInStudents > 0 || usedInMaster > 0)
            return;
        const full = path_1.default.join(this.examDb.photosDir, base);
        if (fs_1.default.existsSync(full)) {
            try {
                fs_1.default.unlinkSync(full);
            }
            catch {
                // ignore unlink errors
            }
        }
    }
    getStudentPhotosMap(eventId) {
        const students = this.listStudents(eventId);
        const out = {};
        for (const s of students) {
            if (!s.foto_path)
                continue;
            const full = path_1.default.join(this.examDb.photosDir, path_1.default.basename(s.foto_path));
            if (!fs_1.default.existsSync(full))
                continue;
            try {
                const bytes = fs_1.default.readFileSync(full);
                const ext = path_1.default.extname(full).toLowerCase();
                const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
                out[s.id] = `data:${mime};base64,${bytes.toString('base64')}`;
            }
            catch {
                // skip unreadable file
            }
        }
        return out;
    }
    saveStudentPhoto(eventId, studentId, _filename, base64Data) {
        const stu = this.db
            .prepare('SELECT * FROM students WHERE id = ? AND event_id = ?')
            .get(studentId, eventId);
        if (!stu)
            throw new Error('Peserta tidak ditemukan.');
        const cleaned = base64Data.replace(/^data:image\/[^;]+;base64,/, '');
        const bytes = Buffer.from(cleaned, 'base64');
        const ext = this.detectImageExt(bytes);
        if (!ext) {
            throw new Error('Format file foto harus gambar JPG atau PNG yang valid.');
        }
        this.removeStudentPhotoFile(stu.foto_path);
        const destName = `photo_ev${eventId}_stu${studentId}_${Date.now()}${ext}`;
        const destPath = path_1.default.join(this.examDb.photosDir, destName);
        fs_1.default.writeFileSync(destPath, bytes);
        this.db.prepare('UPDATE students SET foto_path = ? WHERE id = ? AND event_id = ?').run(destName, studentId, eventId);
        this.examDb.logActivity(eventId, 'UPLOAD_FOTO_SISWA', `Mengunggah pas foto untuk ${stu.nama} (${stu.nisn})`);
        return this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
    }
    deleteStudentPhoto(eventId, studentId) {
        const stu = this.db
            .prepare('SELECT * FROM students WHERE id = ? AND event_id = ?')
            .get(studentId, eventId);
        if (!stu)
            throw new Error('Peserta tidak ditemukan.');
        this.removeStudentPhotoFile(stu.foto_path);
        this.db.prepare("UPDATE students SET foto_path = '' WHERE id = ? AND event_id = ?").run(studentId, eventId);
        this.examDb.logActivity(eventId, 'HAPUS_FOTO_SISWA', `Menghapus pas foto ${stu.nama} (${stu.nisn})`);
        return this.db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
    }
    importStudentPhotosZip(eventId, zipBase64) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const cleaned = zipBase64.replace(/^data:[^;]+;base64,/, '');
        const buf = Buffer.from(cleaned, 'base64');
        let zip;
        try {
            zip = new adm_zip_1.default(buf);
        }
        catch {
            throw new Error('File ZIP tidak valid atau rusak.');
        }
        const students = this.listStudents(eventId);
        const byNisn = new Map();
        for (const s of students) {
            const key = s.nisn.trim();
            if (key)
                byNisn.set(key, s);
        }
        const matchedStudentIds = [];
        const unmatchedFiles = [];
        const updates = [];
        for (const entry of zip.getEntries()) {
            if (entry.isDirectory)
                continue;
            if (entry.entryName.includes('__MACOSX'))
                continue;
            const base = path_1.default.basename(entry.entryName);
            if (!base || base.startsWith('.'))
                continue;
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
            fs_1.default.writeFileSync(path_1.default.join(this.examDb.photosDir, destName), bytes);
            updates.push({ stu: student, destName });
            matchedStudentIds.push(student.id);
        }
        if (updates.length > 0) {
            const updStmt = this.db.prepare('UPDATE students SET foto_path = ? WHERE id = ? AND event_id = ?');
            this.db.transaction(() => {
                for (const u of updates) {
                    updStmt.run(u.destName, u.stu.id, eventId);
                }
                this.examDb.logActivity(eventId, 'UPLOAD_FOTO_ZIP', `Upload massal ZIP pas foto: ${updates.length} cocok, ${unmatchedFiles.length} dilewati`);
            })();
        }
        return {
            uploadedCount: updates.length,
            matchedStudentIds,
            unmatchedFiles,
        };
    }
    syncClassSettings(eventId) {
        const distinctClasses = this.db.prepare('SELECT DISTINCT kelas FROM students WHERE event_id = ?').all(eventId).map((r) => r.kelas);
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
    generateNumbers(eventId, config) {
        const ev = this.getEventById(eventId);
        const students = this.listStudents(eventId);
        const specialSet = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        const isAsaj = ev?.jenis === 'ASAJ';
        const school = this.getSchoolSettings();
        const kodeProvinsi = (config?.kodeProvinsi ?? school.kode_provinsi ?? '02').trim() || '02';
        const kodeKabupaten = (config?.kodeKabupaten ?? school.kode_kabupaten ?? '13').trim() || '13';
        const kodeSekolah = (config?.kodeSekolah ?? school.kode_sekolah ?? '0207').trim() || '0207';
        const updates = isAsaj
            ? (0, validation_1.generateAsajParticipantNumbers)(students, specialSet, {
                kodeProvinsi,
                kodeKabupaten,
                kodeSekolah,
            })
            : (0, validation_1.generateParticipantNumbers)(students, specialSet);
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
            this.examDb.logActivity(eventId, 'GENERATE_NOMOR', isAsaj
                ? `Menetapkan nomor peserta ASAJ (${kodeProvinsi}-${kodeKabupaten}-${kodeSekolah}-...) untuk ${updates.length} siswa`
                : `Menetapkan nomor peserta 4 digit untuk ${updates.length} siswa`);
        });
        tx();
        return { count: updates.length };
    }
    // ===================== CLASS SETTINGS =====================
    listClassSettingsRaw(eventId) {
        return this.db.prepare('SELECT * FROM class_settings WHERE event_id = ?').all(eventId);
    }
    listClassesWithStats(eventId) {
        this.syncClassSettings(eventId);
        const settings = this.listClassSettingsRaw(eventId);
        const specialMap = new Map(settings.map((s) => [s.kelas, s.is_khusus === 1]));
        const students = this.listStudents(eventId);
        const map = new Map();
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
            if (s.jk === 'L')
                entry.countL++;
            else
                entry.countP++;
            map.set(s.kelas, entry);
        }
        return Array.from(map.values()).sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
    }
    setClassKhusus(eventId, kelas, isKhusus, resetDistributionIfExists) {
        let distributionCleared = false;
        const tx = this.db.transaction(() => {
            this.db
                .prepare(`INSERT INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, ?)
           ON CONFLICT(event_id, kelas) DO UPDATE SET is_khusus = excluded.is_khusus`)
                .run(eventId, kelas, isKhusus ? 1 : 0);
            if (resetDistributionIfExists) {
                const res = this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
                distributionCleared = res.changes > 0;
            }
            this.examDb.logActivity(eventId, 'KELAS_KHUSUS', `Mengubah kelas ${kelas} menjadi ${isKhusus ? 'Santri' : 'Reguler'}`);
        });
        tx();
        return { distributionCleared };
    }
    // ===================== ROOMS =====================
    listRooms(eventId) {
        return this.db
            .prepare('SELECT * FROM rooms WHERE event_id = ? ORDER BY urutan ASC, id ASC')
            .all(eventId);
    }
    createRoom(eventId, input) {
        const rooms = this.listRooms(eventId);
        const nextUrutan = input.urutan ?? (rooms.length > 0 ? Math.max(...rooms.map((r) => r.urutan)) + 1 : 1);
        const cap = Math.max(1, Math.floor(input.kapasitas));
        const info = this.db
            .prepare('INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)')
            .run(eventId, input.nama.trim(), cap, nextUrutan);
        this.examDb.logActivity(eventId, 'TAMBAH_RUANG', `Menambah ruangan ${input.nama.trim()} (kapasitas ${cap})`);
        return this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(Number(info.lastInsertRowid));
    }
    batchCreateRooms(eventId, count, defaultCapacity) {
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
    generateRoomsFromClassMapping(eventId, mappings) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const rows = this.db
            .prepare('SELECT kelas, COUNT(*) as cnt FROM students WHERE event_id = ? GROUP BY kelas')
            .all(eventId);
        const countMap = new Map(rows.map((r) => [r.kelas, r.cnt]));
        const normalized = mappings
            .map((m) => {
            const urutan = Math.max(1, Math.floor(Number(m.urutan) || 1));
            const classes = Array.from(new Set((m.classes ?? []).map((c) => c.trim()).filter(Boolean)));
            const classSum = classes.reduce((sum, k) => sum + (countMap.get(k) ?? 0), 0);
            const explicitCap = m.kapasitas !== undefined && Number.isFinite(Number(m.kapasitas)) && Number(m.kapasitas) >= 1
                ? Math.floor(Number(m.kapasitas))
                : undefined;
            if (classes.length === 0 && explicitCap === undefined) {
                return null;
            }
            const kapasitas = Math.max(1, explicitCap ?? classSum);
            const nama = (m.nama ?? '').trim() || `Ruang ${String(urutan).padStart(2, '0')}`;
            return { urutan, nama, classes, kapasitas };
        })
            .filter((x) => x !== null)
            .sort((a, b) => a.urutan - b.urutan);
        if (normalized.length === 0) {
            throw new Error('Pilih minimal 1 pemetaan kelas menjadi ruangan.');
        }
        const tx = this.db.transaction(() => {
            this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
            this.db.prepare('DELETE FROM rooms WHERE event_id = ?').run(eventId);
            const stmt = this.db.prepare('INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)');
            for (const item of normalized) {
                stmt.run(eventId, item.nama, item.kapasitas, item.urutan);
            }
            const totalMappedClasses = normalized.reduce((sum, item) => sum + item.classes.length, 0);
            this.examDb.logActivity(eventId, 'BUAT_RUANG_DARI_KELAS', `Membuat ${normalized.length} ruangan dari pemetaan ${totalMappedClasses} kelas (kapasitas otomatis dari jumlah siswa)`);
        });
        tx();
        return this.listRooms(eventId);
    }
    updateRoom(id, input) {
        const cur = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
        if (!cur)
            throw new Error('Ruangan tidak ditemukan.');
        this.db
            .prepare('UPDATE rooms SET nama = ?, kapasitas = ?, urutan = ?, layout_rows = ?, layout_cols = ? WHERE id = ?')
            .run(input.nama?.trim() ?? cur.nama, input.kapasitas !== undefined ? Math.max(1, Math.floor(input.kapasitas)) : cur.kapasitas, input.urutan ?? cur.urutan, input.layout_rows !== undefined ? input.layout_rows : cur.layout_rows, input.layout_cols !== undefined ? input.layout_cols : cur.layout_cols, id);
        return this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
    }
    deleteRoom(id) {
        const cur = this.db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
        if (!cur)
            return;
        this.db.prepare('DELETE FROM room_assignments WHERE room_id = ?').run(id);
        this.db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
        this.examDb.logActivity(cur.event_id, 'HAPUS_RUANG', `Menghapus ruangan ${cur.nama}`);
    }
    // ===================== DISTRIBUTION & SEATING =====================
    executeDistribution(eventId, seed, allowFlexibleMode = false) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const usedSeed = seed ?? Math.floor(100000 + Math.random() * 899999);
        const students = this.listStudents(eventId);
        const rooms = this.listRooms(eventId);
        const specialClasses = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        const isAsaj = ev.jenis === 'ASAJ';
        const result = (0, distribution_1.runDistribution)({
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
            const ins = this.db.prepare(`INSERT INTO room_assignments (event_id, student_id, room_id, meja_no, kursi_no)
         VALUES (?, ?, ?, ?, ?)`);
            const studentMap = new Map(students.map((s) => [s.id, s]));
            for (const room of rooms) {
                const roomAssignments = result.assignments.filter((a) => a.room_id === room.id);
                const roomStudents = roomAssignments.map((a) => studentMap.get(a.student_id)).filter(Boolean);
                const plan = (0, seating_1.buildRoomSeatingPlan)(room, roomStudents, undefined, undefined, isAsaj);
                const seatUpdates = (0, seating_1.extractSeatAssignments)(plan);
                const seatByStu = new Map(seatUpdates.map((u) => [u.student_id, u]));
                for (const a of roomAssignments) {
                    const seat = seatByStu.get(a.student_id);
                    ins.run(eventId, a.student_id, room.id, seat?.meja_no ?? null, seat?.kursi_no ?? null);
                }
            }
            this.examDb.logActivity(eventId, 'DISTRIBUSI_RUANG', isAsaj
                ? `Distribusi ASAJ berurutan nomor peserta (${students.length} peserta ke ${result.roomReports.length} ruangan, 1 meja/peserta)`
                : `Distribusi ${students.length} peserta ke ${result.roomReports.length} ruangan (seed: ${usedSeed}, swap paritas: ${result.swapStats.swapsPerformed})`);
        });
        tx();
        return this.getSavedDistributionReport(eventId) ?? result;
    }
    resetDistribution(eventId) {
        this.db.prepare('DELETE FROM room_assignments WHERE event_id = ?').run(eventId);
        this.examDb.logActivity(eventId, 'RESET_DISTRIBUSI', 'Mereset hasil distribusi ruangan');
    }
    getSavedDistributionReport(eventId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            return null;
        const isAsaj = ev.jenis === 'ASAJ';
        const assignments = this.db
            .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
            .all(eventId);
        if (assignments.length === 0)
            return null;
        const students = this.listStudents(eventId);
        const rooms = this.listRooms(eventId);
        const specialSet = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        const stuMap = new Map(students.map((s) => [s.id, s]));
        const byRoom = new Map();
        for (const a of assignments) {
            const s = stuMap.get(a.student_id);
            if (!s)
                continue;
            const list = byRoom.get(a.room_id) ?? [];
            list.push(s);
            byRoom.set(a.room_id, list);
        }
        const roomReports = [];
        const classRoomMap = new Map();
        const warnings = [];
        const errors = [];
        for (const room of rooms) {
            const list = byRoom.get(room.id) ?? [];
            if (list.length === 0)
                continue;
            const breakdownMap = new Map();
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
                if (s.jk === 'L')
                    cur.countL++;
                else
                    cur.countP++;
                breakdownMap.set(s.kelas, cur);
            }
            const classes = Array.from(breakdownMap.values()).sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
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
            const issues = [];
            if (!isExactTwoDifferentLevels)
                issues.push('Harus tepat 2 kelas berbeda tingkat.');
            if (!isNoMixedKhususReguler)
                issues.push('Kelas khusus & reguler tercampur.');
            if (!isWithinCapacity)
                issues.push('Melebihi kapasitas ruangan.');
            if (!isParityValid)
                issues.push('Paritas L ganjil dan P ganjil bersamaan.');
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
        const distinctClasses = Array.from(new Set(students.map((s) => s.kelas))).sort(validation_1.compareKelas);
        const classReports = distinctClasses.map((kelas) => {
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
    getRoomSeatingPlans(eventId, roomId) {
        const ev = this.getEventById(eventId);
        const isAsaj = ev?.jenis === 'ASAJ';
        const rooms = this.listRooms(eventId).filter((r) => !roomId || r.id === roomId);
        const students = this.listStudents(eventId);
        const stuMap = new Map(students.map((s) => [s.id, s]));
        const assignments = this.db
            .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
            .all(eventId);
        const plans = [];
        for (const room of rooms) {
            const roomAssign = assignments.filter((a) => a.room_id === room.id);
            if (roomAssign.length === 0)
                continue;
            const roomStudents = roomAssign.map((a) => stuMap.get(a.student_id)).filter(Boolean);
            plans.push((0, seating_1.buildRoomSeatingPlan)(room, roomStudents, undefined, undefined, isAsaj));
        }
        return plans;
    }
    updateRoomLayout(eventId, roomId, rows, cols) {
        this.updateRoom(roomId, { layout_rows: rows, layout_cols: cols });
        const plans = this.getRoomSeatingPlans(eventId, roomId);
        const plan = plans[0] ?? null;
        if (plan) {
            const updates = (0, seating_1.extractSeatAssignments)(plan);
            const stmt = this.db.prepare('UPDATE room_assignments SET meja_no = ?, kursi_no = ? WHERE event_id = ? AND student_id = ?');
            this.db.transaction(() => {
                for (const u of updates) {
                    stmt.run(u.meja_no, u.kursi_no, eventId, u.student_id);
                }
            })();
        }
        return plan;
    }
    updateAllRoomLayouts(eventId, rows, cols) {
        const rooms = this.listRooms(eventId);
        if (rooms.length === 0)
            return [];
        this.db.transaction(() => {
            this.db
                .prepare('UPDATE rooms SET layout_rows = ?, layout_cols = ? WHERE event_id = ?')
                .run(rows, cols, eventId);
            const plans = this.getRoomSeatingPlans(eventId);
            const stmt = this.db.prepare('UPDATE room_assignments SET meja_no = ?, kursi_no = ? WHERE event_id = ? AND student_id = ?');
            for (const plan of plans) {
                const updates = (0, seating_1.extractSeatAssignments)(plan);
                for (const u of updates) {
                    stmt.run(u.meja_no, u.kursi_no, eventId, u.student_id);
                }
            }
            this.examDb.logActivity(eventId, 'ATUR_DENAH_SEMUA', rows && cols
                ? `Menerapkan layout denah ${rows}×${cols} ke semua ruangan (${rooms.length} ruang)`
                : `Mereset layout denah ke otomatis untuk semua ruangan (${rooms.length} ruang)`);
        })();
        return this.getRoomSeatingPlans(eventId);
    }
    // ===================== SCHEDULES & SUBJECT CONFIGS =====================
    normalizeTarget(targetGrup, targetKelas, restrictTingkat) {
        const grup = targetGrup === 'REGULER' || targetGrup === 'KHUSUS' || targetGrup === 'CUSTOM'
            ? targetGrup
            : 'SEMUA';
        if (grup === 'CUSTOM') {
            let classes = (0, validation_1.parseTargetKelas)(targetKelas);
            if (restrictTingkat !== undefined) {
                classes = classes.filter((c) => (0, validation_1.parseKelas)(c).tingkat === restrictTingkat);
            }
            if (classes.length === 0) {
                throw new Error(restrictTingkat
                    ? `Pilih minimal satu kelas Tingkat ${restrictTingkat} untuk target Kelas Tertentu.`
                    : 'Pilih minimal satu kelas untuk target Kelas Tertentu.');
            }
            return { target_grup: 'CUSTOM', target_kelas: classes.join(',') };
        }
        return { target_grup: grup, target_kelas: '' };
    }
    listSchedules(eventId) {
        return this.db
            .prepare('SELECT * FROM schedules WHERE event_id = ? ORDER BY tanggal ASC, jam_ke ASC, tingkat ASC, id ASC')
            .all(eventId);
    }
    listSubjectConfigs(eventId) {
        return this.db
            .prepare('SELECT * FROM subject_configs WHERE event_id = ? ORDER BY tingkat ASC, mata_ujian ASC')
            .all(eventId);
    }
    upsertSubjectConfig(eventId, input) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const mapel = input.mata_ujian.trim();
        if (!mapel)
            throw new Error('Nama mata pelajaran wajib diisi.');
        const durasi = Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)));
        const tingkats = Array.from(new Set(input.tingkats)).filter((t) => t === 7 || t === 8 || t === 9);
        if (tingkats.length === 0)
            throw new Error('Pilih minimal satu tingkat.');
        if (input.target_grup === 'CUSTOM' && (0, validation_1.parseTargetKelas)(input.target_kelas).length === 0) {
            throw new Error('Pilih minimal satu kelas untuk target Kelas Tertentu.');
        }
        const saved = [];
        this.db.transaction(() => {
            const stmt = this.db.prepare(`INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, tingkat, mata_ujian) DO UPDATE SET
           durasi_default = excluded.durasi_default,
           target_grup = excluded.target_grup,
           target_kelas = excluded.target_kelas`);
            for (const t of tingkats) {
                const target = this.normalizeTarget(input.target_grup, input.target_kelas, tingkats.length === 1 ? t : undefined);
                const levelTargetKelas = target.target_grup === 'CUSTOM'
                    ? (0, validation_1.parseTargetKelas)(target.target_kelas)
                        .filter((c) => (0, validation_1.parseKelas)(c).tingkat === t)
                        .join(',')
                    : '';
                if (target.target_grup === 'CUSTOM' && !levelTargetKelas) {
                    continue;
                }
                stmt.run(eventId, t, mapel, durasi, target.target_grup, levelTargetKelas);
                if (input.syncSchedules) {
                    const matching = this.db
                        .prepare('SELECT * FROM schedules WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)')
                        .all(eventId, t, mapel);
                    const updSch = this.db.prepare(`UPDATE schedules SET durasi_menit = ?, waktu_selesai = ?, target_grup = ?, target_kelas = ? WHERE id = ?`);
                    for (const sc of matching) {
                        updSch.run(durasi, (0, validation_1.calculateEndTime)(sc.waktu_mulai, durasi), target.target_grup, levelTargetKelas, sc.id);
                    }
                }
                const row = this.db
                    .prepare('SELECT * FROM subject_configs WHERE event_id = ? AND tingkat = ? AND mata_ujian = ?')
                    .get(eventId, t, mapel);
                if (row)
                    saved.push(row);
            }
            if (saved.length === 0) {
                throw new Error('Kelas terpilih tidak cocok dengan tingkat mata pelajaran.');
            }
            this.examDb.logActivity(eventId, 'ATUR_MAPEL', `Mengatur mapel "${mapel}" (Tingkat ${tingkats.join(', ')}) berlaku untuk ${(0, validation_1.formatTargetLabel)(input.target_grup, input.target_kelas)}`);
        })();
        return saved;
    }
    updateSubjectConfig(id, input) {
        const cur = this.db.prepare('SELECT * FROM subject_configs WHERE id = ?').get(id);
        if (!cur)
            throw new Error('Data mata pelajaran tidak ditemukan.');
        const nextTingkat = input.tingkat ?? cur.tingkat;
        const nextMapel = input.mata_ujian !== undefined ? input.mata_ujian.trim() : cur.mata_ujian;
        if (!nextMapel)
            throw new Error('Nama mata pelajaran wajib diisi.');
        const nextDurasi = input.durasi_default !== undefined
            ? Math.max(10, Math.min(360, Math.round(Number(input.durasi_default) || 90)))
            : cur.durasi_default;
        const target = this.normalizeTarget(input.target_grup ?? cur.target_grup, input.target_kelas !== undefined ? input.target_kelas : cur.target_kelas, nextTingkat);
        this.db.transaction(() => {
            this.db
                .prepare(`UPDATE subject_configs
           SET tingkat = ?, mata_ujian = ?, durasi_default = ?, target_grup = ?, target_kelas = ?
           WHERE id = ?`)
                .run(nextTingkat, nextMapel, nextDurasi, target.target_grup, target.target_kelas, id);
            if (input.syncSchedules) {
                const matching = this.db
                    .prepare('SELECT * FROM schedules WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)')
                    .all(cur.event_id, cur.tingkat, cur.mata_ujian);
                const updSch = this.db.prepare(`UPDATE schedules
           SET tingkat = ?, mata_ujian = ?, durasi_menit = ?, waktu_selesai = ?, target_grup = ?, target_kelas = ?
           WHERE id = ?`);
                for (const sc of matching) {
                    updSch.run(nextTingkat, nextMapel, nextDurasi, (0, validation_1.calculateEndTime)(sc.waktu_mulai, nextDurasi), target.target_grup, target.target_kelas, sc.id);
                }
            }
            this.examDb.logActivity(cur.event_id, 'UBAH_MAPEL', `Memperbarui mapel "${nextMapel}" (Tingkat ${nextTingkat}) berlaku untuk ${(0, validation_1.formatTargetLabel)(target.target_grup, target.target_kelas)}`);
        })();
        return this.db.prepare('SELECT * FROM subject_configs WHERE id = ?').get(id);
    }
    deleteSubjectConfig(id) {
        const cur = this.db.prepare('SELECT * FROM subject_configs WHERE id = ?').get(id);
        if (!cur)
            return;
        this.db.prepare('DELETE FROM subject_configs WHERE id = ?').run(id);
        this.examDb.logActivity(cur.event_id, 'HAPUS_MAPEL', `Menghapus konfigurasi mapel "${cur.mata_ujian}" Tingkat ${cur.tingkat}`);
    }
    getStartTimeForJam(event, jamKe, fallback) {
        if (jamKe === 1)
            return event?.jam1_mulai || fallback || '07:30';
        if (jamKe === 2)
            return event?.jam2_mulai || fallback || '09:15';
        if (jamKe === 3)
            return event?.jam3_mulai || fallback || '11:00';
        return fallback || event?.jam3_mulai || '07:30';
    }
    updateEventScheduleTiming(eventId, input) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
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
                .prepare('UPDATE events SET jam1_mulai = ?, jam2_mulai = ?, jam3_mulai = ?, durasi_default = ? WHERE id = ?')
                .run(jam1, jam2, jam3, durasi, eventId);
            if (input.applyToExisting !== false) {
                this.db.prepare('UPDATE subject_configs SET durasi_default = ? WHERE event_id = ?').run(durasi, eventId);
                const existingSchedules = this.listSchedules(eventId);
                const updSch = this.db.prepare('UPDATE schedules SET waktu_mulai = ?, durasi_menit = ?, waktu_selesai = ? WHERE id = ?');
                for (const sc of existingSchedules) {
                    const nextMulai = sc.jam_ke === 1
                        ? jam1
                        : sc.jam_ke === 2
                            ? jam2
                            : sc.jam_ke === 3
                                ? jam3
                                : sc.waktu_mulai;
                    updSch.run(nextMulai, durasi, (0, validation_1.calculateEndTime)(nextMulai, durasi), sc.id);
                }
            }
            this.examDb.logActivity(eventId, 'REFERENSI_WAKTU_JADWAL', `Mengatur referensi waktu global: Jam 1 (${jam1}), Jam 2 (${jam2}), Jam 3 (${jam3}), Durasi ${durasi} menit`);
        })();
        return this.getEventById(eventId);
    }
    createSchedule(eventId, input) {
        const mapel = input.mata_ujian.trim();
        if (!mapel)
            throw new Error('Mata pelajaran wajib diisi.');
        if (!input.tanggal)
            throw new Error('Tanggal ujian wajib diisi.');
        const ev = this.getEventById(eventId);
        const resolvedHari = (0, validation_1.deriveHariFromTanggal)(input.tanggal) || input.hari || 'Senin';
        const waktuMulai = input.waktu_mulai && input.waktu_mulai.trim()
            ? input.waktu_mulai.trim()
            : this.getStartTimeForJam(ev, input.jam_ke);
        const durasiMenit = input.durasi_menit && input.durasi_menit > 0
            ? Math.max(10, Math.min(360, Math.round(input.durasi_menit)))
            : (ev?.durasi_default || 90);
        const waktuSelesai = (0, validation_1.calculateEndTime)(waktuMulai, durasiMenit);
        let rawGrup = input.target_grup;
        let rawKelas = input.target_kelas;
        if (!rawGrup) {
            const existingCfg = this.db
                .prepare('SELECT * FROM subject_configs WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)')
                .get(eventId, input.tingkat, mapel);
            if (existingCfg) {
                rawGrup = existingCfg.target_grup;
                rawKelas = existingCfg.target_kelas;
            }
        }
        const target = this.normalizeTarget(rawGrup, rawKelas, input.tingkat);
        const info = this.db
            .prepare(`INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(eventId, resolvedHari, input.tanggal, input.jam_ke, waktuMulai, waktuSelesai, input.tingkat, mapel, durasiMenit, target.target_grup, target.target_kelas);
        this.db
            .prepare(`INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, tingkat, mata_ujian) DO UPDATE SET
           durasi_default = excluded.durasi_default,
           target_grup = excluded.target_grup,
           target_kelas = excluded.target_kelas`)
            .run(eventId, input.tingkat, mapel, durasiMenit, target.target_grup, target.target_kelas);
        this.examDb.logActivity(eventId, 'TAMBAH_JADWAL', `Menambah jadwal ${resolvedHari} (${input.tanggal}) jam ke-${input.jam_ke} Tingkat ${input.tingkat}: ${mapel} [${(0, validation_1.formatTargetLabel)(target.target_grup, target.target_kelas)}]`);
        return this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(Number(info.lastInsertRowid));
    }
    updateSchedule(id, input) {
        const cur = this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(id);
        if (!cur)
            throw new Error('Jadwal tidak ditemukan.');
        const ev = this.getEventById(cur.event_id);
        const tanggal = input.tanggal ?? cur.tanggal;
        const hari = (0, validation_1.deriveHariFromTanggal)(tanggal) ?? input.hari ?? cur.hari;
        const nextJamKe = input.jam_ke ?? cur.jam_ke;
        const waktuMulai = input.waktu_mulai && input.waktu_mulai.trim()
            ? input.waktu_mulai.trim()
            : input.jam_ke !== undefined && input.jam_ke !== cur.jam_ke
                ? this.getStartTimeForJam(ev, nextJamKe, cur.waktu_mulai)
                : cur.waktu_mulai;
        const durasi = input.durasi_menit ?? cur.durasi_menit;
        const waktuSelesai = (0, validation_1.calculateEndTime)(waktuMulai, durasi);
        const tingkat = input.tingkat ?? cur.tingkat;
        const mapel = input.mata_ujian?.trim() ?? cur.mata_ujian;
        let rawGrup = input.target_grup;
        let rawKelas = input.target_kelas;
        if (rawGrup === undefined) {
            if (input.mata_ujian !== undefined || input.tingkat !== undefined) {
                const cfg = this.db
                    .prepare('SELECT * FROM subject_configs WHERE event_id = ? AND tingkat = ? AND LOWER(mata_ujian) = LOWER(?)')
                    .get(cur.event_id, tingkat, mapel);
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
        const target = this.normalizeTarget(rawGrup, rawKelas !== undefined ? rawKelas : cur.target_kelas, tingkat);
        const dateOrDayChanged = tanggal !== cur.tanggal || hari !== cur.hari;
        const shouldFollowSameDay = cur.jam_ke === 1 && dateOrDayChanged && input.followSameDay !== false;
        this.db.transaction(() => {
            this.db
                .prepare(`UPDATE schedules
           SET hari = ?, tanggal = ?, jam_ke = ?, waktu_mulai = ?, waktu_selesai = ?, tingkat = ?, mata_ujian = ?, durasi_menit = ?, target_grup = ?, target_kelas = ?
           WHERE id = ?`)
                .run(hari, tanggal, nextJamKe, waktuMulai, waktuSelesai, tingkat, mapel, durasi, target.target_grup, target.target_kelas, id);
            if (shouldFollowSameDay) {
                if (input.syncAllTingkatOnDate) {
                    this.db
                        .prepare(`UPDATE schedules SET hari = ?, tanggal = ?
               WHERE event_id = ? AND tanggal = ? AND id != ?`)
                        .run(hari, tanggal, cur.event_id, cur.tanggal, id);
                }
                else {
                    this.db
                        .prepare(`UPDATE schedules SET hari = ?, tanggal = ?
               WHERE event_id = ? AND tanggal = ? AND tingkat = ? AND jam_ke > 1`)
                        .run(hari, tanggal, cur.event_id, cur.tanggal, cur.tingkat);
                }
            }
        })();
        return this.db.prepare('SELECT * FROM schedules WHERE id = ?').get(id);
    }
    shiftDaySchedulesDate(eventId, oldTanggal, newTanggal, newHari) {
        const cleanOld = (oldTanggal ?? '').trim();
        const cleanNew = (newTanggal ?? '').trim();
        if (!cleanOld || !cleanNew) {
            throw new Error('Tanggal lama dan tanggal baru wajib diisi.');
        }
        const resolvedHari = newHari || (0, validation_1.deriveHariFromTanggal)(cleanNew) || 'Senin';
        const info = this.db
            .prepare('UPDATE schedules SET tanggal = ?, hari = ? WHERE event_id = ? AND tanggal = ?')
            .run(cleanNew, resolvedHari, eventId, cleanOld);
        this.examDb.logActivity(eventId, 'UBAH_TANGGAL_JADWAL', `Mengubah tanggal jadwal ${cleanOld} menjadi ${resolvedHari}, ${cleanNew} (${info.changes} sesi)`);
        return { updatedCount: info.changes, hari: resolvedHari };
    }
    deleteSchedule(id) {
        this.db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
    }
    clearSchedules(eventId) {
        this.db.prepare('DELETE FROM schedules WHERE event_id = ?').run(eventId);
        this.examDb.logActivity(eventId, 'HAPUS_SEMUA_JADWAL', 'Menghapus seluruh detail jadwal ujian event');
    }
    getScheduleTemplateExcel() {
        return (0, excel_1.generateScheduleExcelTemplateBuffer)();
    }
    previewScheduleExcel(eventId, fileBuffer) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const existingConfigs = this.listSubjectConfigs(eventId);
        return (0, excel_1.parseAndValidateScheduleExcel)(fileBuffer, ev.jenis, existingConfigs);
    }
    commitScheduleExcelImport(eventId, rows, replaceExisting) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const validRows = rows.filter((r) => r.isValid && r.tingkat && r.hari);
        if (validRows.length === 0) {
            throw new Error('Tidak ada baris jadwal valid untuk diimpor.');
        }
        this.db.transaction(() => {
            if (replaceExisting) {
                this.db.prepare('DELETE FROM schedules WHERE event_id = ?').run(eventId);
            }
            const insSch = this.db.prepare(`INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            const upsertSub = this.db.prepare(`INSERT INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default, target_grup, target_kelas)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(event_id, tingkat, mata_ujian) DO UPDATE SET
           durasi_default = excluded.durasi_default,
           target_grup = excluded.target_grup,
           target_kelas = excluded.target_kelas`);
            for (const r of validRows) {
                const tingkat = r.tingkat;
                const target = this.normalizeTarget(r.target_grup, r.target_kelas, tingkat);
                const endTime = (0, validation_1.calculateEndTime)(r.waktu_mulai, r.durasi_menit);
                insSch.run(eventId, r.hari, r.tanggal, r.jam_ke, r.waktu_mulai, endTime, tingkat, r.mata_ujian.trim(), r.durasi_menit, target.target_grup, target.target_kelas);
                upsertSub.run(eventId, tingkat, r.mata_ujian.trim(), r.durasi_menit, target.target_grup, target.target_kelas);
            }
            this.examDb.logActivity(eventId, 'IMPORT_JADWAL', `Mengimpor ${validRows.length} entri jadwal ujian dari Excel (${replaceExisting ? 'ganti jadwal lama' : 'tambah jadwal'})`);
        })();
        return { importedCount: validRows.length };
    }
    // ===================== LOGS & BACKUP =====================
    listActivityLogs(eventId) {
        if (eventId) {
            return this.db
                .prepare('SELECT * FROM activity_logs WHERE event_id = ? OR event_id IS NULL ORDER BY id DESC LIMIT 200')
                .all(eventId);
        }
        return this.db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 200').all();
    }
    listBackupFiles() {
        return (0, backup_1.listBackups)(this.examDb);
    }
    async backupNow(targetPath) {
        return (0, backup_1.createManualBackup)(this.examDb, targetPath);
    }
    async restoreBackup(sourceDbPath) {
        return (0, backup_1.restoreDatabaseFromFile)(this.examDb, sourceDbPath);
    }
    // ===================== EXCEL & PDF EXPORTS =====================
    getTemplateExcel(eventJenis) {
        return (0, excel_1.generateExcelTemplateBuffer)(eventJenis);
    }
    exportEventExcel(eventId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const students = this.listStudents(eventId);
        const rooms = this.listRooms(eventId);
        const assignments = this.db
            .prepare('SELECT student_id, room_id, meja_no, kursi_no FROM room_assignments WHERE event_id = ?')
            .all(eventId);
        this.examDb.logActivity(eventId, 'EXPORT_EXCEL', `Mengekspor data peserta ke Excel (${students.length} baris)`);
        return (0, excel_1.exportEventDataToExcel)(ev.nama, students, assignments, rooms, ev.jenis);
    }
    getRoomRosters(eventId, roomId) {
        const rooms = this.listRooms(eventId).filter((r) => !roomId || r.id === roomId);
        const students = this.listStudents(eventId);
        const stuMap = new Map(students.map((s) => [s.id, s]));
        const assignments = this.db
            .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
            .all(eventId);
        const result = [];
        for (const room of rooms) {
            const rStudents = assignments
                .filter((a) => a.room_id === room.id)
                .map((a) => stuMap.get(a.student_id))
                .filter(Boolean);
            if (rStudents.length > 0) {
                result.push({ room, students: rStudents });
            }
        }
        return result;
    }
    getStudentPhotoBytesMap(eventId) {
        const students = this.listStudents(eventId);
        const photoCache = new Map();
        const map = new Map();
        for (const s of students) {
            if (!s.foto_path) {
                map.set(s.id, null);
                continue;
            }
            const base = path_1.default.basename(s.foto_path);
            if (photoCache.has(base)) {
                map.set(s.id, photoCache.get(base) ?? null);
                continue;
            }
            const full = path_1.default.join(this.examDb.photosDir, base);
            let bytes = null;
            if (fs_1.default.existsSync(full)) {
                try {
                    bytes = new Uint8Array(fs_1.default.readFileSync(full));
                }
                catch {
                    bytes = null;
                }
            }
            photoCache.set(base, bytes);
            map.set(s.id, bytes);
        }
        return map;
    }
    async generateKartuPdf(eventId, filter) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const schedules = this.listSchedules(eventId);
        const students = this.listStudents(eventId);
        const rooms = this.listRooms(eventId);
        const roomMap = new Map(rooms.map((r) => [r.id, r.nama]));
        const assignments = this.db
            .prepare('SELECT * FROM room_assignments WHERE event_id = ?')
            .all(eventId);
        const assignMap = new Map(assignments.map((a) => [a.student_id, a.room_id]));
        let filtered = students;
        if (filter.mode === 'room' && filter.roomId) {
            filtered = students.filter((s) => assignMap.get(s.id) === filter.roomId);
        }
        else if (filter.mode === 'class' && filter.kelas) {
            filtered = students.filter((s) => s.kelas === filter.kelas);
        }
        const specialClasses = this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas);
        const photoMap = this.getStudentPhotoBytesMap(eventId);
        const items = filtered.map((s) => {
            const rId = assignMap.get(s.id);
            return {
                student: s,
                roomName: rId ? (roomMap.get(rId) ?? 'Belum Diatur') : 'Belum Diatur',
                photoBytes: photoMap.get(s.id) ?? null,
            };
        });
        const bytes = await (0, pdfGenerator_1.generateKartuPesertaPdf)({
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
    async generateLabelSoalPdfForEvent(eventId, roomId, colorOpts) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = {
            ...this.getSchoolSettings(),
            ...(colorOpts?.bgHeader ? { label_bg_header: colorOpts.bgHeader } : {}),
            ...(colorOpts?.bgAccent ? { label_bg_accent: colorOpts.bgAccent } : {}),
        };
        const schedules = this.listSchedules(eventId);
        const rosters = this.getRoomRosters(eventId, roomId);
        const specialSet = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        // Group schedules by (tanggal, jam_ke, waktu_mulai, waktu_selesai) so non-uniform times keep separate labels
        const slotMap = new Map();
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
        const items = [];
        for (const slot of Array.from(slotMap.values()).sort((a, b) => a.tanggal.localeCompare(b.tanggal) ||
            a.jamKe - b.jamKe ||
            a.waktuMulai.localeCompare(b.waktuMulai))) {
            for (const { room, students } of rosters) {
                const applicable = slot.entries.filter((sc) => students.some((st) => (0, validation_1.doesTargetApplyToStudent)(sc.target_grup, sc.target_kelas, sc.tingkat, st, specialSet)));
                if (applicable.length === 0)
                    continue;
                const classCountsMap = new Map();
                for (const s of students) {
                    classCountsMap.set(s.kelas, (classCountsMap.get(s.kelas) ?? 0) + 1);
                }
                const classCounts = Array.from(classCountsMap.entries())
                    .sort((a, b) => (0, validation_1.compareKelas)(a[0], b[0]))
                    .map(([kelas, count]) => ({ kelas, count }));
                const subjectsByTingkat = [...applicable]
                    .sort((a, b) => a.tingkat - b.tingkat || a.id - b.id)
                    .map((sc) => ({
                    tingkat: sc.tingkat,
                    mataUjian: sc.mata_ujian,
                    targetLabel: sc.target_grup && sc.target_grup !== 'SEMUA'
                        ? (0, validation_1.formatTargetLabel)(sc.target_grup, sc.target_kelas)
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
        const bytes = await (0, pdfGenerator_1.generateLabelSoalPdf)({ event: ev, school, items });
        this.examDb.logActivity(eventId, 'CETAK_LABEL_SOAL', `Mencetak PDF Label Soal (${items.length} label)`);
        return bytes;
    }
    async generateLabelLjkPdfForEvent(eventId, roomId, colorOpts) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = {
            ...this.getSchoolSettings(),
            ...(colorOpts?.bgHeader ? { label_bg_header: colorOpts.bgHeader } : {}),
            ...(colorOpts?.bgAccent ? { label_bg_accent: colorOpts.bgAccent } : {}),
        };
        const rosters = this.getRoomRosters(eventId, roomId);
        const items = rosters.map(({ room, students }) => {
            const classCountsMap = new Map();
            for (const s of students) {
                classCountsMap.set(s.kelas, (classCountsMap.get(s.kelas) ?? 0) + 1);
            }
            return {
                room,
                classCounts: Array.from(classCountsMap.entries())
                    .sort((a, b) => (0, validation_1.compareKelas)(a[0], b[0]))
                    .map(([kelas, count]) => ({ kelas, count })),
                totalPeserta: students.length,
            };
        });
        const bytes = await (0, pdfGenerator_1.generateLabelLjkPdf)({ event: ev, school, items });
        this.examDb.logActivity(eventId, 'CETAK_LABEL_LJK', `Mencetak PDF Label Amplop LJK (${items.length} label)`);
        return bytes;
    }
    async generateDaftarPesertaPdfForEvent(eventId, roomId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const rosters = this.getRoomRosters(eventId, roomId);
        const bytes = await (0, pdfGenerator_1.generateDaftarPesertaPdf)({
            event: ev,
            school,
            rooms: rosters,
            assets: this.getPdfAssets(),
        });
        this.examDb.logActivity(eventId, 'CETAK_DAFTAR_PESERTA', `Mencetak PDF Daftar Peserta (${rosters.length} ruangan)`);
        return bytes;
    }
    buildDaftarHadirJamSessions(eventId, roomId, filter) {
        const rosters = this.getRoomRosters(eventId, roomId);
        const specialSet = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        const allSchedules = [...this.listSchedules(eventId)].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.jam_ke - b.jam_ke || a.tingkat - b.tingkat);
        const filterHari = (filter?.hari ?? '').trim().toLowerCase();
        const filterTgl = (filter?.tanggal ?? '').trim();
        const filterJam = filter?.jamKe;
        const slotMap = new Map();
        for (const sc of allSchedules) {
            if (filterTgl && sc.tanggal !== filterTgl)
                continue;
            if (!filterTgl && filterHari && sc.hari.toLowerCase() !== filterHari)
                continue;
            if (filterJam !== undefined && sc.jam_ke !== filterJam)
                continue;
            const key = `${sc.tanggal}|${sc.hari}|${sc.jam_ke}`;
            const list = slotMap.get(key) ?? [];
            list.push(sc);
            slotMap.set(key, list);
        }
        const sessions = [];
        for (const slotSchedules of slotMap.values()) {
            const first = slotSchedules[0];
            const slotRooms = [];
            for (const r of rosters) {
                const eligibleStudents = r.students.filter((st) => slotSchedules.some((s) => (0, validation_1.doesTargetApplyToStudent)(s.target_grup, s.target_kelas, s.tingkat, st, specialSet)));
                if (eligibleStudents.length === 0)
                    continue;
                const roomSubjects = Array.from(new Set(slotSchedules
                    .filter((s) => eligibleStudents.some((st) => (0, validation_1.doesTargetApplyToStudent)(s.target_grup, s.target_kelas, s.tingkat, st, specialSet)))
                    .map((s) => s.mata_ujian.trim())
                    .filter(Boolean)));
                slotRooms.push({
                    room: r.room,
                    students: eligibleStudents,
                    mataUjianLabel: roomSubjects.join(', '),
                });
            }
            if (slotRooms.length === 0)
                continue;
            const starts = slotSchedules.map((s) => s.waktu_mulai).filter(Boolean).sort();
            const ends = slotSchedules.map((s) => s.waktu_selesai).filter(Boolean).sort();
            const waktu = starts.length > 0 && ends.length > 0 ? `${starts[0]}-${ends[ends.length - 1]}` : '';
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
    async generateDaftarHadirPdfForEvent(eventId, hari = '', tanggal = '', roomId, options) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const rosters = this.getRoomRosters(eventId, roomId);
        const cleanHari = (hari ?? '').trim();
        const cleanTanggal = (tanggal ?? '').trim();
        const hasDateOrDay = Boolean(cleanHari || cleanTanggal);
        const requestedMode = options?.mode ?? (hasDateOrDay || options?.jamKe !== undefined ? 'semua' : 'kosong');
        if (requestedMode === 'kosong') {
            const bytes = await (0, pdfGenerator_1.generateDaftarHadirPdf)({
                event: ev,
                school,
                rooms: rosters,
                hari: '',
                tanggal: '',
                assets: this.getPdfAssets(),
            });
            this.examDb.logActivity(eventId, 'CETAK_DAFTAR_HADIR', `Mencetak PDF Daftar Hadir Kosong (Manual) (${rosters.length} ruangan)`);
            return bytes;
        }
        const sessions = this.buildDaftarHadirJamSessions(eventId, roomId, hasDateOrDay || options?.jamKe !== undefined
            ? { hari: cleanHari, tanggal: cleanTanggal, jamKe: options?.jamKe }
            : undefined);
        if (sessions.length === 0) {
            throw new Error('Jadwal ujian belum diatur atau belum ada peserta terdaftar pada jam/hari tersebut.');
        }
        const bytes = await (0, pdfGenerator_1.generateDaftarHadirPdf)({
            event: ev,
            school,
            sessions,
            assets: this.getPdfAssets(),
        });
        const totalPagesScope = sessions.length === 1
            ? `${sessions[0].hari} (${sessions[0].tanggal}) Jam ke-${sessions[0].jamKe}`
            : `Semua Hari & Jam (${sessions.length} sesi)`;
        this.examDb.logActivity(eventId, 'CETAK_DAFTAR_HADIR', `Mencetak PDF Daftar Hadir ${totalPagesScope}`);
        return bytes;
    }
    async generateNomorMejaPdfForEvent(eventId, roomId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const plans = this.getRoomSeatingPlans(eventId, roomId);
        const school = this.getSchoolSettings();
        const assets = this.getPdfAssets();
        const photoMap = this.getStudentPhotoBytesMap(eventId);
        const bytes = await (0, pdfGenerator_1.generateNomorMejaPdf)({
            event: ev,
            plans,
            school,
            assets,
            photoMap,
        });
        this.examDb.logActivity(eventId, 'CETAK_NOMOR_MEJA', `Mencetak PDF Label Nomor Meja (${plans.length} ruangan)`);
        return bytes;
    }
    async generateDenahPdfForEvent(eventId, roomId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const plans = this.getRoomSeatingPlans(eventId, roomId);
        const photoMap = ev.jenis === 'ASAJ' ? this.getStudentPhotoBytesMap(eventId) : undefined;
        const bytes = await (0, pdfGenerator_1.generateDenahRuanganPdf)({ event: ev, school, plans, photoMap });
        this.examDb.logActivity(eventId, 'CETAK_DENAH', `Mencetak PDF Denah Tempat Duduk (${plans.length} ruangan)`);
        return bytes;
    }
    async generateBeritaAcaraPdfForEvent(eventId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const assets = this.getPdfAssets();
        const bytes = await (0, pdfGenerator_1.generateBeritaAcaraPdf)({ event: ev, school, assets });
        this.examDb.logActivity(eventId, 'CETAK_BERITA_ACARA', `Mencetak PDF Berita Acara (${ev.jenis} TA ${ev.tahun_ajaran})`);
        return bytes;
    }
    async generateLjkPdfForEvent(eventId, options) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const assets = this.getPdfAssets();
        const soalCount = options?.soalCount === 20 || options?.soalCount === 40
            ? options.soalCount
            : ev.jenis === 'ASTS'
                ? 20
                : 40;
        const bytes = await (0, pdfGenerator_1.generateLjkPdf)({ event: ev, school, assets, soalCount });
        this.examDb.logActivity(eventId, 'CETAK_LJK', `Mencetak PDF LJK Exam Reader (${ev.jenis} TA ${ev.tahun_ajaran}, ${soalCount} soal PG)`);
        return bytes;
    }
    async generatePanduanPdf() {
        return (0, pdfGenerator_1.generatePanduanPanitiaPdf)();
    }
    getSkenarioMatrix(eventId) {
        const students = this.listStudents(eventId);
        const rooms = this.listRooms(eventId);
        const distribution = this.getSavedDistributionReport(eventId);
        const specialClasses = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        return (0, skenario_1.buildSkenarioMatrix)({ students, rooms, distribution, specialClasses });
    }
    exportSkenarioExcel(eventId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const matrix = this.getSkenarioMatrix(eventId);
        const title = `SKENARIO PEMBAGIAN RUANG ${ev.jenis} ${ev.semester.toUpperCase()} T.P ${ev.tahun_ajaran}`;
        this.examDb.logActivity(eventId, 'EXPORT_SKENARIO_EXCEL', `Mengekspor Rekap Skenario Ruang ke Excel`);
        return (0, excel_1.exportSkenarioMatrixToExcel)(ev.nama, title, matrix);
    }
    async generateSkenarioPdfForEvent(eventId, mode) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const school = this.getSchoolSettings();
        const matrix = this.getSkenarioMatrix(eventId);
        const bytes = await (0, pdfGenerator_1.generateSkenarioPdf)({ event: ev, school, matrix, mode });
        this.examDb.logActivity(eventId, 'CETAK_SKENARIO', `Mencetak PDF Rekap Skenario Ruang (${mode === 'detail-lp' ? 'Detail L/P' : 'Ringkas'})`);
        return bytes;
    }
    exportArchiveWorkbookExcel(eventId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const students = this.listStudents(eventId);
        const rooms = this.listRooms(eventId);
        const assignments = this.db
            .prepare('SELECT student_id, room_id, meja_no, kursi_no FROM room_assignments WHERE event_id = ?')
            .all(eventId);
        const matrix = this.getSkenarioMatrix(eventId);
        const skenarioTitle = `SKENARIO PEMBAGIAN RUANG ${ev.jenis} ${ev.semester.toUpperCase()} T.P ${ev.tahun_ajaran}`;
        this.examDb.logActivity(eventId, 'EXPORT_ARSIP_EXCEL', 'Mengekspor Excel Arsip (Data Peserta + Skenario Detail L+P + Skenario Ringkas)');
        return (0, excel_1.exportArchiveWorkbookToExcel)({
            eventName: ev.nama,
            skenarioTitle,
            students,
            rooms,
            assignments,
            matrix,
        });
    }
    async generateAllDocumentsZipForEvent(eventId, colorOpts) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const students = this.listStudents(eventId);
        const rosters = this.getRoomRosters(eventId);
        const schedules = this.listSchedules(eventId);
        const plans = this.getRoomSeatingPlans(eventId);
        const distribution = this.getSavedDistributionReport(eventId);
        const zip = new adm_zip_1.default();
        let addedCount = 0;
        const addFile = (entryName, bytes) => {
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
                const hadirJamBytes = await (0, pdfGenerator_1.generateDaftarHadirPdf)({
                    event: ev,
                    school,
                    sessions: [sess],
                    assets,
                });
                addFile(`05_Daftar_Hadir/Daftar_Hadir_${String(i + 1).padStart(2, '0')}_${safeHari}_${safeTgl}_Jam_${jamNum}.pdf`, hadirJamBytes);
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
        this.examDb.logActivity(eventId, 'CETAK_MASSAL_ZIP', `Mengunduh bundel arsip dokumen (${addedCount} file PDF & Excel dalam ZIP)`);
        return new Uint8Array(zip.toBuffer());
    }
    // ===================== KARTU UJIAN PRAKTIK (KELAS 9) =====================
    static DEFAULT_PRAKTIK_SUBJECTS = [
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
    getDefaultPraktikConfig() {
        const school = this.getSchoolSettings();
        const events = this.listEvents();
        const asajEvent = events.find((e) => e.jenis === 'ASAJ') ?? events[0];
        const defaultItems = ExamService.DEFAULT_PRAKTIK_SUBJECTS.map((nama) => ({
            nama,
            target: 'SEMUA',
        }));
        return {
            tahunAjaran: asajEvent?.tahun_ajaran || '2025 - 2026',
            lokasiPengesahan: school.lokasi_pengesahan || 'Bogor',
            tanggalPengesahan: school.tanggal_pengesahan || new Date().toISOString().slice(0, 10),
            subjects: [...ExamService.DEFAULT_PRAKTIK_SUBJECTS],
            subjectItems: defaultItems,
        };
    }
    getPraktikConfig() {
        const fallback = this.getDefaultPraktikConfig();
        const row = this.db
            .prepare("SELECT value FROM app_meta WHERE key = 'praktik_config'")
            .get();
        if (!row?.value)
            return fallback;
        try {
            const parsed = JSON.parse(row.value);
            const rawItems = Array.isArray(parsed.subjectItems)
                ? parsed.subjectItems
                : Array.isArray(parsed.subjects)
                    ? parsed.subjects
                    : fallback.subjectItems;
            const subjectItems = (0, validation_1.normalizePraktikSubjectItems)(rawItems);
            return {
                tahunAjaran: typeof parsed.tahunAjaran === 'string' && parsed.tahunAjaran.trim()
                    ? parsed.tahunAjaran.trim()
                    : fallback.tahunAjaran,
                lokasiPengesahan: typeof parsed.lokasiPengesahan === 'string'
                    ? parsed.lokasiPengesahan.trim()
                    : fallback.lokasiPengesahan,
                tanggalPengesahan: typeof parsed.tanggalPengesahan === 'string' && parsed.tanggalPengesahan.trim()
                    ? parsed.tanggalPengesahan.trim()
                    : fallback.tanggalPengesahan,
                subjects: subjectItems.map((i) => i.nama),
                subjectItems,
            };
        }
        catch {
            return fallback;
        }
    }
    savePraktikConfig(input) {
        const current = this.getPraktikConfig();
        const subjectItems = Array.isArray(input.subjectItems)
            ? (0, validation_1.normalizePraktikSubjectItems)(input.subjectItems)
            : Array.isArray(input.subjects)
                ? (0, validation_1.normalizePraktikSubjectItems)(input.subjects)
                : (current.subjectItems ?? (0, validation_1.normalizePraktikSubjectItems)(current.subjects));
        const next = {
            tahunAjaran: input.tahunAjaran !== undefined
                ? String(input.tahunAjaran ?? '').trim() || current.tahunAjaran
                : current.tahunAjaran,
            lokasiPengesahan: input.lokasiPengesahan !== undefined
                ? String(input.lokasiPengesahan ?? '').trim()
                : current.lokasiPengesahan,
            tanggalPengesahan: input.tanggalPengesahan !== undefined
                ? String(input.tanggalPengesahan ?? '').trim()
                : current.tanggalPengesahan,
            subjects: subjectItems.map((i) => i.nama),
            subjectItems,
        };
        this.db
            .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('praktik_config', ?)")
            .run(JSON.stringify(next));
        this.examDb.logActivity(null, 'SIMPAN_PRAKTIK_CONFIG', `Menyimpan pengaturan Kartu Ujian Praktik (${next.subjects.length} mapel)`);
        return next;
    }
    listPraktikImportedStudents() {
        const rows = this.db
            .prepare('SELECT * FROM praktik_students ORDER BY kelas ASC, nama ASC, id ASC')
            .all();
        return rows.sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas) ||
            a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) ||
            a.id - b.id);
    }
    listPraktikEventSources() {
        const events = this.listEvents();
        const out = [];
        for (const ev of events) {
            const grade9 = this.db
                .prepare('SELECT kelas FROM students WHERE event_id = ? AND tingkat = 9')
                .all(ev.id);
            if (grade9.length === 0)
                continue;
            const classes = Array.from(new Set(grade9.map((r) => r.kelas))).sort(validation_1.compareKelas);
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
    getPraktikState() {
        const masterGrade9 = this.listMasterStudents().filter((s) => s.tingkat === 9);
        const masterGrade9Classes = Array.from(new Set(masterGrade9.map((s) => s.kelas))).sort(validation_1.compareKelas);
        return {
            config: this.getPraktikConfig(),
            eventSources: this.listPraktikEventSources(),
            importedStudents: this.listPraktikImportedStudents(),
            masterGrade9Count: masterGrade9.length,
            masterGrade9Classes,
            defaultSubjects: [...ExamService.DEFAULT_PRAKTIK_SUBJECTS],
        };
    }
    previewPraktikExcel(fileBuffer, replaceExisting = true) {
        const existingAsStudents = this.listPraktikImportedStudents().map((s) => ({
            ...s,
            event_id: 0,
            tingkat: 9,
            foto_path: '',
        }));
        // Validasi ketat Kelas 9 menggunakan aturan ASAJ
        return (0, excel_1.parseAndValidateExcel)(fileBuffer, 'ASAJ', existingAsStudents, replaceExisting);
    }
    commitPraktikExcelImport(validRows, replaceExisting = true) {
        const rowsToInsert = validRows.filter((r) => r.isValid && r.jk && r.tingkat === 9);
        this.db.transaction(() => {
            if (replaceExisting) {
                this.db.prepare('DELETE FROM praktik_students').run();
            }
            const ins = this.db.prepare(`INSERT INTO praktik_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tempat_lahir, tanggal_lahir)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            for (const r of rowsToInsert) {
                const cleanNp = r.nomor_peserta && r.nomor_peserta.trim() ? r.nomor_peserta.trim() : null;
                ins.run(r.nomor_urut_excel, r.nisn, r.nipd, r.nama, r.jk, r.kelas, cleanNp, (r.tempat_lahir ?? '').trim(), (r.tanggal_lahir ?? '').trim());
            }
            this.examDb.logActivity(null, 'IMPORT_PRAKTIK_KELAS9', `Mengimpor ${rowsToInsert.length} peserta Kelas 9 untuk Kartu Ujian Praktik`);
        })();
        return { importedCount: rowsToInsert.length };
    }
    clearPraktikStudents() {
        this.db.prepare('DELETE FROM praktik_students').run();
        this.examDb.logActivity(null, 'HAPUS_PRAKTIK_KELAS9', 'Menghapus data peserta Kelas 9 hasil import Ujian Praktik');
    }
    generatePraktikNumbers(config) {
        const imported = this.listPraktikImportedStudents();
        if (imported.length === 0) {
            throw new Error('Belum ada data peserta Kelas 9 pada modul Ujian Praktik.');
        }
        const school = this.getSchoolSettings();
        const asStudents = imported.map((s) => ({
            ...s,
            event_id: 0,
            tingkat: 9,
            foto_path: '',
        }));
        const generated = (0, validation_1.generateAsajParticipantNumbers)(asStudents, new Set(), {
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
        this.examDb.logActivity(null, 'GENERATE_NOMOR_PRAKTIK', `Generate Nomor Peserta US Praktik untuk ${generated.length} siswa Kelas 9`);
        return { count: generated.length };
    }
    async generateKartuPraktikPdfForModule(options) {
        const config = this.getPraktikConfig();
        const subjectItems = config.subjectItems ?? (0, validation_1.normalizePraktikSubjectItems)(config.subjects);
        if (subjectItems.length === 0) {
            throw new Error('Daftar mata pelajaran ujian praktik belum diatur.');
        }
        let rawStudents = [];
        if (options.sourceType === 'imported') {
            const masterKhusus = new Set(this.listMasterStudents()
                .filter((m) => m.is_khusus === 1)
                .map((m) => m.kelas.trim().toUpperCase()));
            const classKhususRows = this.db
                .prepare('SELECT DISTINCT UPPER(TRIM(kelas)) as k FROM class_settings WHERE is_khusus = 1')
                .all();
            for (const row of classKhususRows)
                masterKhusus.add(row.k);
            rawStudents = this.listPraktikImportedStudents().map((s) => ({
                nama: s.nama,
                kelas: s.kelas,
                nisn: s.nisn,
                nipd: s.nipd,
                nomor_peserta: s.nomor_peserta,
                isKhusus: masterKhusus.has(s.kelas.trim().toUpperCase()),
            }));
        }
        else if (options.sourceType === 'master') {
            const master9 = this.listMasterStudents().filter((s) => s.tingkat === 9);
            // Coba cocokan nomor_peserta dari event ASAJ (jika ada) berdasarkan NISN agar nomor ujian terisi otomatis
            const asajEvent = this.listEvents().find((e) => e.jenis === 'ASAJ');
            const asajNumByNisn = new Map();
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
                isKhusus: m.is_khusus === 1,
            }));
        }
        else {
            const targetEventId = options.eventId ?? this.listPraktikEventSources()[0]?.eventId;
            if (!targetEventId) {
                throw new Error('Belum ada event di database yang memiliki peserta Kelas 9.');
            }
            const specialSet = new Set(this.listClassSettingsRaw(targetEventId)
                .filter((c) => c.is_khusus === 1)
                .map((c) => c.kelas.trim().toUpperCase()));
            rawStudents = this.listStudents(targetEventId)
                .filter((s) => s.tingkat === 9)
                .map((s) => ({
                nama: s.nama,
                kelas: s.kelas,
                nisn: s.nisn,
                nipd: s.nipd,
                nomor_peserta: s.nomor_peserta,
                isKhusus: specialSet.has(s.kelas.trim().toUpperCase()),
            }));
        }
        const cleanKelas = (options.kelasFilter ?? '').trim().toUpperCase();
        const filtered = cleanKelas && cleanKelas !== 'SEMUA'
            ? rawStudents.filter((s) => s.kelas.trim().toUpperCase() === cleanKelas)
            : rawStudents;
        if (filtered.length === 0) {
            throw new Error('Tidak ada peserta Kelas 9 yang sesuai dengan sumber/filter terpilih.');
        }
        const sorted = [...filtered].sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas) ||
            a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }));
        const school = this.getSchoolSettings();
        const assets = this.getPdfAssets();
        const bytes = await (0, pdfGenerator_1.generateKartuPraktikPdf)({
            tahunAjaran: config.tahunAjaran,
            lokasiPengesahan: config.lokasiPengesahan,
            tanggalPengesahan: config.tanggalPengesahan,
            school,
            students: sorted,
            subjects: subjectItems.map((i) => i.nama),
            subjectItems,
            assets,
        });
        this.examDb.logActivity(options.sourceType === 'event' ? (options.eventId ?? null) : null, 'CETAK_KARTU_PRAKTIK', `Mencetak PDF Kartu Ujian Praktik A6 (${sorted.length} peserta Kelas 9, ${subjectItems.length} mapel)`);
        return bytes;
    }
    // ===================== MASTER SISWA TAHUNAN (SOLUSI #2) =====================
    backfillMasterFromLatestEventIfNeeded() {
        const flag = this.db
            .prepare("SELECT value FROM app_meta WHERE key = 'master_backfill_done'")
            .get();
        if (flag?.value === '1')
            return 0;
        const existingCount = this.db.prepare('SELECT COUNT(*) as c FROM master_students').get().c;
        if (existingCount > 0) {
            this.db
                .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('master_backfill_done', '1')")
                .run();
            return 0;
        }
        const events = this.listEvents();
        let bestEventId = null;
        for (const ev of events) {
            const cnt = this.db.prepare('SELECT COUNT(*) as c FROM students WHERE event_id = ?').get(ev.id).c;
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
        if (!bestEventId)
            return 0;
        const res = this.pullMasterFromEvent(bestEventId, false);
        return res.importedCount;
    }
    listMasterStudents() {
        const rows = this.db.prepare('SELECT * FROM master_students').all();
        return rows.sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas) ||
            a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) ||
            a.id - b.id);
    }
    listMasterClassesWithStats() {
        const students = this.listMasterStudents();
        const map = new Map();
        for (const s of students) {
            const cur = map.get(s.kelas) ?? {
                kelas: s.kelas,
                tingkat: s.tingkat,
                isKhusus: s.is_khusus === 1,
                total: 0,
                countL: 0,
                countP: 0,
            };
            if (s.is_khusus === 1)
                cur.isKhusus = true;
            cur.total++;
            if (s.jk === 'L')
                cur.countL++;
            else
                cur.countP++;
            map.set(s.kelas, cur);
        }
        return Array.from(map.values()).sort((a, b) => (0, validation_1.compareKelas)(a.kelas, b.kelas));
    }
    toggleMasterClassKhusus(kelas, isKhusus) {
        const val = isKhusus ? 1 : 0;
        this.db.prepare('UPDATE master_students SET is_khusus = ? WHERE kelas = ?').run(val, kelas);
        this.examDb.logActivity(null, 'UBAH_KELAS_MASTER', `Mengatur kelas ${kelas} di Master Siswa menjadi ${isKhusus ? 'Santri' : 'Reguler'}`);
    }
    previewMasterExcel(fileBuffer, replaceExisting) {
        const existingAsStudents = this.listMasterStudents().map((s) => ({
            ...s,
            event_id: 0,
            nomor_peserta: null,
        }));
        // Terima Tingkat 7, 8, 9 secara lengkap
        return (0, excel_1.parseAndValidateExcel)(fileBuffer, 'ASAS', existingAsStudents, replaceExisting);
    }
    commitMasterExcelImport(validRows, replaceExisting) {
        const rowsToInsert = validRows.filter((r) => r.isValid && r.jk && r.tingkat);
        this.db.transaction(() => {
            const existingKhususMap = new Map();
            for (const m of this.listMasterStudents()) {
                if (m.is_khusus === 1)
                    existingKhususMap.set(m.kelas, 1);
            }
            const prevPhotos = replaceExisting ? this.listMasterStudents().map((s) => s.foto_path).filter(Boolean) : [];
            if (replaceExisting) {
                this.db.prepare('DELETE FROM master_students').run();
            }
            const ins = this.db.prepare(`INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`);
            for (const r of rowsToInsert) {
                ins.run(r.nomor_urut_excel, r.nisn, r.nipd, r.nama, r.jk, r.kelas, r.tingkat, existingKhususMap.get(r.kelas) ?? 0, (r.tempat_lahir ?? '').trim(), (r.tanggal_lahir ?? '').trim());
            }
            for (const fp of prevPhotos) {
                this.removeStudentPhotoFile(fp);
            }
            this.examDb.logActivity(null, 'IMPORT_MASTER_SISWA', `Mengimpor ${rowsToInsert.length} siswa ke Master Siswa (${replaceExisting ? 'ganti data lama' : 'tambah mutasi masuk'})`);
        })();
        return { importedCount: rowsToInsert.length };
    }
    createMasterStudent(input) {
        const nama = (input.nama ?? '').trim();
        if (!nama)
            throw new Error('Nama siswa wajib diisi.');
        const jk = (0, validation_1.normalizeGender)(input.jk);
        if (!jk)
            throw new Error('Jenis kelamin harus L atau P.');
        const parsedKelas = (0, validation_1.parseKelas)(input.kelas);
        const kelasErr = (0, validation_1.validateKelasForEvent)(parsedKelas.tingkat, 'ASAS');
        if (kelasErr || !parsedKelas.tingkat) {
            throw new Error(kelasErr || 'Format kelas tidak valid.');
        }
        const nisn = (input.nisn ?? '').trim();
        const nipd = (input.nipd ?? '').trim();
        if (nisn) {
            const dup = this.db.prepare('SELECT id FROM master_students WHERE nisn = ?').get(nisn);
            if (dup)
                throw new Error(`NISN "${nisn}" sudah terdaftar di Master Siswa.`);
        }
        const existingClassRow = this.db
            .prepare('SELECT is_khusus FROM master_students WHERE kelas = ? LIMIT 1')
            .get(parsedKelas.kelas);
        const isKhususInt = input.is_khusus !== undefined
            ? input.is_khusus
                ? 1
                : 0
            : existingClassRow?.is_khusus ?? 0;
        const maxSeqRow = this.db
            .prepare('SELECT COALESCE(MAX(nomor_urut_excel), 0) as m FROM master_students')
            .get();
        const nextUrut = (maxSeqRow?.m ?? 0) + 1;
        const info = this.db
            .prepare(`INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`)
            .run(nextUrut, nisn, nipd, nama, jk, parsedKelas.kelas, parsedKelas.tingkat, isKhususInt, (input.tempat_lahir ?? '').trim(), (input.tanggal_lahir ?? '').trim());
        this.examDb.logActivity(null, 'TAMBAH_MASTER_SISWA', `Menambahkan siswa mutasi masuk "${nama}" (${parsedKelas.kelas})`);
        return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(Number(info.lastInsertRowid));
    }
    updateMasterStudent(id, input) {
        const existing = this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(id);
        if (!existing)
            throw new Error('Siswa tidak ditemukan di Master Siswa.');
        const nama = (input.nama ?? '').trim();
        if (!nama)
            throw new Error('Nama siswa wajib diisi.');
        const jk = (0, validation_1.normalizeGender)(input.jk);
        if (!jk)
            throw new Error('Jenis kelamin harus L atau P.');
        const parsedKelas = (0, validation_1.parseKelas)(input.kelas);
        const kelasErr = (0, validation_1.validateKelasForEvent)(parsedKelas.tingkat, 'ASAS');
        if (kelasErr || !parsedKelas.tingkat) {
            throw new Error(kelasErr || 'Format kelas tidak valid.');
        }
        const nisn = (input.nisn ?? '').trim();
        const nipd = (input.nipd ?? '').trim();
        if (nisn) {
            const dup = this.db.prepare('SELECT id FROM master_students WHERE nisn = ? AND id != ?').get(nisn, id);
            if (dup)
                throw new Error(`NISN "${nisn}" sudah dipakai siswa lain di Master Siswa.`);
        }
        this.db
            .prepare(`UPDATE master_students
         SET nisn = ?, nipd = ?, nama = ?, jk = ?, kelas = ?, tingkat = ?, tempat_lahir = ?, tanggal_lahir = ?
         WHERE id = ?`)
            .run(nisn, nipd, nama, jk, parsedKelas.kelas, parsedKelas.tingkat, (input.tempat_lahir ?? '').trim(), (input.tanggal_lahir ?? '').trim(), id);
        this.examDb.logActivity(null, 'EDIT_MASTER_SISWA', `Memperbarui siswa Master "${nama}" (${parsedKelas.kelas})`);
        return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(id);
    }
    deleteMasterStudents(ids) {
        const cleanIds = Array.from(new Set(ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)));
        if (cleanIds.length === 0)
            return { deletedCount: 0 };
        const deletedCount = this.db.transaction(() => {
            let total = 0;
            const chunkSize = 400;
            for (let i = 0; i < cleanIds.length; i += chunkSize) {
                const chunk = cleanIds.slice(i, i + chunkSize);
                const placeholders = chunk.map(() => '?').join(',');
                const targets = this.db
                    .prepare(`SELECT id, foto_path FROM master_students WHERE id IN (${placeholders})`)
                    .all(...chunk);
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
    clearMasterStudents() {
        this.db.transaction(() => {
            const existing = this.listMasterStudents();
            this.db.prepare('DELETE FROM master_students').run();
            for (const s of existing) {
                this.removeStudentPhotoFile(s.foto_path);
            }
            this.examDb.logActivity(null, 'HAPUS_SEMUA_MASTER', 'Menghapus seluruh data Master Siswa');
        })();
    }
    getMasterStudentPhotosMap() {
        const students = this.listMasterStudents();
        const out = {};
        for (const s of students) {
            if (!s.foto_path)
                continue;
            const full = path_1.default.join(this.examDb.photosDir, path_1.default.basename(s.foto_path));
            if (!fs_1.default.existsSync(full))
                continue;
            try {
                const bytes = fs_1.default.readFileSync(full);
                const ext = path_1.default.extname(full).toLowerCase();
                const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
                out[s.id] = `data:${mime};base64,${bytes.toString('base64')}`;
            }
            catch {
                // skip
            }
        }
        return out;
    }
    saveMasterStudentPhoto(studentId, _filename, base64Data) {
        const stu = this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId);
        if (!stu)
            throw new Error('Siswa tidak ditemukan di Master Siswa.');
        const cleaned = base64Data.replace(/^data:image\/[^;]+;base64,/, '');
        const bytes = Buffer.from(cleaned, 'base64');
        const ext = this.detectImageExt(bytes);
        if (!ext)
            throw new Error('Format file foto harus gambar JPG atau PNG yang valid.');
        const oldPath = stu.foto_path;
        const destName = `photo_master_stu${studentId}_${Date.now()}${ext}`;
        fs_1.default.writeFileSync(path_1.default.join(this.examDb.photosDir, destName), bytes);
        this.db.prepare('UPDATE master_students SET foto_path = ? WHERE id = ?').run(destName, studentId);
        this.removeStudentPhotoFile(oldPath);
        this.examDb.logActivity(null, 'UPLOAD_FOTO_MASTER', `Mengunggah pas foto Master untuk ${stu.nama} (${stu.nisn})`);
        return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId);
    }
    deleteMasterStudentPhoto(studentId) {
        const stu = this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId);
        if (!stu)
            throw new Error('Siswa tidak ditemukan di Master Siswa.');
        const oldPath = stu.foto_path;
        this.db.prepare("UPDATE master_students SET foto_path = '' WHERE id = ?").run(studentId);
        this.removeStudentPhotoFile(oldPath);
        this.examDb.logActivity(null, 'HAPUS_FOTO_MASTER', `Menghapus pas foto Master ${stu.nama}`);
        return this.db.prepare('SELECT * FROM master_students WHERE id = ?').get(studentId);
    }
    importMasterStudentPhotosZip(zipBase64) {
        const cleaned = zipBase64.replace(/^data:[^;]+;base64,/, '');
        const buf = Buffer.from(cleaned, 'base64');
        let zip;
        try {
            zip = new adm_zip_1.default(buf);
        }
        catch {
            throw new Error('File ZIP tidak valid atau rusak.');
        }
        const students = this.listMasterStudents();
        const byNisn = new Map();
        for (const s of students) {
            const key = s.nisn.trim();
            if (key)
                byNisn.set(key, s);
        }
        const matchedStudentIds = [];
        const unmatchedFiles = [];
        const updates = [];
        for (const entry of zip.getEntries()) {
            if (entry.isDirectory || entry.entryName.includes('__MACOSX'))
                continue;
            const base = path_1.default.basename(entry.entryName);
            if (!base || base.startsWith('.'))
                continue;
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
            fs_1.default.writeFileSync(path_1.default.join(this.examDb.photosDir, destName), bytes);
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
                this.examDb.logActivity(null, 'UPLOAD_FOTO_ZIP_MASTER', `Upload massal ZIP pas foto Master: ${updates.length} cocok, ${unmatchedFiles.length} dilewati`);
            })();
        }
        return {
            uploadedCount: updates.length,
            matchedStudentIds,
            unmatchedFiles,
        };
    }
    pullMasterFromEvent(eventId, replaceExisting = true) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event sumber tidak ditemukan.');
        const students = this.listStudents(eventId);
        if (students.length === 0)
            throw new Error('Event sumber belum memiliki data peserta.');
        const specialSet = new Set(this.listClassSettingsRaw(eventId)
            .filter((c) => c.is_khusus === 1)
            .map((c) => c.kelas));
        this.db.transaction(() => {
            const oldPhotos = replaceExisting ? this.listMasterStudents().map((s) => s.foto_path).filter(Boolean) : [];
            if (replaceExisting) {
                this.db.prepare('DELETE FROM master_students').run();
            }
            const ins = this.db.prepare(`INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            for (const s of students) {
                ins.run(s.nomor_urut_excel, s.nisn, s.nipd, s.nama, s.jk, s.kelas, s.tingkat, specialSet.has(s.kelas) ? 1 : 0, s.tempat_lahir ?? '', s.tanggal_lahir ?? '', s.foto_path ?? '');
            }
            for (const fp of oldPhotos) {
                this.removeStudentPhotoFile(fp);
            }
            this.examDb.logActivity(eventId, 'SALIN_EVENT_KE_MASTER', `Menyalin ${students.length} siswa dari "${ev.nama}" ke Master Siswa`);
        })();
        return { importedCount: students.length };
    }
    syncEventStudentsFromMaster(eventId) {
        const ev = this.getEventById(eventId);
        if (!ev)
            throw new Error('Event tidak ditemukan.');
        const allMaster = this.listMasterStudents();
        const eligibleMaster = ev.jenis === 'ASAJ'
            ? allMaster.filter((m) => m.tingkat === 9)
            : allMaster;
        if (eligibleMaster.length === 0) {
            throw new Error(ev.jenis === 'ASAJ'
                ? 'Belum ada siswa Kelas 9 di Master Siswa. Silakan isi Master Siswa terlebih dahulu.'
                : 'Master Siswa masih kosong. Silakan import Excel di menu Master Siswa terlebih dahulu.');
        }
        const identityKey = (s) => {
            const nisn = (s.nisn || '').trim();
            if (nisn)
                return `NISN:${nisn}`;
            const nipd = (s.nipd || '').trim();
            if (nipd)
                return `NIPD:${nipd}`;
            return `NAMA:${s.nama.trim().toUpperCase()}|${s.kelas.trim().toUpperCase()}`;
        };
        const result = this.db.transaction(() => {
            const existing = this.listStudents(eventId);
            const existingByKey = new Map();
            for (const ex of existing) {
                existingByKey.set(identityKey(ex), ex);
            }
            const masterByKey = new Map();
            for (const m of eligibleMaster) {
                masterByKey.set(identityKey(m), m);
            }
            let addedCount = 0;
            let updatedCount = 0;
            let removedCount = 0;
            const updStmt = this.db.prepare(`UPDATE students
         SET nomor_urut_excel = ?, nisn = ?, nipd = ?, nama = ?, jk = ?, kelas = ?, tingkat = ?, tempat_lahir = ?, tanggal_lahir = ?, foto_path = CASE WHEN ? != '' THEN ? ELSE foto_path END
         WHERE id = ? AND event_id = ?`);
            const insStmt = this.db.prepare(`INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat, tempat_lahir, tanggal_lahir, foto_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`);
            for (const m of eligibleMaster) {
                const key = identityKey(m);
                const match = existingByKey.get(key);
                if (match) {
                    const mf = m.foto_path ?? '';
                    updStmt.run(m.nomor_urut_excel, m.nisn, m.nipd, m.nama, m.jk, m.kelas, m.tingkat, m.tempat_lahir ?? '', m.tanggal_lahir ?? '', mf, mf, match.id, eventId);
                    updatedCount++;
                }
                else {
                    insStmt.run(eventId, m.nomor_urut_excel, m.nisn, m.nipd, m.nama, m.jk, m.kelas, m.tingkat, m.tempat_lahir ?? '', m.tanggal_lahir ?? '', m.foto_path ?? '');
                    addedCount++;
                }
            }
            const removedPhotos = [];
            for (const ex of existing) {
                const key = identityKey(ex);
                if (!masterByKey.has(key)) {
                    this.db.prepare('DELETE FROM room_assignments WHERE event_id = ? AND student_id = ?').run(eventId, ex.id);
                    this.db.prepare('DELETE FROM students WHERE id = ? AND event_id = ?').run(ex.id, eventId);
                    if (ex.foto_path)
                        removedPhotos.push(ex.foto_path);
                    removedCount++;
                }
            }
            for (const fp of removedPhotos) {
                this.removeStudentPhotoFile(fp);
            }
            // Sinkronkan daftar kelas & flag Santri/Khusus dari Master
            this.syncClassSettings(eventId);
            const updKhusus = this.db.prepare('UPDATE class_settings SET is_khusus = ? WHERE event_id = ? AND kelas = ?');
            const masterKhususMap = new Map();
            for (const m of eligibleMaster) {
                if (m.is_khusus === 1)
                    masterKhususMap.set(m.kelas, 1);
                else if (!masterKhususMap.has(m.kelas))
                    masterKhususMap.set(m.kelas, 0);
            }
            for (const [kelas, isK] of masterKhususMap.entries()) {
                updKhusus.run(isK, eventId, kelas);
            }
            const totalCount = this.db.prepare('SELECT COUNT(*) as c FROM students WHERE event_id = ?').get(eventId).c;
            this.examDb.logActivity(eventId, 'SINKRON_MASTER_SISWA', `Sinkronisasi Master Siswa ke "${ev.nama}": +${addedCount} masuk, ${updatedCount} diperbarui, -${removedCount} keluar (total ${totalCount} peserta)`);
            return { addedCount, updatedCount, removedCount, totalCount };
        })();
        return result;
    }
}
exports.ExamService = ExamService;
