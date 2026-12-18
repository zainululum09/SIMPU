"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runAutoBackup = runAutoBackup;
exports.createManualBackup = createManualBackup;
exports.listBackups = listBackups;
exports.restoreDatabaseFromFile = restoreDatabaseFromFile;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
function formatBackupTimestamp(d) {
    const pad = (n) => String(n).padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const min = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}_${hh}${min}`;
}
/**
 * Auto-backup on app startup:
 * - Copies SQLite DB to backup/YYYY-MM-DD_HHmm.db
 * - Purges backups older than 30 days
 */
async function runAutoBackup(examDb) {
    try {
        const filename = `${formatBackupTimestamp(new Date())}.db`;
        const targetPath = path_1.default.join(examDb.backupDir, filename);
        // Flush WAL and write atomic backup copy
        await examDb.db.backup(targetPath);
        // Purge backups older than 30 days
        const nowMs = Date.now();
        const maxAgeMs = 30 * 24 * 60 * 60 * 1000;
        const files = fs_1.default.readdirSync(examDb.backupDir);
        for (const file of files) {
            if (!file.endsWith('.db'))
                continue;
            const full = path_1.default.join(examDb.backupDir, file);
            try {
                const stat = fs_1.default.statSync(full);
                if (nowMs - stat.mtimeMs > maxAgeMs) {
                    fs_1.default.unlinkSync(full);
                }
            }
            catch {
                // ignore individual file errors
            }
        }
        return targetPath;
    }
    catch (err) {
        console.error('Auto-backup error:', err);
        return null;
    }
}
async function createManualBackup(examDb, targetFilePath) {
    const filename = `backup_manual_${formatBackupTimestamp(new Date())}.db`;
    const dest = targetFilePath || path_1.default.join(examDb.backupDir, filename);
    fs_1.default.mkdirSync(path_1.default.dirname(dest), { recursive: true });
    await examDb.db.backup(dest);
    examDb.logActivity(null, 'BACKUP', `Membuat cadangan database ke ${path_1.default.basename(dest)}`);
    return dest;
}
function listBackups(examDb) {
    if (!fs_1.default.existsSync(examDb.backupDir))
        return [];
    const entries = fs_1.default.readdirSync(examDb.backupDir).filter((f) => f.endsWith('.db'));
    return entries
        .map((filename) => {
        const fullPath = path_1.default.join(examDb.backupDir, filename);
        const stat = fs_1.default.statSync(fullPath);
        return {
            filename,
            path: fullPath,
            sizeBytes: stat.size,
            createdAt: stat.mtime.toISOString(),
        };
    })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
async function restoreDatabaseFromFile(examDb, sourceDbPath) {
    if (!fs_1.default.existsSync(sourceDbPath)) {
        throw new Error('File backup tidak ditemukan.');
    }
    // Validate source SQLite file before overwriting active DB
    const probe = new better_sqlite3_1.default(sourceDbPath, { readonly: true });
    try {
        const tables = probe
            .prepare("SELECT name FROM sqlite_master WHERE type='table'")
            .all();
        const tableNames = new Set(tables.map((t) => t.name));
        const required = ['events', 'students', 'rooms', 'school_settings'];
        for (const req of required) {
            if (!tableNames.has(req)) {
                throw new Error(`File bukan database SIMPU yang valid (tabel '${req}' tidak ditemukan).`);
            }
        }
    }
    finally {
        probe.close();
    }
    // Take safety snapshot before restore
    const safetyPath = path_1.default.join(examDb.backupDir, `pre_restore_${formatBackupTimestamp(new Date())}.db`);
    await examDb.db.backup(safetyPath);
    examDb.close();
    // Remove WAL/SHM sidecars if present
    const walPath = `${examDb.dbPath}-wal`;
    const shmPath = `${examDb.dbPath}-shm`;
    if (fs_1.default.existsSync(walPath))
        fs_1.default.unlinkSync(walPath);
    if (fs_1.default.existsSync(shmPath))
        fs_1.default.unlinkSync(shmPath);
    fs_1.default.copyFileSync(sourceDbPath, examDb.dbPath);
    examDb.reopen();
    examDb.logActivity(null, 'RESTORE', `Memulihkan database dari ${path_1.default.basename(sourceDbPath)}`);
}
