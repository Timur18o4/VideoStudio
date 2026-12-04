@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Bitte zuerst Installieren.cmd starten.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" "Programm\app.py" --data "%~dp0Daten" --firefox
if errorlevel 1 pause
