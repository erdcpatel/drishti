# Leadmark — Local Work Hub

A lightweight, 100% local leadership & work hub built on **plain Markdown + YAML** files, **local Git** auto-versioning, **Python 3.13 (FastAPI)**, and **React + TypeScript + Vite + Tailwind CSS v4**.

Works identically on **macOS** and **Windows**, with zero cloud lock-in and full AI-agent parity via `AGENT.md`.

---

## Features

- **Daily Command Center (`Today`):** Needs Attention strip (overdue tasks + 1-on-1s >14 days), My Day checklist with quick unpin, Jira badges, and daily rituals.
- **Compact Eisenhower Matrix (`Matrix`):** Full-height 2×2 scrollable grid (`Q1`–`Q4`), **drag-and-drop** cross-quadrant moves and in-quadrant priority reordering (persisted via backward-compatible `rank`), maximize any quadrant, filter by `All`, `Me`, `Email Replies`, `On Hold`, `Waiting On`, **`Backlog (N)`** *(hidden off the Matrix until activated)*, person, or `Done (N)`.
- **Task Progress Comments & Jira Links:** Log dated progress comments, put blocked tasks **`On Hold`**, tag optional `jira_id` (linked via `jira_base_url`), and 1-click **Copy for Jira**.
- **Innovation Ideas (`Ideas`):** Capture proposals (`IDEA-XXX`), edit in full screen, promote to linked tasks, or credit proposers directly in their Review Summary.
- **People, Leads & Meetings Hubs:** Inline creation and inline editing, **one-click `+ Create Task`** from unlinked meeting action items (auto-links `T-XXX` and resolves `@owner`), **collapsible old logs** (latest 2 expanded + `Expand All` / `Collapse Old`), **Linked References (*"Mentioned In"*)** backlinks, spacious full-width Markdown boxes, solid **Full Screen** note editor, **600ms auto-save drafts**, Focus mode, Parking Lots, and **Copy for AI** review bundles.
- **Global Search, Tag Explorer & Quick Capture (`⌘K` / `Ctrl+K`):** Instant search across tasks (including Jira IDs), ideas, people, leads, meetings, and notes, plus quick **tag filter pills** (`[CONCERN]`, `[DECISION]`, `[IMPACT]`, `[COACHING]`). Press **Enter** to open the top match, or use `#q1`–`#q4`, `#email`, `#idea`, `@name` to capture.
- **Demo Mode (`leadmark --demo`):** Explore every Leadmark feature immediately in an isolated sandbox (`~/.leadmark/demo/`) with realistic relative-date sample data and a 1-click **Reset Demo** button — never touches your real workspace.
- **Zero-Delete Archive Cleanup (`Settings`):** Load sample data for learning, and move sample files into `archive/<YYYY-MM-DD-HHMMSS>/` when ready — nothing is ever deleted.
- **Fast Local Git Backups:** Files save atomically to disk immediately (`<2ms`). Git commits are batched on a configurable interval (default **4 hours**) or triggered manually via **Commit Now** — keeping the UI snappy on Windows and macOS.

---

## Configuration (`~/.leadmark/leadmark.properties`)

Edit `~/.leadmark/leadmark.properties` (or change from the **Settings** screen):

```properties
# Works on both macOS and Windows
data_dir=~/leadmark-data
jira_base_url=https://your-company.atlassian.net/browse/
git_commit_interval_minutes=240
```

- Environment variable `LEADMARK_DATA_DIR` overrides `data_dir`.
- On first run, Leadmark automatically initializes `people/`, `leads/`, `meetings/`, `ideas/`, `tasks/active/`, `tasks/done/`, `archive/`, `prompts/midyear-review.md`, `AGENT.md`, `.gitattributes`, and local `.git`.

---

## Quick Start (macOS & Windows)

### Option 1: Install from PyPI (after the first release)

Once the first PyPI release is available, install the command-line app with `pipx` (Python 3.13+):

