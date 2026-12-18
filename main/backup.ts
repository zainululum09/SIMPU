import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { BackupFileInfo } from '../shared/types';
import { ExamDatabase } from './database';

function formatBackupTimestamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}_${hh}${min}`;
}

export async function createManualBackup(examDb: ExamDatabase, targetFilePath?: string): Promise<string> {
  const filename = `backup_manual_${formatBackupTimestamp(new Date())}.db`;
  const dest = targetFilePath || path.join(examDb.backupDir, filename);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await examDb.db.backup(dest);
  examDb.logActivity(null, 'BACKUP', `Membuat cadangan database ke ${path.basename(dest)}`);
  return dest;
}

export function listBackups(examDb: ExamDatabase): BackupFileInfo[] {
  if (!fs.existsSync(examDb.backupDir)) return [];
  const entries = fs.readdirSync(examDb.backupDir).filter((f) => f.endsWith('.db'));
  return entries
    .map((filename) => {
      const fullPath = path.join(examDb.backupDir, filename);
      const stat = fs.statSync(fullPath);
      return {
        filename,
        path: fullPath,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function restoreDatabaseFromFile(examDb: ExamDatabase, sourceDbPath: string): Promise<void> {
  if (!fs.existsSync(sourceDbPath)) {
    throw new Error('File backup tidak ditemukan.');
  }

  // Validate source SQLite file before overwriting active DB
  const probe = new Database(sourceDbPath, { readonly: true });
  try {
    const tables = probe
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tables.map((t) => t.name));
    const required = ['events', 'students', 'rooms', 'school_settings'];
    for (const req of required) {
      if (!tableNames.has(req)) {
        throw new Error(`File bukan database SIMPU yang valid (tabel '${req}' tidak ditemukan).`);
      }
    }
  } finally {
    probe.close();
  }

  // Take safety snapshot before restore
  const safetyPath = path.join(
    examDb.backupDir,
    `pre_restore_${formatBackupTimestamp(new Date())}.db`
  );
  await examDb.db.backup(safetyPath);

  examDb.close();
  // Remove WAL/SHM sidecars if present
  const walPath = `${examDb.dbPath}-wal`;
  const shmPath = `${examDb.dbPath}-shm`;
  if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
  if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);

  fs.copyFileSync(sourceDbPath, examDb.dbPath);
  examDb.reopen();
  examDb.logActivity(null, 'RESTORE', `Memulihkan database dari ${path.basename(sourceDbPath)}`);
}
