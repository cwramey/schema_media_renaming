"""Compare releases: a pasted list of release names -> which copy to get (SPEC §6.6).

Pure functions, no network. ``read_listing`` finds the releases and their sizes in whatever text was
copied from a page; ``rank_releases`` grades each one with the codec cheat sheet below and picks one
for Quality (about 7 GB) and one for Quality+ (12-20 GB).

The cheat sheet:

==========  ==========================================  ===========  ================================
Picture     Format                                      Sound        Format
==========  ==========================================  ===========  ================================
Best        HEVC 10-bit, Dolby Vision Profile 8         Best         DD+ 5.1 Atmos
Good        HEVC 10-bit, HDR10 or HDR10+                Good         DD+ 5.1, then AC-3 5.1
Okay        HEVC or H.264, 1080p SDR (10-bit first)     Okay         DTS or DTS-HD MA
Skip        4K without HDR, or 4K in H.264              Last resort  AAC
..                                                      Not alone    TrueHD, with or without Atmos
==========  ==========================================  ===========  ================================

Size: at about 7 GB, 4K HDR only if the film runs under 1 h 45, otherwise 1080p 10-bit (Quality).
Favorites: 4K HDR at 12-20 GB (Quality+). The 7 GB rule is applied as a rate (4 GB per hour of film),
so it also judges a 5 GB or a 9 GB file.

A name only says what its uploader wrote in it. What it leaves out is never guessed silently: the
grade says "not in the name" and counts for less than the same thing spelled out.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from functools import cached_property

from schema_app.api_models import (
    RankedRelease,
    ReleaseChoice,
    ReleaseGrade,
    ReleaseRanking,
)
from schema_app.core.normalize import normalize_title
from schema_app.core.parser import parse
from schema_app.core.parser._rules import STRONG_RULES, SUBTITLE_LANGS, TagState
from schema_app.domain import MovieInfo, ParsedMedia

MAX_RELEASES = 300

# --------------------------------------------------------------------------- the size rules

QUALITY_GB = 7.0  # "about 7 GB" ...
QUALITY_MAX_GB = 9.0  # ... is anything up to here
SHORT_FILM_MINUTES = 105  # 4K HDR fits in QUALITY_GB when the film is shorter than this
QUALITY_PLUS_GB = (12.0, 20.0)
ASSUMED_MINUTES = 110  # a typical film, when nobody knows how long this one is

# --------------------------------------------------------------------------- points
# Picture first, then sound. The steps between Best / Good (8) are smaller than the range of the sound
# (20), so good sound can make up for HDR10 instead of Dolby Vision; the step down to 1080p can't.

_DV8, _HDR, _HDR_1080, _FULL_HD_10BIT, _FULL_HD, _UNLISTED_VIDEO = 60, 52, 46, 34, 30, 22
_THIN_4K, _SKIP_4K, _LOW_RES = 12, 10, 8
_ATMOS, _DDP, _AC3, _DTS, _NO_SOUND_NAMED, _UNLISTED_SOUND, _AAC, _TRUEHD_ALONE = 20, 16, 14, 10, 8, 6, 5, 0
_STEREO = 7  # taken off DD+ / AC-3 in stereo: the sheet asks for 5.1
_TOO_BIG = -60  # for Quality: a 1080p file that fits comes first, whatever its sound
_PLUS_FITS, _PLUS_SMALL, _PLUS_BIG = 10, -6, -12
_NOT_MKV = -1

_CODEC_WORDS = {"x265": "HEVC", "x264": "H.264"}
_RESOLUTION_WORDS = {"2160p": "4K", "4320p": "8K"}
_HDR_WORDS = {"DV": "Dolby Vision"}
_LANGUAGE_WORDS = {
    "en": "English", "de": "German", "fr": "French", "it": "Italian", "es": "Spanish", "ja": "Japanese",
    "ko": "Korean", "zh": "Chinese", "ru": "Russian", "pl": "Polish", "nl": "Dutch", "sv": "Swedish",
    "no": "Norwegian", "da": "Danish", "fi": "Finnish", "pt": "Portuguese", "hi": "Hindi", "tr": "Turkish",
    "hu": "Hungarian", "cs": "Czech", "ar": "Arabic", "he": "Hebrew", "th": "Thai", "el": "Greek",
    "uk": "Ukrainian", "vi": "Vietnamese", "id": "Indonesian", "ro": "Romanian", "ta": "Tamil", "te": "Telugu",
}  # fmt: skip
_SOURCE_ORDER = {"BluRay": 3, "WEB-DL": 2, "WEBRip": 1}

# --------------------------------------------------------------------------- reading the list

_SIZE = re.compile(r"(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d{1,5}(?:[.,]\d{1,3})?)\s?(TB|TiB|GB|GiB|MB|MiB)(?![A-Za-z])", re.IGNORECASE)
_IN_GB = {"t": 1024.0, "g": 1.0, "m": 1 / 1024}
_POSTED = re.compile(r"^(?:posted|uploaded|added)\s+by\b|^(?:category|uploader|size)\s*:", re.IGNORECASE)
_DUBBED = re.compile(r"\bdub(?:bed|s)?\b", re.IGNORECASE)
# The page's own label behind a name ("... x265-GRP 1080P"), when the name has the resolution already.
_BADGE = re.compile(r"\s+(8K|4K|2160P|1440P|1080P|720P|576P|480P)$")
_BADGE_SAYS = {"8K": "4320p", "4K": "2160p"}
_SEPARATORS = re.compile(r"[/\\|]")


@dataclass
class Listed:
    """One release of the pasted list."""

    name: str
    parsed: ParsedMedia
    size_gb: float | None = None
    dubbed: bool = False  # the site lists it under dubbed films

    @cached_property
    def text(self) -> str:
        return _plain(self.name)

    @property
    def episodic(self) -> bool:
        return _numbered(self.parsed)


def _numbered(parsed: ParsedMedia) -> bool:
    return parsed.season is not None or bool(parsed.episodes or parsed.absolute)


def _plain(name: str) -> str:
    """``name`` without the separators the parser would take for folders: "Name / Other name [HDR10+/DV]"."""
    return " ".join(_SEPARATORS.sub(" ", name).split())


def _gb(match: re.Match[str]) -> float:
    number, unit = match.groups()
    # "1,024 MB" is a thousand, "2,18 GB" a decimal comma
    number = number.replace(",", "") if re.fullmatch(r"\d{1,3}(?:,\d{3})+", number) else number.replace(",", ".")
    return round(float(number) * _IN_GB[unit[0].lower()], 3)


def _release(name: str) -> Listed | None:
    """The release ``name`` stands for; None for any other text on the page."""
    if len(name) < 6 or len(name) > 400:
        return None
    parsed = parse(_plain(name))
    q = parsed.quality
    tags = sum(map(bool, (q.resolution, q.source, q.video_codec, q.hdr, q.audio_codec)))
    if not parsed.title or not (tags >= 3 or (tags and (parsed.year is not None or _numbered(parsed)))):
        return None
    badge = _BADGE.search(name)
    if badge and q.resolution == _BADGE_SAYS.get(badge[1], badge[1].lower()):
        bare = parse(_plain(name[: badge.start()]))
        if bare.quality.resolution == q.resolution:
            return Listed(name[: badge.start()], bare)
    return Listed(name, parsed)


def read_listing(text: str) -> list[Listed]:
    """The releases in text copied from a page: names in one line or cell, the size in the same line or
    in one of the next. Everything else (uploader, comments, seeders, menus) is passed over."""
    found: list[Listed] = []
    current: Listed | None = None
    for line in text.splitlines():
        for cell in line.split("\t"):
            cell = " ".join(cell.split())
            if not cell:
                continue
            sizes = list(_SIZE.finditer(cell))
            size = sizes[-1] if sizes else None
            head = (cell[: size.start()] if size else cell).rstrip(" ([|,;:-–·")
            row = None if _POSTED.match(cell) else _release(head)
            if row is not None:
                if len(found) >= MAX_RELEASES:
                    return _unique(found)
                found.append(row)
                current = row
            if current is None:
                continue
            if size and current.size_gb is None:
                current.size_gb = _gb(size)
            if row is None and _POSTED.match(cell) and _DUBBED.search(cell):
                current.dubbed = True
    return _unique(found)


def _unique(rows: list[Listed]) -> list[Listed]:
    seen: dict[tuple[str, float | None], Listed] = {}
    for row in rows:
        seen.setdefault((row.name.lower(), row.size_gb), row)
    return list(seen.values())


def main_title(rows: list[Listed]) -> ParsedMedia | None:
    """The film (or show) most of the list is about: what to look up."""
    if not rows:
        return None
    counts = Counter((normalize_title(r.parsed.title or ""), r.parsed.year) for r in rows)
    (title, year), _n = counts.most_common(1)[0]
    return next(r.parsed for r in rows if (normalize_title(r.parsed.title or ""), r.parsed.year) == (title, year))


def is_episodic(rows: list[Listed]) -> bool:
    return sum(r.episodic for r in rows) * 2 > len(rows)


# --------------------------------------------------------------------------- picture


@dataclass
class _Graded:
    grade: ReleaseGrade
    points: float


def _graded(points: float, grade: str, label: str, note: str) -> _Graded:
    return _Graded(ReleaseGrade(grade=grade, label=label, note=note), points)


_PROFILE = re.compile(r"(?<![0-9A-Za-z])p(?:rofile)?[ .]?([578])(?:\.\d)?(?![0-9A-Za-z])", re.IGNORECASE)


def _picture_label(row: Listed) -> str:
    q = row.parsed.quality
    hdr = sorted(q.hdr, key=lambda h: h != "DV")
    if "HDR10+" in hdr and "HDR10" in hdr:
        hdr.remove("HDR10")
    codec = _CODEC_WORDS.get(q.video_codec or "", q.video_codec)
    parts = [
        _RESOLUTION_WORDS.get(q.resolution or "", q.resolution),
        " ".join(p for p in (codec, f"{q.bit_depth}-bit" if q.bit_depth else None) if p),
        " + ".join(_HDR_WORDS.get(h, h) for h in hdr),
    ]
    return ", ".join(p for p in parts if p) or "Not in the name"


def _picture(row: Listed) -> _Graded:
    q = row.parsed.quality
    label = _picture_label(row)
    height = int((q.resolution or "0p").rstrip("pi") or 0)
    if height == 0:
        return _graded(_LOW_RES, "unknown", label, "The name doesn't say what resolution it is.")
    if height < 1080:
        return _graded(_LOW_RES, "skip", label, "Less sharp than 1080p.")
    uhd = height >= 2160
    if uhd and q.video_codec == "x264":
        return _graded(_SKIP_4K, "skip", label, "4K in H.264: extra pixels, little gain.")
    if uhd and not q.hdr:
        return _graded(_SKIP_4K, "skip", label, "4K, but the name doesn't mention HDR: extra pixels, little gain.")
    if q.video_codec not in (None, "x265", "x264"):
        return _graded(_UNLISTED_VIDEO, "unknown", label, f"{q.video_codec} isn't on the cheat sheet.")
    if q.hdr and q.video_codec != "x264":
        points = _HDR if uhd else _HDR_1080
        if "DV" in q.hdr:
            points, grade, note = _dolby_vision(row, points)
            return _graded(points, grade, label, note)
        note = "HDR10+ plays as HDR10." if "HDR10+" in q.hdr else "HDR, without Dolby Vision."
        return _graded(points, "good", label, note)
    if q.video_codec is None:
        return _graded(_FULL_HD - 1, "okay", label, "1080p without HDR. The name doesn't say which codec.")
    if q.video_codec == "x265":
        if (q.bit_depth or 8) >= 10:
            return _graded(_FULL_HD_10BIT, "okay", label, "1080p in 10-bit: the best of the 1080p kinds.")
        return _graded(_FULL_HD + 1, "okay", label, "1080p without HDR.")
    return _graded(_FULL_HD, "okay", label, "1080p without HDR.")


def _dolby_vision(row: Listed, hdr_points: int) -> tuple[float, str, str]:
    """Profile 8 is Dolby Vision on top of an HDR10 picture, so its names carry both. Alone it is mostly
    Profile 5 (streaming); on an untouched Blu-ray it is Profile 7."""
    q = row.parsed.quality
    named = _PROFILE.search(row.text)
    base = any(h in q.hdr for h in ("HDR10", "HDR10+"))
    profile = int(named[1]) if named else 7 if q.remux else 8 if base else 5
    if profile == 8:
        note = "Dolby Vision Profile 8." if named else "Dolby Vision with HDR10 underneath, which makes it Profile 8."
        return hdr_points + _DV8 - _HDR, "best", note
    if named:
        note = f"Dolby Vision Profile {profile}, not Profile 8."
    elif profile == 7:
        note = "Dolby Vision, but a remux is usually Profile 7, not Profile 8."
    else:
        note = "Dolby Vision without HDR10 in the name: probably Profile 5, not Profile 8."
    return hdr_points, "good", note


# --------------------------------------------------------------------------- sound


def _sound_codecs(row: Listed) -> set[str]:
    """Every sound format in the name; the parser keeps only the first ("TrueHD 7.1 Atmos + AC3 5.1")."""
    text = row.text
    found = {row.parsed.quality.audio_codec} - {None}
    for rule in STRONG_RULES:
        if rule.name != "audio":
            continue
        for m in rule.regex.finditer(text):
            state = TagState()
            rule.handler(state, m)
            found.add(state.audio_codec)
            text = text[: m.start()] + " " * (m.end() - m.start()) + text[m.end():]
    return {c for c in found if c}


def _sound(row: Listed) -> _Graded:
    q = row.parsed.quality
    codecs = _sound_codecs(row)
    channels = q.audio_channels
    lossless = "TrueHD" in codecs
    if not codecs and q.atmos:
        # Streaming Atmos is always DD+; on a disc it is TrueHD.
        codecs, lossless = ({"DDP"}, False) if (q.source or "").startswith("WEB") else ({"TrueHD"}, True)
    beside = " It also has TrueHD." if lossless else ""
    # The channels in the name belong to the main track; a second track beside TrueHD is 5.1.
    layout = "" if lossless or not channels else f" {channels}"
    stereo = not lossless and channels in ("1.0", "2.0", "2.1")
    if "DDP" in codecs:
        if q.atmos and not lossless:
            return _graded(_ATMOS, "best", f"DD+{layout} Atmos", "Atmos that works everywhere, at a steady volume.")
        if stereo:
            return _graded(_DDP - _STEREO, "okay", f"DD+{layout}", "Steady volume, but only stereo.")
        return _graded(_DDP, "good", f"DD+{layout}", f"Steady volume.{beside}")
    if "AC3" in codecs:
        if stereo:
            return _graded(_AC3 - _STEREO, "okay", f"AC-3{layout}", "Steady volume, but only stereo.")
        return _graded(_AC3, "good", f"AC-3{layout}", f"Steady volume.{beside}")
    dts = next((c for c in ("DTS-HD MA", "DTS-X", "DTS") if c in codecs), None)
    if dts:
        return _graded(_DTS, "okay", f"{dts}{layout}", f"Often louder than the rest.{beside}")
    if "AAC" in codecs:
        return _graded(_AAC, "last", f"AAC{layout}", "The volume varies most with AAC.")
    if lossless:
        label = "TrueHD" + (f" {channels}" if channels else "") + (" Atmos" if q.atmos else "")
        return _graded(_TRUEHD_ALONE, "skip", label, "Only fine with an AC-3 or DD+ track beside it, and the name lists none.")
    if codecs:
        name = sorted(codecs)[0]
        return _graded(_UNLISTED_SOUND, "unknown", f"{name}{layout}", f"{name} isn't on the cheat sheet.")
    label = f"{channels}, format not in the name" if channels else "Not in the name"
    return _graded(_NO_SOUND_NAMED, "unknown", label, "The name doesn't say which sound format it has.")


# --------------------------------------------------------------------------- size


def _length(minutes: int) -> str:
    hours, rest = divmod(minutes, 60)
    return " ".join(p for p in (f"{hours} h" if hours else "", f"{rest} min" if rest or not hours else "") if p)


def _size_label(size: float) -> str:
    return f"{size:.2f}".rstrip("0").rstrip(".") + " GB"


def _size(row: Listed, picture: _Graded, minutes: int, *, plus: bool) -> _Graded:
    """How the size fits. The points are added to picture and sound; they can take back a picture's lead."""
    q = row.parsed.quality
    size = row.size_gb
    uhd_hdr = q.resolution in _RESOLUTION_WORDS and picture.grade.grade in ("best", "good")
    if size is None:
        return _graded(0, "unknown", "Not in the list", "The list doesn't say how big it is.")
    label = _size_label(size)
    if not plus and size > QUALITY_MAX_GB:
        return _graded(_TOO_BIG, "skip", label, "More than about 7 GB.")
    if uhd_hdr and minutes * QUALITY_GB >= size * SHORT_FILM_MINUTES:
        return _graded(_THIN_4K - picture.points, "skip", label,
                       f"Too small for 4K at {_length(minutes)}: 1080p in 10-bit looks better.")  # fmt: skip
    if not plus:
        return _graded(0, "good", label, "Fits in about 7 GB.")
    low, high = QUALITY_PLUS_GB
    if not uhd_hdr:
        return _graded(0, "okay", label, "Fine for its kind, but Quality+ calls for 4K HDR at 12–20 GB.")
    if size < low:
        return _graded(_PLUS_SMALL, "okay", label, "Under the 12–20 GB for Quality+.")
    if size > high:
        return _graded(_PLUS_BIG, "okay", label, "Over the 12–20 GB for Quality+.")
    return _graded(_PLUS_FITS, "best", label, "Right in the 12–20 GB for Quality+.")


