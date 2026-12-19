"""Thread-safe local Git auto-versioning (gracefully handles missing git)."""

from __future__ import annotations

import shutil
import subprocess
import threading
from pathlib import Path

from app.services.file_io import atomic_write

_GIT_LOCK = threading.Lock()


def is_git_available() -> bool:
    return shutil.which("git") is not None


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
    """Ensure local .git and LF .gitattributes exist inside data_dir."""
    if not is_git_available():
        return False
    with _GIT_LOCK:
        data_dir.mkdir(parents=True, exist_ok=True)
        git_dir = data_dir / ".git"
        if not git_dir.exists():
            _run_git(data_dir, "init")
            _run_git(data_dir, "config", "user.name", "Drishti Local")
            _run_git(data_dir, "config", "user.email", "drishti@local")
            _run_git(data_dir, "config", "core.autocrlf", "false")
        gitattributes = data_dir / ".gitattributes"
        if not gitattributes.exists():
            atomic_write(gitattributes, "* text=auto eol=lf\n")
        return git_dir.exists()


def git_commit(data_dir: Path, message: str) -> bool:
    """Stage all changes and commit locally. Returns True if a commit was created."""
    if not is_git_available():
        return False
    ensure_git_repo(data_dir)
    with _GIT_LOCK:
        _run_git(data_dir, "add", "-A")
        status = _run_git(data_dir, "status", "--porcelain")
        if not status.stdout.strip():
            return False
        res = _run_git(data_dir, "commit", "-m", message)
        if res.returncode != 0:
            # Ensure local author identity is configured even on fresh machines
            _run_git(data_dir, "config", "user.name", "Drishti Local")
            _run_git(data_dir, "config", "user.email", "drishti@local")
            res = _run_git(data_dir, "commit", "-m", message)
        return res.returncode == 0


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
