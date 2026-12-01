# LIRES Desktop Installer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One builder command produces `LIRES-Setup-1.0.0.exe`. It installs LIRES and its requirements (WebView2, Ollama and, optionally, the AI model) on a clean Windows PC as an app with its own window and a loading screen.

**Architecture:** `desktop/launcher.py` is split into a small `desktop/lires_desktop/` package:

| Module | Job |
|--------|-----|
| `paths` | where files are |
| `firstrun` | per-user data folder and environment |
| `services` | Ollama, model and backend processes |
| `serve` | waitress backend entry |
| `startup` | loading-screen controller |
| `app` | pywebview windows |

PyInstaller freezes it into a windowed one-folder `LIRES.exe`, which re-launches itself with `--serve` as the backend child. An Inno Setup script wraps that folder, the WebView2 bootstrapper and an optional Ollama download into a per-user installer.

**Tech Stack:** Python 3.12, pywebview 6.2.1 (Edge WebView2), waitress 3.0.2, PyInstaller 6.22.3, Inno Setup 6.3+, existing Flask backend and Vite frontend.

**Spec:** `docs/superpowers/specs/2026-12-02-desktop-installer-design.md`

## Global Constraints

- **Target and build PC:** target is Windows 10/11 x64. The build PC needs Python 3.12, Node.js 20+ and Inno Setup 6.3+.
- **Pinned versions:** `pywebview==6.2.1`, `pyinstaller==6.22.3`, `waitress==3.0.2`.
- **Own window only:** the app UI never opens in a web browser. Delete `run_fallback`, the `--browser` flag and the Tk window. External links may still open in the browser (`OPEN_EXTERNAL_LINKS_IN_BROWSER`).
- **Per-user data folder:** `%LOCALAPPDATA%\LIRES\` (override: env `LIRES_HOME`). It holds `.env`, `uploads\`, `instance\secret.key`, `logs\` and `webview\`.
- **First-run copy:** the bundled `defaults/default.env` and `defaults/uploads/*` are copied there, and existing files are never overwritten.
- **Secrets:** `.env` is never committed. The build stops if `backend\.env` is missing.
- **Closing:** closing the main window stops the backend and Ollama according to `DESKTOP_STOP_OLLAMA` (`always` by default).
- **Source mode keeps working:** `LIRES.bat` and `pythonw desktop\launcher.py` still run from the repo, with data in `backend\` and logs in `desktop\logs\`.
- **Backend unchanged:** scoring, demo accounts and backend behaviour stay as they are. The full backend suite stays at 137 passing (`cd backend && pytest -q`).
- **Window sizes:**
  - loading window: 560×380, frameless, draggable, background `#0b1220`;
  - main window: title `LIRES`, 1440×900, minimum 1024×700.
- **Fixed texts:**
  - single-instance message: `LIRES is already open.`
  - installer file: `LIRES-Setup-1.0.0.exe`
  - AppId: `{{6B8E2F4A-3C1D-4E7B-9A52-1F0C8D3E7A41}`

## Review Focus

1. **A second double-click while LIRES is open** shows "LIRES is already open." No second backend starts and nothing crashes on the busy port. (Task 4)
2. **The database can't be reached on a new device** (no internet, or a wrong `.env`). The loading screen shows the backend's error text and offers Try again. It does not hang or show a blank window. (Task 4)
3. **The model download fails or is interrupted.** LIRES still opens and scores with the rule-based backup, and the model step shows a warning. (Task 3)
4. **A Windows user name with a space or non-ASCII letters** (`C:\Users\Ebrahim Ali\AppData\Local\LIRES`) works for the data folder, the child command and the sqlite path. (Tasks 1 and 2)
5. **Close is pressed on the loading screen mid-start**, or the app is reinstalled over an edited `.env`. Nothing is left running, and the user's `.env` is kept. (Tasks 1 and 4)

---

### Task 1: Paths and first-run data folder

**Files:**
- Create: `desktop/lires_desktop/__init__.py` (empty), `desktop/lires_desktop/paths.py`, `desktop/lires_desktop/firstrun.py`
- Create: `desktop/tests/conftest.py` (puts `desktop/` and `backend/` on `sys.path`), `desktop/tests/test_firstrun.py`
- Modify: `backend/pytest.ini` is not touched. Desktop tests run with `pytest desktop/tests -q` from the repo root.

**Interfaces:**
- Produces, in `paths.py`, `ROOT = Path(__file__).resolve().parents[2]` (repo root in source mode) and:

  | Function | Returns |
  |----------|---------|
  | `is_frozen() -> bool` | `getattr(sys, "frozen", False)` |
  | `resource_dir() -> Path` | `Path(sys._MEIPASS)` when frozen, otherwise `ROOT` |
  | `data_dir() -> Path` | `LIRES_HOME`, else (frozen) `%LOCALAPPDATA%\LIRES` (non-Windows: `~/.lires`), else (source) `ROOT/"backend"` |
  | `env_file() -> Path` | `data_dir()/".env"` |
  | `logs_dir() -> Path` | `data_dir()/"logs"` when frozen, else `ROOT/"desktop"/"logs"` |
  | `webview_dir() -> Path` | `data_dir()/"webview"` when frozen, else `ROOT/"desktop"/".webview"` |
  | `static_dir() -> Path` | `resource_dir()/"frontend"/"dist"` |
  | `icon_file() -> Path` | `resource_dir()/"desktop"/"lires.ico"` |
  | `splash_file() -> Path` | `Path(__file__).parent/"splash.html"` |

- Produces, in `firstrun.py`:
  - `prepare_data_dir() -> None`: creates `data_dir()` and `logs_dir()`. When frozen, it also copies `resource_dir()/"defaults"/"default.env"` to `env_file()` if that file is missing, and copies each file under `defaults/uploads/` into `data_dir()/"uploads"` if missing.
  - `read_env() -> dict[str, str]`: moved unchanged from `launcher.py`, but reads `env_file()`.
  - `server_env(port: int) -> dict[str, str]`: `dict(os.environ)`, plus `.env` keys that are not already set, plus these forced keys:
    - always: `APP_BASE_URL=http://localhost:{port}`, `FLASK_DEBUG=0`, `PYTHONUNBUFFERED=1`, `LIRES_STATIC_DIR=str(static_dir())`;
    - when frozen: `UPLOAD_DIR=data_dir()/"uploads"` and `SECRET_FILE=data_dir()/"instance"/"secret.key"`;
    - when frozen and `DATABASE_URL` is empty: `DATABASE_URL=sqlite:///{data_dir()/"lires.db"}`, using a POSIX-style path.

- [ ] **Step 1: Write the failing tests** in `desktop/tests/test_firstrun.py`. A `frozen(tmp_path, monkeypatch)` fixture sets `sys.frozen=True` and `sys._MEIPASS=tmp_path/"bundle"`, sets `LIRES_HOME` to `tmp_path/"Ebrahim Ali"/"LIRES"` (with the space), and writes `bundle/defaults/default.env` (`DATABASE_URL=postgresql://x\nLIRES_PORT=5000`) and `bundle/defaults/uploads/seed_01.pdf`.
  - `test_first_run_copies_defaults`: after `prepare_data_dir()`, `env_file()` contains `DATABASE_URL=postgresql://x`, `data_dir()/"uploads"/"seed_01.pdf"` exists, and `logs_dir()` exists.
  - `test_existing_env_is_never_overwritten`: write `env_file()` with `LIRES_PORT=5055` first. After `prepare_data_dir()` the file still contains `LIRES_PORT=5055`.
  - `test_server_env_frozen_paths`: `server_env(5000)` gives `APP_BASE_URL == "http://localhost:5000"`, `UPLOAD_DIR` under `data_dir()`, `LIRES_STATIC_DIR` ending in `frontend/dist` (use `Path` compare), and `DATABASE_URL == "postgresql://x"`.
  - `test_server_env_sqlite_default_when_no_database_url`: with an empty `default.env`, `server_env(5000)["DATABASE_URL"]` starts with `sqlite:///` and contains `Ebrahim Ali`.
  - `test_source_mode_uses_backend_folder`: without the frozen attributes and without `LIRES_HOME`, `data_dir() == ROOT/"backend"` and `logs_dir() == ROOT/"desktop"/"logs"`.
- [ ] **Step 2: Run them and watch them fail.** Run `/home/claude/venv/bin/python -m pytest desktop/tests/test_firstrun.py -q`. Expected: FAIL with `ModuleNotFoundError: lires_desktop`.
- [ ] **Step 3: Implement `paths.py` and `firstrun.py`** as described in Interfaces. Use `shutil.copy2` for the copies.
- [ ] **Step 4: Run them and watch them pass.** Same command. Expected: 5 passed.
- [ ] **Step 5: Commit.** `git add desktop/lires_desktop desktop/tests && git commit -m "Desktop: per-user data folder and first-run defaults"`

### Task 2: Backend entry for the packaged app (`--serve`)

**Files:**
- Modify: `backend/app/__init__.py:18`. `static_dir = Path(os.getenv("LIRES_STATIC_DIR") or <current default>)` (add `import os`).
- Modify: `backend/requirements.txt`. Add `waitress==3.0.2`.
- Create: `desktop/lires_desktop/serve.py`
- Test: `backend/tests/test_production_cleanup.py` (add one test), `desktop/tests/test_serve.py`

**Interfaces:**
- Consumes: `paths.is_frozen`, `paths.ROOT`.
- Produces: `serve(port: int) -> int` in `serve.py`. In source mode it puts `ROOT/"backend"` first on `sys.path`. It then imports `app.create_app`, builds the app and runs `waitress.serve(app, host="127.0.0.1", port=port, threads=8)`. It reads its whole configuration from `os.environ`, which the parent filled with `server_env`. It returns 0.

- [ ] **Step 1: Write the failing tests.**
  - Backend: `test_static_dir_override(tmp_path, monkeypatch)`. Write `tmp_path/"index.html"` containing `<p>packaged</p>`, set `LIRES_STATIC_DIR=str(tmp_path)`, call `create_app(TestConfig)`, then `client.get("/login")`. Expect status 200 and `b"packaged"` in the body.
  - Desktop: `test_serve_answers_health(tmp_path)`. Start `subprocess.Popen([sys.executable, str(ROOT/"desktop"/"launcher.py"), "--serve", "--port", "5071"], env=…)` with `DATABASE_URL=sqlite:///<tmp_path/"a b"/"t.db">`, `UPLOAD_DIR` and `SECRET_FILE` under `tmp_path/"a b"`, `OLLAMA_URL=http://127.0.0.1:9` and `LIRES_STATIC_DIR=<dir with an index.html>`. Poll `http://127.0.0.1:5071/api/health` for up to 30 s. Expect `service == "LIRES API"`, and `/` returning the index text. Terminate the process in a `finally` block.
- [ ] **Step 2: Run them and watch them fail.** Run `cd backend && /home/claude/venv/bin/python -m pytest tests/test_production_cleanup.py -q -k static_dir` and `/home/claude/venv/bin/python -m pytest desktop/tests/test_serve.py -q`. Expected: the first FAILS because `/login` serves the repo `dist`, not the `packaged` file. The second FAILS because `launcher.py` has no `--serve` option. If the backend test passes because `frontend/dist` is missing, delete `dist` temporarily: the test must fail on the override, not on a missing build.
- [ ] **Step 3: Implement it.** Add the `LIRES_STATIC_DIR` override and `serve.py`. Install waitress with `/home/claude/venv/bin/pip install waitress==3.0.2`. Add the `--serve` and `--port` arguments to `launcher.py`'s `main()` (Task 5 finishes `main`). `--serve` calls `serve(args.port)` before anything imports pywebview.
- [ ] **Step 4: Run them and watch them pass.** Run both commands, then the full backend suite: `cd backend && /home/claude/venv/bin/python -m pytest -q`. Expected: 138 passed (137 + 1).
- [ ] **Step 5: Commit.** `git commit -am "Desktop: --serve backend entry on waitress; LIRES_STATIC_DIR override"` (also add the new files).

### Task 3: Services move into the package; frozen mode; AI-model download

**Files:**
- Create: `desktop/lires_desktop/services.py`. Move these from `launcher.py`: `Services`, `kill_tree`, `find_ollama`, `http_json`, `backend_python`, `stop_running_ollama` and the `NO_WINDOW`/`NEW_GROUP` constants. Logs go to `logs_dir()`.
- Test: `desktop/tests/test_services.py`

**Interfaces:**
- Consumes: Task 1's `firstrun.read_env`, `firstrun.server_env`, `paths.*`; Task 2's `--serve`.
- Produces:
  - `serve_command(port: int) -> list[str]`:
    - frozen: `[sys.executable, "--serve", "--port", str(port)]`;
    - source: `[backend_python(), str(ROOT/"desktop"/"launcher.py"), "--serve", "--port", str(port)]`.
  - `Services.start_backend()` spawns `serve_command(self.port)` with `env=server_env(self.port)`. The working directory is `ROOT/"backend"` in source mode and `data_dir()` when frozen. Its error messages name `logs_dir()` instead of the hard-coded `desktop\logs`.
  - `Services.ensure_frontend()` returns at once when frozen.
  - `Services.model = env OLLAMA_MODEL or "llama3.1:8b"`.
  - `Services.ollama_ready: bool`, set by `start_ollama`.
  - `Services.ensure_model(on_progress: Callable[[int | None, str], None], skip: threading.Event) -> tuple[str, str]` returns `(state, text)`, where `state` is `"done"` or `"warn"`:
    - Ollama not ready → `("warn", "AI server not available: CVs will be scored by the rule-based backup")`.
    - `/api/tags` lists `self.model` (an exact name match, or the name plus `:latest`) → `("done", "AI model ready")`.
    - Otherwise POST `/api/pull` with `{"model": self.model, "stream": true}` and read the stream line by line. Call `on_progress(completed*100//total, f"Downloading the AI model… {pct}% of {total/1e9:.1f} GB")` when `total` is present, otherwise `on_progress(None, status)`.
      - On `{"status":"success"}` → `("done", "AI model downloaded")`.
      - If `skip` is set mid-stream, hand the rest of the stream to a daemon thread and return `("warn", "AI model still downloading: CVs use the rule-based backup until it finishes")`.
      - If the stream fails or contains `{"error": …}` → `("warn", "AI model could not be downloaded: CVs will be scored by the rule-based backup")`.

- [ ] **Step 1: Write the failing tests.** Use a `FakeOllama` fixture: an `http.server.ThreadingHTTPServer` on a free port, scripted per test. Set `OLLAMA_URL` in a tmp `.env` through `LIRES_HOME`.
  - `test_model_present_is_done`: tags list `llama3.1:8b`. Expect `("done", "AI model ready")` and no pull request received.
  - `test_model_pull_reports_progress`: tags empty; the pull streams `{"status":"pulling","total":1000,"completed":250}`, then `…"completed":1000`, then `{"status":"success"}`. Expect the progress calls to include `25` and `100`, and the result state `"done"`.
  - `test_model_pull_error_is_warning`: the pull streams `{"error":"pull model manifest: file does not exist"}`. Expect state `"warn"` with `rule-based` in the text.
  - `test_model_pull_connection_drop_is_warning`: the server closes the socket after one line. Expect state `"warn"`.
  - `test_skip_returns_while_download_continues`: the pull streams slowly (a 0.3 s sleep per line). Set `skip` after the first progress. `ensure_model` should return `"warn"` in under 1 s, and the fake server should then receive the full stream (it records "client read to end").
  - `test_serve_command_frozen_and_source`: monkeypatch `sys.frozen` and `sys.executable=r"C:\Users\Ebrahim Ali\AppData\Local\Programs\LIRES\LIRES.exe"`. Expect `serve_command(5000) == [that path, "--serve", "--port", "5000"]`. In source mode, element 1 ends with `launcher.py`.
  - `test_frozen_skips_frontend_build`: frozen, with `shutil.which` patched to raise if called. `ensure_frontend()` returns `None`.
- [ ] **Step 2: Run them and watch them fail.** Run `/home/claude/venv/bin/python -m pytest desktop/tests/test_services.py -q`. Expected: FAIL with `ModuleNotFoundError: lires_desktop.services`.
- [ ] **Step 3: Implement it.** Move the code, then add `serve_command`, `ensure_model` and the frozen branches. Keep `launcher.py` importing `Services` from the package so its existing paths still work until Task 5.
- [ ] **Step 4: Run the tests and the existing launcher scenario.** Run the test command (expected: 7 passed). Then run `/home/claude/venv/bin/python desktop/launcher.py --no-window --exit-after 8` with `OLLAMA_URL=http://127.0.0.1:9` and a sqlite `DATABASE_URL` in the environment. Expected: prints `LIRES is running at http://localhost:5000`, and after it exits `pgrep -f -- "--serve"` finds nothing.
- [ ] **Step 5: Commit.** `git commit -m "Desktop: services package, frozen mode, AI model download with progress"`

### Task 4: Loading-screen controller, splash page and single instance

**Files:**
- Create: `desktop/lires_desktop/startup.py`, `desktop/lires_desktop/splash.html`
- Test: `desktop/tests/test_startup.py`

**Interfaces:**
- Consumes: Task 3's `Services` (`start_ollama`, `ensure_model`, `ensure_frontend`, `start_backend`, `stop_all`, `url`).
- Produces, in `startup.py`:
  - A `StartupUI` Protocol with:
    - `step(key: str, state: str, detail: str = "") -> None`, where `key` is one of `"ai"`, `"model"`, `"server"`, `"open"` and `state` is one of `"active"`, `"done"`, `"warn"`, `"error"`;
    - `progress(percent: int | None, text: str) -> None`;
    - `error(message: str) -> None`;
    - `open_main(url: str) -> None`.
  - `run_startup(svc, ui: StartupUI, skip: threading.Event) -> bool` runs the steps in order:
    1. `ai` uses `start_ollama()`. Its text becomes the detail. The state is `warn` when the text contains `"rule-based"`, otherwise `done`.
    2. `model` uses `ensure_model(ui.progress, skip)`.
    3. `server` runs `ensure_frontend()` then `start_backend()`.
    4. `open` calls `ui.open_main(svc.url + "/login")`.

    Any exception marks the current step `error`, calls `svc.stop_all()` and `ui.error(str(e))`, then returns False. It returns True on success.
  - `run_model_setup(svc, ui: StartupUI, skip: threading.Event) -> bool` is the installer's mode. It runs only the `ai` and `model` steps.
    - If Ollama is not ready, it marks `ai` as `error` and calls `ui.error("Ollama is not installed or could not start, so the AI model can't be downloaded now. LIRES will download it the first time it starts.")`, then returns False.
    - Otherwise it runs `ensure_model` and returns True when the state is `done`.
    - It never starts the backend.
  - `acquire_single_instance(port: int = 47811) -> socket.socket | None` binds `127.0.0.1:port` without `SO_REUSEADDR`. It returns `None` when the port is taken.
- Produces, in `splash.html`:
  - JS globals `setStep(key, state, detail)`, `setProgress(percent, text)` (`null` means an indeterminate bar) and `showError(message)`.
  - `setMode(mode)`: `"app"` (default) or `"model"`. Model mode hides the `server` and `open` steps, shows the title "Preparing the AI model" and labels the skip button **Download later**.
  - Buttons that call `pywebview.api.skip_model()` (labelled **Continue without waiting**, shown only while a percentage is being shown), `pywebview.api.retry()`, `pywebview.api.open_logs()` and `pywebview.api.close()`.
  - The error state shows the message in a scrollable `<pre>`.
  - Logo and colours come from the current `LOADING` string in `launcher.py`, which is deleted in Task 5.

- [ ] **Step 1: Write the failing tests** with a `FakeUI` that records calls and a `FakeServices` whose methods can be scripted to return or raise.
  - `test_happy_path_order`: expect the step calls `ai active → ai done → model active → model done → server active → server done → open active → open done`, then `open_main("http://localhost:5000/login")`.
  - `test_backend_error_shows_message_and_stops` (Review Focus 2): `start_backend` raises `RuntimeError("could not connect to server: Network is unreachable")`. Expect `server error`, `ui.error` containing `Network is unreachable`, `stop_all` called once, `open_main` not called, and a return value of False.
  - `test_ai_missing_is_warning_not_error`: `start_ollama` returns the "Ollama not installed: … rule-based backup" text. Expect `ai warn`, and startup carries on to `open_main`.
  - `test_cancel_during_start` (Review Focus 5): `start_backend` raises `RuntimeError("Start-up cancelled")`. Expect `stop_all` called and False returned (the window code ignores the error UI after a close).
  - `test_model_setup_runs_only_ai_steps`: the steps used are only `ai` and `model`, `start_backend` is never called, and it returns True when `ensure_model` gives `done`.
  - `test_model_setup_without_ollama_explains`: `ollama_ready` is False. Expect `ai error`, a `ui.error` message containing `first time it starts`, and False returned.
  - `test_single_instance` (Review Focus 1): the first `acquire_single_instance(port)` returns a socket, the second returns `None`, and after closing the first a third returns a socket.
  - `test_splash_has_api`: `splash.html` text contains `function setStep`, `function setProgress`, `function showError`, the four step keys, `function setMode` and the four `pywebview.api.` calls.
- [ ] **Step 2: Run them and watch them fail.** Run `/home/claude/venv/bin/python -m pytest desktop/tests/test_startup.py -q`. Expected: FAIL with `ModuleNotFoundError`.
- [ ] **Step 3: Implement `startup.py` and `splash.html`.**
- [ ] **Step 4: Run the tests, then check the page visually.** Run the test command (expected: 8 passed). Then render `splash.html` at 560×380 with Playwright Chromium (`/home/claude/venv`, already used by `smoke.py`) in four states and read each PNG:
  - (a) after `setStep('ai','done','AI model server started'); setStep('model','active'); setProgress(37,'Downloading the AI model… 37% of 4.9 GB')`;
  - (b) all steps done;
  - (c) `showError('Port 5000 is used by another program.')`;
  - (d) `setMode('model'); setProgress(62,'Downloading the AI model… 62% of 4.9 GB')`.

  Expected: nothing is cut off or overlapping, the Continue button is visible only in (a), the buttons are visible in (c), and (d) shows two steps with a **Download later** button.
- [ ] **Step 5: Commit.** `git commit -m "Desktop: loading screen, start-up controller, single instance"`

### Task 5: App windows and launcher entry; remove the browser fallback

**Files:**
- Create: `desktop/lires_desktop/app.py`
- Modify: `desktop/launcher.py`. It becomes a short shim: a module docstring with usage, `sys.path` insertion of `desktop/`, and `from lires_desktop.app import main; sys.exit(main())`. Delete `LOADING`, `error_html`, `run_window`, `run_fallback`, `_message` and the `--browser` flag.
- Modify: `desktop/requirements.txt`. Add `waitress==3.0.2` (the backend requirement already covers the venv, but this keeps the window venv complete).
- Modify: `README.md` section "1b. Desktop app (Windows)". Remove the browser-fallback sentence.
- Test: `desktop/tests/test_app.py`

**Interfaces:**
- Consumes: everything in Tasks 1–4.
- Produces, in `app.py`:
  - `main(argv: list[str] | None = None) -> int` reads these arguments:
    - `--serve` with `--port N` → `serve(port)`;
    - `--prepare-model` → `run_prepare_model()`. It shows the loading window in model mode with `run_model_setup`. The `Services` stop policy is `"started"` (it stops only an Ollama it started itself). It closes itself 2 s after success. On failure it keeps the error showing until **Close** is pressed. It returns 0 in both cases, so setup never fails because of the model.
    - `--no-window` → the headless mode moved from `launcher.run_headless`, keeping `--exit-after`. It calls `prepare_data_dir()` first, like `run_app`;
    - no arguments → `run_app()`.
  - `run_app() -> int` does this:
    1. Call `prepare_data_dir()` and set up logging to `logs_dir()/"launcher.log"`.
    2. Check `acquire_single_instance()`. When it returns `None`, show a message box ("LIRES is already open.") and return 0.
    3. Import `webview`. If that fails, show a message box with "LIRES needs the Microsoft Edge WebView2 Runtime. Reinstall LIRES or install it from https://go.microsoft.com/fwlink/p/?LinkId=2124703" plus the error, and return 1.
    4. Create the splash window with `create_window("LIRES", url=str(splash_file()), width=560, height=380, frameless=True, easy_drag=True, resizable=False, background_color="#0b1220", js_api=SplashApi(...))`.
    5. Call `webview.start(worker, private_mode=False, storage_path=str(webview_dir()), icon=…)`. The worker runs `run_startup` with a `WebviewUI`.
  - `WebviewUI` implements `StartupUI` through `splash.evaluate_js` (arguments passed through `json.dumps`). Its `open_main(url)` creates the main window from the constraints, adds `stop_all` to `main.events.closed`, and then calls `splash.destroy()`.
  - `SplashApi` has these methods:
    - `skip_model()` sets the skip event;
    - `retry()` builds a new `Services` and re-runs `run_startup` in a thread;
    - `open_logs()` runs `os.startfile(logs_dir())` on Windows (no-op elsewhere);
    - `close()` calls `svc.stop_all()` then `splash.destroy()`.
  - `atexit` also calls `stop_all`, as now.

- [ ] **Step 1: Write the failing tests.**
  - `test_main_dispatches_serve`: monkeypatch `lires_desktop.app.serve`. `main(["--serve","--port","5099"])` calls it with 5099 and never imports `webview` (check `"webview" not in sys.modules`).
  - `test_no_browser_fallback_left`: neither `launcher.py` nor any file in `lires_desktop/` contains `webbrowser.open`, `run_fallback` or `"--browser"`.
  - `test_main_dispatches_prepare_model`: monkeypatch `run_prepare_model`. `main(["--prepare-model"])` calls it and returns its result.
  - `test_second_instance_exits_with_message`: hold `acquire_single_instance()`, monkeypatch the message-box function to record, then call `run_app()`. Expect return 0 and the message `LIRES is already open.`
- [ ] **Step 2: Run them and watch them fail.** Run `/home/claude/venv/bin/python -m pytest desktop/tests/test_app.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement `app.py` and the `launcher.py` shim, and update the README.**
- [ ] **Step 4: Run all desktop tests, then do a real window run under xvfb.**
  - Run `/home/claude/venv/bin/python -m pytest desktop/tests -q`. Expected: all pass.
  - Install `pywebview[qt]==6.2.1` into a scratch venv along with the backend requirements, then run `xvfb-run -s "-screen 0 1600x1000x24" python desktop/launcher.py` with a sqlite `DATABASE_URL`.
  - Take an `import -window root` screenshot at 1 s (expected: the splash) and at 12 s (expected: the main window on the login page).
  - Close the main window with `xdotool search --name '^LIRES$' windowclose`. Expected: the process exits within 15 s, and `pgrep -f -- "--serve"` finds nothing.
- [ ] **Step 5: Commit.** `git commit -m "Desktop: app windows with loading screen; browser fallback removed"`

### Task 6: PyInstaller build

**Files:**
- Create: `desktop/packaging/lires.spec`
- Modify: `.gitignore`. Add `build/` and `dist-installer/`.
- Test: `desktop/tests/test_frozen_smoke.py`. It is marked `@pytest.mark.skipif(not os.getenv("LIRES_FROZEN_EXE"))` and runs in the verification step.

**Interfaces:**
- Consumes: `desktop/launcher.py` as the entry point, `frontend/dist`, and `build/defaults/` (filled by the builder in Task 7, or by hand for the Linux check).
- Produces: `build/pyinstaller/dist/LIRES/LIRES(.exe)` with this layout under `_internal`: `frontend/dist/`, `desktop/lires.ico`, `lires_desktop/splash.html`, `defaults/` (when present), the `app` backend package and `lires_desktop`.
- Spec settings:
  - `pathex=[ROOT/"backend", ROOT/"desktop"]`;
  - `hiddenimports = collect_submodules("app") + collect_submodules("lires_desktop") + ["waitress", "psycopg2"]`;
  - `datas` adds `collect_data_files` for `pdfminer`, `pdfplumber`, `reportlab`, `tzdata` and `docx` (python-docx templates);
  - `console=False`, `name="LIRES"`;
  - `icon=desktop/lires.ico` on Windows only;
  - `version` info from `1.0.0`.

  All paths are relative to `SPECPATH`.

- [ ] **Step 1: Write the smoke test.**
  - `test_frozen_exe_serves_app`: run `[LIRES_FROZEN_EXE, "--serve", "--port", "5072"]` with `LIRES_HOME=tmp_path/"a b"`, a sqlite `DATABASE_URL` and `OLLAMA_URL=http://127.0.0.1:9` in the environment (the exe is frozen, so it uses the data-folder paths). Expect `/api/health` → `LIRES API` within 60 s and `/login` → 200 containing `<div id="root">`. Then POST `/api/auth/login` with a wrong password and expect 401 (this proves the database and JWT layers load inside the bundle).
  - `test_frozen_first_run_copies_env`: run `[exe, "--no-window", "--exit-after", "5"]`. Afterwards `tmp/"a b"/".env"` exists with the staged test contents.
- [ ] **Step 2: Run the test without a build.** Run `LIRES_FROZEN_EXE=/nonexistent /home/claude/venv/bin/python -m pytest desktop/tests/test_frozen_smoke.py -q`. Expected: FAIL (`FileNotFoundError`).
- [ ] **Step 3: Write `lires.spec`.** Stage `build/defaults/default.env` with `OLLAMA_URL=http://127.0.0.1:9`. Build on Linux with `/tmp/pv/bin/pyinstaller --noconfirm --clean --distpath build/pyinstaller/dist --workpath build/pyinstaller/work desktop/packaging/lires.spec` after installing the backend and desktop requirements into `/tmp/pv`.
- [ ] **Step 4: Run the smoke test against the build.** Run `LIRES_FROZEN_EXE=$PWD/build/pyinstaller/dist/LIRES/LIRES /home/claude/venv/bin/python -m pytest desktop/tests/test_frozen_smoke.py -q`. Expected: 2 passed. If an import or data file is missing, add it to the spec rather than to the code.
- [ ] **Step 5: Commit.** `git add desktop/packaging/lires.spec desktop/tests/test_frozen_smoke.py .gitignore && git commit -m "Desktop: PyInstaller spec and frozen smoke test"`

### Task 7: Installer script and one-command builder

**Files:**
- Create: `desktop/packaging/lires.iss`, `desktop/packaging/build.bat` (CRLF line endings)
- Modify: `README.md` (new section "1c. Build the installer" and "Install on another PC"), `.env.example` (one comment: the installer bundles your `.env`, so keep the setup file private)
- Test: `desktop/tests/test_packaging_files.py`

**Interfaces:**
- Consumes: Task 6's `build/pyinstaller/dist/LIRES/`.
- Produces: `dist-installer/LIRES-Setup-1.0.0.exe`.
- `build.bat` runs these steps in order and stops with a clear message at the first failure:
  1. `cd /d "%~dp0..\.."`.
  2. Find `py -3.12` (otherwise `python`) and require version ≥ 3.11.
  3. Require `node`/`npm` on PATH.
  4. Find `ISCC.exe` in `%ProgramFiles(x86)%\Inno Setup 6`, `%ProgramFiles%\Inno Setup 6` or `%LOCALAPPDATA%\Programs\Inno Setup 6`. If it is missing, print `winget install JRSoftware.InnoSetup`.
  5. Require `backend\.env`.
  6. In `frontend`, run `npm ci` then `npm run build`.
  7. Create or reuse `build\venv`, then `pip install -r backend\requirements.txt -r desktop\requirements.txt pyinstaller==6.22.3`.
  8. Recreate `build\defaults`: copy `backend\.env` → `build\defaults\default.env`, and `xcopy backend\uploads build\defaults\uploads\ /E /I /Y` if that folder exists.
  9. If `build\MicrosoftEdgeWebview2Setup.exe` is missing, download it with PowerShell `Invoke-WebRequest https://go.microsoft.com/fwlink/p/?LinkId=2124703`.
  10. Run PyInstaller with the Task 6 command.
  11. Run `ISCC desktop\packaging\lires.iss`.
  12. Print the full path of the setup file and the warning `This setup file contains your database password and email key. Do not share it publicly.`
- `lires.iss` settings:
  - `[Setup]` uses:
    - the AppId above, `AppName=LIRES`, `AppVersion=1.0.0`, `AppPublisher=Ebrahim — ASU Graduation Project`;
    - `DefaultDirName={localappdata}\Programs\LIRES`, `PrivilegesRequired=lowest`, `DisableProgramGroupPage=yes`;
    - `OutputDir=..\..\dist-installer`, `OutputBaseFilename=LIRES-Setup-1.0.0`;
    - `SetupIconFile=..\lires.ico`, `UninstallDisplayIcon={app}\LIRES.exe`;
    - `WizardStyle=modern`, `Compression=lzma2`, `SolidCompression=yes`;
    - `ArchitecturesAllowed=x64compatible`, `ArchitecturesInstallIn64BitMode=x64compatible`;
    - `CloseApplications=yes`.
  - `[Files]` contains the whole PyInstaller folder (`recursesubdirs createallsubdirs ignoreversion`) and the WebView2 bootstrapper to `{tmp}` (`deleteafterinstall`).
  - `[Tasks]` has three entries:
    - `desktopicon` (checked);
    - `ollama`, described as "Download and install Ollama (needed for AI scoring, about 1 GB)", checked, with `Check: not OllamaInstalled`;
    - `aimodel`, described as "Download the AI model now (about 4.9 GB, setup will take longer)", checked, with `Check: not ModelInstalled`.
  - `[Icons]` adds a Start Menu and a Desktop shortcut to `{app}\LIRES.exe`.
  - `[Run]` has only the "Start LIRES" entry (`postinstall nowait skipifsilent`). All requirements are installed in `[Code]` so their order is fixed.
  - `[Code]` contains:
    - `WebView2Installed` checks the `pv` value under `SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` (HKLM) and `Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` (HKCU). It counts as installed when either value is non-empty and not `0.0.0.0`.
    - `OllamaInstalled` checks whether `{localappdata}\Programs\Ollama\ollama.exe` or `{commonpf64}\Ollama\ollama.exe` exists.
    - When the `ollama` task is selected, a `CreateDownloadPage` download of `https://ollama.com/download/OllamaSetup.exe` runs in `NextButtonClick(wpReady)`. If it fails, show a `MsgBox` ("Ollama could not be downloaded. LIRES will work with rule-based scoring; install Ollama later from ollama.com.") and carry on.
    - `ModelInstalled` checks whether `{%USERPROFILE}\.ollama\models\manifests\registry.ollama.ai\library\llama3.1\8b` exists.
    - `CurStepChanged(ssPostInstall)` runs these in order, each with `WizardForm.StatusLabel` text:
      1. If `not WebView2Installed`, run the bootstrapper with `/silent /install` ("Installing the Microsoft Edge WebView2 Runtime…").
      2. If the `ollama` task is selected and the download succeeded, `Exec` it with `/VERYSILENT /NORESTART /SUPPRESSMSGBOXES` ("Installing Ollama…").
      3. If the `aimodel` task is selected, `Exec(ExpandConstant('{app}\LIRES.exe'), '--prepare-model', '', SW_SHOW, ewWaitUntilTerminated, rc)` ("Downloading the AI model… (see the LIRES window)").
      A failing step never aborts setup.
    - In `CurUninstallStepChanged(usPostUninstall)`, ask `MsgBox('Also delete your LIRES data (settings, uploaded CVs, logs) in ' + ExpandConstant('{localappdata}\LIRES') + '?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2)`. On Yes, call `DelTree` on it.

- [ ] **Step 1: Write the failing tests** in `test_packaging_files.py`. They are static checks, because ISCC only runs on Windows.
  - `test_iss_essentials`: the file contains `PrivilegesRequired=lowest`, `OutputBaseFilename=LIRES-Setup-1.0.0`, `{localappdata}\Programs\LIRES`, `F3017226-FE2A-4295-8BDF-00C3A9A7E4C5`, `OllamaSetup.exe`, `/VERYSILENT`, `--prepare-model`, `aimodel`, `ModelInstalled`, `DelTree` and the AppId. In the `[Code]` section, `MicrosoftEdgeWebview2Setup` appears before `OllamaSetup.exe`'s `Exec`, which appears before `--prepare-model`.
  - `test_build_bat_order`: in `build.bat`, the positions of `backend\.env`, `npm run build`, `pyinstaller` and `ISCC` appear in that order. `exit /b 1` appears at least 4 times. The file uses CRLF line endings.
  - `test_env_never_tracked`: `git ls-files` contains no path ending in `.env`, and `.gitignore` contains `build/` and `dist-installer/`.
- [ ] **Step 2: Run them and watch them fail.** Run `/home/claude/venv/bin/python -m pytest desktop/tests/test_packaging_files.py -q`. Expected: FAIL (files missing).
- [ ] **Step 3: Write `lires.iss`, `build.bat` and the README sections.**
- [ ] **Step 4: Run all desktop tests and the backend suite.** Run `/home/claude/venv/bin/python -m pytest desktop/tests -q` (expected: all pass, frozen smoke skipped without `LIRES_FROZEN_EXE`) and `cd backend && /home/claude/venv/bin/python -m pytest -q` (expected: 138 passed).
- [ ] **Step 5: Commit.** `git commit -m "Desktop: Inno Setup installer and one-command builder"`

### Task 8: Windows end-to-end check

Runs on Ebrahim's PC: through `mcp__remote-devices__device_bash` if the session is linked to it, otherwise Ebrahim runs it and reports back.

- [ ] **Step 1: Build.** Run `desktop\packaging\build.bat` in his repo copy. Expected: it ends by printing `...\dist-installer\LIRES-Setup-1.0.0.exe` and the privacy warning.
- [ ] **Step 2: Install.** Run the setup file and accept the defaults. Expected: no administrator prompt, and Desktop and Start Menu icons appear. The WebView2 and Ollama steps are skipped on his PC because both are already installed.
- [ ] **Step 3: Launch.** Double-click the Desktop icon. Expected:
  - the loading window appears within 2 s;
  - the steps turn green;
  - the main LIRES window opens on the login page;
  - the demo accounts work;
  - no browser opens.
- [ ] **Step 4: Second launch.** Double-click again while it is open. Expected: "LIRES is already open."
- [ ] **Step 5: Close.** Close the main window. Expected: Task Manager shows no `LIRES.exe` or `ollama.exe` after 15 s.
- [ ] **Step 6: Move to a new device**, if a second PC or a fresh Windows user account is available. Copy only the setup file and install with all options ticked. Expected: the WebView2 and Ollama steps run, then a LIRES window shows the AI model download percentage and closes when done. The first launch then skips the download, and logging in shows the same Supabase data.
- [ ] **Step 6b: Untick "Download the AI model now"** on a PC without the model. Expected: setup finishes quickly, and the first launch shows the download percentage instead.
- [ ] **Step 7: Uninstall** from Windows Settings → Apps. Expected: the data-deletion question appears. Answer No, and `%LOCALAPPDATA%\LIRES\.env` still exists.
- [ ] **Step 8: Record the results.** Add the results to `docs/superpowers/2026-12-02-installer-verification.md` and commit.
