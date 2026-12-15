@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node.exe "%~dp0open.mjs"
if errorlevel 1 pause
