@echo off
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
cd /d "%ROOT%"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js tidak ditemukan. Silakan pasang Node.js terlebih dahulu.
  pause
  exit /b 1
)

set "MODE=%~1"
if not "%MODE%"=="" goto RUN_BUILD

echo ========================================
echo   BUILD SIMPU - UJIAN SEKOLAH
echo ========================================
echo   [1] Desktop (compile saja)
echo   [2] Installer Windows (.exe Setup)
echo   [3] Portable Windows (.exe Portable)
echo   [4] Semua (Installer + Portable)
echo   [0] Batal
echo ========================================
set /p "PILIH=Pilih nomor build (1-4): "

if "%PILIH%"=="1" set "MODE=desktop"
if "%PILIH%"=="2" set "MODE=installer"
if "%PILIH%"=="3" set "MODE=portable"
if "%PILIH%"=="4" set "MODE=all"
if "%PILIH%"=="0" exit /b 0

if "%MODE%"=="" (
  echo Pilihan tidak valid.
  pause
  exit /b 1
)

:RUN_BUILD
echo.
echo Menjalankan build mode: %MODE%
node scripts\build-electron.mjs %MODE%
if errorlevel 1 (
  echo.
  echo Build gagal. Periksa pesan error di atas.
  pause
  exit /b 1
)

echo.
if /i "%MODE%"=="desktop" (
  echo Selesai! Hasil kompilasi ada di folder dist\ dan dist-electron\.
) else (
  echo Selesai! File .exe ada di folder release\.
  if exist "release" explorer "release"
)
pause
exit /b 0
