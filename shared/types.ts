export type EventJenis = 'ASTS' | 'ASAS' | 'ASAJ' | 'ASAT';
export type Gender = 'L' | 'P';
export type Tingkat = 7 | 8 | 9;
export type HariUjian = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';
export type SubjectTargetGrup = 'SEMUA' | 'REGULER' | 'KHUSUS' | 'CUSTOM';

export interface ExamEvent {
  id: number;
  nama: string;
  jenis: EventJenis;
  tahun_ajaran: string;
  semester: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  status: string;
  distribution_seed: number;
  jam1_mulai?: string;
  jam2_mulai?: string;
  jam3_mulai?: string;
  durasi_default?: number;
  created_at: string;
}

export interface Student {
  id: number;
  event_id: number;
  nomor_urut_excel: number;
  nisn: string;
  nipd: string;
  nama: string;
  jk: Gender;
  kelas: string;
  nomor_peserta: string | null;
  tingkat: Tingkat;
  tempat_lahir?: string;
  tanggal_lahir?: string;
  foto_path?: string;
}

export interface ClassSetting {
  id: number;
  event_id: number;
  kelas: string;
  is_khusus: number; // 0 = reguler, 1 = khusus
}

export interface Room {
  id: number;
  event_id: number;
  nama: string;
  kapasitas: number;
  urutan: number;
  layout_rows: number | null;
  layout_cols: number | null;
}

export interface RoomClassMappingInput {
  urutan: number;
  nama?: string;
  classes: string[];
  kapasitas?: number;
}

export interface RoomAssignment {
  id: number;
  event_id: number;
  student_id: number;
  room_id: number;
  meja_no: number | null;
  kursi_no: number | null;
}

export interface Schedule {
  id: number;
  event_id: number;
  hari: HariUjian;
  tanggal: string;
  jam_ke: number;
  waktu_mulai: string;
  waktu_selesai: string;
  tingkat: Tingkat;
  mata_ujian: string;
  durasi_menit: number;
  target_grup: SubjectTargetGrup;
  target_kelas: string;
}

export type KopMode = 'otomatis' | 'utuh';

export interface SchoolSetting {
  id: number;
  nama_sekolah: string;
  alamat: string;
  npsn: string;
  logo_path: string;
  logo_kiri_path?: string;
  kop_utuh_path: string;
  kop_mode: KopMode;
  ttd_kepsek_path: string;
  nama_kepsek: string;
  nip_kepsek: string;
  nuptk_kepsek?: string;
  lokasi_pengesahan?: string;
  tanggal_pengesahan?: string;
  label_bg_header?: string;
  label_bg_accent?: string;
  kode_provinsi?: string;
  kode_kabupaten?: string;
  kode_sekolah?: string;
}

export interface SubjectConfig {
  id: number;
  event_id: number;
  tingkat: Tingkat;
  mata_ujian: string;
  durasi_default: number;
  target_grup: SubjectTargetGrup;
  target_kelas: string;
}

export interface ActivityLog {
  id: number;
  event_id: number | null;
  aksi: string;
  detail: string;
  timestamp: string;
}

export interface ExcelImportRow {
  rowNumber: number;
  nomor_urut_excel: number;
  nisn: string;
  nipd: string;
  nama: string;
  jk: Gender | null;
  kelas: string;
  tingkat: Tingkat | null;
  nomor_peserta?: string | null;
  tempat_lahir?: string;
  tanggal_lahir?: string;
  errors: string[];
  isValid: boolean;
}

export interface StudentPhotoZipResult {
  uploadedCount: number;
  matchedStudentIds: number[];
  unmatchedFiles: Array<{ filename: string; reason: string }>;
}

export interface ExcelPreviewResult {
  rows: ExcelImportRow[];
  validCount: number;
  errorCount: number;
  duplicateInFileCount: number;
  duplicateInDbCount: number;
}

export interface ScheduleExcelImportRow {
  rowNumber: number;
  tanggal: string;
  hari: HariUjian | null;
  jam_ke: number;
  waktu_mulai: string;
  waktu_selesai: string;
  durasi_menit: number;
  tingkat: Tingkat | null;
  mata_ujian: string;
  target_grup: SubjectTargetGrup;
  target_kelas: string;
  errors: string[];
  isValid: boolean;
}

export interface ScheduleExcelPreviewResult {
  rows: ScheduleExcelImportRow[];
  validCount: number;
  errorCount: number;
}

export interface RoomClassBreakdown {
  kelas: string;
  tingkat: Tingkat;
  isKhusus: boolean;
  count: number;
  countL: number;
  countP: number;
}

