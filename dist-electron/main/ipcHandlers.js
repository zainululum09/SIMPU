"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerIpcHandlers = registerIpcHandlers;
const fs_1 = __importDefault(require("fs"));
const electron_1 = require("electron");
const store_1 = require("./store");
async function saveBinaryWithDialog(defaultFilename, filters, bytes, openAfterSave = true) {
    const res = await electron_1.dialog.showSaveDialog({
        defaultPath: defaultFilename,
        filters,
    });
    if (res.canceled || !res.filePath) {
        return { saved: false };
    }
    fs_1.default.writeFileSync(res.filePath, Buffer.from(bytes));
    if (openAfterSave) {
        await electron_1.shell.openPath(res.filePath);
    }
    return { saved: true, filePath: res.filePath };
}
function registerIpcHandlers(service) {
    const store = (0, store_1.getPreferencesStore)();
    // Preferences
    electron_1.ipcMain.handle('prefs:get', () => ({
        activeEventId: store.get('activeEventId'),
        lastStep: store.get('lastStep'),
        dataDir: service.examDb.dataDir,
        backupDir: service.examDb.backupDir,
    }));
    electron_1.ipcMain.handle('prefs:set', (_e, patch) => {
        if (patch.activeEventId !== undefined)
            store.set('activeEventId', patch.activeEventId);
        if (patch.lastStep !== undefined)
            store.set('lastStep', String(patch.lastStep));
        return true;
    });
    // Events
    electron_1.ipcMain.handle('events:list', () => service.listEvents());
    electron_1.ipcMain.handle('events:summary', (_e, eventId) => service.getEventSummary(eventId));
    electron_1.ipcMain.handle('events:create', (_e, input) => service.createEvent(input));
    electron_1.ipcMain.handle('events:update', (_e, id, input) => service.updateEvent(id, input));
    electron_1.ipcMain.handle('events:updateTiming', (_e, id, input) => service.updateEventScheduleTiming(id, input));
    electron_1.ipcMain.handle('events:duplicate', (_e, id) => service.duplicateEvent(id));
    electron_1.ipcMain.handle('events:delete', (_e, id) => {
        service.deleteEvent(id);
        return true;
    });
    // School settings
    const withSchoolImages = (s) => ({
        ...s,
        logoDataUrl: service.getUploadImageDataUrl(s.logo_path),
        logoKiriDataUrl: service.getUploadImageDataUrl(s.logo_kiri_path ?? ''),
        kopUtuhDataUrl: service.getUploadImageDataUrl(s.kop_utuh_path),
        ttdDataUrl: service.getUploadImageDataUrl(s.ttd_kepsek_path),
    });
    electron_1.ipcMain.handle('school:get', () => withSchoolImages(service.getSchoolSettings()));
    electron_1.ipcMain.handle('school:update', (_e, input) => withSchoolImages(service.updateSchoolSettings(input)));
    electron_1.ipcMain.handle('school:uploadImage', (_e, kind, filename, base64Data) => withSchoolImages(service.saveUploadImage(kind, filename, base64Data)));
    electron_1.ipcMain.handle('school:deleteImage', (_e, kind) => withSchoolImages(service.deleteUploadImage(kind)));
    // Students & Excel
    electron_1.ipcMain.handle('students:list', (_e, eventId) => service.listStudents(eventId));
    electron_1.ipcMain.handle('students:create', (_e, eventId, input) => service.createStudent(eventId, input));
    electron_1.ipcMain.handle('students:update', (_e, eventId, studentId, input) => service.updateStudent(eventId, studentId, input));
    electron_1.ipcMain.handle('students:deleteMany', (_e, eventId, studentIds) => service.deleteStudents(eventId, studentIds));
    electron_1.ipcMain.handle('students:clear', (_e, eventId) => {
        service.clearEventStudents(eventId);
        return true;
    });
    electron_1.ipcMain.handle('students:photos', (_e, eventId) => service.getStudentPhotosMap(eventId));
    electron_1.ipcMain.handle('students:uploadPhoto', (_e, eventId, studentId, filename, base64Data) => service.saveStudentPhoto(eventId, studentId, filename, base64Data));
    electron_1.ipcMain.handle('students:deletePhoto', (_e, eventId, studentId) => service.deleteStudentPhoto(eventId, studentId));
    electron_1.ipcMain.handle('students:uploadPhotoZip', (_e, eventId, zipBase64) => service.importStudentPhotosZip(eventId, zipBase64));
    electron_1.ipcMain.handle('excel:preview', (_e, eventId, base64Bytes, replaceExisting) => {
        const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
        return service.previewExcel(eventId, buf, replaceExisting);
    });
    electron_1.ipcMain.handle('excel:commit', (_e, eventId, rows, replaceExisting) => service.commitExcelImport(eventId, rows, replaceExisting));
    electron_1.ipcMain.handle('excel:downloadTemplate', async (_e, eventJenis) => {
        const bytes = service.getTemplateExcel(eventJenis);
        const filename = eventJenis
            ? `Template_Import_Peserta_${eventJenis}.xlsx`
            : 'Template_Import_Peserta_Ujian.xlsx';
        return saveBinaryWithDialog(filename, [{ name: 'Excel Workbook', extensions: ['xlsx'] }], bytes, true);
    });
    electron_1.ipcMain.handle('excel:exportEvent', async (_e, eventId) => {
        const bytes = service.exportEventExcel(eventId);
        return saveBinaryWithDialog(`Data_Peserta_Event_${eventId}.xlsx`, [{ name: 'Excel Workbook', extensions: ['xlsx'] }], bytes, true);
    });
    electron_1.ipcMain.handle('excel:exportSkenario', async (_e, eventId) => {
        const bytes = service.exportSkenarioExcel(eventId);
        return saveBinaryWithDialog(`Skenario_Pembagian_Ruang_${eventId}.xlsx`, [{ name: 'Excel Workbook', extensions: ['xlsx'] }], bytes, true);
    });
    electron_1.ipcMain.handle('excel:exportArsip', async (_e, eventId) => {
        const ev = service.getEventById(eventId);
        const safeJenis = ev?.jenis ?? 'Ujian';
        const bytes = service.exportArchiveWorkbookExcel(eventId);
        return saveBinaryWithDialog(`Arsip_Data_dan_Skenario_${safeJenis}.xlsx`, [{ name: 'Excel Workbook', extensions: ['xlsx'] }], bytes, true);
    });
    electron_1.ipcMain.handle('students:syncMaster', (_e, eventId) => service.syncEventStudentsFromMaster(eventId));
    // Master Siswa Tahunan
    electron_1.ipcMain.handle('master:list', () => service.listMasterStudents());
    electron_1.ipcMain.handle('master:classes', () => service.listMasterClassesWithStats());
    electron_1.ipcMain.handle('master:toggleKhusus', (_e, kelas, isKhusus) => {
        service.toggleMasterClassKhusus(kelas, isKhusus);
        return true;
    });
    electron_1.ipcMain.handle('master:create', (_e, input) => service.createMasterStudent(input));
    electron_1.ipcMain.handle('master:update', (_e, id, input) => service.updateMasterStudent(id, input));
    electron_1.ipcMain.handle('master:deleteMany', (_e, ids) => service.deleteMasterStudents(ids));
    electron_1.ipcMain.handle('master:clear', () => {
        service.clearMasterStudents();
        return true;
    });
    electron_1.ipcMain.handle('master:excelPreview', (_e, base64Bytes, replaceExisting) => {
        const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
        return service.previewMasterExcel(buf, replaceExisting);
    });
    electron_1.ipcMain.handle('master:excelCommit', (_e, rows, replaceExisting) => service.commitMasterExcelImport(rows, replaceExisting));
    electron_1.ipcMain.handle('master:photos', () => service.getMasterStudentPhotosMap());
    electron_1.ipcMain.handle('master:uploadPhoto', (_e, studentId, filename, base64Data) => service.saveMasterStudentPhoto(studentId, filename, base64Data));
    electron_1.ipcMain.handle('master:deletePhoto', (_e, studentId) => service.deleteMasterStudentPhoto(studentId));
    electron_1.ipcMain.handle('master:uploadPhotoZip', (_e, zipBase64) => service.importMasterStudentPhotosZip(zipBase64));
    electron_1.ipcMain.handle('master:pullFromEvent', (_e, eventId, replaceExisting = true) => service.pullMasterFromEvent(eventId, replaceExisting));
    // Numbering
    electron_1.ipcMain.handle('numbering:generate', (_e, eventId, config) => service.generateNumbers(eventId, config));
    // Class settings
    electron_1.ipcMain.handle('classes:list', (_e, eventId) => service.listClassesWithStats(eventId));
    electron_1.ipcMain.handle('classes:toggleKhusus', (_e, eventId, kelas, isKhusus, resetDist) => service.setClassKhusus(eventId, kelas, isKhusus, resetDist));
    // Rooms
    electron_1.ipcMain.handle('rooms:list', (_e, eventId) => service.listRooms(eventId));
    electron_1.ipcMain.handle('rooms:create', (_e, eventId, input) => service.createRoom(eventId, input));
    electron_1.ipcMain.handle('rooms:batchCreate', (_e, eventId, count, cap) => service.batchCreateRooms(eventId, count, cap));
    electron_1.ipcMain.handle('rooms:generateFromClasses', (_e, eventId, mappings) => service.generateRoomsFromClassMapping(eventId, mappings));
    electron_1.ipcMain.handle('rooms:update', (_e, id, input) => service.updateRoom(id, input));
    electron_1.ipcMain.handle('rooms:delete', (_e, id) => {
        service.deleteRoom(id);
        return true;
    });
    // Distribution & Seating
    electron_1.ipcMain.handle('dist:get', (_e, eventId) => service.getSavedDistributionReport(eventId));
    electron_1.ipcMain.handle('dist:run', (_e, eventId, seed, allowFlexible) => service.executeDistribution(eventId, seed, allowFlexible));
    electron_1.ipcMain.handle('dist:reset', (_e, eventId) => {
        service.resetDistribution(eventId);
        return true;
    });
    electron_1.ipcMain.handle('seating:plans', (_e, eventId, roomId) => service.getRoomSeatingPlans(eventId, roomId));
    electron_1.ipcMain.handle('seating:updateLayout', (_e, eventId, roomId, rows, cols) => service.updateRoomLayout(eventId, roomId, rows, cols));
    electron_1.ipcMain.handle('seating:updateLayoutAll', (_e, eventId, rows, cols) => service.updateAllRoomLayouts(eventId, rows, cols));
    // Schedules & Subjects
    electron_1.ipcMain.handle('schedules:list', (_e, eventId) => service.listSchedules(eventId));
    electron_1.ipcMain.handle('schedules:subjectConfigs', (_e, eventId) => service.listSubjectConfigs(eventId));
    electron_1.ipcMain.handle('subjects:upsert', (_e, eventId, input) => service.upsertSubjectConfig(eventId, input));
    electron_1.ipcMain.handle('subjects:update', (_e, id, input) => service.updateSubjectConfig(id, input));
    electron_1.ipcMain.handle('subjects:delete', (_e, id) => {
        service.deleteSubjectConfig(id);
        return true;
    });
    electron_1.ipcMain.handle('schedules:create', (_e, eventId, input) => service.createSchedule(eventId, input));
    electron_1.ipcMain.handle('schedules:update', (_e, id, input) => service.updateSchedule(id, input));
    electron_1.ipcMain.handle('schedules:shiftDate', (_e, eventId, oldTanggal, newTanggal, newHari) => service.shiftDaySchedulesDate(eventId, oldTanggal, newTanggal, newHari));
    electron_1.ipcMain.handle('schedules:delete', (_e, id) => {
        service.deleteSchedule(id);
        return true;
    });
    electron_1.ipcMain.handle('schedules:clear', (_e, eventId) => {
        service.clearSchedules(eventId);
        return true;
    });
    electron_1.ipcMain.handle('schedules:excelTemplate', async () => {
        const bytes = service.getScheduleTemplateExcel();
        return saveBinaryWithDialog('Template_Import_Jadwal_Ujian.xlsx', [{ name: 'Excel Workbook', extensions: ['xlsx'] }], bytes, true);
    });
    electron_1.ipcMain.handle('schedules:excelPreview', (_e, eventId, base64Bytes) => {
        const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
        return service.previewScheduleExcel(eventId, buf);
    });
    electron_1.ipcMain.handle('schedules:excelCommit', (_e, eventId, rows, replaceExisting) => service.commitScheduleExcelImport(eventId, rows, replaceExisting));
    // Logs & Backup/Restore
    electron_1.ipcMain.handle('logs:list', (_e, eventId) => service.listActivityLogs(eventId));
    electron_1.ipcMain.handle('backup:list', () => service.listBackupFiles());
    electron_1.ipcMain.handle('backup:now', async () => {
        const res = await electron_1.dialog.showSaveDialog({
            defaultPath: `SIMPU_Backup_${new Date().toISOString().slice(0, 10)}.db`,
            filters: [{ name: 'SQLite Database', extensions: ['db'] }],
        });
        if (res.canceled || !res.filePath)
            return { saved: false };
        const savedPath = await service.backupNow(res.filePath);
        return { saved: true, filePath: savedPath };
    });
    electron_1.ipcMain.handle('backup:restoreDialog', async () => {
        const res = await electron_1.dialog.showOpenDialog({
            properties: ['openFile'],
            filters: [{ name: 'SQLite Database', extensions: ['db'] }],
        });
        if (res.canceled || res.filePaths.length === 0)
            return { restored: false };
        await service.restoreBackup(res.filePaths[0]);
        return { restored: true, filePath: res.filePaths[0] };
    });
    electron_1.ipcMain.handle('backup:restoreFromFile', async (_e, filePath) => {
        await service.restoreBackup(filePath);
        return { restored: true };
    });
    // PDF generation (returns base64 or saves directly via dialog)
    electron_1.ipcMain.handle('pdf:kartu', async (_e, eventId, filter) => {
        const bytes = await service.generateKartuPdf(eventId, filter);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:labelSoal', async (_e, eventId, roomId, colorOpts) => {
        const bytes = await service.generateLabelSoalPdfForEvent(eventId, roomId, colorOpts);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:labelLjk', async (_e, eventId, roomId, colorOpts) => {
        const bytes = await service.generateLabelLjkPdfForEvent(eventId, roomId, colorOpts);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:daftarPeserta', async (_e, eventId, roomId) => {
        const bytes = await service.generateDaftarPesertaPdfForEvent(eventId, roomId);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:daftarHadir', async (_e, eventId, hari, tanggal, roomId, options) => {
        const bytes = await service.generateDaftarHadirPdfForEvent(eventId, hari, tanggal, roomId, options);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:nomorMeja', async (_e, eventId, roomId) => {
        const bytes = await service.generateNomorMejaPdfForEvent(eventId, roomId);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:denah', async (_e, eventId, roomId) => {
        const bytes = await service.generateDenahPdfForEvent(eventId, roomId);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:skenario', async (_e, eventId, mode) => {
        const bytes = await service.generateSkenarioPdfForEvent(eventId, mode);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:beritaAcara', async (_e, eventId) => {
        const bytes = await service.generateBeritaAcaraPdfForEvent(eventId);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:ljk', async (_e, eventId, options) => {
        const bytes = await service.generateLjkPdfForEvent(eventId, options);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:panduan', async () => {
        const bytes = await service.generatePanduanPdf();
        return Buffer.from(bytes).toString('base64');
    });
    // Kartu Ujian Praktik (Kelas 9 standalone)
    electron_1.ipcMain.handle('praktik:getState', () => service.getPraktikState());
    electron_1.ipcMain.handle('praktik:saveConfig', (_e, input) => service.savePraktikConfig(input));
    electron_1.ipcMain.handle('praktik:excelTemplate', async () => {
        const bytes = service.getTemplateExcel('ASAJ');
        return saveBinaryWithDialog('Template_Peserta_Kelas9_Praktik.xlsx', [{ name: 'Excel Workbook', extensions: ['xlsx'] }], bytes, true);
    });
    electron_1.ipcMain.handle('praktik:excelPreview', (_e, base64Bytes, replaceExisting) => {
        const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
        return service.previewPraktikExcel(buf, replaceExisting);
    });
    electron_1.ipcMain.handle('praktik:excelCommit', (_e, rows, replaceExisting) => service.commitPraktikExcelImport(rows, replaceExisting));
    electron_1.ipcMain.handle('praktik:clearStudents', () => {
        service.clearPraktikStudents();
        return true;
    });
    electron_1.ipcMain.handle('praktik:generateNumbers', (_e, config) => service.generatePraktikNumbers(config));
    electron_1.ipcMain.handle('pdf:kartuPraktik', async (_e, options) => {
        const bytes = await service.generateKartuPraktikPdfForModule(options);
        return Buffer.from(bytes).toString('base64');
    });
    electron_1.ipcMain.handle('pdf:bundleZip', async (_e, eventId, colorOpts) => {
        const bytes = await service.generateAllDocumentsZipForEvent(eventId, colorOpts);
        const ev = service.getEventById(eventId);
        const safeKind = ev?.jenis ?? 'Ujian';
        return saveBinaryWithDialog(`Semua_Dokumen_${safeKind}.zip`, [{ name: 'Arsip ZIP', extensions: ['zip'] }], bytes, false);
    });
    electron_1.ipcMain.handle('pdf:saveBase64', async (_e, defaultName, base64Pdf) => {
        const bytes = new Uint8Array(Buffer.from(base64Pdf, 'base64'));
        return saveBinaryWithDialog(defaultName, [{ name: 'Dokumen PDF', extensions: ['pdf'] }], bytes, true);
    });
}
