"""Answering a Home card: pick a match, choose which copy to keep, put a season back at once."""

from __future__ import annotations

import time
from pathlib import Path

import pytest

from schema_app.services import fileops

REAL_FILEOPS = {name: getattr(fileops, name) for name in ("find_sidecars", "plan_operation", "execute", "undo")}


@pytest.fixture
def real_fileops(fakes, monkeypatch: pytest.MonkeyPatch) -> None:
    for name, fn in REAL_FILEOPS.items():
        monkeypatch.setattr(fileops, name, fn)


def cards(env) -> list[dict]:
    return env.client.get("/api/home").json()["needs_you"]


def act(env, key: str, action: str, **extra):
    return env.client.post("/api/home/actions", json={"key": key, "action": action, **extra})


def history(env, **params) -> list[dict]:
    return env.client.get("/api/history", params=params).json()["entries"]


def _in_library(env, relative: str, content: bytes) -> Path:
    path = env.library / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def _conflict(env, new: bytes = b"new copy") -> tuple[dict, Path, Path]:
    """A film whose name is taken: (job, the file in the library, the new file)."""
    source = env.touch("Film.2010.2160p.mkv", new)
    job = env.create_job(source)
    taken = Path(job["items"][0]["proposed_path"])
    taken.parent.mkdir(parents=True, exist_ok=True)
    taken.write_bytes(b"old")
    env.client.post(f"/api/jobs/{job['id']}/rematch")
    return env.wait(job["id"]), taken, source


# --------------------------------------------------------------------------- which film is this?


def test_a_match_question_offers_its_suggestions(env):
    env.touch("Vague.Movie.2010.mkv")
    env.create_job(env.incoming)
    [card] = cards(env)
    assert card["reason_code"] == "low_confidence" and card["media"] == "movie"
    assert [(o["title"], o["year"], o["kind"]) for o in card["options"]] == [
        ("Vague Movie", 2010, "movie"), ("Vague Movie Alt", 2010, "movie")]  # fmt: skip
    assert card["options"][0]["score"] > card["options"][1]["score"]
    assert card["can_add"] is True and card["can_replace"] is False


def test_a_show_question_names_the_episode(env):
    env.touch("Vague.Show.S02E03.mkv")
    env.create_job(env.incoming)
    [card] = cards(env)
    assert card["media"] == "series"
    assert (card["options"][0]["season"], card["options"][0]["episode"]) == (2, 3)


def test_picking_a_suggestion_moves_the_file(env):
    env.touch("Vague.Movie.2010.mkv")
    job = env.create_job(env.incoming)
    [card] = cards(env)
    other = card["options"][1]
    assert act(env, card["key"], "pick").status_code == 422  # which one?
    assert act(env, card["key"], "pick", candidate_id=other["id"]).json() == {"ok": True}
    item = env.wait(job["id"])["items"][0]
    assert item["status"] == "done" and "Vague Movie Alt (2010)" in item["final_path"]
    assert cards(env) == []
    assert act(env, card["key"], "pick", candidate_id=other["id"]).status_code == 409  # answered already


def test_picking_a_film_you_already_have_asks_which_copy(env):
    env.touch("Vague.Movie.2010.mkv")
    job = env.create_job(env.incoming)
    [card] = cards(env)
    taken = Path(job["items"][0]["proposed_path"])
    taken.parent.mkdir(parents=True, exist_ok=True)
    taken.write_bytes(b"old")
    assert act(env, card["key"], "pick", candidate_id=card["options"][0]["id"]).json() == {"ok": True, "still_asking": True}
    [card] = cards(env)
    assert card["reason_code"] == "conflict" and card["can_replace"] is True and card["options"] == []


def test_answering_several_files_of_one_import_in_a_row(env, monkeypatch):
    """The second answer arrives while the first file is still being moved."""
    for n in range(3):
        env.touch(f"Vague.Movie.{2010 + n}.mkv")
    job = env.create_job(env.incoming)
    real = env.fakes.fileops.execute

    def slow(*args, **kwargs):
        time.sleep(0.2)
        return real(*args, **kwargs)

    monkeypatch.setattr(fileops, "execute", slow)
    for card in cards(env):
        assert act(env, card["key"], "approve").status_code == 200
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        items = env.client.get(f"/api/jobs/{job['id']}").json()["items"]
        if all(i["status"] == "done" for i in items):
            break
        time.sleep(0.05)
    assert [i["status"] for i in items] == ["done"] * 3
    assert env.wait(job["id"])["status"] == "completed"


def test_no_answer_while_the_download_is_still_being_looked_up(env):
    env.touch("Vague.Movie.2010.mkv")
    job = env.create_job(env.incoming)
    from schema_app.models import Job

    with env.ctx.db.session() as session:
        session.get(Job, job["id"]).status = "matching"
    [card] = cards(env)
    response = act(env, card["key"], "approve")
    assert response.status_code == 409 and "still looking up" in response.json()["detail"]
    assert env.client.get(f"/api/items/{card['item_id']}").json()["status"] == "review"  # asked again later


# --------------------------------------------------------------------------- which copy do you want?