```bash
pipx install leadmark
leadmark            # Start with your real workspace
leadmark --demo     # Explore all features in an isolated sample sandbox
```

Leadmark opens the local web app at **http://127.0.0.1:9420**. The PyPI package includes the pre-built UI, so clients do not need Node.js. Update with `pipx upgrade leadmark`.

To install into an existing virtual environment instead:

```bash
python -m pip install leadmark
leadmark
```

### Option 2: Run from Source (Python 3.13 — no Node.js / `npm` required)

> The pre-built UI (`frontend/dist/`) is included in this repository.

**macOS / Linux:**
```bash
git clone https://github.com/erdcpatel/leadmark.git
cd leadmark
python3.13 -m venv .venv
source .venv/bin/activate
pip install -e "./backend[dev]"
leadmark
```

**Windows (PowerShell):**
```powershell
git clone https://github.com/erdcpatel/leadmark.git
cd leadmark
py -3.13 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".\backend[dev]"
leadmark
```

*(You can also run `python start.py`, `./start.sh`, or `start.bat`.)*

Open **http://127.0.0.1:9420** (API docs available at **http://127.0.0.1:9420/docs**).

### Install as a Desktop App (PWA)
Leadmark includes a Web App Manifest (`manifest.webmanifest`) and a lightweight service worker (`sw.js`):
- **Chrome / Edge:** Click **Install App** in the sidebar footer (or the install icon in the address bar).
- **Safari (macOS):** Choose **File → Add to Dock**.
- The local Python server (`leadmark`) still needs to be running for data access; if it's stopped, Leadmark shows a friendly offline screen with a retry button.

*(If `9420` is busy, Leadmark automatically picks the next free port. To force a specific port, set `LEADMARK_PORT`, e.g., `LEADMARK_PORT=9500 leadmark` on macOS/Linux or `$env:LEADMARK_PORT=9500; leadmark` on Windows PowerShell.)*

---

## Rebuilding the Frontend (Developers Only, `npm` only)

Only needed if you modify files under `frontend/src/`:

```bash
cd frontend
npm install
npm run build
```

Commit the updated `frontend/dist/` alongside your UI changes so users can keep running Leadmark without Node.js.

---

## Running Tests

```bash
cd backend
python -m pytest -v
```

---

## Building the PyPI Package

From the repository root, build the frontend and bundle it into the Python package before creating the wheel and source distribution:

```bash
python -m pip install build twine
cd frontend
npm ci
npm run build
cd ..
python scripts/bundle_assets.py
python -m build backend --sdist --wheel --outdir dist
python -m twine check dist/*
```

The automated build and publishing steps are documented in [`RELEASING.md`](RELEASING.md).

---

## Development Mode (Optional Hot Reload)

Terminal 1 (backend):
```bash
cd backend
uvicorn leadmark.main:app --reload --host 127.0.0.1 --port 9420
```

Terminal 2 (frontend — Vite proxies `/api` to port `9420`):
```bash
cd frontend
npm run dev
```

---

## AI Agent Integration (`AGENT.md`)

Every initialized docs folder includes **`AGENT.md`** (matching the copy at the root of this repository). Point any AI coding/chat assistant at your `<data-dir>` and it will follow the exact YAML schemas, sequential ID rules, newest-first ordering, auto-promotion tags, zero-delete archiving, and local Git commit discipline.

---

## Cross-Platform Guarantees

- **LF line endings everywhere:** Reads normalize `\r\n` → `\n`; writes always emit UTF-8 LF with `.gitattributes` (`* text=auto eol=lf`).
- **Windows-safe atomic writes:** Temp file + `os.replace()` with short retry backoff on `PermissionError`.
- **Thread-safe Git commits:** In-process lock serializes batched/manual `git add -A` + `git commit`.
- **Path-safe:** Uses `pathlib.Path` throughout (handles spaces in Windows/macOS paths).
