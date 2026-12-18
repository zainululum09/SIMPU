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
    setMsg('Cadangan database berhasil dibuat.');
  };

  const handleConfirmRestoreExisting = async () => {
    if (!restoreTargetFilename) return;
    const fname = restoreTargetFilename;
    setRestoreTargetFilename(null);
    try {
      await api.restoreFromExisting(fname);
      await loadData();
      await onRestored();
      setMsg(`Database berhasil dipulihkan dari ${fname}.`);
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
        setMsg('Database berhasil dipulihkan dari file backup pilihan Anda.');
      }
    } catch (e: any) {
      setErrMsg(e.message || 'File bukan backup database SIMPU yang valid.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Backup & Restore Database</h1>
          <p className="mt-1 text-sm text-slate-600">
            Buat cadangan database secara manual kapan saja melalui tombol Backup Sekarang, atau pulihkan dari file backup .db.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleBackupNow}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Backup Sekarang (.db)
          </button>

          {api.isElectron() ? (
            <button
              type="button"
              onClick={handleConfirmRestoreFile}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-700 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Restore dari File .db
            </button>
          ) : (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-700 whitespace-nowrap">
              <Upload className="h-4 w-4" />
              Restore dari File .db
              <input type="file" accept=".db" onChange={handlePickFileForRestore} className="hidden" />
            </label>
          )}
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {errMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errMsg}
        </div>
      )}

      {meta && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="text-xs leading-relaxed text-slate-600">
              <div>
                <strong className="text-slate-900">Lokasi Penyimpanan Database:</strong>{' '}
                <span className="font-mono-num text-indigo-700">{meta.dataDir}</span>
              </div>
              <div className="mt-1">
                <strong className="text-slate-900">Folder File Backup Manual:</strong>{' '}
                <span className="font-mono-num text-slate-700">{meta.backupDir}</span>
              </div>
              <div className="mt-1 text-slate-500">
                Untuk mewariskan atau memindahkan semua data ke komputer lain, cukup klik <strong className="text-slate-800">Backup Sekarang</strong>, salin 1 file <span className="font-mono-num font-semibold text-slate-800">.db</span> tersebut ke flashdisk, lalu gunakan <strong className="text-slate-800">Restore dari File .db</strong> di komputer baru.
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <DatabaseBackup className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">
            Daftar Cadangan Database ({backups.length} file)
          </h2>
        </div>

        {backups.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">Belum ada file backup tersimpan.</div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Nama File Backup</th>
                  <th className="px-4 py-2.5">Ukuran</th>
                  <th className="px-4 py-2.5">Waktu Dibuat</th>
                  <th className="px-4 py-2.5 text-right">Pulihkan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {backups.map((b) => (
                  <tr key={b.filename} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono-num font-medium text-slate-900">
                      {b.filename}
                    </td>
                    <td className="px-4 py-2.5 font-mono-num text-xs text-slate-600">
                      {(b.sizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-2.5 font-mono-num text-xs text-slate-600">
                      {new Date(b.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setRestoreTargetFilename(b.filename)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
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
        title="Restore Database dari Backup?"
        message={`Yakin? Data saat ini akan diganti dengan cadangan "${restoreTargetFilename}". Sistem tetap membuat salinan pengaman sebelum restore.`}
        confirmLabel="Ya, Restore Sekarang"
        onConfirm={handleConfirmRestoreExisting}
        onCancel={() => setRestoreTargetFilename(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingFile)}
        title="Restore Database dari File Eksternal?"
        message={`Yakin ingin memulihkan seluruh data aplikasi dari file "${pendingFile?.name}"? Data lama saat ini akan diganti.`}
        confirmLabel="Ya, Restore File Ini"
        onConfirm={handleConfirmRestoreFile}
        onCancel={() => setPendingFile(null)}
      />
    </div>
  );
};
