"""Cross-platform launcher for Drishti — Local Work Hub (macOS & Windows)."""

from __future__ import annotations

import os
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
HOST = os.environ.get("DRISHTI_HOST", "127.0.0.1")
DEFAULT_PORT = 9420


def _pick_port(host: str, preferred: int) -> int:
    for port in range(preferred, preferred + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex((host, port)) != 0:
                return port
    return preferred


def _open_browser_later(url: str) -> None:
    time.sleep(1.2)
    webbrowser.open(url)


def main() -> None:
    sys.path.insert(0, str(BACKEND_DIR))
    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if not dist_index.exists():
        print("Frontend build not found at frontend/dist/.")
        print("Run: cd frontend && npm install && npm run build")

    env_port = os.environ.get("DRISHTI_PORT", "").strip()
    port = int(env_port) if env_port else _pick_port(HOST, DEFAULT_PORT)
    url = f"http://{HOST}:{port}"

    if os.environ.get("DRISHTI_NO_BROWSER", "").lower() not in ("1", "true", "yes"):
        threading.Thread(target=_open_browser_later, args=(url,), daemon=True).start()

    import uvicorn

    print(f"Starting Drishti at {url} ...")
    uvicorn.run("app.main:app", host=HOST, port=port, app_dir=str(BACKEND_DIR))


if __name__ == "__main__":
    main()
