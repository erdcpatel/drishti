"""CLI entry point for Leadmark (`leadmark`)."""

from __future__ import annotations

import os
import socket
import threading
import time
import webbrowser

import uvicorn

HOST = os.environ.get("LEADMARK_HOST", os.environ.get("DRISHTI_HOST", "127.0.0.1"))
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
    env_port = os.environ.get("LEADMARK_PORT", os.environ.get("DRISHTI_PORT", "")).strip()
    port = int(env_port) if env_port else _pick_port(HOST, DEFAULT_PORT)
    url = f"http://{HOST}:{port}"

    no_browser = os.environ.get("LEADMARK_NO_BROWSER", os.environ.get("DRISHTI_NO_BROWSER", ""))
    if no_browser.lower() not in ("1", "true", "yes"):
        threading.Thread(target=_open_browser_later, args=(url,), daemon=True).start()

    print(f"Starting Leadmark at {url} ...")
    uvicorn.run("leadmark.main:app", host=HOST, port=port)


if __name__ == "__main__":
    main()
