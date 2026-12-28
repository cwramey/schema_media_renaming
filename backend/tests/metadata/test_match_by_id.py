"""Database ids in file and folder names ("[tmdbid-949]", "{tvdb-81189}") pick the title directly."""

from __future__ import annotations

from datetime import date

import pytest

from schema_app.core.matcher import ID_MISMATCH, Matcher
from schema_app.core.parser import parse
from schema_app.domain import MatchHint, MediaKind, MovieInfo, ProviderRef, SeriesInfo
from schema_app.providers.base import ProviderUnavailable

from .conftest import ep, fake_registry, named


def film(mid: str, title: str, year: int, provider: str = "tmdb", **ids: str) -> MovieInfo:
    return MovieInfo(ref=ProviderRef(provider=provider, id=mid), title=title, year=year, ids={provider: mid, **ids})


def show(sid: str, title: str, year: int, provider: str = "tvdb", **ids: str) -> SeriesInfo:
    return SeriesInfo(ref=ProviderRef(provider=provider, id=sid), title=title, year=year, ids={provider: sid, **ids},
                      season_count=1)


def episodes(sid: str, provider: str = "tvdb", count: int = 3) -> list:
    return [ep(sid, 1, n, f"Chapter of the {n}th bell", provider=provider, aired=date(2020, 1, n)) for n in range(1, count + 1)]


@pytest.mark.parametrize(("path", "ids"), [
    ("/m/Heat (1995) [tmdbid-949].mkv", {"tmdb": "949"}),
    ("/m/Heat (1995) [tmdbid=949] [imdbid=tt0113277].mkv", {"tmdb": "949", "imdb": "tt0113277"}),
    ("/m/Heat (1995) {imdb-TT0113277}/heat-1080p.mkv", {"imdb": "tt0113277"}),
    ("/tv/Dark [tvdbid-334824]/Season 01/Dark S01E02.mkv", {"tvdb": "334824"}),
    ("/tv/Dark [tvdbid-334824]/Season 01/Dark S01E02 [tvdbid-7].mkv", {"tvdb": "334824"}),  # the show's folder
    ("/m/Alien Collection {tmdb-8091}/Aliens.1986.mkv", {}),  # the collection's id is not the movie's
    ("/m/Heat [tmdbid-tt12] [imdbid-949] [tmdbid-abc] (1995).mkv", {}),  # not ids of those databases
    ("/m/Heat (1995).mkv", {}),
    ("/m/Heat (1995) [tt0113277].mkv", {"imdb": "tt0113277"}),  # an IMDb id needs no label
    ("/m/Heat.1995.tt0113277.1080p.BluRay.mkv", {"imdb": "tt0113277"}),
    ("/m/Heat.1995.imdb-tt0113277.mkv", {"imdb": "tt0113277"}),
    ("/m/Scott.Pilgrim.vs.tt01.2010.mkv", {}),
])  # fmt: skip
def test_ids_are_read_from_names(path: str, ids: dict[str, str]) -> None:
    assert parse(path).ids == ids


async def test_id_picks_between_titles_with_the_same_name() -> None:
    """Two films called "Ember": by name alone the wrong one, or neither, is chosen."""
    tmdb = named("tmdb", movies=[film("1", "Ember", 2001), film("2", "Ember", 2019)])
    by_name = await Matcher(fake_registry([tmdb])).match(parse("/m/Ember.mkv"))
    assert by_name.confidence < 0.85
    tmdb.calls.clear()
    r = await Matcher(fake_registry([tmdb])).match(parse("/m/Ember [tmdbid-2].mkv"))
    assert r.best is not None and r.best.id == "tmdb:movie:2" and r.confidence == 1.0 and r.warnings == []
    assert "database ID in the name" in r.best.reasons
    assert [name for name, _ in tmdb.calls] == ["get_movie"]  # no search at all


async def test_series_id_on_the_folder_serves_every_episode() -> None:
    tvdb = named("tvdb", series=[show("7", "Lanterns", 2020), show("8", "Lanterns", 2005)],
                 episodes={"7": episodes("7"), "8": episodes("8")})
    files = [parse(f"/tv/Lanterns [tvdbid-8]/Season 01/Lanterns S01E0{n}.mkv") for n in (1, 2, 3)]
    results = await Matcher(fake_registry([tvdb])).match_many(files)
    assert [r.best.id for r in results] == ["tvdb:series:8"] * 3
    assert [r.best.episodes[0].episode for r in results] == [1, 2, 3]
    assert [name for name, _ in tvdb.calls] == ["get_series", "get_episodes"]  # once for the folder


