@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Installing dependencies if needed...
if not exist node_modules npm install
echo Starting Neon Duel on http://localhost:8080
set PORT=8080
npm start
pause