def test_compare_shows_both_copies(env, real_fileops):
    _job, taken, source = _conflict(env)
    [card] = cards(env)
    assert card["can_replace"] is True
    both = env.client.get(f"/api/home/compare/{card['item_id']}").json()
    assert both["incoming"] == {"path": str(source), "name": source.name, "size": 8, "resolution": "2160p", "hdr": False}
    assert Path(both["existing"]["path"]) == taken and both["existing"]["size"] == 3
    assert both["existing"]["resolution"] is None  # not in the name, and nothing to read the picture with
    taken.unlink()
    source.unlink()
    assert env.client.get(f"/api/home/compare/{card['item_id']}").json() == {"existing": None, "incoming": None}
    assert env.client.get("/api/home/compare/999999").status_code == 404


def test_use_the_new_one_replaces_and_can_be_undone(env, real_fileops):
    job, taken, source = _conflict(env)
    [card] = cards(env)
    assert act(env, card["key"], "replace").json() == {"ok": True}
    item = env.wait(job["id"])["items"][0]
    assert item["status"] == "done" and "destination_exists" not in item["warnings"]
    assert taken.read_bytes() == b"new copy" and not source.exists()
    [entry] = history(env)
    assert entry["replaced"] is True
    # the setting itself did not change, and the old copy comes back with an undo
    assert env.client.get("/api/settings").json()["conflict_policy"] == "skip"
    assert env.client.post(f"/api/operations/{entry['operation_id']}/undo").status_code == 200
    assert taken.read_bytes() == b"old" and source.read_bytes() == b"new copy"


def test_keep_both_saves_the_new_one_next_to_the_old(env, real_fileops):
    job, taken, source = _conflict(env)
    [card] = cards(env)
    assert act(env, card["key"], "keep_both").status_code == 200
    item = env.wait(job["id"])["items"][0]
    assert item["status"] == "done" and not source.exists()
    assert taken.read_bytes() == b"old"
    assert Path(item["final_path"]) != taken and Path(item["final_path"]).read_bytes() == b"new copy"


def test_keep_the_old_one_leaves_the_download_alone(env, real_fileops):
    _job, taken, source = _conflict(env)
    [card] = cards(env)
    assert act(env, card["key"], "skip").status_code == 200
    assert taken.read_bytes() == b"old" and source.read_bytes() == b"new copy"
    [entry] = history(env, filter="skipped")
    assert entry["can_add"] is True and entry["started_at"] is not None
    # "Add it anyway" from History: the name is still taken, so Home asks again
    assert act(env, entry["key"], "retry").status_code == 200
    env.wait(entry["job_id"])
    [card] = cards(env)
    assert card["can_replace"] is True


# --------------------------------------------------------------------------- history, undo of a season


def _season(env, show: str, *episodes: int) -> list[dict]:
    files = [env.touch(f"{show}.S01E{e:02d}.mkv", f"{show}{e}".encode()) for e in episodes]
    job = env.create_job(*files)
    env.client.post(f"/api/jobs/{job['id']}/execute")
    env.wait(job["id"])
    return history(env, filter="moved")


def test_history_entries_carry_the_season_and_the_steps(env):
    entries = _season(env, "Show", 1, 2)
    assert {(e["show"], e["season"], e["episode"]) for e in entries} == {("Show (2010)", 1, 1), ("Show (2010)", 1, 2)}
    entry = entries[0]
    assert entry["confidence"] == pytest.approx(0.95)
    assert entry["started_at"] <= entry["moved_at"] == entry["ts"]
    [card, _] = env.client.get("/api/home").json()["library"]["recent"]
    assert card["item_id"] == entry["item_id"]


def test_undo_a_season_from_two_imports(env, real_fileops):
    _season(env, "Show", 1, 2)
    _season(env, "Other", 1)
    entries = _season(env, "Show", 3)
    ours = [e for e in entries if e["show"] == "Show (2010)"]
    assert len(ours) == 3
    response = env.client.post("/api/operations/undo", json={"operation_ids": [e["operation_id"] for e in ours]})
    assert response.json() == {"queued": 3}
    for job_id in {e["job_id"] for e in ours}:
        env.wait(job_id)
    assert sorted(p.name for p in env.incoming.rglob("*.mkv")) == ["Show.S01E01.mkv", "Show.S01E02.mkv", "Show.S01E03.mkv"]
    assert [e["show"] for e in history(env, filter="moved")] == ["Other (2010)"]
    undone = history(env, filter="undone")
    assert len(undone) == 3 and all(e["can_add"] and e["ts"] >= e["moved_at"] for e in undone)
    again = env.client.post("/api/operations/undo", json={"operation_ids": [e["operation_id"] for e in ours]})
    assert again.status_code == 409  # already put back
    assert cards(env) == []  # their own doing: not a question

    # "Add it again"
    assert act(env, f"item:{undone[0]['item_id']}", "retry").json() == {"ok": True}
    env.wait(undone[0]["job_id"])
    assert len(history(env, filter="moved")) == 2
    assert len([e for e in history(env, filter="undone") if e["can_add"]]) == 2


def test_an_answer_after_an_undo_is_asked_when_the_name_is_taken(env, real_fileops):
    [entry] = _season(env, "Show", 1)
    env.client.post(f"/api/operations/{entry['operation_id']}/undo")
    _in_library(env, str(Path(entry["destination"]).relative_to(env.library)), b"another copy")
    assert act(env, f"item:{entry['item_id']}", "retry").status_code == 200
    env.wait(entry["job_id"])
    [card] = cards(env)  # not hidden as "undone" any more
    assert card["can_replace"] is True
