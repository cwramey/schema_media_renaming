"""``delete_replaced_after_days``: off unless asked for, run by the hourly clean-up, logged."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from schema_app.services.fileops import TRASH_DIRNAME, TRASH_MANIFEST


def _replaced(base: Path, days_ago: int) -> Path:
    created = datetime.now() - timedelta(days=days_ago)
    folder = base / f"{created:%Y-%m-%d}" / "120000-abcdef"
    folder.mkdir(parents=True)
    file = folder / "Film.mkv"
    file.write_bytes(b"x" * 2048)
    manifest = {"version": 1, "created": created.isoformat(), "items": [{"original": "/f", "trashed": str(file)}]}
    (folder / TRASH_MANIFEST).write_text(json.dumps(manifest))
    return file


def _prune(env) -> None:
    env.client.portal.call(env.app.state.ctx.watch._prune_trash)


def _set(env, days: int | None):
    settings = env.client.get("/api/settings").json()
    return env.client.put("/api/settings", json={**settings, "delete_replaced_after_days": days})


def test_replaced_files_are_kept_until_asked(env) -> None:
    own = _replaced(env.app.state.ctx.config.trash_dir, 90)
    media = _replaced(env.root / TRASH_DIRNAME, 10)
    assert env.client.get("/api/settings").json()["delete_replaced_after_days"] is None
    _prune(env)
    assert own.exists() and media.exists()
    held = env.client.get("/api/settings/trash").json()
    assert held["files"] == 2 and held["bytes"] == 4096
    oldest = datetime.fromisoformat(held["oldest"])
    assert abs(datetime.now(oldest.tzinfo) - oldest - timedelta(days=90)) < timedelta(hours=2)

    assert _set(env, 30).status_code == 200
    _prune(env)
    assert not own.exists() and media.exists()
    lines = [e["message"] for e in env.client.get("/api/events", params={"category": "fileops"}).json()]
    assert "Deleted 1 replaced file(s) from the trash (2.0 KB): older than 30 day(s)" in lines
    _prune(env)  # nothing left to delete: nothing logged
    assert len([e for e in env.client.get("/api/events", params={"category": "fileops"}).json()
                if "replaced file" in e["message"]]) == 1  # fmt: skip


@pytest.mark.parametrize("days", [0, -1, 4000])
def test_days_must_make_sense(env, days: int) -> None:
    assert _set(env, days).status_code == 422
