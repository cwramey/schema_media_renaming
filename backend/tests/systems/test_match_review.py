"""Matches that need a person: which ones wait for review, and what picking one by hand clears."""

from __future__ import annotations

from datetime import date

import pytest

from schema_app.core.pipeline import _episode_key
from schema_app.domain import EpisodeInfo


@pytest.mark.parametrize(("warning", "home_text"), [
    ("episode_unlisted", "doesn't list an episode for this date yet"),
    ("id_mismatch", "belongs to another title"),
])  # fmt: skip
def test_confident_match_with_a_doubt_waits_for_review(env, monkeypatch, warning: str, home_text: str) -> None:
    real = env.fakes.matcher._result
    monkeypatch.setattr(env.fakes.matcher, "_result",
                        lambda p, h: real(p, h).model_copy(update={"confidence": 1.0, "warnings": [warning]}))  # fmt: skip
    job = env.create_job(env.touch("Show.S01E01.mkv"), auto_execute=True)
    [item] = job["items"]
    assert item["status"] == "review" and warning in item["warnings"] and item["proposed_path"]
    [card] = env.client.get("/api/home").json()["needs_you"]
    assert home_text in card["reason"]
    # Picking the match by hand settles the doubt.
    picked = env.client.patch(f"/api/items/{item['id']}", json={"selected_candidate_id": item["selected_candidate_id"]})
    assert picked.status_code == 200, picked.text
    assert picked.json()["status"] == "approved" and warning not in picked.json()["warnings"]


def test_picked_show_without_an_episode_waits_for_review(env, monkeypatch) -> None:
    """The name would end in "Picked Show -.mkv": never approve that on its own."""
    real = env.fakes.matcher.resolve

    async def no_episode(*args, **kwargs):
        return (await real(*args, **kwargs)).model_copy(update={"episodes": []})

    monkeypatch.setattr(env.fakes.matcher, "resolve", no_episode)
    job = env.create_job(env.touch("Unknown.Show.S01E01.mkv"))
    [item] = job["items"]
    url = f"/api/items/{item['id']}"
    picked = env.client.patch(url, json={"selected_candidate_id": "fake:series:42"}).json()
    assert picked["status"] == "review" and "episode_not_found" in picked["warnings"]
    # A name typed by hand is fine.
    typed = env.client.patch(url, json={"proposed_path": "Picked Show/Bonus.mkv"}).json()
    assert typed["status"] != "error" and typed["proposed_path"].endswith("Bonus.mkv")


def test_unnumbered_episodes_are_told_apart_by_date() -> None:
    ref = {"provider": "fake", "id": "1"}
    first, second = (EpisodeInfo(series_ref=ref, season=6, air_date=date(2024, 3, d)) for d in (6, 7))
    keys = [_episode_key(e.season, e.episode, e.absolute, e.air_date) for e in (first, second)]
    assert keys[0] != keys[1]
    assert keys[0] == _episode_key(6, None, None, "2024-03-06")  # as read back from the database
    assert _episode_key(1, 2, None, date(2024, 3, 6)) == (1, 2, None)