# --------------------------------------------------------------------------- language and other reasons to pass

_BRACKETED = re.compile(r"[\[(]([^\[\]()]+)[\])]")
_WORDS = re.compile(r"[A-Za-z]+")
_LANGS = {**SUBTITLE_LANGS, "cz": "cs", "esp": "es", "cast": "es", "lat": "es", "jap": "ja"}
# "GERMAN.DL.1080p" is dual language; the DL of "WEB-DL" / "WEB.DL" isn't
_DUAL = re.compile(r"(?<![0-9A-Za-z-])(?<!(?i:web)[ .])(?:DL|DUAL)(?![0-9A-Za-z])|(?i:dual[ .-]?audio)")
_SCREENER = re.compile(r"(?<![0-9A-Za-z])(?:DVD|BD|WEB)?SCR(?:EENER)?(?![0-9A-Za-z])", re.IGNORECASE)


def _languages(row: Listed) -> set[str]:
    langs = set(row.parsed.languages)
    for m in _BRACKETED.finditer(row.text):  # "(CZ/EN)", "[Esp]": only when the bracket holds nothing else
        words = [w.lower() for w in _WORDS.findall(m[1])]
        if words and all(w in _LANGS for w in words) and not re.search(r"\d", m[1]):
            langs.update(_LANGS[w] for w in words)
    if _DUAL.search(row.text):
        langs.add("mul")
    return langs


