import fs from 'fs';
import path from 'path';
import { runDistribution } from '../shared/distribution';
import { buildRoomSeatingPlan, extractSeatAssignments } from '../shared/seating';
import { HariUjian, Room, Student, Tingkat } from '../shared/types';
import { calculateEndTime, generateParticipantNumbers } from '../shared/validation';
import { ExamDatabase } from './database';

const FIRST_NAMES_L = [
  'Ahmad', 'Bagas', 'Cahyo', 'Dimas', 'Eko', 'Fajar', 'Galih', 'Hendra',
  'Irfan', 'Joko', 'Kurnia', 'Lukman', 'Maulana', 'Naufal', 'Omar', 'Pratama',
  'Rafi', 'Satria', 'Taufik', 'Wahyu', 'Yusuf', 'Zaky',
];
const FIRST_NAMES_P = [
  'Aisyah', 'Bunga', 'Citra', 'Dewi', 'Eka', 'Fitri', 'Gita', 'Hana',
  'Indah', 'Jelita', 'Kartika', 'Lestari', 'Maya', 'Nadia', 'Putri', 'Rahma',
  'Sari', 'Tiara', 'Umi', 'Vina', 'Wulan', 'Zahra',
];
const LAST_NAMES = [
  'Pratama', 'Saputra', 'Wijaya', 'Hidayat', 'Kusuma', 'Permana', 'Nugroho',
  'Santoso', 'Ramadhan', 'Utami', 'Rahayu', 'Wibowo', 'Setiawan', 'Puspita',
];

