"""Cross-platform launcher wrapper for Leadmark (delegates to leadmark.cli:main)."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"


def main() -> None:
    sys.path.insert(0, str(BACKEND_DIR))
    from leadmark.cli import main as cli_main

    cli_main()


if __name__ == "__main__":
    main()
