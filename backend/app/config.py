"""Application configuration backed by drishti.properties (Mac & Windows safe)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from app.services.file_io import atomic_write

REPO_ROOT = Path(__file__).resolve().parents[2]
PROPERTIES_PATH = REPO_ROOT / "drishti.properties"
DEFAULT_DATA_DIR = "~/drishti-data"
DEFAULT_PORT = 8765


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
        "",
    ]
    atomic_write(path, "\n".join(lines))


@dataclass
class AppConfig:
    data_dir_raw: str
    data_dir: Path
    jira_base_url: str
    properties_path: Path = PROPERTIES_PATH


def load_config() -> AppConfig:
    props = _read_properties(PROPERTIES_PATH)
    env_dir = os.environ.get("DRISHTI_DATA_DIR", "").strip()
    raw_dir = env_dir or props.get("data_dir", "").strip() or DEFAULT_DATA_DIR
    resolved_dir = Path(raw_dir).expanduser().resolve()
    jira_base_url = props.get("jira_base_url", "").strip()
    return AppConfig(
        data_dir_raw=raw_dir,
        data_dir=resolved_dir,
        jira_base_url=jira_base_url,
        properties_path=PROPERTIES_PATH,
    )


def update_config(
    *,
    data_dir: str | None = None,
    jira_base_url: str | None = None,
) -> AppConfig:
    props = _read_properties(PROPERTIES_PATH)
    if data_dir is not None and data_dir.strip():
        props["data_dir"] = data_dir.strip()
    if jira_base_url is not None:
        props["jira_base_url"] = jira_base_url.strip()
    _write_properties(PROPERTIES_PATH, props)
    return load_config()
