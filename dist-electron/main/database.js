"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ExamDatabase = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
class ExamDatabase {
    db;
    dbPath;
    dataDir;
    backupDir;
    uploadsDir;
    photosDir;
    constructor(dataDir) {
        this.dataDir = dataDir;
        this.backupDir = path_1.default.join(dataDir, 'backup');
        this.uploadsDir = path_1.default.join(dataDir, 'uploads');
        this.photosDir = path_1.default.join(this.uploadsDir, 'photos');
        this.dbPath = path_1.default.join(dataDir, 'simpu_ujian.db');
        fs_1.default.mkdirSync(this.dataDir, { recursive: true });
        fs_1.default.mkdirSync(this.backupDir, { recursive: true });
        fs_1.default.mkdirSync(this.uploadsDir, { recursive: true });
        fs_1.default.mkdirSync(this.photosDir, { recursive: true });
        this.db = new better_sqlite3_1.default(this.dbPath);
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('foreign_keys = ON');
        this.migrate();
    }
    checkpoint() {
        try {
            this.db.pragma('wal_checkpoint(TRUNCATE)');
        }
        catch {
            // ignore checkpoint errors if DB is read-only or closing
        }
    }
    reopen() {
        this.checkpoint();
        try {
            this.db.close();
        }
        catch {
            // ignore if already closed
        }
        this.db = new better_sqlite3_1.default(this.dbPath);
        this.db.pragma('journal_mode = WAL');
        this.db.pragma('foreign_keys = ON');
        this.migrate();
    }
    close() {
        this.checkpoint();
        try {
            this.db.close();
        }
        catch {
            // ignore
        }
    }
    migrate() {
        this.db.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nama TEXT NOT NULL,
        jenis TEXT NOT NULL CHECK(jenis IN ('ASTS', 'ASAS', 'ASAJ', 'ASAT')),
        tahun_ajaran TEXT NOT NULL,
        semester TEXT NOT NULL,
        tanggal_mulai TEXT NOT NULL,
        tanggal_selesai TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Draft',
        distribution_seed INTEGER NOT NULL DEFAULT 202601,
        jam1_mulai TEXT NOT NULL DEFAULT '07:30',
        jam2_mulai TEXT NOT NULL DEFAULT '09:15',
        jam3_mulai TEXT NOT NULL DEFAULT '11:00',
        durasi_default INTEGER NOT NULL DEFAULT 90,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL,
        nomor_urut_excel INTEGER NOT NULL DEFAULT 0,
        nisn TEXT NOT NULL DEFAULT '',
        nipd TEXT NOT NULL DEFAULT '',
        nama TEXT NOT NULL,
        jk TEXT NOT NULL CHECK(jk IN ('L', 'P')),
        kelas TEXT NOT NULL,
        nomor_peserta TEXT DEFAULT NULL,
        tingkat INTEGER NOT NULL CHECK(tingkat IN (7, 8, 9)),
        tempat_lahir TEXT NOT NULL DEFAULT '',
        tanggal_lahir TEXT NOT NULL DEFAULT '',
        foto_path TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_students_event ON students(event_id);
      CREATE INDEX IF NOT EXISTS idx_students_kelas ON students(event_id, kelas);

      CREATE TABLE IF NOT EXISTS class_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL,
        kelas TEXT NOT NULL,
        is_khusus INTEGER NOT NULL DEFAULT 0,
        UNIQUE(event_id, kelas),
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS rooms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL,
        nama TEXT NOT NULL,
        kapasitas INTEGER NOT NULL DEFAULT 30,
        urutan INTEGER NOT NULL DEFAULT 1,
        layout_rows INTEGER DEFAULT NULL,
        layout_cols INTEGER DEFAULT NULL,
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_rooms_event ON rooms(event_id, urutan);

      CREATE TABLE IF NOT EXISTS room_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL,
        student_id INTEGER NOT NULL,
        room_id INTEGER NOT NULL,
        meja_no INTEGER DEFAULT NULL,
        kursi_no INTEGER DEFAULT NULL,
        UNIQUE(event_id, student_id),
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
        FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_assign_event_room ON room_assignments(event_id, room_id);

      CREATE TABLE IF NOT EXISTS schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL,
        hari TEXT NOT NULL,
        tanggal TEXT NOT NULL,
        jam_ke INTEGER NOT NULL DEFAULT 1,
        waktu_mulai TEXT NOT NULL,
        waktu_selesai TEXT NOT NULL,
        tingkat INTEGER NOT NULL CHECK(tingkat IN (7, 8, 9)),
        mata_ujian TEXT NOT NULL,
        durasi_menit INTEGER NOT NULL DEFAULT 90,
        target_grup TEXT NOT NULL DEFAULT 'SEMUA',
        target_kelas TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_schedules_event ON schedules(event_id, tanggal, jam_ke);

      CREATE TABLE IF NOT EXISTS school_settings (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        nama_sekolah TEXT NOT NULL DEFAULT 'SMP Negeri 1 Harapan Nusantara',
        alamat TEXT NOT NULL DEFAULT 'Jl. Pendidikan No. 45, Kota Nusantara',
        npsn TEXT NOT NULL DEFAULT '20109988',
        logo_path TEXT NOT NULL DEFAULT '',
        logo_kiri_path TEXT NOT NULL DEFAULT '',
        kop_utuh_path TEXT NOT NULL DEFAULT '',
        kop_mode TEXT NOT NULL DEFAULT 'otomatis',
        ttd_kepsek_path TEXT NOT NULL DEFAULT '',
        nama_kepsek TEXT NOT NULL DEFAULT 'Drs. H. Ahmad Fauzi, M.Pd.',
        nip_kepsek TEXT NOT NULL DEFAULT '19680512 199403 1 008',
        nuptk_kepsek TEXT NOT NULL DEFAULT '',
        lokasi_pengesahan TEXT NOT NULL DEFAULT 'Kota Nusantara',
        tanggal_pengesahan TEXT NOT NULL DEFAULT '2026-12-01',
        label_bg_header TEXT NOT NULL DEFAULT '#FFFF00',
        label_bg_accent TEXT NOT NULL DEFAULT '#9BC2E6',
        kode_provinsi TEXT NOT NULL DEFAULT '02',
        kode_kabupaten TEXT NOT NULL DEFAULT '13',
        kode_sekolah TEXT NOT NULL DEFAULT '0207'
      );

      CREATE TABLE IF NOT EXISTS subject_configs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL,
        tingkat INTEGER NOT NULL CHECK(tingkat IN (7, 8, 9)),
        mata_ujian TEXT NOT NULL,
        durasi_default INTEGER NOT NULL DEFAULT 90,
        target_grup TEXT NOT NULL DEFAULT 'SEMUA',
        target_kelas TEXT NOT NULL DEFAULT '',
        UNIQUE(event_id, tingkat, mata_ujian),
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER DEFAULT NULL,
        aksi TEXT NOT NULL,
        detail TEXT NOT NULL,
        timestamp TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS praktik_students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nomor_urut_excel INTEGER NOT NULL,
        nisn TEXT NOT NULL DEFAULT '',
        nipd TEXT NOT NULL DEFAULT '',
        nama TEXT NOT NULL,
        jk TEXT NOT NULL CHECK(jk IN ('L', 'P')),
        kelas TEXT NOT NULL,
        nomor_peserta TEXT DEFAULT NULL,
        tempat_lahir TEXT NOT NULL DEFAULT '',
        tanggal_lahir TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS master_students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nomor_urut_excel INTEGER NOT NULL,
        nisn TEXT NOT NULL DEFAULT '',
        nipd TEXT NOT NULL DEFAULT '',
        nama TEXT NOT NULL,
        jk TEXT NOT NULL CHECK(jk IN ('L', 'P')),
        kelas TEXT NOT NULL,
        tingkat INTEGER NOT NULL CHECK(tingkat IN (7, 8, 9)),
        is_khusus INTEGER NOT NULL DEFAULT 0,
        tempat_lahir TEXT NOT NULL DEFAULT '',
        tanggal_lahir TEXT NOT NULL DEFAULT '',
        foto_path TEXT NOT NULL DEFAULT ''
      );
    `);
        const ensureColumn = (table, column, defSql) => {
            const cols = this.db.prepare(`PRAGMA table_info(${table})`).all();
            if (!cols.some((c) => c.name === column)) {
                this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${defSql}`);
            }
        };
        ensureColumn('students', 'tempat_lahir', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('students', 'tanggal_lahir', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('students', 'foto_path', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('events', 'jam1_mulai', "TEXT NOT NULL DEFAULT '07:30'");
        ensureColumn('events', 'jam2_mulai', "TEXT NOT NULL DEFAULT '09:15'");
        ensureColumn('events', 'jam3_mulai', "TEXT NOT NULL DEFAULT '11:00'");
        ensureColumn('events', 'durasi_default', 'INTEGER NOT NULL DEFAULT 90');
        ensureColumn('schedules', 'target_grup', "TEXT NOT NULL DEFAULT 'SEMUA'");
        ensureColumn('schedules', 'target_kelas', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('subject_configs', 'target_grup', "TEXT NOT NULL DEFAULT 'SEMUA'");
        ensureColumn('subject_configs', 'target_kelas', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('school_settings', 'logo_kiri_path', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('school_settings', 'kop_utuh_path', "TEXT NOT NULL DEFAULT ''");
        ensureColumn('school_settings', 'kop_mode', "TEXT NOT NULL DEFAULT 'otomatis'");
        ensureColumn('school_settings', 'lokasi_pengesahan', "TEXT NOT NULL DEFAULT 'Kota Nusantara'");
        ensureColumn('school_settings', 'tanggal_pengesahan', "TEXT NOT NULL DEFAULT '2026-12-01'");
        ensureColumn('school_settings', 'label_bg_header', "TEXT NOT NULL DEFAULT '#FFFF00'");
        ensureColumn('school_settings', 'label_bg_accent', "TEXT NOT NULL DEFAULT '#9BC2E6'");
        ensureColumn('school_settings', 'kode_provinsi', "TEXT NOT NULL DEFAULT '02'");
        ensureColumn('school_settings', 'kode_kabupaten', "TEXT NOT NULL DEFAULT '13'");
        ensureColumn('school_settings', 'kode_sekolah', "TEXT NOT NULL DEFAULT '0207'");
        ensureColumn('school_settings', 'nuptk_kepsek', "TEXT NOT NULL DEFAULT ''");
        // Ensure singleton row in school_settings
        const row = this.db.prepare('SELECT id FROM school_settings WHERE id = 1').get();
        if (!row) {
            this.db.prepare('INSERT INTO school_settings (id) VALUES (1)').run();
        }
    }
    logActivity(eventId, aksi, detail) {
        this.db
            .prepare('INSERT INTO activity_logs (event_id, aksi, detail) VALUES (?, ?, ?)')
            .run(eventId, aksi, detail);
    }
}
exports.ExamDatabase = ExamDatabase;