export interface RoomDistributionReport {
  roomId: number;
  roomName: string;
  kapasitas: number;
  totalPeserta: number;
  countL: number;
  countP: number;
  grup: 'KHUSUS' | 'REGULER';
  classes: RoomClassBreakdown[];
  isExactTwoDifferentLevels: boolean;
  isNoMixedKhususReguler: boolean;
  isWithinCapacity: boolean;
  isParityValid: boolean; // true unless L odd AND P odd
  isOddTotalWarning: boolean; // true if totalPeserta % 2 === 1
  issues: string[];
}

export interface ClassOccurrenceReport {
  kelas: string;
  tingkat: Tingkat;
  isKhusus: boolean;
  totalStudents: number;
  roomNames: string[];
  occurrenceCount: number;
  isExactTwoRooms: boolean;
}

export interface DistributionResult {
  success: boolean;
  seed: number;
  flexibleModeUsed: boolean;
  assignments: Array<{
    student_id: number;
    room_id: number;
    meja_no: number | null;
    kursi_no: number | null;
  }>;
  roomReports: RoomDistributionReport[];
  classReports: ClassOccurrenceReport[];
  errors: string[];
  warnings: string[];
  suggestions: string[];
  needsFlexibleOption?: boolean;
  swapStats: {
    attempts: number;
    swapsPerformed: number;
  };
}

export interface SeatSlot {
  mejaNo: number;
  kursiNo: 1 | 2;
  row: number; // 1-indexed visual row
  col: number; // 1-indexed visual col (kursi column)
  student: Student | null;
  isEmptySeat: boolean;
}

export interface DeskUnit {
  mejaNo: number;
  row: number;
  deskCol: number;
  direction: 'LTR' | 'RTL';
  seats: [SeatSlot, SeatSlot];
  isSingleOccupant: boolean;
  pairGender: Gender | null;
  isGenderValid: boolean;
}

export interface RoomSeatingPlan {
  roomId: number;
  roomName: string;
  kapasitas: number;
  totalPeserta: number;
  rows: number; // jumlah baris
  cols: number; // jumlah kursi per baris (genap, 2 * saf_meja)
  desksPerRow: number; // jumlah meja per baris (saf meja)
  suggestedRows: number;
  suggestedCols: number;
  desks: DeskUnit[];
  hasSingleDesk: boolean;
  allSameGenderPerDesk: boolean;
  singlePerDesk?: boolean;
}

export interface WizardStatus {
  step1_event: boolean;
  step2_students: boolean;
  step3_numbering: boolean;
  step4_rooms: boolean;
  step5_classes: boolean;
  step6_distribution: boolean;
  step7_schedule: boolean;
  step8_ready: boolean;
}

export interface EventSummary {
  event: ExamEvent;
  totalStudents: number;
  numberedStudents: number;
  totalClasses: number;
  specialClasses: number;
  totalRooms: number;
  totalCapacity: number;
  assignedStudents: number;
  scheduleCount: number;
  wizard: WizardStatus;
}

export interface BackupFileInfo {
  filename: string;
  path: string;
  sizeBytes: number;
  createdAt: string;
}

export type PraktikSubjectTarget = 'SEMUA' | 'REGULER' | 'SANTRI';

export interface PraktikSubjectItem {
  nama: string;
  target: PraktikSubjectTarget;
}

export interface PraktikConfig {
  tahunAjaran: string;
  lokasiPengesahan: string;
  tanggalPengesahan: string;
  subjects: string[];
  subjectItems?: PraktikSubjectItem[];
}

export interface PraktikEventSourceInfo {
  eventId: number;
  nama: string;
  jenis: EventJenis;
  tahun_ajaran: string;
  grade9Count: number;
  classes: string[];
}

export interface PraktikImportedStudent {
  id: number;
  nomor_urut_excel: number;
  nisn: string;
  nipd: string;
  nama: string;
  jk: Gender;
  kelas: string;
  nomor_peserta: string | null;
  tempat_lahir: string;
  tanggal_lahir: string;
}

export interface PraktikDataState {
  config: PraktikConfig;
  eventSources: PraktikEventSourceInfo[];
  importedStudents: PraktikImportedStudent[];
  masterGrade9Count: number;
  masterGrade9Classes: string[];
  defaultSubjects: string[];
}

export interface MasterStudent {
  id: number;
  nomor_urut_excel: number;
  nisn: string;
  nipd: string;
  nama: string;
  jk: Gender;
  kelas: string;
  tingkat: Tingkat;
  is_khusus: number; // 0 | 1
  tempat_lahir: string;
  tanggal_lahir: string;
  foto_path: string;
}

export interface MasterClassStats {
  kelas: string;
  tingkat: Tingkat;
  isKhusus: boolean;
  total: number;
  countL: number;
  countP: number;
}

export interface MasterSyncResult {
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  totalCount: number;
}


