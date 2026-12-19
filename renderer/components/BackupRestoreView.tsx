import React, { useEffect, useState } from 'react';
import { CheckCircle2, DatabaseBackup, Download, FolderOpen, RotateCcw, Upload } from 'lucide-react';
import type { BackupFileInfo } from '../../shared/types';
import { api } from '../api';
import { ConfirmDialog } from './ConfirmDialog';

interface BackupRestoreViewProps {
  onRestored: () => Promise<void>;
}

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({ onRestored }) => {
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [meta, setMeta] = useState<{ dataDir: string; backupDir: string; mode: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [restoreTargetFilename, setRestoreTargetFilename] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const loadData = async () => {
    const [b, m] = await Promise.all([api.listBackups(), api.getMeta()]);
    setBackups(b);
    setMeta(m);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleBackupNow = async () => {
    setMsg(null);
    setErrMsg(null);
    await api.backupNow();
    await loadData();
    setMsg('Backup berhasil dibuat.');
  };

  const handleConfirmRestoreExisting = async () => {
    if (!restoreTargetFilename) return;
    const fname = restoreTargetFilename;
    setRestoreTargetFilename(null);
    try {
      await api.restoreFromExisting(fname);
      await loadData();
      await onRestored();
      setMsg(`Database dipulihkan dari ${fname}.`);
    } catch (e: any) {
      setErrMsg(e.message || 'Gagal memulihkan database.');
    }
  };

  const handlePickFileForRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPendingFile(file);
  };

  const handleConfirmRestoreFile = async () => {
    const file = pendingFile;
    setPendingFile(null);
    try {
      const ok = await api.restoreFromFile(file ?? undefined);
      if (ok) {
        await loadData();
        await onRestored();
        setMsg('Database dipulihkan.');
      }
    } catch (e: any) {
      setErrMsg(e.message || 'File backup tidak valid.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Backup &amp; Restore</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cadangkan atau pulihkan file database (.db) secara manual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleBackupNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Backup Sekarang
          </button>

          {api.isElectron() ? (
            <button
              type="button"
              onClick={handleConfirmRestoreFile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Restore File .db
            </button>
          ) : (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap">
              <Upload className="h-3.5 w-3.5" />
              Restore File .db
              <input type="file" accept=".db" onChange={handlePickFileForRestore} className="hidden" />
            </label>
          )}
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {errMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {meta && (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <FolderOpen className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div className="min-w-0 truncate">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Folder: </span>
            <span className="font-mono-num">{meta.backupDir}</span>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <DatabaseBackup className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Riwayat Backup ({backups.length})
          </h2>
        </div>

        {backups.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada file backup.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2">File</th>
                  <th className="px-4 py-2">Ukuran</th>
                  <th className="px-4 py-2">Waktu</th>
                  <th className="px-4 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {backups.map((b) => (
                  <tr key={b.filename} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2 font-mono-num text-xs font-medium text-slate-900 dark:text-slate-100">
                      {b.filename}
                    </td>
                    <td className="px-4 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                      {(b.sizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-2 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                      {new Date(b.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setRestoreTargetFilename(b.filename)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(restoreTargetFilename)}
        title="Restore Database?"
        message={`Ganti data saat ini dengan "${restoreTargetFilename}"?`}
        confirmLabel="Restore"
        onConfirm={handleConfirmRestoreExisting}
        onCancel={() => setRestoreTargetFilename(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingFile)}
        title="Restore dari File?"
        message={`Pulihkan seluruh data dari "${pendingFile?.name}"?`}
        confirmLabel="Restore"
        onConfirm={handleConfirmRestoreFile}
        onCancel={() => setPendingFile(null)}
      />
    </div>
  );
};
