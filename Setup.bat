@echo off
setlocal
title Home Cineplex - One-Click Setup
cd /d "%~dp0"

echo.
echo   ==========================================
echo     Home Cineplex  -  Setup
echo   ==========================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo   [1/4] Node.js not found - installing the LTS version with winget...
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    if errorlevel 1 (
        echo.
        echo   Could not install Node.js automatically.
        echo   Please install the LTS version from https://nodejs.org and run Setup.bat again.
        pause
        exit /b 1
    )
    echo.
    echo   Node.js installed. Please CLOSE this window and double-click Setup.bat once more
    echo   so Windows picks up the new Node.js.
    pause
    exit /b 0
) else (
    echo   [1/4] Node.js found.
)

echo   [2/4] Installing app dependencies ^(one time, includes FFmpeg^)...
call npm install --no-audit --no-fund
if errorlevel 1 (
    echo   npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
)

echo   [3/4] Enabling silent start with Windows...
node src\autostart.js enable

echo   [4/4] Starting Home Cineplex...
wscript.exe "%~dp0src\launch-silent.vbs"
timeout /t 3 /nobreak >nul
start "" "http://localhost:3400"

echo.
echo   Done! Home Cineplex is open in your browser.
echo   Next: Settings ^> Library ^> add your movie folders.
echo   Optional: run "Allow Wi-Fi Firewall Access.bat" to watch on phones / TVs.
echo.
pause
