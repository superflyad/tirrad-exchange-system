"""Prepare a mounted SQLite volume, then start the public API without root privileges."""

from __future__ import annotations

import os

_TES_UID = 10001
_TES_GID = 10001
_DATA_DIR = "/data"


def main() -> None:
    """Give the mounted data directory to TES and execute one API worker."""

    if os.geteuid() == 0:
        os.chown(_DATA_DIR, _TES_UID, _TES_GID)
        os.setgroups([])
        os.setgid(_TES_GID)
        os.setuid(_TES_UID)
    os.execvp(
        "python",
        ["python", "-m", "uvicorn", "sim.api.app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"],
    )


if __name__ == "__main__":
    main()
