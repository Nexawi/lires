@echo off
rem One-time setup for the LIRES desktop app: installs the window component and creates the shortcuts.
cd /d "%~dp0.."
if not exist "backend\.venv\Scripts\python.exe" (
  echo The backend virtual environment was not found at backend\.venv
  echo Create it first:  cd backend  ^&  python -m venv .venv  ^&  .venv\Scripts\activate  ^&  pip install -r requirements.txt
  pause
  exit /b 1
)
echo Installing the desktop window component...
"backend\.venv\Scripts\python.exe" -m pip install -r desktop\requirements.txt
if errorlevel 1 (
  echo.
  echo The window component could not be installed. LIRES will still work: it will open in your web browser instead.
)
echo Creating the LIRES shortcuts on your Desktop and in the Start menu...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install_shortcut.ps1"
echo.
echo Done. Start LIRES from the LIRES icon on your Desktop.
pause
