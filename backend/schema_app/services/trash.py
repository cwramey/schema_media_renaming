"""The trash: files the overwrite / upgrade policies moved aside, and their optional expiry.

:mod:`schema_app.services.fileops` puts every replaced file into its own slot,
``<base>/<YYYY-MM-DD>/<HHMMSS>-<id>/``, with a manifest of what it put there. ``<base>`` is
``<data dir>/trash``, or ``.schema-trash`` on the media's own disk (:func:`places`).

Nothing is deleted unless ``delete_replaced_after_days`` is set. Then :func:`prune` deletes, from slots
older than that, exactly the files the manifest lists: a slot without a manifest, a file someone else
put there and the download leftovers in ``.schema-trash/leftovers`` are never touched. Folders are
reached without following links, like the leftovers (see :mod:`schema_app.services.release`).
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import stat
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from schema_app.services import release
from schema_app.services.fileops import TRASH_DIRNAME, TRASH_MANIFEST

log = logging.getLogger(__name__)

_DAY = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
_SLOT = re.compile(r"\d{6}-[0-9a-f]{6}\Z")
_MANIFEST_MAX = 4 << 20

Place = tuple[Path, Path]  # (trash base, the trusted folder above it)


@dataclass(frozen=True)
class Slot:
    day: str
    name: str
    created: datetime
    files: dict[str, int]  # file name -> size, of the manifest's files that are still there


@dataclass
class Summary:
    files: int = 0
    bytes: int = 0
    oldest: datetime | None = None


class _Folder:
    """An open folder below a trusted root, reached without following links: through directory
    handles where the platform has them, else by path once every component was checked."""

    def __init__(self, root: Path, parts: tuple[str, ...]) -> None:
        self.fd = release._open_below(root, parts) if release._FD_MODE else None
        self.path = None if self.fd is not None else release._check_below(root, parts)

    def __enter__(self) -> _Folder:
        return self

    def __exit__(self, *_exc: object) -> None:
        if self.fd is not None:
            os.close(self.fd)

    def _at(self, name: str) -> tuple[Any, dict[str, Any]]:
        return (name, {"dir_fd": self.fd}) if self.path is None else (self.path / name, {})

    def names(self) -> list[str]:
        return sorted(os.listdir(self.fd if self.path is None else self.path))

    def stat(self, name: str) -> os.stat_result:
        target, at = self._at(name)
        return os.stat(target, follow_symlinks=False, **at)

    def read(self, name: str) -> str:
        if not stat.S_ISREG(self.stat(name).st_mode):
            raise ValueError(f"{name} is not a plain file")
        target, at = self._at(name)
        fd = os.open(target, os.O_RDONLY | release._NOFOLLOW | release._CLOEXEC, **at)
        with os.fdopen(fd, encoding="utf-8") as fh:
            return fh.read(_MANIFEST_MAX)

    def unlink(self, name: str) -> None:
        target, at = self._at(name)
        os.unlink(target, **at)

    def rmdir(self, name: str) -> None:
        """Remove a sub-folder; fails (and changes nothing) unless it is empty."""
        target, at = self._at(name)
        os.rmdir(target, **at)


def places(trash_dir: Path, roots: Iterable[str | Path], replaced: Iterable[str] = ()) -> list[Place]:
    """Every trash folder: Schema's own, one per allowed root, and those next to a replaced file (used
    when neither is on that file's disk), known from the journal's ``replaced`` paths."""
    folders = [Path(r) for r in roots if r]
    owners = [*folders, *(Path(os.path.realpath(f)) for f in folders)]  # the journal has them resolved
    found: dict[str, Place] = {}

    def add(base: Path, root: Path) -> None:
        found.setdefault(os.path.normcase(os.path.realpath(base)), (base, root))

    own = Path(os.path.realpath(trash_dir))  # the data folder is the admin's: a link there is wanted
    add(own, own.parent)
    for root in folders:
        add(root / TRASH_DIRNAME, root)
    for base in {b for path in replaced if (b := _base_of(path)) is not None}:
        owner = release.owning_root(base, owners)
        if owner is not None:
            add(base, owner)
    return list(found.values())


def _base_of(path: str) -> Path | None:
    above = Path(path).parents  # <base>/<day>/<slot>/<file>
    return above[2] if len(above) > 2 and above[2].name == TRASH_DIRNAME else None


def slots(place: Place) -> Iterator[Slot]:
    """The slots Schema made in a trash folder (blocking; unreadable or foreign ones are skipped)."""
    base, root = place
    parts = release._relative_parts(base, root)
    if not parts:
        return
    try:
        with _Folder(root, parts) as top:
            days = [n for n in top.names() if _DAY.match(n)]
    except FileNotFoundError:
        return
    except OSError as exc:
        log.warning("could not read the trash folder %s: %s", base, exc)
        return
    for day in days:
        try:
            with _Folder(root, (*parts, day)) as folder:
                names = [n for n in folder.names() if _SLOT.match(n)]
        except OSError:
            continue
        for name in names:
            try:
                slot = _read_slot(root, parts, day, name)
            except (OSError, ValueError, KeyError, TypeError):
                continue
            yield slot


def _read_slot(root: Path, parts: tuple[str, ...], day: str, name: str) -> Slot:
    with _Folder(root, (*parts, day, name)) as folder:
        manifest = json.loads(folder.read(TRASH_MANIFEST))
        files: dict[str, int] = {}
        for item in manifest["items"]:
            # Only the name counts: the slot is where the file has to be, whatever path is written.
            file = os.path.basename(str(item["trashed"]))
            if file in ("", ".", "..", TRASH_MANIFEST):
                continue
            with contextlib.suppress(FileNotFoundError):  # restored by an undo, or deleted by hand
                st = folder.stat(file)
                if stat.S_ISREG(st.st_mode) or stat.S_ISLNK(st.st_mode):
                    files[file] = st.st_size
    return Slot(day, name, datetime.fromisoformat(str(manifest["created"])), files)


def summary(where: Iterable[Place]) -> Summary:
    """What the trash holds now (blocking)."""
    out = Summary()
    for place in where:
        for slot in slots(place):
            if slot.files:
                out.files += len(slot.files)
                out.bytes += sum(slot.files.values())
                out.oldest = min(out.oldest or slot.created, slot.created)
    return out


def prune(where: Iterable[Place], keep: timedelta, *, now: datetime | None = None) -> Summary:
    """Delete the replaced files that have been in the trash for ``keep`` (blocking). Returns what was
    deleted. A file that can't be deleted stays listed and is tried again next time."""
    now = now or datetime.now()
    out = Summary()
    for base, root in where:
        parts = release._relative_parts(base, root) or ()
        for slot in list(slots((base, root))):
            if now - slot.created < keep:
                continue
            place = base / slot.day / slot.name
            try:
                with _Folder(root, (*parts, slot.day, slot.name)) as folder:
                    for file, size in slot.files.items():
                        try:
                            folder.unlink(file)
                        except FileNotFoundError:  # an undo just put it back
                            continue
                        out.files += 1
                        out.bytes += size
                        log.info("deleted replaced file %s", place / file)
                    folder.unlink(TRASH_MANIFEST)
            except OSError as exc:
                log.warning("could not empty the trash folder %s: %s", place, exc)
                continue
            with contextlib.suppress(OSError):  # only when empty
                with _Folder(root, (*parts, slot.day)) as day:
                    day.rmdir(slot.name)
                with _Folder(root, parts) as top:
                    top.rmdir(slot.day)
    return out


__all__ = ["Place", "Slot", "Summary", "places", "prune", "slots", "summary"]
