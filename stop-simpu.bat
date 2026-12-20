@echo off
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
cd /d "%ROOT%"

set "APP_PORT=3000"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="PORT" set "APP_PORT=%%B"
  )
)
set "APP_PORT=%APP_PORT: =%"

set "FOUND=0"
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%APP_PORT% .*LISTENING"') do (
  set "FOUND=1"
  taskkill /PID %%P /T /F >nul 2>&1
)

if "%FOUND%"=="1" (
  echo Server SIMPU di port %APP_PORT% berhasil dihentikan.
) else (
  echo Tidak ada server SIMPU yang berjalan di port %APP_PORT%.
)

pause
exit /b 0
