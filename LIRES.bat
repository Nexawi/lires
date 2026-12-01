@echo off
rem Double-click to start LIRES as a desktop app (no console window). Closing the LIRES window stops everything.
if exist "%~dp0backend\.venv\Scripts\pythonw.exe" (
  start "" "%~dp0backend\.venv\Scripts\pythonw.exe" "%~dp0desktop\launcher.py"
) else (
  echo The backend virtual environment was not found. Run the setup steps in README.md first.
  pause
)
