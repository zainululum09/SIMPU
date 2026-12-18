declare module 'electron' {
  export const app: {
    readonly isPackaged: boolean;
    whenReady(): Promise<void>;
    getPath(name: string): string;
    quit(): void;
    on(event: string, listener: (...args: any[]) => void): void;
  };
  export class BrowserWindow {
    constructor(options?: Record<string, any>);
    loadURL(url: string): Promise<void>;
    loadFile(filePath: string): Promise<void>;
    on(event: string, listener: (...args: any[]) => void): void;
    static getAllWindows(): BrowserWindow[];
  }
  export const ipcMain: {
    handle(channel: string, listener: (event: any, ...args: any[]) => any): void;
  };
  export const ipcRenderer: {
    invoke(channel: string, ...args: any[]): Promise<any>;
  };
  export const contextBridge: {
    exposeInMainWorld(apiKey: string, api: Record<string, any>): void;
  };
  export const dialog: {
    showSaveDialog(options: Record<string, any>): Promise<{ canceled: boolean; filePath?: string }>;
    showOpenDialog(options: Record<string, any>): Promise<{ canceled: boolean; filePaths: string[] }>;
  };
  export const shell: {
    openPath(path: string): Promise<string>;
  };
}
