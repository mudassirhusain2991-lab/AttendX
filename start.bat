@echo off
title Student Database System
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
if exist node_modules goto run
echo Installing required files (first time only, needs internet)...
call npm install --no-audit --no-fund
if errorlevel 1 goto failed
:run
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
node server.js
pause
exit /b
:nonode
echo Node.js is not installed. Opening the download page...
echo Install the "LTS" version (click Next until finished), then double-click start.bat again.
start https://nodejs.org
pause
exit /b
:failed
echo Install failed. Check your internet connection and try again.
pause