async def test_id_of_another_database_is_looked_up() -> None:
    tmdb = named("tmdb", series=[show("40", "Lanterns", 2020, "tmdb")], episodes={"40": episodes("40", "tmdb")},
                 lookup={("tvdb", "8"): "40"})
    r = await Matcher(fake_registry([tmdb])).match(parse("/tv/Lanterns {tvdb-8}/Lanterns S01E02.mkv"))
    assert r.best is not None and r.best.id == "tmdb:series:40" and r.confidence == 1.0


async def test_the_database_the_id_names_is_asked_first() -> None:
    first = named("tmdb", series=[show("40", "Lanterns", 2020, "tmdb")], episodes={"40": episodes("40", "tmdb")})
    second = named("tvdb", series=[show("8", "Lanterns", 2020)], episodes={"8": episodes("8")})
    r = await Matcher(fake_registry([first, second])).match(parse("/tv/Lanterns {tvdb-8}/Lanterns S01E02.mkv"))
    assert r.best is not None and r.best.provider == "tvdb"


async def test_id_of_another_title_goes_to_review() -> None:
    """TMDb numbers films and shows separately and people make typos: never rename on such an id."""
    tmdb = named("tmdb", movies=[film("1", "Quiet Harbour", 2001), film("949", "Heat", 1995)])
    r = await Matcher(fake_registry([tmdb])).match(parse("/m/Quiet Harbour (2001) [tmdbid-949].mkv"))
    assert r.best is not None and r.best.id == "tmdb:movie:1"  # what the name says ...
    assert ID_MISMATCH in r.warnings  # ... but a person has to look
    assert "tmdb:movie:949" in [c.id for c in r.candidates]


@pytest.mark.parametrize("fail", [None, ProviderUnavailable("tmdb: timed out")])
async def test_unknown_id_falls_back_to_the_name(fail: Exception | None) -> None:
    class Flaky(type(named("tmdb"))):  # type: ignore[misc]
        async def get_movie(self, movie_id: str) -> MovieInfo:
            if movie_id == "999":
                raise fail or KeyError("unused")
            return await super().get_movie(movie_id)

    movies = [film("1", "Quiet Harbour", 2001)]
    tmdb = named("tmdb", Flaky, movies=movies) if fail else named("tmdb", movies=movies)
    r = await Matcher(fake_registry([tmdb])).match(parse("/m/Quiet Harbour (2001) [tmdbid-999].mkv"))
    assert r.best is not None and r.best.id == "tmdb:movie:1" and r.confidence >= 0.85
    assert ID_MISMATCH not in r.warnings


async def test_missing_episode_is_not_invented() -> None:
    tvdb = named("tvdb", series=[show("8", "Lanterns", 2020)], episodes={"8": episodes("8")})
    r = await Matcher(fake_registry([tvdb])).match(parse("/tv/Lanterns [tvdbid-8]/Lanterns S04E09.mkv"))
    assert r.best is None and "episode_not_found" in r.warnings and r.confidence < 0.85


async def test_typed_title_beats_the_id() -> None:
    tmdb = named("tmdb", movies=[film("1", "Quiet Harbour", 2001), film("949", "Heat", 1995)])
    r = await Matcher(fake_registry([tmdb])).match(parse("/m/Heat (1995) [tmdbid-949].mkv"),
                                                   MatchHint(query="Quiet Harbour", year=2001, kind=MediaKind.MOVIE))
    assert r.best is not None and r.best.id == "tmdb:movie:1"


@pytest.mark.parametrize("path", ["[tmdbid-949].mkv", "tmdb-949.mkv", "/m/tmdb-949/movie.mkv", "/m/tmdb-949/tmdb-949.mkv"])
async def test_name_that_is_only_an_id(path: str) -> None:
    tmdb = named("tmdb", movies=[film("949", "Heat", 1995)])
    r = await Matcher(fake_registry([tmdb])).match(parse(path))
    assert r.best is not None and r.best.id == "tmdb:movie:949"


async def test_demo_provider_finds_shared_ids() -> None:
    from schema_app.domain import ProviderCredentials
    from schema_app.providers.fixtures import FixturesProvider

    p = FixturesProvider(ProviderCredentials())
    movie = (await p.search_movies("The Quiet Meridian"))[0]
    assert await p.lookup_movie_id("tmdb", movie.ids["tmdb"]) == movie.ref.id
    assert await p.lookup_movie_id("tmdb", "no such id") is None
