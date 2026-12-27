@echo off
setlocal
cd /d "%~dp0"
echo Starting Trade Buddy...
node server.js
pause
