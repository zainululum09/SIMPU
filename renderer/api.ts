import type {
  ActivityLog,
  BackupFileInfo,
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
  Room,
  RoomClassMappingInput,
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
} from '../shared/types';

declare global {
  interface Window {
    electronAPI?: {
      invoke: (channel: string, ...args: unknown[]) => Promise<any>;
    };
  }
}

export interface SchoolSettingWithImages extends SchoolSetting {
  logoDataUrl: string | null;
  logoKiriDataUrl: string | null;
  kopUtuhDataUrl: string | null;
  ttdDataUrl: string | null;
}

const isElectron = (): boolean => typeof window !== 'undefined' && Boolean(window.electronAPI?.invoke);

async function httpJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

async function httpBlob(url: string, options?: RequestInit): Promise<Blob> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal membuat dokumen.' }));
    throw new Error(err.error || `Gagal (${res.status})`);
  }
  return res.blob();
}

export function base64ToPdfBlob(base64: string): Blob {
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    arr[i] = bin.charCodeAt(i);
  }
  return new Blob([arr], { type: 'application/pdf' });
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const api = {
  isElectron,

  async getMeta(): Promise<{ dataDir: string; backupDir: string; mode: string }> {
    if (isElectron()) {
      const p = await window.electronAPI!.invoke('prefs:get');
      return { dataDir: p.dataDir, backupDir: p.backupDir, mode: 'electron' };
    }
    return httpJson('/api/meta');
  },

  // Events
  listEvents(): Promise<ExamEvent[]> {
    return isElectron() ? window.electronAPI!.invoke('events:list') : httpJson('/api/events');
  },
  getEventSummary(eventId: number): Promise<EventSummary> {
    return isElectron()
      ? window.electronAPI!.invoke('events:summary', eventId)
      : httpJson(`/api/events/${eventId}/summary`);
  },
  createEvent(input: {
    nama: string;
    jenis: EventJenis;
    tahun_ajaran: string;
    semester: string;
    tanggal_mulai: string;
    tanggal_selesai: string;
  }): Promise<ExamEvent> {
    return isElectron()
      ? window.electronAPI!.invoke('events:create', input)
      : httpJson('/api/events', { method: 'POST', body: JSON.stringify(input) });
  },
  updateEvent(id: number, input: Partial<ExamEvent>): Promise<ExamEvent> {
    return isElectron()
      ? window.electronAPI!.invoke('events:update', id, input)
      : httpJson(`/api/events/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  },
  updateEventScheduleTiming(
    id: number,
    input: {
      jam1_mulai: string;
      jam2_mulai: string;
      jam3_mulai: string;
      durasi_default: number;
      applyToExisting?: boolean;
    }
  ): Promise<ExamEvent> {
    return isElectron()
      ? window.electronAPI!.invoke('events:updateTiming', id, input)
      : httpJson(`/api/events/${id}/schedule-timing`, {
          method: 'PUT',
          body: JSON.stringify(input),
        });
  },
  duplicateEvent(id: number): Promise<ExamEvent> {
    return isElectron()
      ? window.electronAPI!.invoke('events:duplicate', id)
      : httpJson(`/api/events/${id}/duplicate`, { method: 'POST' });
  },
  createSkenarioPreset(): Promise<ExamEvent> {
    return isElectron()
      ? window.electronAPI!.invoke('events:skenarioPreset')
      : httpJson('/api/events/skenario-preset', { method: 'POST' });
  },
  deleteEvent(id: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('events:delete', id)
      : httpJson(`/api/events/${id}`, { method: 'DELETE' });
  },

  // School
  getSchoolSettings(): Promise<SchoolSettingWithImages> {
    return isElectron() ? window.electronAPI!.invoke('school:get') : httpJson('/api/school');
  },
  updateSchoolSettings(input: Partial<SchoolSetting>): Promise<SchoolSettingWithImages> {
    return isElectron()
      ? window.electronAPI!.invoke('school:update', input)
      : httpJson('/api/school', { method: 'PUT', body: JSON.stringify(input) });
  },
  uploadSchoolImage(
    kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh',
    filename: string,
    base64Data: string
  ): Promise<SchoolSettingWithImages> {
    return isElectron()
      ? window.electronAPI!.invoke('school:uploadImage', kind, filename, base64Data)
      : httpJson('/api/school/upload', {
          method: 'POST',
          body: JSON.stringify({ kind, filename, base64Data }),
        });
  },
  deleteSchoolImage(kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh'): Promise<SchoolSettingWithImages> {
    return isElectron()
      ? window.electronAPI!.invoke('school:deleteImage', kind)
      : httpJson(`/api/school/image/${kind}`, {
          method: 'DELETE',
        });
  },

  // Students & Excel
  listStudents(eventId: number): Promise<Student[]> {
    return isElectron()
      ? window.electronAPI!.invoke('students:list', eventId)
      : httpJson(`/api/events/${eventId}/students`);
  },
  createStudent(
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
  ): Promise<Student> {
    return isElectron()
      ? window.electronAPI!.invoke('students:create', eventId, input)
      : httpJson(`/api/events/${eventId}/students`, {
          method: 'POST',
          body: JSON.stringify(input),
        });
  },
  updateStudent(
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
  ): Promise<Student> {
    return isElectron()
      ? window.electronAPI!.invoke('students:update', eventId, studentId, input)
      : httpJson(`/api/events/${eventId}/students/${studentId}`, {
          method: 'PUT',
          body: JSON.stringify(input),
        });
  },
  deleteStudents(eventId: number, studentIds: number[]): Promise<{ deletedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('students:deleteMany', eventId, studentIds)
      : httpJson(`/api/events/${eventId}/students/delete-many`, {
          method: 'POST',
          body: JSON.stringify({ studentIds }),
        });
  },
  clearStudents(eventId: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('students:clear', eventId)
      : httpJson(`/api/events/${eventId}/students`, { method: 'DELETE' });
  },
  getStudentPhotos(eventId: number): Promise<Record<number, string>> {
    return isElectron()
      ? window.electronAPI!.invoke('students:photos', eventId)
      : httpJson(`/api/events/${eventId}/students/photos`);
  },
  uploadStudentPhoto(
    eventId: number,
    studentId: number,
    filename: string,
    base64Data: string
  ): Promise<Student> {
    return isElectron()
      ? window.electronAPI!.invoke('students:uploadPhoto', eventId, studentId, filename, base64Data)
      : httpJson(`/api/events/${eventId}/students/${studentId}/photo`, {
          method: 'POST',
          body: JSON.stringify({ filename, base64Data }),
        });
  },
  deleteStudentPhoto(eventId: number, studentId: number): Promise<Student> {
    return isElectron()
      ? window.electronAPI!.invoke('students:deletePhoto', eventId, studentId)
      : httpJson(`/api/events/${eventId}/students/${studentId}/photo`, { method: 'DELETE' });
  },
  uploadStudentPhotosZip(eventId: number, zipBase64: string): Promise<StudentPhotoZipResult> {
    return isElectron()
      ? window.electronAPI!.invoke('students:uploadPhotoZip', eventId, zipBase64)
      : httpJson(`/api/events/${eventId}/students/photos/zip`, {
          method: 'POST',
          body: JSON.stringify({ zipBase64 }),
        });
  },
  previewExcel(eventId: number, base64Bytes: string, replaceExisting: boolean): Promise<ExcelPreviewResult> {
    return isElectron()
      ? window.electronAPI!.invoke('excel:preview', eventId, base64Bytes, replaceExisting)
      : httpJson(`/api/events/${eventId}/excel/preview`, {
          method: 'POST',
          body: JSON.stringify({ base64Bytes, replaceExisting }),
        });
  },
  commitExcel(eventId: number, rows: ExcelImportRow[], replaceExisting: boolean): Promise<{ importedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('excel:commit', eventId, rows, replaceExisting)
      : httpJson(`/api/events/${eventId}/excel/commit`, {
          method: 'POST',
          body: JSON.stringify({ rows, replaceExisting }),
        });
  },
  async downloadExcelTemplate(eventJenis?: EventJenis): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('excel:downloadTemplate', eventJenis);
      return;
    }
    const qs = eventJenis ? `?eventJenis=${encodeURIComponent(eventJenis)}` : '';
    const blob = await httpBlob(`/api/excel/template${qs}`);
    const filename = eventJenis
      ? `Template_Import_Peserta_${eventJenis}.xlsx`
      : 'Template_Import_Peserta_Ujian.xlsx';
    triggerBrowserDownload(blob, filename);
  },
  async exportEventExcel(eventId: number): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('excel:exportEvent', eventId);
      return;
    }
    const blob = await httpBlob(`/api/events/${eventId}/excel/export`);
    triggerBrowserDownload(blob, `Data_Peserta_Event_${eventId}.xlsx`);
  },
  async exportSkenarioExcel(eventId: number): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('excel:exportSkenario', eventId);
      return;
    }
    const blob = await httpBlob(`/api/events/${eventId}/excel/skenario`);
    triggerBrowserDownload(blob, `Skenario_Pembagian_Ruang_${eventId}.xlsx`);
  },
  async exportArchiveExcel(eventId: number, eventJenis?: EventJenis): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('excel:exportArsip', eventId);
      return;
    }
    const blob = await httpBlob(`/api/events/${eventId}/excel/arsip`);
    triggerBrowserDownload(blob, `Arsip_Data_dan_Skenario_${eventJenis ?? 'Ujian'}.xlsx`);
  },
  syncStudentsFromMaster(eventId: number): Promise<MasterSyncResult> {
    return isElectron()
      ? window.electronAPI!.invoke('students:syncMaster', eventId)
      : httpJson(`/api/events/${eventId}/students/sync-master`, { method: 'POST' });
  },

  // Master Siswa Tahunan
  listMasterStudents(): Promise<MasterStudent[]> {
    return isElectron()
      ? window.electronAPI!.invoke('master:list')
      : httpJson('/api/master/students');
  },
  listMasterClasses(): Promise<MasterClassStats[]> {
    return isElectron()
      ? window.electronAPI!.invoke('master:classes')
      : httpJson('/api/master/classes');
  },
  toggleMasterClassKhusus(kelas: string, isKhusus: boolean): Promise<{ ok?: boolean } | boolean> {
    return isElectron()
      ? window.electronAPI!.invoke('master:toggleKhusus', kelas, isKhusus)
      : httpJson('/api/master/classes/toggle', {
          method: 'POST',
          body: JSON.stringify({ kelas, isKhusus }),
        });
  },
  createMasterStudent(input: {
    nama: string;
    kelas: string;
    jk: string;
    nisn?: string;
    nipd?: string;
    tempat_lahir?: string;
    tanggal_lahir?: string;
    is_khusus?: boolean;
  }): Promise<MasterStudent> {
    return isElectron()
      ? window.electronAPI!.invoke('master:create', input)
      : httpJson('/api/master/students', {
          method: 'POST',
          body: JSON.stringify(input),
        });
  },
  updateMasterStudent(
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
  ): Promise<MasterStudent> {
    return isElectron()
      ? window.electronAPI!.invoke('master:update', id, input)
      : httpJson(`/api/master/students/${id}`, {
          method: 'PUT',
          body: JSON.stringify(input),
        });
  },
  deleteMasterStudents(ids: number[]): Promise<{ deletedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('master:deleteMany', ids)
      : httpJson('/api/master/students/delete-many', {
          method: 'POST',
          body: JSON.stringify({ ids }),
        });
  },
  clearMasterStudents(): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('master:clear')
      : httpJson('/api/master/students', { method: 'DELETE' });
  },
  getMasterStudentPhotos(): Promise<Record<number, string>> {
    return isElectron()
      ? window.electronAPI!.invoke('master:photos')
      : httpJson('/api/master/students/photos');
  },
  uploadMasterStudentPhoto(studentId: number, filename: string, base64Data: string): Promise<MasterStudent> {
    return isElectron()
      ? window.electronAPI!.invoke('master:uploadPhoto', studentId, filename, base64Data)
      : httpJson(`/api/master/students/${studentId}/photo`, {
          method: 'POST',
          body: JSON.stringify({ filename, base64Data }),
        });
  },
  deleteMasterStudentPhoto(studentId: number): Promise<MasterStudent> {
    return isElectron()
      ? window.electronAPI!.invoke('master:deletePhoto', studentId)
      : httpJson(`/api/master/students/${studentId}/photo`, { method: 'DELETE' });
  },
  uploadMasterStudentPhotosZip(zipBase64: string): Promise<StudentPhotoZipResult> {
    return isElectron()
      ? window.electronAPI!.invoke('master:uploadPhotoZip', zipBase64)
      : httpJson('/api/master/students/photos/zip', {
          method: 'POST',
          body: JSON.stringify({ zipBase64 }),
        });
  },
  previewMasterExcel(base64Bytes: string, replaceExisting: boolean): Promise<ExcelPreviewResult> {
    return isElectron()
      ? window.electronAPI!.invoke('master:excelPreview', base64Bytes, replaceExisting)
      : httpJson('/api/master/excel/preview', {
          method: 'POST',
          body: JSON.stringify({ base64Bytes, replaceExisting }),
        });
  },
  commitMasterExcel(rows: ExcelImportRow[], replaceExisting: boolean): Promise<{ importedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('master:excelCommit', rows, replaceExisting)
      : httpJson('/api/master/excel/commit', {
          method: 'POST',
          body: JSON.stringify({ rows, replaceExisting }),
        });
  },
  pullMasterFromEvent(eventId: number, replaceExisting = true): Promise<{ importedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('master:pullFromEvent', eventId, replaceExisting)
      : httpJson(`/api/master/pull-from-event/${eventId}`, {
          method: 'POST',
          body: JSON.stringify({ replaceExisting }),
        });
  },

  // Numbering
  generateNumbers(
    eventId: number,
    config?: { kodeProvinsi?: string; kodeKabupaten?: string; kodeSekolah?: string }
  ): Promise<{ count: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('numbering:generate', eventId, config)
      : httpJson(`/api/events/${eventId}/numbering`, {
          method: 'POST',
          body: JSON.stringify(config ?? {}),
        });
  },

  // Classes
  listClasses(eventId: number): Promise<
    Array<{
      kelas: string;
      tingkat: Tingkat;
      isKhusus: boolean;
      total: number;
      countL: number;
      countP: number;
    }>
  > {
    return isElectron()
      ? window.electronAPI!.invoke('classes:list', eventId)
      : httpJson(`/api/events/${eventId}/classes`);
  },
  toggleClassKhusus(
    eventId: number,
    kelas: string,
    isKhusus: boolean,
    resetDistribution: boolean
  ): Promise<{ distributionCleared: boolean }> {
    return isElectron()
      ? window.electronAPI!.invoke('classes:toggleKhusus', eventId, kelas, isKhusus, resetDistribution)
      : httpJson(`/api/events/${eventId}/classes/toggle`, {
          method: 'POST',
          body: JSON.stringify({ kelas, isKhusus, resetDistribution }),
        });
  },

  // Rooms
  listRooms(eventId: number): Promise<Room[]> {
    return isElectron()
      ? window.electronAPI!.invoke('rooms:list', eventId)
      : httpJson(`/api/events/${eventId}/rooms`);
  },
  createRoom(eventId: number, input: { nama: string; kapasitas: number; urutan?: number }): Promise<Room> {
    return isElectron()
      ? window.electronAPI!.invoke('rooms:create', eventId, input)
      : httpJson(`/api/events/${eventId}/rooms`, { method: 'POST', body: JSON.stringify(input) });
  },
  batchCreateRooms(eventId: number, count: number, defaultCapacity: number): Promise<Room[]> {
    return isElectron()
      ? window.electronAPI!.invoke('rooms:batchCreate', eventId, count, defaultCapacity)
      : httpJson(`/api/events/${eventId}/rooms/batch`, {
          method: 'POST',
          body: JSON.stringify({ count, defaultCapacity }),
        });
  },
  generateRoomsFromClasses(
    eventId: number,
    mappings: RoomClassMappingInput[]
  ): Promise<Room[]> {
    return isElectron()
      ? window.electronAPI!.invoke('rooms:generateFromClasses', eventId, mappings)
      : httpJson(`/api/events/${eventId}/rooms/from-classes`, {
          method: 'POST',
          body: JSON.stringify({ mappings }),
        });
  },
  updateRoom(id: number, input: Partial<Room>): Promise<Room> {
    return isElectron()
      ? window.electronAPI!.invoke('rooms:update', id, input)
      : httpJson(`/api/rooms/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  },
  deleteRoom(id: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('rooms:delete', id)
      : httpJson(`/api/rooms/${id}`, { method: 'DELETE' });
  },

  // Distribution & Seating
  getDistribution(eventId: number): Promise<DistributionResult | null> {
    return isElectron()
      ? window.electronAPI!.invoke('dist:get', eventId)
      : httpJson(`/api/events/${eventId}/distribution`);
  },
  runDistribution(eventId: number, seed?: number, allowFlexibleMode = false): Promise<DistributionResult> {
    return isElectron()
      ? window.electronAPI!.invoke('dist:run', eventId, seed, allowFlexibleMode)
      : httpJson(`/api/events/${eventId}/distribution`, {
          method: 'POST',
          body: JSON.stringify({ seed, allowFlexibleMode }),
        });
  },
  resetDistribution(eventId: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('dist:reset', eventId)
      : httpJson(`/api/events/${eventId}/distribution`, { method: 'DELETE' });
  },
  getSeatingPlans(eventId: number, roomId?: number): Promise<RoomSeatingPlan[]> {
    return isElectron()
      ? window.electronAPI!.invoke('seating:plans', eventId, roomId)
      : httpJson(`/api/events/${eventId}/seating${roomId ? `?roomId=${roomId}` : ''}`);
  },
  updateRoomLayout(eventId: number, roomId: number, rows: number | null, cols: number | null): Promise<RoomSeatingPlan | null> {
    return isElectron()
      ? window.electronAPI!.invoke('seating:updateLayout', eventId, roomId, rows, cols)
      : httpJson(`/api/events/${eventId}/rooms/${roomId}/layout`, {
          method: 'PUT',
          body: JSON.stringify({ rows, cols }),
        });
  },
  updateAllRoomLayouts(eventId: number, rows: number | null, cols: number | null): Promise<RoomSeatingPlan[]> {
    return isElectron()
      ? window.electronAPI!.invoke('seating:updateLayoutAll', eventId, rows, cols)
      : httpJson(`/api/events/${eventId}/rooms/layout-all`, {
          method: 'PUT',
          body: JSON.stringify({ rows, cols }),
        });
  },

  // Schedules & Subjects
  listSchedules(eventId: number): Promise<Schedule[]> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:list', eventId)
      : httpJson(`/api/events/${eventId}/schedules`);
  },
  listSubjectConfigs(eventId: number): Promise<SubjectConfig[]> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:subjectConfigs', eventId)
      : httpJson(`/api/events/${eventId}/subject-configs`);
  },
  upsertSubjectConfig(
    eventId: number,
    input: {
      mata_ujian: string;
      durasi_default: number;
      tingkats: Tingkat[];
      target_grup: SubjectTargetGrup;
      target_kelas: string;
      syncSchedules?: boolean;
    }
  ): Promise<SubjectConfig[]> {
    return isElectron()
      ? window.electronAPI!.invoke('subjects:upsert', eventId, input)
      : httpJson(`/api/events/${eventId}/subject-configs`, {
          method: 'POST',
          body: JSON.stringify(input),
        });
  },
  updateSubjectConfig(
    id: number,
    input: Partial<{
      mata_ujian: string;
      durasi_default: number;
      tingkat: Tingkat;
      target_grup: SubjectTargetGrup;
      target_kelas: string;
      syncSchedules: boolean;
    }>
  ): Promise<SubjectConfig> {
    return isElectron()
      ? window.electronAPI!.invoke('subjects:update', id, input)
      : httpJson(`/api/subject-configs/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  },
  deleteSubjectConfig(id: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('subjects:delete', id)
      : httpJson(`/api/subject-configs/${id}`, { method: 'DELETE' });
  },
  createSchedule(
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
  ): Promise<Schedule> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:create', eventId, input)
      : httpJson(`/api/events/${eventId}/schedules`, { method: 'POST', body: JSON.stringify(input) });
  },
  updateSchedule(
    id: number,
    input: Partial<Schedule> & { followSameDay?: boolean; syncAllTingkatOnDate?: boolean }
  ): Promise<Schedule> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:update', id, input)
      : httpJson(`/api/schedules/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  },
  shiftDaySchedulesDate(
    eventId: number,
    oldTanggal: string,
    newTanggal: string,
    newHari?: HariUjian
  ): Promise<{ updatedCount: number; hari: HariUjian }> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:shiftDate', eventId, oldTanggal, newTanggal, newHari)
      : httpJson(`/api/events/${eventId}/schedules/shift-date`, {
          method: 'PUT',
          body: JSON.stringify({ oldTanggal, newTanggal, newHari }),
        });
  },
  deleteSchedule(id: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:delete', id)
      : httpJson(`/api/schedules/${id}`, { method: 'DELETE' });
  },
  clearSchedules(eventId: number): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:clear', eventId)
      : httpJson(`/api/events/${eventId}/schedules`, { method: 'DELETE' });
  },
  async downloadScheduleExcelTemplate(): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('schedules:excelTemplate');
      return;
    }
    const blob = await httpBlob('/api/schedules/template');
    triggerBrowserDownload(blob, 'Template_Import_Jadwal_Ujian.xlsx');
  },
  previewScheduleExcel(eventId: number, base64Bytes: string): Promise<ScheduleExcelPreviewResult> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:excelPreview', eventId, base64Bytes)
      : httpJson(`/api/events/${eventId}/schedules/excel/preview`, {
          method: 'POST',
          body: JSON.stringify({ base64Bytes }),
        });
  },
  commitScheduleExcel(
    eventId: number,
    rows: ScheduleExcelImportRow[],
    replaceExisting: boolean
  ): Promise<{ importedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('schedules:excelCommit', eventId, rows, replaceExisting)
      : httpJson(`/api/events/${eventId}/schedules/excel/commit`, {
          method: 'POST',
          body: JSON.stringify({ rows, replaceExisting }),
        });
  },

  // Logs & Backup
  listLogs(eventId?: number | null): Promise<ActivityLog[]> {
    return isElectron()
      ? window.electronAPI!.invoke('logs:list', eventId)
      : httpJson(`/api/logs${eventId ? `?eventId=${eventId}` : ''}`);
  },
  listBackups(): Promise<BackupFileInfo[]> {
    return isElectron() ? window.electronAPI!.invoke('backup:list') : httpJson('/api/backups');
  },
  async backupNow(): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('backup:now');
      return;
    }
    const blob = await httpBlob('/api/backups/download');
    triggerBrowserDownload(blob, `SIMPU_Backup_${new Date().toISOString().slice(0, 10)}.db`);
  },
  async restoreFromExisting(filename: string): Promise<void> {
    if (isElectron()) {
      const list = await api.listBackups();
      const target = list.find((b) => b.filename === filename);
      if (!target) throw new Error('File backup tidak ditemukan.');
      await window.electronAPI!.invoke('backup:restoreFromFile', target.path);
      return;
    }
    await httpJson('/api/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ filename }),
    });
  },
  async restoreFromFile(file?: File): Promise<boolean> {
    if (isElectron()) {
      const res = await window.electronAPI!.invoke('backup:restoreDialog');
      return Boolean(res?.restored);
    }
    if (!file) return false;
    const base64Db = await fileToBase64(file);
    await httpJson('/api/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ base64Db }),
    });
    return true;
  },

  // PDFs -> return Blob for preview & download
  async fetchPdfBlob(
    kind:
      | 'kartu'
      | 'label-soal'
      | 'label-ljk'
      | 'daftar-peserta'
      | 'daftar-hadir'
      | 'nomor-meja'
      | 'denah'
      | 'skenario'
      | 'berita-acara'
      | 'ljk'
      | 'panduan',
    eventId?: number,
    payload?: Record<string, unknown>
  ): Promise<Blob> {
    if (isElectron()) {
      const map: Record<string, string> = {
        kartu: 'pdf:kartu',
        'label-soal': 'pdf:labelSoal',
        'label-ljk': 'pdf:labelLjk',
        'daftar-peserta': 'pdf:daftarPeserta',
        'daftar-hadir': 'pdf:daftarHadir',
        'nomor-meja': 'pdf:nomorMeja',
        denah: 'pdf:denah',
        skenario: 'pdf:skenario',
        'berita-acara': 'pdf:beritaAcara',
        ljk: 'pdf:ljk',
        panduan: 'pdf:panduan',
      };
      let base64: string;
      if (kind === 'panduan') {
        base64 = await window.electronAPI!.invoke('pdf:panduan');
      } else if (kind === 'berita-acara') {
        base64 = await window.electronAPI!.invoke('pdf:beritaAcara', eventId);
      } else if (kind === 'ljk') {
        base64 = await window.electronAPI!.invoke('pdf:ljk', eventId, {
          soalCount: payload?.soalCount,
        });
      } else if (kind === 'kartu') {
        base64 = await window.electronAPI!.invoke('pdf:kartu', eventId, payload);
      } else if (kind === 'skenario') {
        base64 = await window.electronAPI!.invoke('pdf:skenario', eventId, payload?.mode ?? 'detail-lp');
      } else if (kind === 'daftar-hadir') {
        base64 = await window.electronAPI!.invoke(
          'pdf:daftarHadir',
          eventId,
          payload?.hari ?? '',
          payload?.tanggal ?? '',
          payload?.roomId,
          { mode: payload?.mode, jamKe: payload?.jamKe }
        );
      } else if (kind === 'label-soal' || kind === 'label-ljk') {
        base64 = await window.electronAPI!.invoke(
          map[kind],
          eventId,
          payload?.roomId,
          { bgHeader: payload?.bgHeader, bgAccent: payload?.bgAccent }
        );
      } else {
        base64 = await window.electronAPI!.invoke(map[kind], eventId, payload?.roomId);
      }
      return base64ToPdfBlob(base64);
    }

    if (kind === 'panduan') {
      return httpBlob('/api/pdf/panduan');
    }
    return httpBlob(`/api/events/${eventId}/pdf/${kind}`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  async downloadAllPdfBundle(
    eventId: number,
    eventJenis: EventJenis,
    colorOpts?: { bgHeader?: string; bgAccent?: string }
  ): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('pdf:bundleZip', eventId, colorOpts);
      return;
    }
    const blob = await httpBlob(`/api/events/${eventId}/pdf/bundle-zip`, {
      method: 'POST',
      body: JSON.stringify(colorOpts ?? {}),
    });
    triggerBrowserDownload(blob, `Semua_Dokumen_${eventJenis}.zip`);
  },

  // Kartu Ujian Praktik (Kelas 9 standalone)
  getPraktikState(): Promise<PraktikDataState> {
    return isElectron()
      ? window.electronAPI!.invoke('praktik:getState')
      : httpJson('/api/praktik/state');
  },
  savePraktikConfig(input: Partial<PraktikConfig>): Promise<PraktikConfig> {
    return isElectron()
      ? window.electronAPI!.invoke('praktik:saveConfig', input)
      : httpJson('/api/praktik/config', {
          method: 'PUT',
          body: JSON.stringify(input),
        });
  },
  async downloadPraktikTemplate(): Promise<void> {
    if (isElectron()) {
      await window.electronAPI!.invoke('praktik:excelTemplate');
      return;
    }
    const blob = await httpBlob('/api/praktik/excel/template');
    triggerBrowserDownload(blob, 'Template_Peserta_Kelas9_Praktik.xlsx');
  },
  previewPraktikExcel(base64Bytes: string, replaceExisting = true): Promise<ExcelPreviewResult> {
    return isElectron()
      ? window.electronAPI!.invoke('praktik:excelPreview', base64Bytes, replaceExisting)
      : httpJson('/api/praktik/excel/preview', {
          method: 'POST',
          body: JSON.stringify({ base64Bytes, replaceExisting }),
        });
  },
  commitPraktikExcel(
    rows: ExcelImportRow[],
    replaceExisting = true
  ): Promise<{ importedCount: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('praktik:excelCommit', rows, replaceExisting)
      : httpJson('/api/praktik/excel/commit', {
          method: 'POST',
          body: JSON.stringify({ rows, replaceExisting }),
        });
  },
  clearPraktikStudents(): Promise<void> {
    return isElectron()
      ? window.electronAPI!.invoke('praktik:clearStudents')
      : httpJson('/api/praktik/students', { method: 'DELETE' });
  },
  generatePraktikNumbers(config?: {
    kodeProvinsi?: string;
    kodeKabupaten?: string;
    kodeSekolah?: string;
  }): Promise<{ count: number }> {
    return isElectron()
      ? window.electronAPI!.invoke('praktik:generateNumbers', config)
      : httpJson('/api/praktik/numbers', {
          method: 'POST',
          body: JSON.stringify(config ?? {}),
        });
  },
  async fetchPraktikPdfBlob(options: {
    sourceType: 'event' | 'imported' | 'master';
    eventId?: number;
    kelasFilter?: string;
  }): Promise<Blob> {
    if (isElectron()) {
      const base64 = await window.electronAPI!.invoke('pdf:kartuPraktik', options);
      return base64ToPdfBlob(base64);
    }
    return httpBlob('/api/pdf/kartu-praktik', {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },
};
