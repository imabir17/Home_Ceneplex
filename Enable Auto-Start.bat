@echo off
title Enable Home Cineplex Silent Auto-Start
cd /d "%~dp0"
node src\autostart.js enable
wscript.exe "%~dp0src\launch-silent.vbs"
echo.
echo   Home Cineplex is running and will start silently with Windows.
echo   Open http://localhost:3400 any time.
echo.
pause
