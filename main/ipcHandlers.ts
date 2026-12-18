import fs from 'fs';
import { dialog, ipcMain, shell } from 'electron';
import type { EventJenis } from '../shared/types';
import { ExamService } from './services';
import { getPreferencesStore } from './store';

async function saveBinaryWithDialog(
  defaultFilename: string,
  filters: Array<{ name: string; extensions: string[] }>,
  bytes: Uint8Array,
  openAfterSave = true
): Promise<{ saved: boolean; filePath?: string }> {
  const res = await dialog.showSaveDialog({
    defaultPath: defaultFilename,
    filters,
  });
  if (res.canceled || !res.filePath) {
    return { saved: false };
  }
  fs.writeFileSync(res.filePath, Buffer.from(bytes));
  if (openAfterSave) {
    await shell.openPath(res.filePath);
  }
  return { saved: true, filePath: res.filePath };
}

export function registerIpcHandlers(service: ExamService): void {
  const store = getPreferencesStore();

  // Preferences
  ipcMain.handle('prefs:get', () => ({
    activeEventId: store.get('activeEventId'),
    lastStep: store.get('lastStep'),
    dataDir: service.examDb.dataDir,
    backupDir: service.examDb.backupDir,
  }));
  ipcMain.handle('prefs:set', (_e, patch: Record<string, unknown>) => {
    if (patch.activeEventId !== undefined) store.set('activeEventId', patch.activeEventId as number | null);
    if (patch.lastStep !== undefined) store.set('lastStep', String(patch.lastStep));
    return true;
  });

  // Events
  ipcMain.handle('events:list', () => service.listEvents());
  ipcMain.handle('events:summary', (_e, eventId: number) => service.getEventSummary(eventId));
  ipcMain.handle('events:create', (_e, input) => service.createEvent(input));
  ipcMain.handle('events:update', (_e, id: number, input) => service.updateEvent(id, input));
  ipcMain.handle('events:updateTiming', (_e, id: number, input) =>
    service.updateEventScheduleTiming(id, input)
  );
  ipcMain.handle('events:duplicate', (_e, id: number) => service.duplicateEvent(id));
  ipcMain.handle('events:skenarioPreset', () => service.createSkenarioPresetEvent());
  ipcMain.handle('events:delete', (_e, id: number) => {
    service.deleteEvent(id);
    return true;
  });

  // School settings
  const withSchoolImages = (s: ReturnType<ExamService['getSchoolSettings']>) => ({
    ...s,
    logoDataUrl: service.getUploadImageDataUrl(s.logo_path),
    logoKiriDataUrl: service.getUploadImageDataUrl(s.logo_kiri_path ?? ''),
    kopUtuhDataUrl: service.getUploadImageDataUrl(s.kop_utuh_path),
    ttdDataUrl: service.getUploadImageDataUrl(s.ttd_kepsek_path),
  });

  ipcMain.handle('school:get', () => withSchoolImages(service.getSchoolSettings()));
  ipcMain.handle('school:update', (_e, input) => withSchoolImages(service.updateSchoolSettings(input)));
  ipcMain.handle(
    'school:uploadImage',
    (_e, kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh', filename: string, base64Data: string) =>
      withSchoolImages(service.saveUploadImage(kind, filename, base64Data))
  );
  ipcMain.handle('school:deleteImage', (_e, kind: 'logo' | 'logo_kiri' | 'ttd' | 'kop_utuh') =>
    withSchoolImages(service.deleteUploadImage(kind))
  );

  // Students & Excel
  ipcMain.handle('students:list', (_e, eventId: number) => service.listStudents(eventId));
  ipcMain.handle('students:create', (_e, eventId: number, input) =>
    service.createStudent(eventId, input)
  );
  ipcMain.handle('students:update', (_e, eventId: number, studentId: number, input) =>
    service.updateStudent(eventId, studentId, input)
  );
  ipcMain.handle('students:deleteMany', (_e, eventId: number, studentIds: number[]) =>
    service.deleteStudents(eventId, studentIds)
  );
  ipcMain.handle('students:clear', (_e, eventId: number) => {
    service.clearEventStudents(eventId);
    return true;
  });
  ipcMain.handle('students:photos', (_e, eventId: number) => service.getStudentPhotosMap(eventId));
  ipcMain.handle(
    'students:uploadPhoto',
    (_e, eventId: number, studentId: number, filename: string, base64Data: string) =>
      service.saveStudentPhoto(eventId, studentId, filename, base64Data)
  );
  ipcMain.handle('students:deletePhoto', (_e, eventId: number, studentId: number) =>
    service.deleteStudentPhoto(eventId, studentId)
  );
  ipcMain.handle('students:uploadPhotoZip', (_e, eventId: number, zipBase64: string) =>
    service.importStudentPhotosZip(eventId, zipBase64)
  );
  ipcMain.handle('excel:preview', (_e, eventId: number, base64Bytes: string, replaceExisting: boolean) => {
    const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
    return service.previewExcel(eventId, buf, replaceExisting);
  });
  ipcMain.handle('excel:commit', (_e, eventId: number, rows, replaceExisting: boolean) =>
    service.commitExcelImport(eventId, rows, replaceExisting)
  );
  ipcMain.handle('excel:downloadTemplate', async (_e, eventJenis?: EventJenis) => {
    const bytes = service.getTemplateExcel(eventJenis);
    const filename = eventJenis
      ? `Template_Import_Peserta_${eventJenis}.xlsx`
      : 'Template_Import_Peserta_Ujian.xlsx';
    return saveBinaryWithDialog(
      filename,
      [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      bytes,
      true
    );
  });
  ipcMain.handle('excel:exportEvent', async (_e, eventId: number) => {
    const bytes = service.exportEventExcel(eventId);
    return saveBinaryWithDialog(
      `Data_Peserta_Event_${eventId}.xlsx`,
      [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      bytes,
      true
    );
  });
  ipcMain.handle('excel:exportSkenario', async (_e, eventId: number) => {
    const bytes = service.exportSkenarioExcel(eventId);
    return saveBinaryWithDialog(
      `Skenario_Pembagian_Ruang_${eventId}.xlsx`,
      [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      bytes,
      true
    );
  });
  ipcMain.handle('excel:exportArsip', async (_e, eventId: number) => {
    const ev = service.getEventById(eventId);
    const safeJenis = ev?.jenis ?? 'Ujian';
    const bytes = service.exportArchiveWorkbookExcel(eventId);
    return saveBinaryWithDialog(
      `Arsip_Data_dan_Skenario_${safeJenis}.xlsx`,
      [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      bytes,
      true
    );
  });
  ipcMain.handle('students:syncMaster', (_e, eventId: number) =>
    service.syncEventStudentsFromMaster(eventId)
  );

  // Master Siswa Tahunan
  ipcMain.handle('master:list', () => service.listMasterStudents());
  ipcMain.handle('master:classes', () => service.listMasterClassesWithStats());
  ipcMain.handle('master:toggleKhusus', (_e, kelas: string, isKhusus: boolean) => {
    service.toggleMasterClassKhusus(kelas, isKhusus);
    return true;
  });
  ipcMain.handle('master:create', (_e, input) => service.createMasterStudent(input));
  ipcMain.handle('master:update', (_e, id: number, input) => service.updateMasterStudent(id, input));
  ipcMain.handle('master:deleteMany', (_e, ids: number[]) => service.deleteMasterStudents(ids));
  ipcMain.handle('master:clear', () => {
    service.clearMasterStudents();
    return true;
  });
  ipcMain.handle('master:excelPreview', (_e, base64Bytes: string, replaceExisting: boolean) => {
    const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
    return service.previewMasterExcel(buf, replaceExisting);
  });
  ipcMain.handle('master:excelCommit', (_e, rows, replaceExisting: boolean) =>
    service.commitMasterExcelImport(rows, replaceExisting)
  );
  ipcMain.handle('master:photos', () => service.getMasterStudentPhotosMap());
  ipcMain.handle(
    'master:uploadPhoto',
    (_e, studentId: number, filename: string, base64Data: string) =>
      service.saveMasterStudentPhoto(studentId, filename, base64Data)
  );
  ipcMain.handle('master:deletePhoto', (_e, studentId: number) =>
    service.deleteMasterStudentPhoto(studentId)
  );
  ipcMain.handle('master:uploadPhotoZip', (_e, zipBase64: string) =>
    service.importMasterStudentPhotosZip(zipBase64)
  );
  ipcMain.handle('master:pullFromEvent', (_e, eventId: number, replaceExisting = true) =>
    service.pullMasterFromEvent(eventId, replaceExisting)
  );

  // Numbering
  ipcMain.handle(
    'numbering:generate',
    (_e, eventId: number, config?: { kodeProvinsi?: string; kodeKabupaten?: string; kodeSekolah?: string }) =>
      service.generateNumbers(eventId, config)
  );

  // Class settings
  ipcMain.handle('classes:list', (_e, eventId: number) => service.listClassesWithStats(eventId));
  ipcMain.handle('classes:toggleKhusus', (_e, eventId: number, kelas: string, isKhusus: boolean, resetDist: boolean) =>
    service.setClassKhusus(eventId, kelas, isKhusus, resetDist)
  );

  // Rooms
  ipcMain.handle('rooms:list', (_e, eventId: number) => service.listRooms(eventId));
  ipcMain.handle('rooms:create', (_e, eventId: number, input) => service.createRoom(eventId, input));
  ipcMain.handle('rooms:batchCreate', (_e, eventId: number, count: number, cap: number) =>
    service.batchCreateRooms(eventId, count, cap)
  );
  ipcMain.handle('rooms:generateFromClasses', (_e, eventId: number, mappings) =>
    service.generateRoomsFromClassMapping(eventId, mappings)
  );
  ipcMain.handle('rooms:update', (_e, id: number, input) => service.updateRoom(id, input));
  ipcMain.handle('rooms:delete', (_e, id: number) => {
    service.deleteRoom(id);
    return true;
  });

  // Distribution & Seating
  ipcMain.handle('dist:get', (_e, eventId: number) => service.getSavedDistributionReport(eventId));
  ipcMain.handle('dist:run', (_e, eventId: number, seed?: number, allowFlexible?: boolean) =>
    service.executeDistribution(eventId, seed, allowFlexible)
  );
  ipcMain.handle('dist:reset', (_e, eventId: number) => {
    service.resetDistribution(eventId);
    return true;
  });
  ipcMain.handle('seating:plans', (_e, eventId: number, roomId?: number) =>
    service.getRoomSeatingPlans(eventId, roomId)
  );
  ipcMain.handle('seating:updateLayout', (_e, eventId: number, roomId: number, rows: number | null, cols: number | null) =>
    service.updateRoomLayout(eventId, roomId, rows, cols)
  );
  ipcMain.handle('seating:updateLayoutAll', (_e, eventId: number, rows: number | null, cols: number | null) =>
    service.updateAllRoomLayouts(eventId, rows, cols)
  );

  // Schedules & Subjects
  ipcMain.handle('schedules:list', (_e, eventId: number) => service.listSchedules(eventId));
  ipcMain.handle('schedules:subjectConfigs', (_e, eventId: number) => service.listSubjectConfigs(eventId));
  ipcMain.handle('subjects:upsert', (_e, eventId: number, input) => service.upsertSubjectConfig(eventId, input));
  ipcMain.handle('subjects:update', (_e, id: number, input) => service.updateSubjectConfig(id, input));
  ipcMain.handle('subjects:delete', (_e, id: number) => {
    service.deleteSubjectConfig(id);
    return true;
  });
  ipcMain.handle('schedules:create', (_e, eventId: number, input) => service.createSchedule(eventId, input));
  ipcMain.handle('schedules:update', (_e, id: number, input) => service.updateSchedule(id, input));
  ipcMain.handle(
    'schedules:shiftDate',
    (_e, eventId: number, oldTanggal: string, newTanggal: string, newHari?: any) =>
      service.shiftDaySchedulesDate(eventId, oldTanggal, newTanggal, newHari)
  );
  ipcMain.handle('schedules:delete', (_e, id: number) => {
    service.deleteSchedule(id);
    return true;
  });
  ipcMain.handle('schedules:clear', (_e, eventId: number) => {
    service.clearSchedules(eventId);
    return true;
  });
  ipcMain.handle('schedules:excelTemplate', async () => {
    const bytes = service.getScheduleTemplateExcel();
    return saveBinaryWithDialog(
      'Template_Import_Jadwal_Ujian.xlsx',
      [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      bytes,
      true
    );
  });
  ipcMain.handle('schedules:excelPreview', (_e, eventId: number, base64Bytes: string) => {
    const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
    return service.previewScheduleExcel(eventId, buf);
  });
  ipcMain.handle('schedules:excelCommit', (_e, eventId: number, rows, replaceExisting: boolean) =>
    service.commitScheduleExcelImport(eventId, rows, replaceExisting)
  );

  // Logs & Backup/Restore
  ipcMain.handle('logs:list', (_e, eventId?: number | null) => service.listActivityLogs(eventId));
  ipcMain.handle('backup:list', () => service.listBackupFiles());
  ipcMain.handle('backup:now', async () => {
    const res = await dialog.showSaveDialog({
      defaultPath: `SIMPU_Backup_${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: 'SQLite Database', extensions: ['db'] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    const savedPath = await service.backupNow(res.filePath);
    return { saved: true, filePath: savedPath };
  });
  ipcMain.handle('backup:restoreDialog', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database', extensions: ['db'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return { restored: false };
    await service.restoreBackup(res.filePaths[0]);
    return { restored: true, filePath: res.filePaths[0] };
  });
  ipcMain.handle('backup:restoreFromFile', async (_e, filePath: string) => {
    await service.restoreBackup(filePath);
    return { restored: true };
  });

  // PDF generation (returns base64 or saves directly via dialog)
  ipcMain.handle('pdf:kartu', async (_e, eventId: number, filter) => {
    const bytes = await service.generateKartuPdf(eventId, filter);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle(
    'pdf:labelSoal',
    async (_e, eventId: number, roomId?: number, colorOpts?: { bgHeader?: string; bgAccent?: string }) => {
      const bytes = await service.generateLabelSoalPdfForEvent(eventId, roomId, colorOpts);
      return Buffer.from(bytes).toString('base64');
    }
  );
  ipcMain.handle(
    'pdf:labelLjk',
    async (_e, eventId: number, roomId?: number, colorOpts?: { bgHeader?: string; bgAccent?: string }) => {
      const bytes = await service.generateLabelLjkPdfForEvent(eventId, roomId, colorOpts);
      return Buffer.from(bytes).toString('base64');
    }
  );
  ipcMain.handle('pdf:daftarPeserta', async (_e, eventId: number, roomId?: number) => {
    const bytes = await service.generateDaftarPesertaPdfForEvent(eventId, roomId);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle(
    'pdf:daftarHadir',
    async (
      _e,
      eventId: number,
      hari: string,
      tanggal: string,
      roomId?: number,
      options?: { mode?: 'kosong' | 'semua'; jamKe?: number }
    ) => {
      const bytes = await service.generateDaftarHadirPdfForEvent(eventId, hari, tanggal, roomId, options);
      return Buffer.from(bytes).toString('base64');
    }
  );
  ipcMain.handle('pdf:nomorMeja', async (_e, eventId: number, roomId?: number) => {
    const bytes = await service.generateNomorMejaPdfForEvent(eventId, roomId);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle('pdf:denah', async (_e, eventId: number, roomId?: number) => {
    const bytes = await service.generateDenahPdfForEvent(eventId, roomId);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle('pdf:skenario', async (_e, eventId: number, mode: 'detail-lp' | 'ringkas') => {
    const bytes = await service.generateSkenarioPdfForEvent(eventId, mode);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle('pdf:beritaAcara', async (_e, eventId: number) => {
    const bytes = await service.generateBeritaAcaraPdfForEvent(eventId);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle('pdf:ljk', async (_e, eventId: number, options?: { soalCount?: 20 | 40 }) => {
    const bytes = await service.generateLjkPdfForEvent(eventId, options);
    return Buffer.from(bytes).toString('base64');
  });
  ipcMain.handle('pdf:panduan', async () => {
    const bytes = await service.generatePanduanPdf();
    return Buffer.from(bytes).toString('base64');
  });

  // Kartu Ujian Praktik (Kelas 9 standalone)
  ipcMain.handle('praktik:getState', () => service.getPraktikState());
  ipcMain.handle('praktik:saveConfig', (_e, input) => service.savePraktikConfig(input));
  ipcMain.handle('praktik:excelTemplate', async () => {
    const bytes = service.getTemplateExcel('ASAJ');
    return saveBinaryWithDialog(
      'Template_Peserta_Kelas9_Praktik.xlsx',
      [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      bytes,
      true
    );
  });
  ipcMain.handle('praktik:excelPreview', (_e, base64Bytes: string, replaceExisting: boolean) => {
    const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
    return service.previewPraktikExcel(buf, replaceExisting);
  });
  ipcMain.handle('praktik:excelCommit', (_e, rows, replaceExisting: boolean) =>
    service.commitPraktikExcelImport(rows, replaceExisting)
  );
  ipcMain.handle('praktik:clearStudents', () => {
    service.clearPraktikStudents();
    return true;
  });
  ipcMain.handle('praktik:generateNumbers', (_e, config) => service.generatePraktikNumbers(config));
  ipcMain.handle(
    'pdf:kartuPraktik',
    async (_e, options: { sourceType: 'event' | 'imported' | 'master'; eventId?: number; kelasFilter?: string }) => {
      const bytes = await service.generateKartuPraktikPdfForModule(options);
      return Buffer.from(bytes).toString('base64');
    }
  );
  ipcMain.handle(
    'pdf:bundleZip',
    async (_e, eventId: number, colorOpts?: { bgHeader?: string; bgAccent?: string }) => {
      const bytes = await service.generateAllDocumentsZipForEvent(eventId, colorOpts);
      const ev = service.getEventById(eventId);
      const safeKind = ev?.jenis ?? 'Ujian';
      return saveBinaryWithDialog(
        `Semua_Dokumen_${safeKind}.zip`,
        [{ name: 'Arsip ZIP', extensions: ['zip'] }],
        bytes,
        false
      );
    }
  );
  ipcMain.handle('pdf:saveBase64', async (_e, defaultName: string, base64Pdf: string) => {
    const bytes = new Uint8Array(Buffer.from(base64Pdf, 'base64'));
    return saveBinaryWithDialog(defaultName, [{ name: 'Dokumen PDF', extensions: ['pdf'] }], bytes, true);
  });
}
