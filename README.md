# Drishti — Local Work Hub

A lightweight, 100% local leadership & work hub built on **plain Markdown + YAML** files, **local Git** auto-versioning, **Python 3.13 (FastAPI)**, and **React + TypeScript + Vite + Tailwind CSS v4**.

Works identically on **macOS** and **Windows**, with zero cloud lock-in and full AI-agent parity via `AGENT.md`.

---

## Features

- **Daily Command Center (`Today`):** Needs Attention strip (overdue tasks + 1-on-1s >14 days), My Day checklist with quick unpin, Jira badges, and daily rituals.
- **Compact Eisenhower Matrix (`Matrix`):** Full-height 2×2 scrollable grid (`Q1`–`Q4`), maximize any quadrant, filter by `All`, `Me`, `Email Replies`, `On Hold`, `Waiting On`, person, or `Done (N)`.
- **Task Progress Comments & Jira Links:** Log dated progress comments, put blocked tasks **`On Hold`**, tag optional `jira_id` (linked via `jira_base_url` in `drishti.properties`), and 1-click **Copy for Jira**.
- **Innovation Ideas (`Ideas`):** Capture proposals (`IDEA-XXX`), edit in full screen, promote to linked tasks, or credit proposers directly in their Review Summary.
- **People, Leads & Meetings Hubs:** Inline creation and inline editing (no cramped popups), spacious full-width Markdown boxes, solid **Full Screen** note editor, **600ms auto-save drafts**, Focus mode, Parking Lots, and **Copy for AI** review bundles.
- **Global Search + Quick Capture (`⌘K` / `Ctrl+K`):** Instant search across tasks (including Jira IDs), ideas, people, leads, meetings, and notes. Press **Enter** to open the top match, or use `#q1`–`#q4`, `#email`, `#idea`, `@name` to capture.
- **Zero-Delete Archive Cleanup (`Settings`):** Load sample data for learning, and move sample files into `archive/<YYYY-MM-DD-HHMMSS>/` when ready — nothing is ever deleted.
- **Fast Local Git Backups:** Files save atomically to disk immediately (`<2ms`). Git commits are batched on a configurable interval (default **4 hours**) or triggered manually via **Commit Now** — keeping the UI snappy on Windows and macOS.

---

## Configuration (`drishti.properties`)

Edit `drishti.properties` at the repo root (or change from the **Settings** screen):

```properties
# Works on both macOS and Windows
data_dir=~/drishti-data
jira_base_url=https://your-company.atlassian.net/browse/
```

- Environment variable `DRISHTI_DATA_DIR` overrides `data_dir` if set.
- On first run, Drishti automatically initializes `people/`, `leads/`, `meetings/`, `ideas/`, `tasks/active/`, `tasks/done/`, `archive/`, `prompts/midyear-review.md`, `AGENT.md`, `.gitattributes`, and local `.git`.

---

## Quick Start (macOS & Windows)

> **No Node.js / `npm` required to run Drishti** — the pre-built UI (`frontend/dist/`) is included in this repository.

### Prerequisites
- **Python 3.13**
- **Git** (recommended for automatic version history)

### 1. Install Backend Dependencies (Python 3.13)

**macOS / Linux:**
```bash
python3.13 -m venv .venv
source .venv/bin/activate
pip install -e "./backend[dev]"
```

**Windows (PowerShell):**
```powershell
py -3.13 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".\backend[dev]"
```

### 2. Run Drishti
```bash
python start.py
```
Or use the thin wrapper: `./start.sh` (macOS/Linux) or `start.bat` (Windows).

Open **http://127.0.0.1:9420** (API docs available at **http://127.0.0.1:9420/docs**).

*(If `9420` is busy, `start.py` automatically picks the next free port. To force a specific port, set `DRISHTI_PORT`, e.g., `DRISHTI_PORT=9500 python start.py` on macOS/Linux or `$env:DRISHTI_PORT=9500; python start.py` on Windows PowerShell.)*

---

## Rebuilding the Frontend (Developers Only, `npm` only)

Only needed if you modify files under `frontend/src/`:

```bash
cd frontend
npm install
npm run build
```

Commit the updated `frontend/dist/` alongside your UI changes so users can keep running Drishti without Node.js.

---

## Running Tests

```bash
cd backend
python -m pytest -v
```

---

## Development Mode (Optional Hot Reload)

Terminal 1 (backend):
```bash
cd backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 9420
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
- **Thread-safe Git commits:** In-process lock serializes `git add -A` + `git commit`.
- **Path-safe:** Uses `pathlib.Path` throughout (handles spaces in Windows/macOS paths).
