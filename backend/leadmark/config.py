"""Application configuration backed by ~/.leadmark/leadmark.properties (backward compatible)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from leadmark.services.file_io import atomic_write

REPO_ROOT = Path(__file__).resolve().parents[2]
USER_CONFIG_DIR = Path.home() / ".leadmark"
DEFAULT_PROPERTIES_PATH = USER_CONFIG_DIR / "leadmark.properties"
LEGACY_REPO_PROPERTIES = REPO_ROOT / "drishti.properties"
LOCAL_REPO_PROPERTIES = REPO_ROOT / "leadmark.properties"

DEFAULT_DATA_DIR = "~/leadmark-data"
LEGACY_DATA_DIR = Path.home() / "drishti-data"
DEFAULT_PORT = 9420
DEFAULT_GIT_INTERVAL_MINUTES = 240  # 4 hours (0 = manual commits only)


def _resolve_properties_path() -> Path:
    """Prefer ~/.leadmark/leadmark.properties, falling back to repo-local properties if present."""
    if DEFAULT_PROPERTIES_PATH.exists():
        return DEFAULT_PROPERTIES_PATH
    if LOCAL_REPO_PROPERTIES.exists():
        return LOCAL_REPO_PROPERTIES
    if LEGACY_REPO_PROPERTIES.exists():
        return LEGACY_REPO_PROPERTIES
    return DEFAULT_PROPERTIES_PATH


def _default_data_dir_raw() -> str:
    """Preserve existing ~/drishti-data automatically so renaming causes zero data loss."""
    new_dir = Path(DEFAULT_DATA_DIR).expanduser()
    if not new_dir.exists() and LEGACY_DATA_DIR.exists():
        return "~/drishti-data"
    return DEFAULT_DATA_DIR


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
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "# Leadmark Local Configuration (macOS & Windows compatible)",
        "# Edit here or from the Settings page inside Leadmark.",
        f"data_dir={props.get('data_dir', _default_data_dir_raw())}",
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
    properties_path: Path = DEFAULT_PROPERTIES_PATH


def load_config() -> AppConfig:
    props_path = _resolve_properties_path()
    props = _read_properties(props_path)
    env_dir = (
        os.environ.get("LEADMARK_DATA_DIR", "").strip()
        or os.environ.get("DRISHTI_DATA_DIR", "").strip()
    )
    raw_dir = env_dir or props.get("data_dir", "").strip() or _default_data_dir_raw()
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
        properties_path=props_path,
    )


def update_config(
    *,
    data_dir: str | None = None,
    jira_base_url: str | None = None,
    git_commit_interval_minutes: int | None = None,
) -> AppConfig:
    props_path = _resolve_properties_path()
    props = _read_properties(props_path)
    if data_dir is not None and data_dir.strip():
        props["data_dir"] = data_dir.strip()
    if jira_base_url is not None:
        props["jira_base_url"] = jira_base_url.strip()
    if git_commit_interval_minutes is not None:
        props["git_commit_interval_minutes"] = str(max(0, int(git_commit_interval_minutes)))
    _write_properties(props_path, props)
    return load_config()
