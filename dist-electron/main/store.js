"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JsonPreferencesStore = void 0;
exports.getPreferencesStore = getPreferencesStore;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const DEFAULT_PREFS = {
    activeEventId: null,
    lastStep: 'dashboard',
};
class JsonPreferencesStore {
    filePath;
    data;
    constructor(cwd) {
        fs_1.default.mkdirSync(cwd, { recursive: true });
        this.filePath = path_1.default.join(cwd, 'simpu-preferences.json');
        this.data = this.readFromDisk();
    }
    readFromDisk() {
        try {
            if (!fs_1.default.existsSync(this.filePath)) {
                return { ...DEFAULT_PREFS };
            }
            const raw = fs_1.default.readFileSync(this.filePath, 'utf8');
            const parsed = JSON.parse(raw);
            return {
                activeEventId: typeof parsed.activeEventId === 'number' || parsed.activeEventId === null
                    ? parsed.activeEventId
                    : DEFAULT_PREFS.activeEventId,
                lastStep: typeof parsed.lastStep === 'string' && parsed.lastStep.trim()
                    ? parsed.lastStep
                    : DEFAULT_PREFS.lastStep,
            };
        }
        catch {
            return { ...DEFAULT_PREFS };
        }
    }
    writeToDisk() {
        try {
            fs_1.default.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
        }
        catch {
            // Ignore write failures on read-only paths
        }
    }
    get(key) {
        return this.data[key];
    }
    set(key, value) {
        this.data[key] = value;
        this.writeToDisk();
    }
}
exports.JsonPreferencesStore = JsonPreferencesStore;
let storeInstance = null;
function getPreferencesStore(cwd) {
    if (!storeInstance) {
        const dir = cwd?.trim() || path_1.default.join(process.cwd(), 'data');
        storeInstance = new JsonPreferencesStore(dir);
    }
    return storeInstance;
}
