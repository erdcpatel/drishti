from __future__ import annotations

import os
import socket
import subprocess
import sys
import tempfile
import time
from importlib.metadata import entry_points
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="leadmark-package-smoke-") as data_dir:
        os.environ["LEADMARK_DATA_DIR"] = data_dir

        from fastapi.testclient import TestClient

        import leadmark
        from leadmark.main import app

        package = Path(leadmark.__file__).resolve().parent
        index = package / "static" / "index.html"
        assert index.is_file(), f"Packaged frontend is missing: {index}"
        assert any(
            entry.name == "leadmark" and entry.value == "leadmark.cli:main"
            for entry in entry_points(group="console_scripts")
        ), "The leadmark command-line entry point is missing."

        with TestClient(app) as client:
            response = client.get("/")
            assert response.status_code == 200
            assert '<div id="root">' in response.text

            assets = list((package / "static" / "assets").glob("*"))
            assert assets, "Packaged frontend assets are missing."
            asset_response = client.get(f"/assets/{assets[0].name}")
            assert asset_response.status_code == 200

    smoke_cli()


def smoke_cli() -> None:
    with tempfile.TemporaryDirectory(prefix="leadmark-cli-smoke-") as data_dir:
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]

        env = os.environ.copy()
        env.update(
            LEADMARK_DATA_DIR=data_dir,
            LEADMARK_NO_BROWSER="1",
            LEADMARK_PORT=str(port),
        )
        command = Path(sys.executable).with_name("leadmark")
        process = subprocess.Popen(
            [str(command)],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            deadline = time.monotonic() + 15
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("The installed leadmark command exited before starting.")
                try:
                    with urlopen(f"http://127.0.0.1:{port}/", timeout=1) as response:
                        assert response.status == 200
                        assert '<div id="root">' in response.read().decode("utf-8")
                        return
                except (URLError, TimeoutError):
                    time.sleep(0.25)
            raise TimeoutError("The installed leadmark command did not start in time.")
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    main()
