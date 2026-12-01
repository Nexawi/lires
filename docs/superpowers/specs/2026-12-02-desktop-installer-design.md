# LIRES Desktop Installer — Design

**Date:** 2026-12-02 · **Status:** for review · **Branch:** `v2-platform`

## Intent

Ebrahim's request: *"I would like the application to be ready for deployment as in, I just need an installer or a builder
to start the application or move it into a new device. I want the application to have its own window and not run on a
website or a web application like chrome. When it starts I want a loading screen as well."*

Today LIRES runs from source: the target PC needs Python, a virtual environment, Node.js, a built interface and
`backend\.env`, and `desktop\setup.bat` must be run once. If the window component fails to load, the app falls back to
the web browser. The goal is a single setup file that installs LIRES on a clean Windows PC, plus a one-command builder
that produces that file from the repository.

## Goals

1. **Builder:** `desktop\packaging\build.bat`, run on Ebrahim's Windows PC, produces `dist-installer\LIRES-Setup-1.0.0.exe`.
2. **Installer:** installs LIRES for the current user (no administrator prompt), adds Desktop and Start Menu icons and an
   uninstaller. It installs the Microsoft Edge WebView2 runtime if missing, and offers to download and install Ollama if
   missing. The target PC needs no Python, Node.js or source code.
3. **Own window only:** LIRES always opens in its own application window (pywebview on Edge WebView2), never in Chrome
   or another browser. The browser fallback (`--browser`, the Tk "LIRES is running" window) is removed. If the window
   engine cannot start, a Windows message box explains the problem instead.
4. **Loading screen:** the LIRES window opens straight away at 560×420, showing the loading screen (built during work: one window, not a separate frameless one, because a second window does not load its page with saved logins in some window engines). It shows the LIRES logo, four steps
   (AI server, AI model, LIRES server, opening) with their state, and a progress bar. Then the same window grows to
   1440×900 (kept inside smaller screens) and loads LIRES. On failure it shows the reason with **Try again**, **Open log folder** and
   **Close** buttons.
5. **AI model on a new device:** if Ollama is running but `llama3.1:8b` is not downloaded, the model is downloaded on
   first start with a percentage on the loading screen. A **Continue without waiting** button opens the app while the
   download finishes in the background. Until the model is ready, CVs are scored by the existing rule-based backup.
   The installer also offers a ticked option, **Download the AI model now (about 4.9 GB)**, so LIRES is fully ready when
   setup closes. It runs `LIRES.exe --prepare-model`, which shows the loading window with only the AI steps and a
   **Download later** button.
6. **Closing:** closing the main window stops the backend and Ollama, as now (`DESKTOP_STOP_OLLAMA`, default `always`).
7. **Single instance:** starting LIRES while it is already open shows "LIRES is already open." and exits.

## Non-goals

- Code signing. Windows SmartScreen will warn on first run; the user clicks "More info → Run anyway".
- macOS or Linux installers.
- Bundling Ollama or the 4.9 GB model inside the setup file.
- An offline local-database mode. The installed app uses the same Supabase database as the build PC.
- Auto-update.

## Decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | PyInstaller 6.22.3 one-folder build `LIRES.exe` (windowed). The same exe runs the backend as a child process with `--serve --port N` (waitress 3.0.2). | No Python on the target PC. A child process keeps the current start/stop and kill-tree design. |
| D2 | Writable files live in `%LOCALAPPDATA%\LIRES\` (`.env`, `uploads\`, `instance\secret.key`, `logs\`, `webview\`). | Program files are read-only once installed. Reinstalling or upgrading keeps the user's data. |
| D3 | The builder copies `backend\.env` (required; the build stops without it) and `backend\uploads\` into the installer. On first start they are copied into `%LOCALAPPDATA%\LIRES\`, and existing files are never overwritten. | Moving to a new device "just works": same database, same email settings, and the uploaded CVs of the seeded data. **The setup file therefore contains the database password and SMTP key: keep it private.** |
| D4 | Inno Setup 6 per-user installer to `%LOCALAPPDATA%\Programs\LIRES`. WebView2 bootstrapper bundled. Ollama downloaded from `https://ollama.com/download/OllamaSetup.exe` during setup (a checked option, shown only when Ollama is missing). | No administrator prompt. Small setup file. |
| D5 | Running from source (`LIRES.bat`, `pythonw desktop\launcher.py`) keeps working through the same code. Only source mode rebuilds the interface with npm. | Ebrahim still develops from source. |
| D6 | The installer's uninstaller asks whether to delete `%LOCALAPPDATA%\LIRES` (default: keep). | Data is not lost by accident. |
| D7 | Setup installs the requirements in a fixed order after copying files: WebView2 (if missing) → Ollama (if chosen) → AI model (if chosen, via `LIRES.exe --prepare-model`). The model option is shown only when the model is not already on the PC. | The model download needs Ollama, and its window needs WebView2. One code path shows progress for both the installer and the app. |

## Constraints

- Target: Windows 10/11 x64. Build PC: Python 3.12, Node.js 20+, Inno Setup 6.3+.
- `pywebview==6.2.1`. `.env` is never committed to git.
- Scoring, the demo accounts and all backend behaviour stay unchanged. All 137 backend tests stay green.

## Left to the builder

Splash visual details within the existing LIRES colours (`#0b1220` background, `#4f46e5` logo, `#6366f1` accent), log
wording, and the build script's console messages.
