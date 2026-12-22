"""Thread-safe local Git versioning (batched/manual commits — fast on Windows & Mac)."""

from __future__ import annotations

import shutil
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path

from leadmark.services.file_io import atomic_write

_GIT_LOCK = threading.Lock()
_INITIALIZED_DIRS: set[str] = set()
_LAST_COMMIT_TS: dict[str, float] = {}
_DIRTY_DIRS: set[str] = set()
_GIT_AVAILABLE: bool | None = None


def is_git_available() -> bool:
    global _GIT_AVAILABLE
    if _GIT_AVAILABLE is None:
        _GIT_AVAILABLE = shutil.which("git") is not None
    return _GIT_AVAILABLE


def _run_git(data_dir: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(data_dir),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def ensure_git_repo(data_dir: Path) -> bool:
    """Ensure local .git and LF .gitattributes exist (cached per data_dir for speed)."""
    if not is_git_available():
        return False
    key = str(data_dir.resolve())
    if key in _INITIALIZED_DIRS and (data_dir / ".git").exists():
        return True
    with _GIT_LOCK:
        data_dir.mkdir(parents=True, exist_ok=True)
        git_dir = data_dir / ".git"
        if not git_dir.exists():
            _run_git(data_dir, "init")
            _run_git(data_dir, "config", "user.name", "Leadmark Local")
            _run_git(data_dir, "config", "user.email", "leadmark@local")
            _run_git(data_dir, "config", "core.autocrlf", "false")
        gitattributes = data_dir / ".gitattributes"
        if not gitattributes.exists():
            atomic_write(gitattributes, "* text=auto eol=lf\n")
        if git_dir.exists():
            _INITIALIZED_DIRS.add(key)
            return True
        return False


def mark_dirty(data_dir: Path) -> None:
    """Fast O(1) in-memory marker — avoids spawning git.exe on every edit."""
    _DIRTY_DIRS.add(str(data_dir.resolve()))


def git_commit(data_dir: Path, message: str, *, force: bool = False) -> bool:
    """Mark repo dirty on normal writes; only run git subprocess when force=True."""
    if not force:
        mark_dirty(data_dir)
        return False
    if not is_git_available():
        return False
    ensure_git_repo(data_dir)
    key = str(data_dir.resolve())
    with _GIT_LOCK:
        _run_git(data_dir, "add", "-A")
        status = _run_git(data_dir, "status", "--porcelain")
        if not status.stdout.strip():
            _DIRTY_DIRS.discard(key)
            return False
        res = _run_git(data_dir, "commit", "-m", message)
        if res.returncode != 0:
            _run_git(data_dir, "config", "user.name", "Leadmark Local")
            _run_git(data_dir, "config", "user.email", "leadmark@local")
            res = _run_git(data_dir, "commit", "-m", message)
        if res.returncode == 0:
            _LAST_COMMIT_TS[key] = time.time()
            _DIRTY_DIRS.discard(key)
            return True
        return False


def get_pending_count(data_dir: Path) -> int:
    """Return number of uncommitted files inside data_dir."""
    if not is_git_available() or not (data_dir / ".git").exists():
        return 0
    with _GIT_LOCK:
        status = _run_git(data_dir, "status", "--porcelain")
        if status.returncode != 0 or not status.stdout.strip():
            return 0
        return len(status.stdout.splitlines())


def commit_if_due(data_dir: Path, interval_minutes: int) -> bool:
    """Create a single batch commit when interval has elapsed and changes exist."""
    if interval_minutes <= 0 or not is_git_available():
        return False
    key = str(data_dir.resolve())
    last_ts = _LAST_COMMIT_TS.get(key, 0.0)
    if (time.time() - last_ts) < interval_minutes * 60:
        return False
    if key not in _DIRTY_DIRS and get_pending_count(data_dir) == 0:
        return False
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    return git_commit(data_dir, f"Auto-backup: {stamp}", force=True)


def get_git_log(data_dir: Path, limit: int = 20) -> list[dict[str, str]]:
    """Return recent commits for the Settings audit trail."""
    if not is_git_available() or not (data_dir / ".git").exists():
        return []
    with _GIT_LOCK:
        res = _run_git(
            data_dir,
            "log",
            f"-n{limit}",
            "--pretty=format:%h\t%s\t%cr",
        )
        if res.returncode != 0 or not res.stdout.strip():
            return []
        commits: list[dict[str, str]] = []
        for line in res.stdout.splitlines():
            parts = line.split("\t", 2)
            if len(parts) == 3:
                commits.append({"hash": parts[0], "message": parts[1], "time": parts[2]})
        return commits
