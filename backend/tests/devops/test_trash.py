"""The trash: only files Schema replaced, only once they are old enough, never through a link."""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from schema_app.domain import ConflictPolicy, RenameMode
from schema_app.services import fileops, release, trash
from schema_app.services.fileops import TRASH_DIRNAME, TRASH_MANIFEST

# Linux / macOS run both the directory-handle code and the path fallback Windows uses.
MODES = [False, True] if release._FD_MODE else [False]
THEN = datetime(2026, 3, 1, 12, 0, 0)
MONTH = timedelta(days=30)
LATER = THEN + timedelta(days=31)


@pytest.fixture(params=MODES, ids=lambda fd: "fd" if fd else "path", autouse=True)
def mode(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> bool:
    monkeypatch.setattr(release, "_FD_MODE", request.param)
    return request.param


def _link_dir(link: Path, target: Path) -> None:
    """A directory symlink, or on Windows a junction (needs no privilege)."""
    if os.name == "nt":
        import _winapi  # type: ignore[import-not-found]

        _winapi.CreateJunction(str(target), str(link))
    else:
        os.symlink(target, link, target_is_directory=True)


def _slot(base: Path, name: str = "120000-abcdef", *, created: datetime = THEN, day: str | None = None,
          files: tuple[str, ...] = ("Film.mkv",), listed: tuple[str, ...] | None = None) -> Path:  # fmt: skip
    folder = base / (day or f"{created:%Y-%m-%d}") / name
    folder.mkdir(parents=True)
    for file in files:
        (folder / file).write_bytes(b"x" * 10)
    items = [{"original": f"/library/{f}", "trashed": str(folder / f)} for f in (files if listed is None else listed)]
    (folder / TRASH_MANIFEST).write_text(json.dumps({"version": 1, "created": created.isoformat(), "items": items}))
    return folder


def test_deletes_old_replaced_files_only(tmp_path: Path) -> None:
    base = tmp_path / TRASH_DIRNAME
    old = _slot(base, files=("Film.mkv", "Film.en.srt"))
    recent = _slot(base, created=LATER - timedelta(days=29))
    places = trash.places(tmp_path / "data" / "trash", [str(tmp_path)])
    held = trash.summary(places)
    assert (held.files, held.bytes, held.oldest) == (3, 30, THEN)
    assert trash.prune(places, MONTH, now=THEN + timedelta(days=29)).files == 0 and old.exists()
    gone = trash.prune(places, MONTH, now=LATER)
    assert (gone.files, gone.bytes) == (2, 20)
    assert not old.parent.exists()  # the emptied day folder goes too
    assert (recent / "Film.mkv").exists() and (recent / TRASH_MANIFEST).exists()
    assert trash.prune(places, MONTH, now=LATER).files == 0


def test_never_touches_what_schema_did_not_put_there(tmp_path: Path) -> None:
    base = tmp_path / TRASH_DIRNAME
    mixed = _slot(base, files=("Film.mkv", "Mine.mkv"), listed=("Film.mkv",))
    no_manifest = base / "2026-03-01" / "120001-abcdef"
    no_manifest.mkdir()
    (no_manifest / "Film.mkv").write_bytes(b"x")
    broken = _slot(base, "120002-abcdef")
    (broken / TRASH_MANIFEST).write_text("{not json")
    own_folder = _slot(base, "my-films")
    not_a_day = _slot(base, day="favourites")
    leftovers = _slot(base / release.HOLDING_DIRNAME)
    # A manifest can only name files of its own slot, whatever path is written in it.
    victim = tmp_path / "library" / "Victim.mkv"
    victim.parent.mkdir()
    victim.write_bytes(b"x")
    foreign = _slot(base, "120003-abcdef", listed=("../../../library/Victim.mkv", str(victim), "..", TRASH_MANIFEST))
    gone = trash.prune(trash.places(tmp_path / "data" / "trash", [str(tmp_path)]), MONTH, now=LATER)
    assert gone.files == 1 and not (mixed / "Film.mkv").exists()
    kept = (mixed / "Mine.mkv", no_manifest / "Film.mkv", broken / "Film.mkv", own_folder / "Film.mkv",
            not_a_day / "Film.mkv", leftovers / "Film.mkv", foreign / "Film.mkv", victim)  # fmt: skip
    assert [p for p in kept if not p.exists()] == []


def test_never_follows_links(tmp_path: Path) -> None:
    library = tmp_path / "library"
    base = library / TRASH_DIRNAME
    base.mkdir(parents=True)
    day_target = _slot(tmp_path / "elsewhere")
    _link_dir(base / "2026-03-01", day_target.parent)
    slot_target = _slot(tmp_path / "elsewhere", created=THEN + timedelta(days=1))
    (base / "2026-03-02").mkdir()
    _link_dir(base / "2026-03-02" / "120000-abcdef", slot_target)
    linked_root = tmp_path / "other"
    linked_root.mkdir()
    _link_dir(linked_root / TRASH_DIRNAME, tmp_path / "elsewhere")
    places = trash.places(tmp_path / "data" / "trash", [str(library), str(linked_root)])
    assert trash.prune(places, MONTH, now=THEN + timedelta(days=99)).files == 0
    assert (day_target / "Film.mkv").exists() and (slot_target / "Film.mkv").exists()


def test_finds_the_trash_next_to_a_file(tmp_path: Path) -> None:
    """A disk mounted below a root keeps its replaced files next to where they were."""
    root = tmp_path / "library"
    nested = _slot(root / "Films" / TRASH_DIRNAME)
    outside = _slot(tmp_path / "removed-root" / TRASH_DIRNAME)
    replaced = [str(nested / "Film.mkv"), str(outside / "Film.mkv"), "Film.mkv", ""]
    places = trash.places(tmp_path / "data" / "trash", [str(root), ""], replaced)
    assert trash.prune(places, MONTH, now=LATER).files == 1
    assert not nested.exists() and (outside / "Film.mkv").exists()


def test_with_a_real_replacement_and_undo(tmp_path: Path) -> None:
    """What fileops writes is what gets deleted; undo still brings the new file back afterwards."""
    data, library, incoming = (tmp_path / n for n in ("data", "library", "incoming"))
    for folder in (data, library, incoming):
        folder.mkdir()
    roots = [str(library), str(incoming)]
    dst = library / "Film.mkv"

    def replace(content: bytes) -> tuple[Path, object]:
        src = incoming / "film.2020.mkv"
        src.write_bytes(content)
        plan = fileops.plan_operation(src, dst, RenameMode.MOVE, ConflictPolicy.OVERWRITE)
        result = fileops.execute(plan, allowed_roots=roots, trash_dir=data / "trash")
        assert result.ok, result.error
        return Path(result.replaced or ""), result

    dst.write_bytes(b"first")
    trashed, result = replace(b"second!")
    places = trash.places(data / "trash", roots, [str(trashed)])
    assert trash.summary(places).files == 1
    assert trash.prune(places, MONTH).files == 0 and trashed.read_bytes() == b"first"
    assert trash.prune(places, MONTH, now=datetime.now() + timedelta(days=31)).files == 1
    assert not trashed.exists() and (data / "trash").is_dir()
    undone = fileops.undo(result, allowed_roots=roots)
    assert undone.ok and (incoming / "film.2020.mkv").read_bytes() == b"second!" and not os.path.lexists(dst)