def _problem(row: Listed, year: int | None, spoken: set[str]) -> str | None:
    """Why a release is out, whatever its codecs."""
    parsed = row.parsed
    if parsed.quality.source in ("CAM", "Telesync"):
        return "Filmed off a cinema screen."
    if _SCREENER.search(row.text):
        return "A screener: not the finished film."
    if parsed.quality.s3d:
        return "A 3D version."
    if parsed.is_sample or parsed.is_extra:
        return "Not the film itself."
    if year and parsed.year and abs(parsed.year - year) > 1:
        return f"A different film, from {parsed.year}."
    langs = _languages(row)
    if langs and not langs & (spoken | {"mul"}):
        names = " and ".join(sorted(_LANGUAGE_WORDS.get(c, c) for c in langs))
        return f"Only in {names}, going by the name."
    if row.dubbed and not langs:
        return "Listed as dubbed, without saying in which language."
    return None


# --------------------------------------------------------------------------- ranking


@dataclass
class _Row:
    id: int
    listed: Listed
    picture: _Graded
    sound: _Graded
    quality: _Graded
    quality_plus: _Graded
    problem: str | None
    notes: list[str] = field(default_factory=list)

    def key(self, plus: bool) -> tuple:
        q = self.listed.parsed.quality
        size = self.quality_plus if plus else self.quality
        points = self.picture.points + self.sound.points + size.points
        if self.listed.parsed.extension == "mp4" or "MP4" in self.listed.parsed.tokens:
            points += _NOT_MKV
        # Between equals: a repaired release, then the better source, then more data per minute.
        return (self.problem is not None, -points, not (q.proper or q.repack), -_SOURCE_ORDER.get(q.source or "", 0),
                -(self.listed.size_gb or 0), self.id)  # fmt: skip

    def out(self, episodic: bool) -> RankedRelease:
        return RankedRelease(
            id=self.id, name=self.listed.name, size_gb=self.listed.size_gb, picture=self.picture.grade,
            sound=self.sound.grade, quality_size=None if episodic else self.quality.grade,
            quality_plus_size=None if episodic else self.quality_plus.grade, problem=self.problem, notes=self.notes,
        )  # fmt: skip


