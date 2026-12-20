"""Cross-platform launcher for Drishti — Local Work Hub (macOS & Windows)."""

from __future__ import annotations

import os
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
HOST = os.environ.get("DRISHTI_HOST", "127.0.0.1")
PORT = int(os.environ.get("DRISHTI_PORT", "8765"))
URL = f"http://{HOST}:{PORT}"


def _open_browser_later() -> None:
    time.sleep(1.2)
    webbrowser.open(URL)


def main() -> None:
    sys.path.insert(0, str(BACKEND_DIR))
    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if not dist_index.exists():
        print("Frontend build not found at frontend/dist/.")
        print("Run: cd frontend && npm install && npm run build")

    if os.environ.get("DRISHTI_NO_BROWSER", "").lower() not in ("1", "true", "yes"):
        threading.Thread(target=_open_browser_later, daemon=True).start()

    import uvicorn

    print(f"Starting Drishti at {URL} ...")
    uvicorn.run("app.main:app", host=HOST, port=PORT, app_dir=str(BACKEND_DIR))


if __name__ == "__main__":
    main()
