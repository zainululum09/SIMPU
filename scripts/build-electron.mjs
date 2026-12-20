import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const VALID_MODES = new Set(['desktop', 'installer', 'portable', 'all']);
const mode = (process.argv[2] || 'desktop').toLowerCase();

if (!VALID_MODES.has(mode)) {
  console.error(
    `Mode tidak dikenal: "${mode}". Gunakan salah satu: desktop | installer | portable | all`
  );
  process.exit(1);
}

function resolveLocalBin(binName) {
  const candidates =
    process.platform === 'win32'
      ? [`${binName}.cmd`, binName]
      : [binName];
  for (const name of candidates) {
    const fullPath = path.join(ROOT_DIR, 'node_modules', '.bin', name);
    if (fs.existsSync(fullPath)) {
      return fullPath;
    }
  }
  return null;
}

function runBin(binName, args) {
  const localBin = resolveLocalBin(binName);
  const command = localBin ?? (process.platform === 'win32' ? 'npx.cmd' : 'npx');
  const finalArgs = localBin ? args : [binName, ...args];

  const needsShell = process.platform === 'win32' && command.toLowerCase().endsWith('.cmd');
  const safeCommand = needsShell && /\s/.test(command) ? `"${command}"` : command;
  const safeArgs = needsShell
    ? finalArgs.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg))
    : finalArgs;

  const result = spawnSync(safeCommand, safeArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: needsShell,
    env: process.env,
  });

  if (result.error) {
    console.error(`Gagal menjalankan ${binName}:`, result.error.message);
    process.exit(1);
  }
  if (typeof result.status === 'number' && result.status !== 0) {
    process.exit(result.status);
  }
}

function cleanDir(relativePath) {
  const target = path.join(ROOT_DIR, relativePath);
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
  }
}

function buildDesktop() {
  console.log('\n[1/3] Membersihkan folder dist dan dist-electron...');
  cleanDir('dist');
  cleanDir('dist-electron');

  console.log('[2/3] Mengompilasi proses utama Electron (TypeScript)...');
  runBin('tsc', ['-p', 'tsconfig.electron.json']);

  const distElectronPkg = path.join(ROOT_DIR, 'dist-electron', 'package.json');
  fs.mkdirSync(path.dirname(distElectronPkg), { recursive: true });
  fs.writeFileSync(distElectronPkg, JSON.stringify({ type: 'commonjs' }, null, 2) + '\n', 'utf8');

  console.log('[3/3] Membangun antarmuka renderer (Vite)...');
  runBin('vite', ['build']);

  console.log('\nBuild desktop selesai: dist/ dan dist-electron/ siap.');
}

function checkPackagingPrerequisites() {
  const iconPath = path.join(ROOT_DIR, 'build', 'icon.ico');
  if (fs.existsSync(iconPath)) {
    console.log('Icon aplikasi ditemukan: build/icon.ico (dipakai oleh installer & portable).');
  } else {
    console.warn(
      'Peringatan: build/icon.ico tidak ditemukan. Aplikasi akan menggunakan icon default Electron.'
    );
  }

  const builderLocal = resolveLocalBin('electron-builder');
  if (!builderLocal) {
    console.warn(
      'Catatan: electron-builder belum terpasang di node_modules lokal; mencoba menjalankan via npx...'
    );
  }
}

function packageWindows(targets) {
  checkPackagingPrerequisites();
  const label = targets.join(' + ');
  console.log(`\nMembuat paket Windows (${label})...`);

  runBin('electron-builder', [
    '--win',
    ...targets,
    '--config',
    'electron-builder.yml',
    '--config.npmRebuild=false',
  ]);

  console.log(`\nPaket Windows (${label}) selesai. Cek folder: release/`);
}

buildDesktop();

if (mode === 'installer') {
  packageWindows(['nsis']);
} else if (mode === 'portable') {
  packageWindows(['portable']);
} else if (mode === 'all') {
  packageWindows(['nsis', 'portable']);
}
