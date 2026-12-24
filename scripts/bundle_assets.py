from __future__ import annotations

import shutil
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "frontend" / "dist"
PACKAGE = ROOT / "backend" / "leadmark"
DESTINATION = PACKAGE / "static"


def main() -> None:
    if not (SOURCE / "index.html").is_file():
        raise SystemExit(f"Frontend build not found at {SOURCE}; run npm run build first.")

    with tempfile.TemporaryDirectory(dir=PACKAGE, prefix=".static-build-") as temp_dir:
        staging = Path(temp_dir) / "static"
        shutil.copytree(SOURCE, staging)

        if DESTINATION.exists():
            shutil.rmtree(DESTINATION)
        staging.replace(DESTINATION)
    print(f"Bundled frontend assets into {DESTINATION}")


if __name__ == "__main__":
    main()
