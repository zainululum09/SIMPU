import fs from 'fs';
import path from 'path';

export interface AppPreferences {
  activeEventId: number | null;
  lastStep: string;
}

const DEFAULT_PREFS: AppPreferences = {
  activeEventId: null,
  lastStep: 'dashboard',
};

export class JsonPreferencesStore {
  private readonly filePath: string;
  private data: AppPreferences;

  constructor(cwd: string) {
    fs.mkdirSync(cwd, { recursive: true });
    this.filePath = path.join(cwd, 'simpu-preferences.json');
    this.data = this.readFromDisk();
  }

  private readFromDisk(): AppPreferences {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { ...DEFAULT_PREFS };
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      return {
        activeEventId:
          typeof parsed.activeEventId === 'number' || parsed.activeEventId === null
            ? parsed.activeEventId
            : DEFAULT_PREFS.activeEventId,
        lastStep:
          typeof parsed.lastStep === 'string' && parsed.lastStep.trim()
            ? parsed.lastStep
            : DEFAULT_PREFS.lastStep,
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  private writeToDisk(): void {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf8');
    } catch {
      // Ignore write failures on read-only paths
    }
  }

  public get<K extends keyof AppPreferences>(key: K): AppPreferences[K] {
    return this.data[key];
  }

  public set<K extends keyof AppPreferences>(key: K, value: AppPreferences[K]): void {
    this.data[key] = value;
    this.writeToDisk();
  }
}

let storeInstance: JsonPreferencesStore | null = null;

export function getPreferencesStore(cwd?: string): JsonPreferencesStore {
  if (!storeInstance) {
    const dir = cwd?.trim() || path.join(process.cwd(), 'data');
    storeInstance = new JsonPreferencesStore(dir);
  }
  return storeInstance;
}
