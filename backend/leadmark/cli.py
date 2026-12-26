"""CLI entry point for Leadmark (`leadmark`)."""

from __future__ import annotations

import argparse
import os
import socket
import threading
import time
import webbrowser

import uvicorn

from leadmark.config import load_config
from leadmark.services import store

HOST = os.environ.get("LEADMARK_HOST", "127.0.0.1")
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


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="leadmark",
        description="Local-first Markdown + YAML + Git work hub for managers and leads.",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Run in an isolated demo sandbox pre-populated with sample data (never touches your real workspace).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=None,
        help="Port to bind the local server to (default: auto-select starting at 9420).",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not automatically open the browser on startup.",
    )
    args = parser.parse_args(argv)

    if args.demo:
        os.environ["LEADMARK_DEMO"] = "1"
        cfg = load_config()
        store.ensure_workspace(cfg.data_dir)
        if not store.list_tasks(cfg.data_dir) and not store.list_people(cfg.data_dir):
            store.seed_sample_data(cfg.data_dir)

    env_port = os.environ.get("LEADMARK_PORT", "").strip()
    if args.port is not None:
        port = args.port
    elif env_port:
        port = int(env_port)
    else:
        port = _pick_port(HOST, DEFAULT_PORT)
    url = f"http://{HOST}:{port}"

    no_browser = args.no_browser or os.environ.get("LEADMARK_NO_BROWSER", "").lower() in ("1", "true", "yes")
    if not no_browser:
        threading.Thread(target=_open_browser_later, args=(url,), daemon=True).start()

    if args.demo:
        cfg = load_config()
        print(f"Starting Leadmark in DEMO mode at {url} ...")
        print(f"Sample sandbox: {cfg.data_dir} (your real workspace is untouched)")
    else:
        print(f"Starting Leadmark at {url} ...")
    uvicorn.run("leadmark.main:app", host=HOST, port=port)


if __name__ == "__main__":
    main()