def _choice(rows: list[_Row], *, plus: bool, episodic: bool) -> ReleaseChoice:
    order = sorted(rows, key=lambda r: r.key(plus))
    best = order[0] if order and order[0].problem is None else None
    if best is None:
        return ReleaseChoice(order=[r.id for r in order])
    picture = best.picture.grade.grade
    size = (best.quality_plus if plus else best.quality).grade.grade
    if episodic:
        fits = picture in ("best", "good", "okay")
    elif plus:
        fits = size == "best"
    else:
        fits = picture in ("best", "good", "okay") and size == "good"
    return ReleaseChoice(order=[r.id for r in order], pick=best.id, fits=fits)


def rank_releases(
    rows: list[Listed], *, film: MovieInfo | None = None, minutes: int | None = None, language: str = "en"
) -> ReleaseRanking:
    """Grade and order ``rows``. ``film`` is what the metadata provider knows about the title, ``minutes``
    the length typed in by hand (it wins), ``language`` the one the library is kept in."""
    episodic = is_episodic(rows)
    main = main_title(rows)
    found = film.runtime_minutes if film else None
    length = minutes or found or ASSUMED_MINUTES
    spoken = {language[:2].lower()} | ({film.original_language} if film and film.original_language else set())
    graded: list[_Row] = []
    for number, row in enumerate(rows):
        picture, sound = _picture(row), _sound(row)
        blank = _graded(0, "unknown", "", "")
        row_out = _Row(
            id=number, listed=row, picture=picture, sound=sound,
            quality=blank if episodic else _size(row, picture, length, plus=False),
            quality_plus=blank if episodic else _size(row, picture, length, plus=True),
            problem=_problem(row, None if episodic else main.year if main else None, spoken),
        )  # fmt: skip
        if row.parsed.extension == "mp4" or "MP4" in row.parsed.tokens:
            row_out.notes.append("It's an MP4. The cheat sheet prefers MKV.")
        if row_out.problem is None and "mul" in _languages(row):
            row_out.notes.append("Has several languages: check which one plays first.")
        graded.append(row_out)
    return ReleaseRanking(
        title=(film.title if film else None) or (main.title if main else None),
        year=(film.year if film else None) or (main.year if main else None),
        episodic=episodic,
        runtime_minutes=None if episodic else length,
        runtime_from=None if episodic else "you" if minutes else "found" if found else "assumed",
        releases=[r.out(episodic) for r in graded],
        quality=_choice(graded, plus=False, episodic=episodic),
        quality_plus=_choice(graded, plus=True, episodic=episodic),
    )


__all__ = ["MAX_RELEASES", "Listed", "is_episodic", "main_title", "rank_releases", "read_listing"]
