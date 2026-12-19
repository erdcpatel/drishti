"""Cross-platform atomic UTF-8 (LF) file I/O and safe YAML frontmatter helpers."""

from __future__ import annotations

import os
import re
import tempfile
import time
from pathlib import Path
from typing import Any

import frontmatter


def slugify(text: str, fallback: str = "item") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:60].strip("-") or fallback


def atomic_write(path: Path, content: str, retries: int = 5) -> None:
    """Atomically write UTF-8 text with LF newlines (handles Windows file locks)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    normalized = content.replace("\r\n", "\n").replace("\r", "\n")

    fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(normalized)
            handle.flush()
            os.fsync(handle.fileno())

        last_err: Exception | None = None
        for attempt in range(retries):
            try:
                os.replace(tmp_path, path)
                return
            except PermissionError as exc:
                last_err = exc
                time.sleep(0.05 * (attempt + 1))
        if last_err is not None:
            raise last_err
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def read_markdown(path: Path) -> tuple[dict[str, Any], str]:
    """Read a Markdown file with YAML frontmatter; normalizes line endings to LF."""
    raw = path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
    post = frontmatter.loads(raw)
    return dict(post.metadata), post.content.strip()


def write_markdown(path: Path, metadata: dict[str, Any], body: str) -> None:
    """Write a Markdown file with YAML frontmatter atomically."""
    post = frontmatter.Post(body.strip() + "\n", **metadata)
    serialized = frontmatter.dumps(post)
    if not serialized.endswith("\n"):
        serialized += "\n"
    atomic_write(path, serialized)
