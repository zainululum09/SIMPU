"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const backup_1 = require("./backup");
const database_1 = require("./database");
const ipcHandlers_1 = require("./ipcHandlers");
const seed_1 = require("./seed");
const services_1 = require("./services");
const store_1 = require("./store");
let mainWindow = null;
let examDb = null;
function resolvePortableDataDir() {
    const portableDir = process.env.PORTABLE_EXECUTABLE_DIR?.trim();
    if (portableDir) {
        return path_1.default.join(portableDir, 'SIMPU_Data');
    }
    if (electron_1.app.isPackaged) {
        return path_1.default.join(path_1.default.dirname(electron_1.app.getPath('exe')), 'SIMPU_Data');
    }
    return path_1.default.join(process.cwd(), 'data');
}
async function bootstrapElectron() {
    const userDataDir = resolvePortableDataDir();
    examDb = new database_1.ExamDatabase(userDataDir);
    (0, store_1.getPreferencesStore)(userDataDir);
    (0, seed_1.seedInitialDataIfEmpty)(examDb);
    await (0, backup_1.runAutoBackup)(examDb);
    const service = new services_1.ExamService(examDb);
    (0, ipcHandlers_1.registerIpcHandlers)(service);
    mainWindow = new electron_1.BrowserWindow({
        width: 1366,
        height: 840,
        minWidth: 1120,
        minHeight: 700,
        title: 'SIMPU — Manajemen Peserta Ujian Sekolah',
        autoHideMenuBar: true,
        webPreferences: {
            preload: path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
        await mainWindow.loadURL(devUrl);
    }
    else {
        await mainWindow.loadFile(path_1.default.join(__dirname, '../../dist/index.html'));
    }
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
electron_1.app.whenReady().then(bootstrapElectron);
electron_1.app.on('window-all-closed', () => {
    if (examDb) {
        examDb.close();
    }
    if (process.platform !== 'darwin') {
        electron_1.app.quit();
    }
});
