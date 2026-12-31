"""Comparing a pasted list of releases against the codec cheat sheet (core/releases.py)."""

from __future__ import annotations

import pytest

from schema_app.core.releases import QUALITY_MAX_GB, main_title, rank_releases, read_listing
from schema_app.domain import MovieInfo, ProviderRef

# What a browser copies from a torrent index: name and badge, uploader, comment count, size.
PAGE = """Home\tMovies\tTV 4K
Starfall.2026.1080p.WEBRip.AAC5.1.10bits.x265-Rapta 1080P
Posted by RaptaG in Movies - Highres Movies
6
\t2 GB
Starfall (2026) [720p] [WEBRip] 720P
Posted by UIndex in Movies - Highres Movies
1
\t1.13 GB
Starfall (2026) [1080p] [WEBRip] [5.1] 1080P
Posted by UIndex in Movies - Highres Movies
\t2.32 GB
Starfall.2026.2160P.WEB.H265-POKE 4K
Posted by B0NE in Movies - Highres Movies
\t13.17 GB
Starfall (2026) 2160p 4k WEBRip x265 10bit 5.1 YTS YIFY 4K
Posted by YTS in Movies - UltraHD
\t5.62 GB
Starfall.2026.1080p.WEBRip.10Bit.DDP5.1.x265-NeoNoir 1080P
Posted by Donk007 in Movies - Highres Movies
2
\t2.18 GB
Hvězdopád / Starfall (2026)(CZ/EN)[1080p] 1080P
Posted by SkTorrent in Movies - Highres Movies
\t5.14 GB
Starfall.2026.2160p.AMZN.WEB-DL.DV.HDR10+.DDP5.1.Atmos.H265.MP4-BTM 4K
Posted by Freddy1714 in Movies - UltraHD
13
\t18.27 GB
Starfall.2026.PROPER.MULTi.VF2.1080p.WEB.H264-SUPPLY 1080P
Posted by OxTorrent in Movies - Highres Movies
\t9.33 GB
Starfall.2026.1080p.CAM.x264-€lon 1080P
Posted by Starley in Movies - Highres Movies
\t3.52 GB
Lluvia de Estrellas (2026) [Bluray 1080p][Esp] 1080P
Posted by DonTorrent in Movies - Dubbed Movies
\t8.34 GB
Hvězdopád / Starfall (2026)(CZ/EN)[2160p][HDR10+/DV][HEVC] 4K
Posted by SkTorrent in Movies - UltraHD
\t4.98 GB
"""


def rank(*lines: str, **kwargs):
    return rank_releases(read_listing("\n".join(lines)), **kwargs)


def one(name: str, size: str = "15 GB", **kwargs):
    ranking = rank(f"{name}\t{size}", **kwargs)
    assert len(ranking.releases) == 1, name
    return ranking.releases[0]


def named(ranking, choice) -> str | None:
    return None if choice.pick is None else ranking.releases[choice.pick].name


# --------------------------------------------------------------------------- reading the list


def test_reads_every_release_of_a_copied_page():
    rows = read_listing(PAGE)
    assert [r.size_gb for r in rows] == [2, 1.13, 2.32, 13.17, 5.62, 2.18, 5.14, 18.27, 9.33, 3.52, 8.34, 4.98]
    assert rows[0].name == "Starfall.2026.1080p.WEBRip.AAC5.1.10bits.x265-Rapta"  # without the page's badge
    assert rows[6].name == "Hvězdopád / Starfall (2026)(CZ/EN)[1080p]"
    main = main_title(rows)
    assert (main.title, main.year) == ("Starfall", 2026)


@pytest.mark.parametrize(("line", "name", "size"), [
    ("Film.2020.1080p.WEB.H264-GRP\t2.1 GB\t120\t4", "Film.2020.1080p.WEB.H264-GRP", 2.1),
    ("Film.2020.1080p.WEB.H264-GRP 2,1 GB 120 4", "Film.2020.1080p.WEB.H264-GRP", 2.1),
    ("Film 2020 1080p WEB H264-GRP (1,536 MB)", "Film 2020 1080p WEB H264-GRP", 1.5),
    ("Film.2020.1080p.WEB.H264-GRP - 700 MiB", "Film.2020.1080p.WEB.H264-GRP", 0.684),
    ("Film.2020.1080p.WEB.DDP5.1.H264-GRP", "Film.2020.1080p.WEB.DDP5.1.H264-GRP", None),
])  # fmt: skip
def test_name_and_size_in_one_line(line, name, size):
    (row,) = read_listing(line)
    assert (row.name, row.size_gb) == (name, size)


def test_other_text_on_the_page_is_not_a_release():
    assert read_listing("Movies 4K\nTop 100\nPosted by YTS in Movies - UltraHD\n5.1 GB\n\n1080p\n") == []
    assert read_listing("") == []