function resolveSeedAssetsDir(): string | null {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const execDir = path.dirname(process.execPath);
  const candidates = [
    ...(resourcesPath ? [path.join(resourcesPath, 'assets', 'seed')] : []),
    path.join(execDir, 'resources', 'assets', 'seed'),
    ...(typeof __dirname !== 'undefined'
      ? [path.join(__dirname, '..', '..', 'assets', 'seed'), path.join(__dirname, '..', 'assets', 'seed')]
      : []),
    path.join(process.cwd(), 'assets', 'seed'),
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function copySeedAssetIfPresent(
  seedDir: string | null,
  uploadsDir: string,
  srcName: string,
  destName: string
): string {
  if (!seedDir) return '';
  const srcPath = path.join(seedDir, srcName);
  if (!fs.existsSync(srcPath)) return '';
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.copyFileSync(srcPath, path.join(uploadsDir, destName));
    return destName;
  } catch {
    return '';
  }
}

export function seedInitialDataIfEmpty(examDb: ExamDatabase): void {
  const seedFlag = examDb.db
    .prepare("SELECT value FROM app_meta WHERE key = 'initial_seed_done'")
    .get() as { value: string } | undefined;
  if (seedFlag?.value === '1') return;

  const existing = examDb.db.prepare('SELECT COUNT(*) as cnt FROM events').get() as { cnt: number };
  if (existing.cnt > 0) {
    examDb.db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_seed_done', '1')")
      .run();
    return;
  }

  const seedDir = resolveSeedAssetsDir();
  const logoRel = copySeedAssetIfPresent(seedDir, examDb.uploadsDir, 'logo.png', 'seed_logo.png');
  const logoKiriRel = copySeedAssetIfPresent(seedDir, examDb.uploadsDir, 'logo_kiri.png', 'seed_logo_kiri.png');
  const ttdRel = copySeedAssetIfPresent(seedDir, examDb.uploadsDir, 'ttd.png', 'seed_ttd.png');
  const kopUtuhRel = copySeedAssetIfPresent(seedDir, examDb.uploadsDir, 'kop_utuh.png', 'seed_kop_utuh.png');

  const tx = examDb.db.transaction(() => {
    examDb.db
      .prepare(
        `UPDATE school_settings SET
          nama_sekolah = ?,
          alamat = ?,
          npsn = ?,
          logo_path = ?,
          logo_kiri_path = ?,
          kop_utuh_path = ?,
          kop_mode = ?,
          ttd_kepsek_path = ?,
          nama_kepsek = ?,
          nip_kepsek = ?,
          nuptk_kepsek = ?,
          lokasi_pengesahan = ?,
          tanggal_pengesahan = ?,
          kode_provinsi = ?,
          kode_kabupaten = ?,
          kode_sekolah = ?
         WHERE id = 1`
      )
      .run(
        'SMP IBNU AQIL',
        'Jl. Lingkar Laladon No. 256 Ciomas Bogor 16610 Telp. (0251) 8638897',
        '20231052',
        logoRel,
        logoKiriRel,
        kopUtuhRel,
        kopUtuhRel ? 'utuh' : 'otomatis',
        ttdRel,
        'ADE IRAWAN, S.Pd.I.',
        '',
        '5760762663200022',
        'Bogor',
        '2026-12-01',
        '02',
        '13',
        '0207'
      );

    const insertEvent = examDb.db.prepare(`
      INSERT INTO events (nama, jenis, tahun_ajaran, semester, tanggal_mulai, tanggal_selesai, status, distribution_seed)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const evInfo = insertEvent.run(
      'ASAS Semester Ganjil 2026/2027',
      'ASAS',
      '2026/2027',
      'Ganjil',
      '2026-12-07',
      '2026-12-11',
      'Aktif',
      202612
    );
    const eventId = Number(evInfo.lastInsertRowid);

    // Reguler: 7A-7D, 8A-8D, 9A-9D (12 kelas) + Santri: 7H, 8H, 9H (3 kelas) = 454 siswa
    const classConfigs: Array<{ kelas: string; tingkat: Tingkat; isKhusus: boolean; countL: number; countP: number }> = [
      { kelas: '7A', tingkat: 7, isKhusus: false, countL: 16, countP: 16 },
      { kelas: '7B', tingkat: 7, isKhusus: false, countL: 15, countP: 17 },
      { kelas: '7C', tingkat: 7, isKhusus: false, countL: 17, countP: 15 },
      { kelas: '7D', tingkat: 7, isKhusus: false, countL: 14, countP: 16 },
      { kelas: '8A', tingkat: 8, isKhusus: false, countL: 16, countP: 16 },
      { kelas: '8B', tingkat: 8, isKhusus: false, countL: 15, countP: 15 },
      { kelas: '8C', tingkat: 8, isKhusus: false, countL: 17, countP: 15 },
      { kelas: '8D', tingkat: 8, isKhusus: false, countL: 14, countP: 18 },
      { kelas: '9A', tingkat: 9, isKhusus: false, countL: 16, countP: 14 },
      { kelas: '9B', tingkat: 9, isKhusus: false, countL: 15, countP: 17 },
      { kelas: '9C', tingkat: 9, isKhusus: false, countL: 16, countP: 16 },
      { kelas: '9D', tingkat: 9, isKhusus: false, countL: 15, countP: 15 },
      { kelas: '7H', tingkat: 7, isKhusus: true, countL: 13, countP: 13 },
      { kelas: '8H', tingkat: 8, isKhusus: true, countL: 12, countP: 14 },
      { kelas: '9H', tingkat: 9, isKhusus: true, countL: 14, countP: 12 },
    ];

    const insertStudent = examDb.db.prepare(`
      INSERT INTO students (event_id, nomor_urut_excel, nisn, nipd, nama, jk, kelas, nomor_peserta, tingkat)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `);
    const insertMasterStudent = examDb.db.prepare(`
      INSERT INTO master_students (nomor_urut_excel, nisn, nipd, nama, jk, kelas, tingkat, is_khusus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertClassSetting = examDb.db.prepare(`
      INSERT INTO class_settings (event_id, kelas, is_khusus) VALUES (?, ?, ?)
    `);

    let seq = 1;
    for (const cfg of classConfigs) {
      insertClassSetting.run(eventId, cfg.kelas, cfg.isKhusus ? 1 : 0);
      const isKhususInt = cfg.isKhusus ? 1 : 0;
      for (let i = 0; i < cfg.countL; i++) {
        const fn = FIRST_NAMES_L[(seq + i) % FIRST_NAMES_L.length];
        const ln = LAST_NAMES[(seq * 3 + i) % LAST_NAMES.length];
        const nisn = `00${cfg.tingkat}${String(100000 + seq).slice(-7)}`;
        const nipd = `${26 - (9 - cfg.tingkat)}${String(seq).padStart(4, '0')}`;
        const fullName = `${fn} ${ln} ${cfg.kelas}`;
        insertStudent.run(eventId, seq, nisn, nipd, fullName, 'L', cfg.kelas, cfg.tingkat);
        insertMasterStudent.run(seq, nisn, nipd, fullName, 'L', cfg.kelas, cfg.tingkat, isKhususInt);
        seq++;
      }
      for (let i = 0; i < cfg.countP; i++) {
        const fn = FIRST_NAMES_P[(seq + i) % FIRST_NAMES_P.length];
        const ln = LAST_NAMES[(seq * 5 + i) % LAST_NAMES.length];
        const nisn = `00${cfg.tingkat}${String(100000 + seq).slice(-7)}`;
        const nipd = `${26 - (9 - cfg.tingkat)}${String(seq).padStart(4, '0')}`;
        const fullName = `${fn} ${ln} ${cfg.kelas}`;
        insertStudent.run(eventId, seq, nisn, nipd, fullName, 'P', cfg.kelas, cfg.tingkat);
        insertMasterStudent.run(seq, nisn, nipd, fullName, 'P', cfg.kelas, cfg.tingkat, isKhususInt);
        seq++;
      }
    }

    // Generate participant numbers
    const allStudents = examDb.db
      .prepare('SELECT * FROM students WHERE event_id = ?')
      .all(eventId) as Student[];
    const specialSet = new Set(classConfigs.filter((c) => c.isKhusus).map((c) => c.kelas));
    const numbered = generateParticipantNumbers(allStudents, specialSet);
    const updNum = examDb.db.prepare('UPDATE students SET nomor_peserta = ? WHERE id = ?');
    for (const n of numbered) {
      updNum.run(n.nomor_peserta, n.id);
    }

    // Create 15 rooms with varied capacities
    const roomCaps = [32, 34, 30, 36, 32, 30, 34, 32, 36, 30, 34, 32, 28, 28, 28];
    const insertRoom = examDb.db.prepare(`
      INSERT INTO rooms (event_id, nama, kapasitas, urutan) VALUES (?, ?, ?, ?)
    `);
    roomCaps.forEach((cap, idx) => {
      insertRoom.run(eventId, `Ruang ${idx + 1}`, cap, idx + 1);
    });

    // Schedules Senin-Jumat for Tingkat 7, 8, 9 (termasuk Matematika & IPA 120 menit)
    const days: Array<{
      hari: HariUjian;
      tanggal: string;
      j1: string;
      dur1: number;
      start2: string;
      j2: string;
      dur2: number;
    }> = [
      { hari: 'Senin', tanggal: '2026-12-07', j1: 'Bahasa Indonesia', dur1: 90, start2: '09:30', j2: 'Pendidikan Agama', dur2: 90 },
      { hari: 'Selasa', tanggal: '2026-12-08', j1: 'Matematika', dur1: 120, start2: '10:00', j2: 'PPKn', dur2: 90 },
      { hari: 'Rabu', tanggal: '2026-12-09', j1: 'Bahasa Inggris', dur1: 90, start2: '09:30', j2: 'IPS', dur2: 90 },
      { hari: 'Kamis', tanggal: '2026-12-10', j1: 'IPA', dur1: 120, start2: '10:00', j2: 'Informatika', dur2: 90 },
      { hari: 'Jumat', tanggal: '2026-12-11', j1: 'Seni Budaya', dur1: 90, start2: '09:30', j2: 'PJOK', dur2: 90 },
    ];
    const insertSched = examDb.db.prepare(`
      INSERT INTO schedules (event_id, hari, tanggal, jam_ke, waktu_mulai, waktu_selesai, tingkat, mata_ujian, durasi_menit)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSubCfg = examDb.db.prepare(`
      INSERT OR IGNORE INTO subject_configs (event_id, tingkat, mata_ujian, durasi_default)
      VALUES (?, ?, ?, ?)
    `);

    for (const d of days) {
      for (const tingkat of [7, 8, 9] as Tingkat[]) {
        const end1 = calculateEndTime('07:30', d.dur1);
        insertSched.run(eventId, d.hari, d.tanggal, 1, '07:30', end1, tingkat, d.j1, d.dur1);
        insertSubCfg.run(eventId, tingkat, d.j1, d.dur1);

        const end2 = calculateEndTime(d.start2, d.dur2);
        insertSched.run(eventId, d.hari, d.tanggal, 2, d.start2, end2, tingkat, d.j2, d.dur2);
        insertSubCfg.run(eventId, tingkat, d.j2, d.dur2);
      }
    }

    // Run initial distribution & zigzag seating so sample event is ready to inspect & print
    const refreshedStudents = examDb.db
      .prepare('SELECT * FROM students WHERE event_id = ?')
      .all(eventId) as Student[];
    const rooms = examDb.db
      .prepare('SELECT * FROM rooms WHERE event_id = ? ORDER BY urutan ASC')
      .all(eventId) as Room[];

    const dist = runDistribution({
      students: refreshedStudents,
      rooms,
      specialClasses: specialSet,
      seed: 202612,
    });

    if (dist.success) {
      const insertAssign = examDb.db.prepare(`
        INSERT INTO room_assignments (event_id, student_id, room_id, meja_no, kursi_no)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const a of dist.assignments) {
        insertAssign.run(eventId, a.student_id, a.room_id, null, null);
      }

      const updSeat = examDb.db.prepare(`
        UPDATE room_assignments SET meja_no = ?, kursi_no = ? WHERE event_id = ? AND student_id = ?
      `);
      for (const room of rooms) {
        const roomStudentIds = new Set(
          dist.assignments.filter((a) => a.room_id === room.id).map((a) => a.student_id)
        );
        const roomStudents = refreshedStudents.filter((s) => roomStudentIds.has(s.id));
        const plan = buildRoomSeatingPlan(room, roomStudents);
        for (const u of extractSeatAssignments(plan)) {
          updSeat.run(u.meja_no, u.kursi_no, eventId, u.student_id);
        }
      }
    }

    examDb.logActivity(
      eventId,
      'SEED_DATA',
      'Membuat profil SMP IBNU AQIL & event ASAS Semester Ganjil 2026/2027 (454 peserta, 15 ruangan, kelompok Santri 7H/8H/9H, jadwal, dan distribusi awal).'
    );
    examDb.db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_seed_done', '1')")
      .run();
  });

  tx();
  examDb.checkpoint();
}
