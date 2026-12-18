import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import type { ActivityLog } from '../../shared/types';
import { api } from '../api';

interface ActivityLogsViewProps {
  eventId: number | null;
}

export const ActivityLogsView: React.FC<ActivityLogsViewProps> = ({ eventId }) => {
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    api.listLogs(eventId).then(setLogs);
  }, [eventId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Log Aktivitas Panitia</h1>
        <p className="mt-1 text-sm text-slate-600">
          Catatan riwayat import peserta, penomoran, perubahan kelompok Santri/Reguler, distribusi ruangan, cetak PDF, dan backup.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <History className="h-5 w-5 text-indigo-700" />
          <h2 className="text-base font-bold text-slate-900">200 Aktivitas Terakhir</h2>
        </div>

        {logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">Belum ada catatan aktivitas.</div>
        ) : (
          <div className="mt-4 max-h-[540px] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th className="px-3 py-2.5">Waktu</th>
                  <th className="px-3 py-2.5">Aksi</th>
                  <th className="px-3 py-2.5">Keterangan Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono-num whitespace-nowrap text-slate-500">
                      {log.timestamp}
                    </td>
                    <td className="px-3 py-2.5 font-mono-num font-bold text-indigo-700 whitespace-nowrap">
                      {log.aksi}
                    </td>
                    <td className="px-3 py-2.5 text-slate-800">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
