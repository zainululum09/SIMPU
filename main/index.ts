import path from 'path';
import { app, BrowserWindow } from 'electron';
import { ExamDatabase } from './database';
import { registerIpcHandlers } from './ipcHandlers';
import { seedInitialDataIfEmpty } from './seed';
import { ExamService } from './services';

import { getPreferencesStore } from './store';

let mainWindow: BrowserWindow | null = null;
let examDb: ExamDatabase | null = null;

function resolvePortableDataDir(): string {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR?.trim();
  if (portableDir) {
    return path.join(portableDir, 'SIMPU_Data');
  }
  if (app.isPackaged) {
    return path.join(path.dirname(app.getPath('exe')), 'SIMPU_Data');
  }
  return path.join(process.cwd(), 'data');
}

async function bootstrapElectron(): Promise<void> {
  const userDataDir = resolvePortableDataDir();
  examDb = new ExamDatabase(userDataDir);
  getPreferencesStore(userDataDir);

  seedInitialDataIfEmpty(examDb);

  const service = new ExamService(examDb);
  service.backfillMasterFromLatestEventIfNeeded();
  registerIpcHandlers(service);

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1120,
    minHeight: 700,
    title: 'SIMPU — Manajemen Peserta Ujian Sekolah',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(bootstrapElectron);

app.on('window-all-closed', () => {
  if (examDb) {
    examDb.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
