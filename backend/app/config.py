"""Application configuration backed by drishti.properties (Mac & Windows safe)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from app.services.file_io import atomic_write

REPO_ROOT = Path(__file__).resolve().parents[2]
PROPERTIES_PATH = REPO_ROOT / "drishti.properties"
DEFAULT_DATA_DIR = "~/drishti-data"
DEFAULT_PORT = 9420
DEFAULT_GIT_INTERVAL_MINUTES = 240  # 4 hours (0 = manual commits only)


def _read_properties(path: Path) -> dict[str, str]:
    props: dict[str, str] = {}
    if not path.exists():
        return props
    for raw_line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        props[key.strip()] = value.strip()
    return props


def _write_properties(path: Path, props: dict[str, str]) -> None:
    lines = [
        "# Drishti Local Configuration (macOS & Windows compatible)",
        "# Edit here or from the Settings page inside Drishti.",
        f"data_dir={props.get('data_dir', DEFAULT_DATA_DIR)}",
        f"jira_base_url={props.get('jira_base_url', '')}",
        f"git_commit_interval_minutes={props.get('git_commit_interval_minutes', str(DEFAULT_GIT_INTERVAL_MINUTES))}",
        "",
    ]
    atomic_write(path, "\n".join(lines))


@dataclass
class AppConfig:
    data_dir_raw: str
    data_dir: Path
    jira_base_url: str
    git_commit_interval_minutes: int = DEFAULT_GIT_INTERVAL_MINUTES
    properties_path: Path = PROPERTIES_PATH


def load_config() -> AppConfig:
    props = _read_properties(PROPERTIES_PATH)
    env_dir = os.environ.get("DRISHTI_DATA_DIR", "").strip()
    raw_dir = env_dir or props.get("data_dir", "").strip() or DEFAULT_DATA_DIR
    resolved_dir = Path(raw_dir).expanduser().resolve()
    jira_base_url = props.get("jira_base_url", "").strip()
    raw_interval = props.get("git_commit_interval_minutes", "").strip()
    try:
        interval = max(0, int(raw_interval)) if raw_interval else DEFAULT_GIT_INTERVAL_MINUTES
    except ValueError:
        interval = DEFAULT_GIT_INTERVAL_MINUTES
    return AppConfig(
        data_dir_raw=raw_dir,
        data_dir=resolved_dir,
        jira_base_url=jira_base_url,
        git_commit_interval_minutes=interval,
        properties_path=PROPERTIES_PATH,
    )


def update_config(
    *,
    data_dir: str | None = None,
    jira_base_url: str | None = None,
    git_commit_interval_minutes: int | None = None,
) -> AppConfig:
    props = _read_properties(PROPERTIES_PATH)
    if data_dir is not None and data_dir.strip():
        props["data_dir"] = data_dir.strip()
    if jira_base_url is not None:
        props["jira_base_url"] = jira_base_url.strip()
    if git_commit_interval_minutes is not None:
        props["git_commit_interval_minutes"] = str(max(0, int(git_commit_interval_minutes)))
    _write_properties(PROPERTIES_PATH, props)
    return load_config()
