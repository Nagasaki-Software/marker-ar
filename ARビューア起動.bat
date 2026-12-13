@echo off
cd /d "%~dp0"
start "Marker AR server" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
timeout /t 2 /nobreak >nul
start "" msedge "http://localhost:8090/"
