@echo off
if exist "%~dp0backend\.venv\Scripts\pythonw.exe" (
  start "" "%~dp0backend\.venv\Scripts\pythonw.exe" "%~dp0desktop\launcher.py"
) else (
  echo The backend virtual environment was not found. Run the setup steps in README.md first.
  pause
)