def test_the_same_row_twice_counts_once():
    line = "Film.2020.1080p.WEB.H264-GRP\t2.1 GB"
    assert len(read_listing(f"{line}\n{line}")) == 1


# --------------------------------------------------------------------------- the picks


def test_picks_from_the_copied_page():
    ranking = rank(PAGE, minutes=118)
    assert named(ranking, ranking.quality) == "Starfall.2026.1080p.WEBRip.10Bit.DDP5.1.x265-NeoNoir"
    assert named(ranking, ranking.quality_plus) == "Starfall.2026.2160p.AMZN.WEB-DL.DV.HDR10+.DDP5.1.Atmos.H265.MP4-BTM"
    assert ranking.quality.fits and ranking.quality_plus.fits
    # the cinema recording and the Spanish dub close both lists
    for choice in (ranking.quality, ranking.quality_plus):
        assert set(choice.order[-2:]) == {9, 10}
    assert ranking.releases[9].problem == "Filmed off a cinema screen."
    assert ranking.releases[10].problem == "Only in Spanish, going by the name."


def test_about_7_gb_is_4k_only_for_a_short_film():
    lines = ("Film.2020.2160p.WEB-DL.HDR10.DDP5.1.H265-A\t7 GB", "Film.2020.1080p.WEB-DL.10bit.DDP5.1.x265-B\t4 GB")
    for minutes, winner in ((104, "-A"), (105, "-B"), (140, "-B")):
        ranking = rank(*lines, minutes=minutes)
        assert named(ranking, ranking.quality).endswith(winner), minutes
    assert "Too small for 4K at 2 h 20 min" in rank(*lines, minutes=140).releases[0].quality_size.note


def test_a_file_that_fits_comes_before_a_big_one_for_every_day():
    lines = ("Film.2020.2160p.WEB-DL.DV.HDR10.DDP5.1.Atmos.H265-A\t18 GB", "Film.2020.1080p.WEB-DL.AAC2.0.x264-B\t3 GB")
    ranking = rank(*lines, minutes=100)
    assert named(ranking, ranking.quality).endswith("-B")
    assert named(ranking, ranking.quality_plus).endswith("-A")


def test_quality_plus_wants_12_to_20_gb():
    lines = [f"Film.2020.2160p.WEB-DL.HDR10.DDP5.1.H265-{g}\t{size} GB" for g, size in (("A", 9.5), ("B", 14), ("C", 45))]
    ranking = rank(*lines, minutes=100)
    assert named(ranking, ranking.quality_plus).endswith("-B")
    assert ranking.quality_plus.fits
    without = rank(lines[0], lines[2], minutes=100)
    assert not without.quality_plus.fits  # still names the closest


def test_nothing_to_pick_when_every_release_has_a_problem():
    ranking = rank("Film.2020.1080p.HDCAM.x264-A\t2 GB", "Film.2020.TS.1080p.x264-B\t2 GB")
    assert ranking.quality.pick is None and len(ranking.quality.order) == 2


def test_length_comes_from_the_film_and_can_be_typed_in():
    film = MovieInfo(ref=ProviderRef(provider="tmdb", id="1"), title="The Film", year=2020, runtime_minutes=98)
    line = "Film.2020.1080p.WEB.H264-GRP\t2 GB"
    found = rank(line, film=film)
    assert (found.title, found.runtime_minutes, found.runtime_from) == ("The Film", 98, "found")
    assert (rank(line, film=film, minutes=120).runtime_minutes, rank(line, film=film, minutes=120).runtime_from) == (120, "you")
    assert rank(line).runtime_from == "assumed"


# --------------------------------------------------------------------------- picture, sound, language


@pytest.mark.parametrize(("tags", "grade", "note"), [
    ("2160p.WEB-DL.DV.HDR10+.H265", "best", "Profile 8"),
    ("2160p.WEB-DL.DoVi.P8.H265", "best", "Profile 8"),
    ("2160p.WEB-DL.DV.H265", "good", "Profile 5"),
    ("2160p.UHD.BluRay.REMUX.DV.HDR10.HEVC", "good", "Profile 7"),
    ("2160p.WEB-DL.HDR10+.H265", "good", "plays as HDR10"),
    ("2160p.WEB-DL.HDR.HEVC", "good", "without Dolby Vision"),
    ("1080p.WEB-DL.10bit.x265", "okay", "10-bit"),
    ("1080p.BluRay.x264", "okay", "without HDR"),
    ("2160p.WEB-DL.H265", "skip", "doesn't mention HDR"),
    ("2160p.WEB-DL.HDR10.H264", "skip", "H.264"),
    ("720p.WEB-DL.H264", "skip", "Less sharp"),
    ("2160p.WEB-DL.HDR10.AV1", "unknown", "isn't on the cheat sheet"),
])  # fmt: skip
def test_picture_grades(tags, grade, note):
    picture = one(f"Film.2020.{tags}-GRP").picture
    assert picture.grade == grade
    assert note in picture.note


