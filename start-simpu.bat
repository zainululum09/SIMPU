@echo off
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
cd /d "%ROOT%"

set "NODE_ENV=production"
set "APP_PORT=3000"

if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="PORT" set "APP_PORT=%%B"
  )
)
set "APP_PORT=%APP_PORT: =%"

rem Build otomatis jika folder dist belum tersedia
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 (
    echo Build gagal. Pastikan dependensi sudah terpasang (npm install).
    pause
    exit /b 1
  )
)

rem Cek apakah port sudah digunakan agar tidak berjalan ganda
netstat -ano | findstr /R /C:":%APP_PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  start "" "http://localhost:%APP_PORT%"
  exit /b 0
)

rem Jalankan server di background tanpa membuka jendela terminal
powershell -NoProfile -WindowStyle Hidden -Command "$env:NODE_ENV='production'; Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','npx tsx server.ts > server.log 2>&1' -WorkingDirectory $env:ROOT -WindowStyle Hidden"

timeout /t 2 /nobreak >nul
start "" "http://localhost:%APP_PORT%"
exit /b 0
