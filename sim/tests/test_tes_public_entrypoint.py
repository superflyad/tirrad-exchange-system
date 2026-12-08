"""The hosted API drops root privileges after preparing its mounted volume."""

from __future__ import annotations

import os
from typing import NoReturn

import pytest

from sim.api import entrypoint


def test_entrypoint_prepares_volume_before_starting_api(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[object, ...]] = []
    monkeypatch.setattr(os, "geteuid", lambda: 0, raising=False)
    monkeypatch.setattr(os, "chown", lambda *args: calls.append(("chown", *args)), raising=False)
    monkeypatch.setattr(os, "setgroups", lambda *args: calls.append(("setgroups", *args)), raising=False)
    monkeypatch.setattr(os, "setgid", lambda *args: calls.append(("setgid", *args)), raising=False)
    monkeypatch.setattr(os, "setuid", lambda *args: calls.append(("setuid", *args)), raising=False)

    def stop_exec(program: str, argv: list[str]) -> NoReturn:
        calls.append(("exec", program, argv))
        raise RuntimeError("exec intercepted")

    monkeypatch.setattr(os, "execvp", stop_exec)
    with pytest.raises(RuntimeError, match="exec intercepted"):
        entrypoint.main()

    assert calls[:4] == [
        ("chown", "/data", 10001, 10001),
        ("setgroups", []),
        ("setgid", 10001),
        ("setuid", 10001),
    ]
    assert calls[4][0:2] == ("exec", "python")
    assert "--workers" in calls[4][2]