@pytest.mark.parametrize(("tags", "grade", "label"), [
    ("WEB-DL.DDP5.1.Atmos", "best", "DD+ 5.1 Atmos"),
    ("WEB-DL.Atmos", "best", "DD+ Atmos"),  # streaming Atmos is DD+
    ("WEB-DL.EAC3.5.1", "good", "DD+ 5.1"),
    ("WEB-DL.DD5.1", "good", "AC-3 5.1"),
    ("WEB-DL.DDP2.0", "okay", "DD+ 2.0"),
    ("BluRay.DTS-HD.MA.5.1", "okay", "DTS-HD MA 5.1"),
    ("WEBRip.AAC5.1", "last", "AAC 5.1"),
    ("BluRay.TrueHD.7.1.Atmos", "skip", "TrueHD 7.1 Atmos"),
    ("BluRay.TrueHD.7.1.Atmos.AC3.5.1", "good", "AC-3"),
    ("BluRay.TrueHD.5.1.DDP5.1", "good", "DD+"),
    ("BluRay.FLAC.2.0", "unknown", "FLAC 2.0"),
    ("WEBRip.5.1", "unknown", "5.1, format not in the name"),
    ("WEBRip", "unknown", "Not in the name"),
])  # fmt: skip
def test_sound_grades(tags, grade, label):
    sound = one(f"Film.2020.1080p.{tags}.x264-GRP").sound
    assert (sound.grade, sound.label) == (grade, label)


def test_sound_decides_between_equal_pictures_in_the_order_of_the_sheet():
    sounds = ["DDP5.1.Atmos", "DDP5.1", "DD5.1", "DTS", "AAC5.1", "TrueHD.7.1"]
    lines = [f"Film.2020.1080p.BluRay.{s}.x264-GRP\t5 GB" for s in reversed(sounds)]
    ranking = rank(*lines, minutes=100)
    assert ranking.quality.order == [5, 4, 3, 2, 1, 0]


@pytest.mark.parametrize(("name", "problem"), [
    ("Film.2020.GERMAN.1080p.WEB.H264-GRP", "Only in German, going by the name."),
    ("Film.2020.GERMAN.DL.1080p.WEB.H264-GRP", None),
    ("Film.2020.MULTi.1080p.WEB.H264-GRP", None),
    ("Film.2020.ITA.ENG.1080p.WEB.H264-GRP", None),
    ("Film (2020) (CZ/EN) [1080p]", None),
    ("Film (2020) [1080p] [Esp]", "Only in Spanish, going by the name."),
    ("Film.2020.GERMAN.1080p.WEB.DL.H264-GRP", "Only in German, going by the name."),
    ("Film.2020.DVDSCR.x264-GRP", "A screener: not the finished film."),
])  # fmt: skip
def test_languages_and_other_problems(name, problem):
    assert one(name).problem == problem


def test_the_films_own_language_is_fine():
    film = MovieInfo(ref=ProviderRef(provider="tmdb", id="1"), title="Film", year=2020, original_language="ko")
    assert one("Film.2020.KOREAN.1080p.WEB.H264-GRP", film=film).problem is None


def test_an_older_film_with_the_same_name_is_out():
    ranking = rank("Film.2020.1080p.WEB.H264-A\t2 GB", "Film.2020.720p.WEB.H264-B\t1 GB",
                   "Film.1994.1080p.BluRay.10bit.DDP5.1.x265-C\t4 GB")  # fmt: skip
    assert ranking.releases[2].problem == "A different film, from 1994."
    assert named(ranking, ranking.quality).endswith("-A")


def test_mkv_wins_from_an_equal_mp4():
    ranking = rank("Film.2020.1080p.WEB.DDP5.1.H264.MP4-A\t3 GB", "Film.2020.1080p.WEB.DDP5.1.H264-B\t2 GB")
    assert named(ranking, ranking.quality).endswith("-B")
    assert ranking.releases[0].notes == ["It's an MP4. The cheat sheet prefers MKV."]


def test_episodes_are_compared_without_the_size_rules():
    ranking = rank("Show.S01.2160p.WEB-DL.DV.HDR10.DDP5.1.Atmos.H265-A\t60 GB", "Show.S01.1080p.WEB-DL.DDP5.1.H264-B\t9 GB")
    assert ranking.episodic and ranking.runtime_minutes is None
    assert named(ranking, ranking.quality).endswith("-A") and ranking.quality.fits
    assert ranking.quality.order == ranking.quality_plus.order
    assert ranking.releases[0].quality_size is None


def test_a_missing_size_is_said_and_not_held_against_it():
    release = one("Film.2020.2160p.WEB-DL.HDR10.DDP5.1.H265-GRP", size="")
    assert release.quality_size.grade == "unknown"
    assert QUALITY_MAX_GB > 7
