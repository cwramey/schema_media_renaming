"""Quality in file names ("Film (2010) [1080p x265 DDP].mkv"), driven through the API with the real
parser and file operations: which copies count as the same film."""

from __future__ import annotations

from pathlib import Path

import pytest

from schema_app.core import parser
from schema_app.core.format import get_preset
from schema_app.domain import ProbeInfo
from schema_app.services import fileops, probe

REAL_FILEOPS = {name: getattr(fileops, name) for name in ("find_sidecars", "plan_operation", "execute", "undo")}
REAL_PARSE = parser.parse
SIZES = {"2160p": (3840, 2160), "1080p": (1920, 1080), "720p": (1280, 720)}


def _probe(path, **_kwargs) -> ProbeInfo:
    """What mediainfo would say: the test files hold "<resolution> <video codec> <audio codec>"."""
    resolution, video, audio = Path(path).read_text().split()[:3]
    width, height = SIZES[resolution]
    return ProbeInfo(width=width, height=height, video_codec=video, audio_codec=audio, audio_channels="5.1")


@pytest.fixture
def tagged(env, monkeypatch: pytest.MonkeyPatch):
    for name, fn in REAL_FILEOPS.items():
        monkeypatch.setattr(fileops, name, fn)
    monkeypatch.setattr(parser, "parse", REAL_PARSE)
    monkeypatch.setattr(probe, "available", lambda: "mediainfo")
    monkeypatch.setattr(probe, "probe", _probe)
    preset = get_preset("default-movie")
    body = {"name": "Films", "kind": "movie", "expression": preset.expression_with_quality, "is_default": True}
    assert env.client.post("/api/formats", json=body).status_code == 201
    return env


def _run(env, *paths, **extra) -> dict:
    job = env.create_job(*paths, **extra)
    env.client.post(f"/api/jobs/{job['id']}/execute", json={"mode": "move"})
    return env.wait(job["id"])


def _films(env) -> list[str]:
    return sorted(p.name for p in (env.library / "Movies").rglob("*.*") if p.is_file())


def test_the_name_says_what_the_file_holds(tagged) -> None:
    """Read from the file, not from the download's name."""
    _run(tagged, tagged.touch("Film.2010.720p.mkv", b"1080p x265 DDP"))
    assert _films(tagged) == ["Film (2010) [1080p x265 DDP].mkv"]


def test_a_title_picked_by_hand_gets_the_tag_too(tagged) -> None:
    """Nothing matched, so the file wasn't read until the title was picked."""
    [item] = tagged.create_job(tagged.touch("Unknown.2010.mkv", b"1080p x265 DDP"))["items"]
    assert "no_match" in item["warnings"] and item["proposed_path"] is None
    picked = tagged.client.patch(f"/api/items/{item['id']}", json={"selected_candidate_id": "tmdb:movie:777"}).json()
    assert Path(picked["proposed_path"]).name == "Picked Movie (2001) [1080p x265 DDP].mkv"


def test_a_later_copy_in_another_quality_still_asks(tagged) -> None:
    _run(tagged, tagged.touch("a/Film.2010.mkv", b"1080p x264 AC3"))
    job = _run(tagged, tagged.touch("b/Film.2010.mkv", b"2160p x265 TrueHD"))
    [item] = job["items"]
    assert item["status"] == "review" and "destination_exists" in item["warnings"]
    assert _films(tagged) == ["Film (2010) [1080p x264 AC3].mkv"]

    compare = tagged.client.get(f"/api/home/compare/{item['id']}").json()
    assert [compare[side]["resolution"] for side in ("existing", "incoming")] == ["1080p", "2160p"]


@pytest.mark.parametrize(
    ("new", "kept"),
    [
        (b"2160p x265 TrueHD", "Film (2010) [2160p x265 TrueHD].mkv"),
        (b"720p x264 AAC", "Film (2010) [1080p x264 AC3].mkv"),
    ],
)
def test_keep_the_better_one_compares_across_tags(tagged, new: bytes, kept: str) -> None:
    tagged.settings(conflict_policy="upgrade")
    _run(tagged, tagged.touch("a/Film.2010.mkv", b"1080p x264 AC3"))
    _run(tagged, tagged.touch("b/Film.2010.mkv", new))
    assert _films(tagged) == [kept]


@pytest.mark.parametrize("policy", ["skip", "overwrite", "upgrade", "index"])
def test_two_resolutions_in_one_batch_are_both_kept(tagged, policy: str) -> None:
    """As without tags, where they are told apart by " - 1080p" / " - 2160p"."""
    tagged.settings(conflict_policy=policy)
    tagged.touch("a/Film.2010.mkv", b"1080p x264 AC3")
    tagged.touch("b/Film.2010.mkv", b"2160p x265 TrueHD")
    job = _run(tagged, tagged.incoming)
    assert [i["status"] for i in job["items"]] == ["done", "done"]
    assert _films(tagged) == ["Film (2010) [1080p x264 AC3].mkv", "Film (2010) [2160p x265 TrueHD].mkv"]


def test_two_copies_in_one_resolution_are_a_duplicate(tagged) -> None:
    tagged.touch("a/Film.2010.mkv", b"1080p x264 AC3")
    tagged.touch("b/Film.2010.mkv", b"1080p x265 AAC")
    job = tagged.create_job(tagged.incoming)
    assert [i["status"] for i in job["items"]] == ["review", "review"]
    assert all("duplicate_in_batch" in i["warnings"] for i in job["items"])


def test_a_film_already_in_the_library_gets_its_tag(tagged) -> None:
    folder = tagged.library / "Movies" / "Film (2010)"
    folder.mkdir(parents=True)
    (folder / "Film (2010).mkv").write_bytes(b"2160p x265 DTS-X")
    (folder / "Film (2010).en.srt").write_bytes(b"subtitle")
    job = _run(tagged, folder)
    assert job["items"][0]["status"] == "done"
    assert _films(tagged) == ["Film (2010) [2160p x265 DTS-X].en.srt", "Film (2010) [2160p x265 DTS-X].mkv"]
    again = tagged.create_job(folder)
    assert "already_in_place" in again["items"][0]["warnings"]


def test_files_moved_before_the_switch_can_get_their_tag(tagged) -> None:
    """Turning it on renames nothing by itself; adding the library folder does, also for Schema's own files."""
    preset = get_preset("default-movie")
    rule = next(f for f in tagged.client.get("/api/formats").json() if f["name"] == "Films")

    def use(expression: str) -> None:
        body = {"name": "Films", "kind": "movie", "expression": expression, "is_default": True}
        assert tagged.client.put(f"/api/formats/{rule['id']}", json=body).status_code == 200

    use(preset.expression)
    tagged.touch("a/Film.2010.mkv", b"1080p x264 AC3")
    tagged.touch("b/Other.2012.mkv", b"2160p x265 TrueHD")
    _run(tagged, tagged.incoming)
    assert _films(tagged) == ["Film (2010).mkv", "Other (2012).mkv"]

    use(preset.expression_with_quality)
    job = _run(tagged, tagged.library / "Movies")
    assert [i["status"] for i in job["items"]] == ["done", "done"]
    assert _films(tagged) == ["Film (2010) [1080p x264 AC3].mkv", "Other (2012) [2160p x265 TrueHD].mkv"]

    assert tagged.client.post(f"/api/jobs/{job['id']}/undo").status_code in {200, 202}
    tagged.wait(job["id"])
    assert _films(tagged) == ["Film (2010).mkv", "Other (2012).mkv"]
