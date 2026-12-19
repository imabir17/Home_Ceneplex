@echo off
title Disable Home Cineplex Auto-Start and Stop Server
cd /d "%~dp0"

node src\autostart.js disable >nul 2>&1
echo   [OK] Removed Home Cineplex from Windows Startup.

if not exist "%~dp0data" mkdir "%~dp0data"
echo stop > "%~dp0data\daemon.stop"

if exist "%~dp0data\daemon.pid" (
    for /f "usebackq tokens=*" %%p in ("%~dp0data\daemon.pid") do taskkill /F /PID %%p >nul 2>&1
    del /F /Q "%~dp0data\daemon.pid" >nul 2>&1
)

if exist "%~dp0data\server.pid" (
    for /f "usebackq tokens=*" %%p in ("%~dp0data\server.pid") do taskkill /F /PID %%p >nul 2>&1
    del /F /Q "%~dp0data\server.pid" >nul 2>&1
)

:: Also ensure any process still bound to TCP 3400 is stopped
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3400 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

echo   [OK] Home Cineplex background server stopped.
echo.
pause
