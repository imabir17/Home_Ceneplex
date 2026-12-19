@echo off
title Allow Home Cineplex Through Windows Firewall (Home Wi-Fi)

:: Check for admin rights; if not elevated, request elevation via standard Windows UAC prompt
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Requesting Administrator permission to add Windows Firewall rule for port 3400...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b 0
)

netsh advfirewall firewall delete rule name="Lumina TV+ Home Wi-Fi (TCP 3400)" >nul 2>&1
netsh advfirewall firewall delete rule name="Home Cineplex Home Wi-Fi (TCP 3400)" >nul 2>&1
netsh advfirewall firewall add rule name="Home Cineplex Home Wi-Fi (TCP 3400)" dir=in action=allow protocol=TCP localport=3400 profile=private,domain

echo.
echo   [OK] Windows Firewall now allows phones, tablets, and Smart TVs on your Home Wi-Fi
echo   to connect to Home Cineplex on port 3400!
echo.
pause
