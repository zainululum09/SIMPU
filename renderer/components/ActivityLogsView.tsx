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
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Log Aktivitas</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Riwayat 200 aktivitas terakhir.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
          <History className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Riwayat</h2>
        </div>

        {logs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada aktivitas.
          </div>
        ) : (
          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-100 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-2">Waktu</th>
                  <th className="px-4 py-2">Aksi</th>
                  <th className="px-4 py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2 font-mono-num whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-2 font-mono-num font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                      {log.aksi}
                    </td>
                    <td className="px-4 py-2 text-slate-800 dark:text-slate-200">{log.detail}</td>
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
