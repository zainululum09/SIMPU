import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ExamDatabase } from './main/database';
import { seedInitialDataIfEmpty } from './main/seed';
import { ExamService } from './main/services';
import type { EventJenis } from './shared/types';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '60mb' }));

  const dataDir = path.join(process.cwd(), 'data');
  const examDb = new ExamDatabase(dataDir);
  seedInitialDataIfEmpty(examDb);

  const service = new ExamService(examDb);
  service.backfillMasterFromLatestEventIfNeeded();

  // Meta / Info
  app.get('/api/meta', (_req, res) => {
    res.json({
      dataDir: examDb.dataDir,
      backupDir: examDb.backupDir,
      mode: 'web',
    });
  });

  // Events
  app.get('/api/events', (_req, res) => {
    res.json(service.listEvents());
  });
  app.get('/api/events/:id/summary', (req, res) => {
    const summary = service.getEventSummary(Number(req.params.id));
    if (!summary) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    res.json(summary);
  });
  app.post('/api/events', (req, res) => {
    try {
      res.json(service.createEvent(req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/events/:id', (req, res) => {
    try {
      res.json(service.updateEvent(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/events/:id/schedule-timing', (req, res) => {
    try {
      res.json(service.updateEventScheduleTiming(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/duplicate', (req, res) => {
    try {
      res.json(service.duplicateEvent(Number(req.params.id)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/skenario-preset', (_req, res) => {
    try {
      res.json(service.createSkenarioPresetEvent());
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/events/:id', (req, res) => {
    service.deleteEvent(Number(req.params.id));
    res.json({ ok: true });
  });

  // School settings
  const serializeSchool = (s: ReturnType<ExamService['getSchoolSettings']>) => ({
    ...s,
    logoDataUrl: service.getUploadImageDataUrl(s.logo_path),
    logoKiriDataUrl: service.getUploadImageDataUrl(s.logo_kiri_path ?? ''),
    kopUtuhDataUrl: service.getUploadImageDataUrl(s.kop_utuh_path),
    ttdDataUrl: service.getUploadImageDataUrl(s.ttd_kepsek_path),
  });

  app.get('/api/school', (_req, res) => {
    res.json(serializeSchool(service.getSchoolSettings()));
  });
  app.put('/api/school', (req, res) => {
    res.json(serializeSchool(service.updateSchoolSettings(req.body)));
  });
  app.post('/api/school/upload', (req, res) => {
    try {
      const { kind, filename, base64Data } = req.body;
      if (kind !== 'logo' && kind !== 'logo_kiri' && kind !== 'ttd' && kind !== 'kop_utuh') {
        res.status(400).json({ error: 'Jenis gambar tidak valid.' });
        return;
      }
      const s = service.saveUploadImage(kind, filename, base64Data);
      res.json(serializeSchool(s));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/school/image/:kind', (req, res) => {
    try {
      const kind = req.params.kind;
      if (kind !== 'logo' && kind !== 'logo_kiri' && kind !== 'ttd' && kind !== 'kop_utuh') {
        res.status(400).json({ error: 'Jenis gambar tidak valid.' });
        return;
      }
      const s = service.deleteUploadImage(kind);
      res.json(serializeSchool(s));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Students & Excel
  app.get('/api/events/:id/students', (req, res) => {
    res.json(service.listStudents(Number(req.params.id)));
  });
  app.post('/api/events/:id/students', (req, res) => {
    try {
      res.json(service.createStudent(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/events/:id/students/:studentId', (req, res) => {
    try {
      res.json(service.updateStudent(Number(req.params.id), Number(req.params.studentId), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/students/delete-many', (req, res) => {
    try {
      const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
      res.json(service.deleteStudents(Number(req.params.id), studentIds));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/events/:id/students', (req, res) => {
    service.clearEventStudents(Number(req.params.id));
    res.json({ ok: true });
  });
  app.get('/api/events/:id/students/photos', (req, res) => {
    res.json(service.getStudentPhotosMap(Number(req.params.id)));
  });
  app.post('/api/events/:id/students/:studentId/photo', (req, res) => {
    try {
      const { filename, base64Data } = req.body;
      res.json(
        service.saveStudentPhoto(
          Number(req.params.id),
          Number(req.params.studentId),
          filename || 'foto.jpg',
          base64Data
        )
      );
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/events/:id/students/:studentId/photo', (req, res) => {
    try {
      res.json(service.deleteStudentPhoto(Number(req.params.id), Number(req.params.studentId)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/students/photos/zip', (req, res) => {
    try {
      const { zipBase64 } = req.body;
      res.json(service.importStudentPhotosZip(Number(req.params.id), zipBase64));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/excel/preview', (req, res) => {
    try {
      const { base64Bytes, replaceExisting } = req.body;
      const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
      res.json(service.previewExcel(Number(req.params.id), buf, Boolean(replaceExisting)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/excel/commit', (req, res) => {
    try {
      const { rows, replaceExisting } = req.body;
      res.json(service.commitExcelImport(Number(req.params.id), rows, Boolean(replaceExisting)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.get('/api/excel/template', (req, res) => {
    const rawJenis = typeof req.query.eventJenis === 'string' ? req.query.eventJenis.toUpperCase() : undefined;
    const validJenis: EventJenis | undefined =
      rawJenis === 'ASTS' || rawJenis === 'ASAS' || rawJenis === 'ASAT' || rawJenis === 'ASAJ'
        ? rawJenis
        : undefined;
    const bytes = service.getTemplateExcel(validJenis);
    const filename = validJenis
      ? `Template_Import_Peserta_${validJenis}.xlsx`
      : 'Template_Import_Peserta_Ujian.xlsx';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(bytes));
  });
  app.get('/api/events/:id/excel/export', (req, res) => {
    const bytes = service.exportEventExcel(Number(req.params.id));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Data_Peserta_Event_${req.params.id}.xlsx"`);
    res.send(Buffer.from(bytes));
  });
  app.get('/api/events/:id/excel/skenario', (req, res) => {
    const bytes = service.exportSkenarioExcel(Number(req.params.id));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Skenario_Pembagian_Ruang_${req.params.id}.xlsx"`);
    res.send(Buffer.from(bytes));
  });
  app.get('/api/events/:id/excel/arsip', (req, res) => {
    try {
      const eventId = Number(req.params.id);
      const ev = service.getEventById(eventId);
      const safeKind = ev?.jenis ?? 'Ujian';
      const bytes = service.exportArchiveWorkbookExcel(eventId);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="Arsip_Data_dan_Skenario_${safeKind}.xlsx"`);
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/students/sync-master', (req, res) => {
    try {
      res.json(service.syncEventStudentsFromMaster(Number(req.params.id)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Master Siswa Tahunan
  app.get('/api/master/students', (_req, res) => {
    res.json(service.listMasterStudents());
  });
  app.get('/api/master/classes', (_req, res) => {
    res.json(service.listMasterClassesWithStats());
  });
  app.post('/api/master/classes/toggle', (req, res) => {
    try {
      const { kelas, isKhusus } = req.body ?? {};
      service.toggleMasterClassKhusus(String(kelas ?? ''), Boolean(isKhusus));
      res.json({ ok: true });
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/master/students', (req, res) => {
    try {
      res.json(service.createMasterStudent(req.body ?? {}));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/master/students/:id', (req, res) => {
    try {
      res.json(service.updateMasterStudent(Number(req.params.id), req.body ?? {}));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/master/students/delete-many', (req, res) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      res.json(service.deleteMasterStudents(ids));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/master/students', (_req, res) => {
    service.clearMasterStudents();
    res.json({ ok: true });
  });
  app.get('/api/master/students/photos', (_req, res) => {
    res.json(service.getMasterStudentPhotosMap());
  });
  app.post('/api/master/students/:id/photo', (req, res) => {
    try {
      const { filename, base64Data } = req.body ?? {};
      res.json(service.saveMasterStudentPhoto(Number(req.params.id), filename || 'foto.jpg', base64Data));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/master/students/:id/photo', (req, res) => {
    try {
      res.json(service.deleteMasterStudentPhoto(Number(req.params.id)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/master/students/photos/zip', (req, res) => {
    try {
      const { zipBase64 } = req.body ?? {};
      res.json(service.importMasterStudentPhotosZip(zipBase64));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/master/excel/preview', (req, res) => {
    try {
      const { base64Bytes, replaceExisting } = req.body ?? {};
      const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
      res.json(service.previewMasterExcel(buf, Boolean(replaceExisting)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/master/excel/commit', (req, res) => {
    try {
      const { rows, replaceExisting } = req.body ?? {};
      res.json(service.commitMasterExcelImport(rows, Boolean(replaceExisting)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/master/pull-from-event/:eventId', (req, res) => {
    try {
      const replaceExisting = req.body?.replaceExisting !== false;
      res.json(service.pullMasterFromEvent(Number(req.params.eventId), replaceExisting));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Numbering
  app.post('/api/events/:id/numbering', (req, res) => {
    res.json(service.generateNumbers(Number(req.params.id), req.body));
  });

  // Class settings
  app.get('/api/events/:id/classes', (req, res) => {
    res.json(service.listClassesWithStats(Number(req.params.id)));
  });
  app.post('/api/events/:id/classes/toggle', (req, res) => {
    const { kelas, isKhusus, resetDistribution } = req.body;
    res.json(
      service.setClassKhusus(Number(req.params.id), kelas, Boolean(isKhusus), Boolean(resetDistribution))
    );
  });

  // Rooms
  app.get('/api/events/:id/rooms', (req, res) => {
    res.json(service.listRooms(Number(req.params.id)));
  });
  app.post('/api/events/:id/rooms', (req, res) => {
    res.json(service.createRoom(Number(req.params.id), req.body));
  });
  app.post('/api/events/:id/rooms/batch', (req, res) => {
    const { count, defaultCapacity } = req.body;
    res.json(service.batchCreateRooms(Number(req.params.id), Number(count), Number(defaultCapacity)));
  });
  app.post('/api/events/:id/rooms/from-classes', (req, res) => {
    try {
      const mappings = Array.isArray(req.body?.mappings) ? req.body.mappings : [];
      res.json(service.generateRoomsFromClassMapping(Number(req.params.id), mappings));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/rooms/:id', (req, res) => {
    res.json(service.updateRoom(Number(req.params.id), req.body));
  });
  app.delete('/api/rooms/:id', (req, res) => {
    service.deleteRoom(Number(req.params.id));
    res.json({ ok: true });
  });

  // Distribution & Seating
  app.get('/api/events/:id/distribution', (req, res) => {
    res.json(service.getSavedDistributionReport(Number(req.params.id)));
  });
  app.post('/api/events/:id/distribution', (req, res) => {
    const { seed, allowFlexibleMode } = req.body ?? {};
    res.json(service.executeDistribution(Number(req.params.id), seed, Boolean(allowFlexibleMode)));
  });
  app.delete('/api/events/:id/distribution', (req, res) => {
    service.resetDistribution(Number(req.params.id));
    res.json({ ok: true });
  });
  app.get('/api/events/:id/seating', (req, res) => {
    const roomId = req.query.roomId ? Number(req.query.roomId) : undefined;
    res.json(service.getRoomSeatingPlans(Number(req.params.id), roomId));
  });
  app.put('/api/events/:id/rooms/:roomId/layout', (req, res) => {
    const { rows, cols } = req.body;
    res.json(
      service.updateRoomLayout(
        Number(req.params.id),
        Number(req.params.roomId),
        rows ? Number(rows) : null,
        cols ? Number(cols) : null
      )
    );
  });
  app.put('/api/events/:id/rooms/layout-all', (req, res) => {
    try {
      const { rows, cols } = req.body;
      res.json(
        service.updateAllRoomLayouts(
          Number(req.params.id),
          rows ? Number(rows) : null,
          cols ? Number(cols) : null
        )
      );
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Schedules & Subjects
  app.get('/api/events/:id/schedules', (req, res) => {
    res.json(service.listSchedules(Number(req.params.id)));
  });
  app.get('/api/events/:id/subject-configs', (req, res) => {
    res.json(service.listSubjectConfigs(Number(req.params.id)));
  });
  app.post('/api/events/:id/subject-configs', (req, res) => {
    try {
      res.json(service.upsertSubjectConfig(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/subject-configs/:id', (req, res) => {
    try {
      res.json(service.updateSubjectConfig(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/subject-configs/:id', (req, res) => {
    service.deleteSubjectConfig(Number(req.params.id));
    res.json({ ok: true });
  });
  app.post('/api/events/:id/schedules', (req, res) => {
    try {
      res.json(service.createSchedule(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/events/:id/schedules', (req, res) => {
    service.clearSchedules(Number(req.params.id));
    res.json({ ok: true });
  });
  app.put('/api/events/:id/schedules/shift-date', (req, res) => {
    try {
      const { oldTanggal, newTanggal, newHari } = req.body;
      res.json(service.shiftDaySchedulesDate(Number(req.params.id), oldTanggal, newTanggal, newHari));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put('/api/schedules/:id', (req, res) => {
    try {
      res.json(service.updateSchedule(Number(req.params.id), req.body));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/schedules/:id', (req, res) => {
    service.deleteSchedule(Number(req.params.id));
    res.json({ ok: true });
  });
  app.get('/api/schedules/template', (_req, res) => {
    const bytes = service.getScheduleTemplateExcel();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Template_Import_Jadwal_Ujian.xlsx"');
    res.send(Buffer.from(bytes));
  });
  app.post('/api/events/:id/schedules/excel/preview', (req, res) => {
    try {
      const { base64Bytes } = req.body;
      const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
      res.json(service.previewScheduleExcel(Number(req.params.id), buf));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/schedules/excel/commit', (req, res) => {
    try {
      const { rows, replaceExisting } = req.body;
      res.json(service.commitScheduleExcelImport(Number(req.params.id), rows, Boolean(replaceExisting)));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Activity Logs & Backup/Restore
  app.get('/api/logs', (req, res) => {
    const eventId = req.query.eventId ? Number(req.query.eventId) : null;
    res.json(service.listActivityLogs(eventId));
  });
  app.get('/api/backups', (_req, res) => {
    res.json(service.listBackupFiles());
  });
  app.post('/api/backups/now', async (_req, res) => {
    const dest = await service.backupNow();
    res.json({ ok: true, filename: path.basename(dest), path: dest });
  });
  app.get('/api/backups/download', async (_req, res) => {
    const dest = await service.backupNow();
    res.download(dest, `SIMPU_Backup_${new Date().toISOString().slice(0, 10)}.db`);
  });
  app.post('/api/backups/restore', async (req, res) => {
    try {
      const { filename, base64Db } = req.body;
      if (filename) {
        const target = path.join(examDb.backupDir, path.basename(filename));
        await service.restoreBackup(target);
        return res.json({ ok: true });
      }
      if (base64Db) {
        const tempPath = path.join(examDb.backupDir, `uploaded_restore_${Date.now()}.db`);
        fs.writeFileSync(tempPath, Buffer.from(base64Db, 'base64'));
        await service.restoreBackup(tempPath);
        return res.json({ ok: true });
      }
      res.status(400).json({ error: 'Pilih file backup terlebih dahulu.' });
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // PDF generation endpoints
  app.post('/api/events/:id/pdf/kartu', async (req, res) => {
    try {
      const bytes = await service.generateKartuPdf(Number(req.params.id), req.body);
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/label-soal', async (req, res) => {
    try {
      const bytes = await service.generateLabelSoalPdfForEvent(
        Number(req.params.id),
        req.body?.roomId ? Number(req.body.roomId) : undefined,
        { bgHeader: req.body?.bgHeader, bgAccent: req.body?.bgAccent }
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/label-ljk', async (req, res) => {
    try {
      const bytes = await service.generateLabelLjkPdfForEvent(
        Number(req.params.id),
        req.body?.roomId ? Number(req.body.roomId) : undefined,
        { bgHeader: req.body?.bgHeader, bgAccent: req.body?.bgAccent }
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/daftar-peserta', async (req, res) => {
    try {
      const bytes = await service.generateDaftarPesertaPdfForEvent(
        Number(req.params.id),
        req.body?.roomId ? Number(req.body.roomId) : undefined
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/daftar-hadir', async (req, res) => {
    try {
      const { hari, tanggal, roomId, mode, jamKe } = req.body;
      const bytes = await service.generateDaftarHadirPdfForEvent(
        Number(req.params.id),
        hari ?? '',
        tanggal ?? '',
        roomId ? Number(roomId) : undefined,
        {
          mode: mode === 'semua' ? 'semua' : mode === 'kosong' ? 'kosong' : undefined,
          jamKe: jamKe !== undefined && jamKe !== null ? Number(jamKe) : undefined,
        }
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/nomor-meja', async (req, res) => {
    try {
      const bytes = await service.generateNomorMejaPdfForEvent(
        Number(req.params.id),
        req.body?.roomId ? Number(req.body.roomId) : undefined
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/denah', async (req, res) => {
    try {
      const bytes = await service.generateDenahPdfForEvent(
        Number(req.params.id),
        req.body?.roomId ? Number(req.body.roomId) : undefined
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/skenario', async (req, res) => {
    try {
      const mode = req.body?.mode === 'ringkas' ? 'ringkas' : 'detail-lp';
      const bytes = await service.generateSkenarioPdfForEvent(Number(req.params.id), mode);
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/berita-acara', async (req, res) => {
    try {
      const bytes = await service.generateBeritaAcaraPdfForEvent(Number(req.params.id));
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/ljk', async (req, res) => {
    try {
      const rawCount = req.body?.soalCount;
      const soalCount = rawCount === 20 || rawCount === 40 ? rawCount : undefined;
      const bytes = await service.generateLjkPdfForEvent(Number(req.params.id), { soalCount });
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/events/:id/pdf/bundle-zip', async (req, res) => {
    try {
      const eventId = Number(req.params.id);
      const ev = service.getEventById(eventId);
      const bytes = await service.generateAllDocumentsZipForEvent(eventId, {
        bgHeader: req.body?.bgHeader,
        bgAccent: req.body?.bgAccent,
      });
      const safeKind = ev?.jenis ?? 'Ujian';
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="Semua_Dokumen_${safeKind}.zip"`
      );
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.get('/api/pdf/panduan', async (_req, res) => {
    const bytes = await service.generatePanduanPdf();
    res.setHeader('Content-Type', 'application/pdf');
    res.send(Buffer.from(bytes));
  });

  // Kartu Ujian Praktik (Kelas 9 standalone)
  app.get('/api/praktik/state', (_req, res) => {
    res.json(service.getPraktikState());
  });
  app.put('/api/praktik/config', (req, res) => {
    try {
      res.json(service.savePraktikConfig(req.body ?? {}));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.get('/api/praktik/excel/template', (_req, res) => {
    const bytes = service.getTemplateExcel('ASAJ');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Template_Peserta_Kelas9_Praktik.xlsx"'
    );
    res.send(Buffer.from(bytes));
  });
  app.post('/api/praktik/excel/preview', (req, res) => {
    try {
      const { base64Bytes, replaceExisting } = req.body;
      const buf = new Uint8Array(Buffer.from(base64Bytes, 'base64'));
      res.json(service.previewPraktikExcel(buf, replaceExisting !== false));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/praktik/excel/commit', (req, res) => {
    try {
      const { rows, replaceExisting } = req.body;
      res.json(service.commitPraktikExcelImport(rows, replaceExisting !== false));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/praktik/students', (_req, res) => {
    service.clearPraktikStudents();
    res.json({ ok: true });
  });
  app.post('/api/praktik/numbers', (req, res) => {
    try {
      res.json(service.generatePraktikNumbers(req.body ?? {}));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/pdf/kartu-praktik', async (req, res) => {
    try {
      const rawSource = req.body?.sourceType;
      const sourceType = rawSource === 'imported' ? 'imported' : rawSource === 'master' ? 'master' : 'event';
      const eventId = req.body?.eventId ? Number(req.body.eventId) : undefined;
      const kelasFilter = typeof req.body?.kelasFilter === 'string' ? req.body.kelasFilter : undefined;
      const bytes = await service.generateKartuPraktikPdfForModule({
        sourceType,
        eventId,
        kelasFilter,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(bytes));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Vite or static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const parsedPort = Number(process.env.PORT);
  const PORT = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIMPU Server running on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    examDb.close();
    httpServer.close(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer();
