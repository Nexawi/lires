@echo off
setlocal EnableExtensions
rem ===========================================================================================================
rem  Builds the LIRES installer:  dist-installer\LIRES-Setup-1.0.0.exe
rem  Run on Windows 10/11 from anywhere (double-click is fine). Needs, once:
rem    - Python 3.12 (3.11 or newer) from python.org, with "Add python.exe to PATH" ticked
rem    - Node.js 20 or newer from nodejs.org
rem    - Inno Setup 6.3 or newer:  winget install JRSoftware.InnoSetup
rem    - your settings in backend\.env (the database and email settings are copied into the installer)
rem ===========================================================================================================
cd /d "%~dp0..\.."
set "ROOT=%CD%"

echo [1/7] Checking the tools...
set "PY="
py -3.12 -c "" >nul 2>&1
if not errorlevel 1 set "PY=py -3.12"
if not defined PY (
  python -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
  if not errorlevel 1 set "PY=python"
)
if not defined PY (
  echo Python 3.11 or newer was not found. Install Python 3.12 from python.org and tick "Add python.exe to PATH".
  pause
  exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 20 or newer from nodejs.org, then run this again.
  pause
  exit /b 1
)
set "ISCC="
if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not defined ISCC (
  echo Inno Setup 6 was not found. Install it with:   winget install JRSoftware.InnoSetup
  pause
  exit /b 1
)
if not exist "backend\.env" (
  echo backend\.env was not found. Create it first (see README.md, section 1^) - the installer copies your settings.
  pause
  exit /b 1
)

echo [2/7] Building the interface...
pushd frontend
call npm ci
if errorlevel 1 (
  popd
  echo "npm ci" failed. See the messages above.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  popd
  echo The interface build failed. See the messages above.
  pause
  exit /b 1
)
popd

echo [3/7] Preparing the build environment (first time takes a few minutes)...
if not exist "build\venv\Scripts\python.exe" %PY% -m venv "build\venv"
set "VPY=%ROOT%\build\venv\Scripts\python.exe"
if not exist "%VPY%" (
  echo Could not create the build environment in build\venv.
  pause
  exit /b 1
)
"%VPY%" -m pip install --quiet --upgrade pip
"%VPY%" -m pip install --quiet -r backend\requirements.txt -r desktop\requirements.txt pyinstaller==6.22.3
if errorlevel 1 (
  echo Installing the Python packages failed. See the messages above.
  pause
  exit /b 1
)

echo [4/7] Copying your settings and uploaded CVs into the installer...
if exist "build\defaults" rmdir /s /q "build\defaults"
mkdir "build\defaults"
copy /y "backend\.env" "build\defaults\default.env" >nul
if exist "backend\uploads" xcopy "backend\uploads" "build\defaults\uploads\" /E /I /Y /Q >nul

echo [5/7] Getting the Microsoft Edge WebView2 installer...
if not exist "build\MicrosoftEdgeWebview2Setup.exe" (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -UseBasicParsing -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile 'build\MicrosoftEdgeWebview2Setup.exe'"
)
if not exist "build\MicrosoftEdgeWebview2Setup.exe" (
  echo Downloading the WebView2 installer failed. Check the internet connection and run this again.
  pause
  exit /b 1
)

echo [6/7] Packaging LIRES (PyInstaller)...
"%VPY%" -m PyInstaller --noconfirm --clean --log-level WARN --distpath build\pyinstaller\dist --workpath build\pyinstaller\work desktop\packaging\lires.spec
if errorlevel 1 (
  echo Packaging failed. See the messages above.
  pause
  exit /b 1
)

echo [7/7] Building the installer (Inno Setup)...
"%ISCC%" "desktop\packaging\lires.iss"
if errorlevel 1 (
  echo The installer build failed. See the messages above.
  pause
  exit /b 1
)

echo.
echo Done. Your installer:  %ROOT%\dist-installer\LIRES-Setup-1.0.0.exe
echo.
echo IMPORTANT: This setup file contains your database password and email key. Do not share it publicly.
echo.
pause
exit /b 0
