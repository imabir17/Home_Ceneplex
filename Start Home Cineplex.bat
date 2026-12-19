@echo off
title Home Cineplex Launcher
cd /d "%~dp0"

:: Check if server is already listening on port 3400
netstat -ano | findstr ":3400 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 goto :open_ui

:: Start silent background supervisor (zero taskbar/terminal windows)
wscript.exe "%~dp0src\launch-silent.vbs"
timeout /t 2 /nobreak >nul

:open_ui
where msedge >nul 2>&1
if %errorlevel%==0 (
    start "" msedge --app=http://localhost:3400
    exit /b 0
)

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:3400
    exit /b 0
)

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=http://localhost:3400
    exit /b 0
)

start "" "http://localhost:3400"
exit /b 0
