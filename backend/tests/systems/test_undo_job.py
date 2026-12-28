"""POST /api/jobs/{id}/undo: put back everything a job renamed, with the real file operations."""

from __future__ import annotations

import threading
from pathlib import Path

import pytest

from schema_app.services import fileops

REAL_FILEOPS = {name: getattr(fileops, name) for name in ("find_sidecars", "plan_operation", "execute", "undo")}


@pytest.fixture
def real_fileops(fakes, monkeypatch: pytest.MonkeyPatch) -> None:
    for name, fn in REAL_FILEOPS.items():
        monkeypatch.setattr(fileops, name, fn)


def _tree(root: Path) -> dict[str, bytes]:
    return {str(p.relative_to(root)): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}


def _run(env, *files: Path, mode: str = "move") -> dict:
    job = env.create_job(*files)
    response = env.client.post(f"/api/jobs/{job['id']}/execute", json={"mode": mode})
    assert response.status_code == 200, response.text
    job = env.wait(job["id"])
    return job


def _undo(env, job: dict) -> dict:
    response = env.client.post(f"/api/jobs/{job['id']}/undo")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "undoing"
    return env.wait(job["id"])


def _films(env, *names: str) -> list[Path]:
    files = [env.touch(name) for name in names]
    for file in files:
        file.write_bytes(file.name.encode())
    return files


def test_undo_puts_every_file_back(env, real_fileops) -> None:
    files = _films(env, "Alpha.2001.mkv", "Beta.2002.mkv", "Gamma.2003.mkv")
    before = _tree(env.incoming)
    job = _run(env, *files)
    assert job["counts"] == {"done": 3} and _tree(env.incoming) == {}
    job = _undo(env, job)
    assert _tree(env.incoming) == before
    assert not any(p.is_file() for p in env.library.rglob("*"))
    assert job["status"] == "review" and job["counts"] == {"review": 3} and job["error"] is None
    assert all("undone" in i["warnings"] for i in job["items"])
    assert {o["status"] for o in env.client.get("/api/operations").json()} == {"undone"}
    # One line for the whole job, not one per file.
    lines = [e["message"] for e in env.client.get("/api/events", params={"category": "fileops"}).json()]
    assert [m for m in lines if "ndid" in m] == [f"Job #{job['id']}: undid 3 of 3 rename(s)"]
    assert env.client.post(f"/api/jobs/{job['id']}/undo").status_code == 409  # nothing left to undo


def test_undo_reports_files_that_cannot_go_back(env, real_fileops) -> None:
    files = _films(env, "Alpha.2001.mkv", "Beta.2002.mkv")
    job = _run(env, *files)
    files[0].write_bytes(b"something else is here now")
    job = _undo(env, job)
    assert files[0].read_bytes() == b"something else is here now" and files[1].read_bytes() == b"Beta.2002.mkv"
    assert job["counts"] == {"done": 1, "review": 1}
    assert job["error"].startswith("1 file(s) could not be put back (Alpha")
    # Once the way is clear, the same button finishes the rest and clears the message.
    files[0].unlink()
    job = _undo(env, job)
    assert files[0].read_bytes() == b"Alpha.2001.mkv"
    assert job["counts"] == {"review": 2} and job["error"] is None


def test_undo_leaves_dry_runs_and_other_jobs_alone(env, real_fileops) -> None:
    [alpha] = _films(env, "Alpha.2001.mkv")
    [beta] = _films(env, "Beta.2002.mkv")
    kept = _run(env, beta)
    job = _run(env, alpha, mode="test")
    assert env.client.post(f"/api/jobs/{job['id']}/undo").status_code == 409
    assert env.client.post(f"/api/jobs/{kept['id']}/execute").status_code == 409
    assert not beta.exists() and alpha.exists()
    assert env.client.post("/api/jobs/999/undo").status_code == 404


def test_undo_can_be_stopped_and_blocks_other_actions(env, real_fileops, monkeypatch: pytest.MonkeyPatch) -> None:
    files = _films(env, "Alpha.2001.mkv", "Beta.2002.mkv", "Gamma.2003.mkv")
    job = _run(env, *files)
    url = f"/api/jobs/{job['id']}"
    started, release = threading.Event(), threading.Event()

    def slow(*args, **kwargs):
        started.set()
        assert release.wait(10)
        return REAL_FILEOPS["undo"](*args, **kwargs)

    monkeypatch.setattr(fileops, "undo", slow)
    assert env.client.post(f"{url}/undo").json()["status"] == "undoing"
    try:
        assert started.wait(10)
        assert env.client.post(f"{url}/undo").status_code == 409
        assert env.client.post(f"{url}/execute").status_code == 409
        assert env.client.delete(url).status_code == 409
        op = env.client.get("/api/operations").json()[-1]
        assert env.client.post(f"/api/operations/{op['id']}/undo").status_code == 409
        assert env.client.get("/api/home").json()["renaming"] == []
        assert env.client.post(f"{url}/cancel").json()["status"] == "undoing"
    finally:
        release.set()
    job = env.wait(job["id"])
    assert job["status"] == "review" and job["counts"] == {"done": 2, "review": 1}
    assert [f.exists() for f in files] == [False, False, True]  # newest first, then stopped


def test_undo_restores_the_files_it_replaced(env, real_fileops) -> None:
    env.settings(conflict_policy="overwrite")
    [first] = _films(env, "one/Alpha.2001.mkv")
    first.write_bytes(b"first copy")
    old = _run(env, first)
    [second] = _films(env, "two/Alpha.2001.mkv")
    second.write_bytes(b"second copy")
    new = _run(env, second)
    target = Path(old["items"][0]["final_path"])
    assert target.read_bytes() == b"second copy"
    _undo(env, new)
    assert second.read_bytes() == b"second copy" and target.read_bytes() == b"first copy"


def test_interrupted_undo_can_be_continued(env, real_fileops) -> None:
    """Schema stopped half way: the job must not stay "undoing" for ever."""
    from schema_app.models import Job

    files = _films(env, "Alpha.2001.mkv")
    job = _run(env, *files)
    ctx = env.app.state.ctx
    with ctx.db.session() as session:
        session.get(Job, job["id"]).status = "undoing"
    ctx.pipeline._recover_sync()
    assert env.client.get(f"/api/jobs/{job['id']}").json()["status"] == "completed"
    assert _undo(env, job)["counts"] == {"review": 1} and files[0].exists()
