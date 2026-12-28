"""Daily shows are named by date. When the provider lists the date, its episode number is used;
when it doesn't (the newest episode usually isn't listed yet), the date takes the number's place."""

from __future__ import annotations

from datetime import date, timedelta

import pytest

from schema_app.core.format.bindings import build_binding
from schema_app.core.format.engine import compile_format
from schema_app.core.format.presets import DEFAULT_FORMATS, PRESETS
from schema_app.core.matcher import UNLISTED, Matcher
from schema_app.core.parser import parse
from schema_app.domain import Candidate, EpisodeInfo, MediaKind, ProviderRef, SeriesInfo

from .conftest import ep, fake_registry, named


def late_hour(provider: str = "fake", sid: str = "1", title: str = "The Late Hour") -> SeriesInfo:
    return SeriesInfo(ref=ProviderRef(provider=provider, id=sid), title=title, year=2019, ids={provider: sid, "tvdb": "900"})


def nightly(sid: str = "1", provider: str = "fake", days: int = 5) -> list:
    return [ep(sid, 6, n, f"Guest number {n}", provider=provider, aired=date(2024, 3, n)) for n in range(1, days + 1)]


def path_of(name: str, best: Candidate, expression: str = DEFAULT_FORMATS[MediaKind.SERIES]) -> str | None:
    return compile_format(expression).render_detailed(build_binding(parse(name), best, None)).path


async def test_listed_date_still_uses_the_number() -> None:
    name = "The.Late.Hour.2024.03.04.1080p.WEB.mkv"
    p = named("fake", series=[late_hour()], episodes={"1": nightly()})
    r = await Matcher(fake_registry([p])).match(parse(name))
    assert r.best is not None and r.confidence >= 0.85 and UNLISTED not in r.warnings
    assert path_of(name, r.best) == "The Late Hour (2019)/Season 06/The Late Hour - S06E04 - Guest number 4.mkv"


async def test_unlisted_date_takes_the_place_of_the_number() -> None:
    name = "The.Late.Hour.2024.03.06.Mara.Quinn.1080p.WEB.mkv"
    p = named("fake", series=[late_hour()], episodes={"1": nightly()})
    r = await Matcher(fake_registry([p])).match(parse(name))
    assert r.best is not None and UNLISTED in r.warnings and "episode_not_found" not in r.warnings
    [episode] = r.best.episodes
    assert (episode.season, episode.episode, episode.air_date) == (6, None, date(2024, 3, 6))
    assert path_of(name, r.best) == "The Late Hour (2019)/Season 06/The Late Hour - 2024-03-06 - Mara Quinn.mkv"


async def test_season_is_left_out_when_nothing_aired_around_then() -> None:
    name = "The.Late.Hour.2025.11.20.1080p.WEB.mkv"
    p = named("fake", series=[late_hour()], episodes={"1": nightly()})
    r = await Matcher(fake_registry([p])).match(parse(name))
    assert r.best is not None and r.best.episodes[0].season is None
    assert path_of(name, r.best) == "The Late Hour (2019)/The Late Hour - 2025-11-20.mkv"


async def test_another_provider_that_lists_the_date_wins() -> None:
    first = named("one", series=[late_hour("one")], episodes={"1": nightly(provider="one")})
    second = named("two", series=[late_hour("two", "9")], episodes={"9": nightly("9", "two", days=8)})
    r = await Matcher(fake_registry([first, second])).match(parse("The.Late.Hour.2019.2024.03.06.mkv"))
    assert r.best is not None and r.best.episodes[0].episode == 6 and UNLISTED not in r.warnings


async def test_a_vaguely_similar_show_is_not_used() -> None:
    p = named("fake", series=[late_hour(title="The Midnight Gardening Club")], episodes={"1": nightly()})
    r = await Matcher(fake_registry([p])).match(parse("The.Evening.Dispatch.2024.03.06.mkv"))
    assert r.best is None


async def test_a_week_of_unlisted_episodes_does_not_collide() -> None:
    p = named("fake", series=[late_hour()], episodes={"1": nightly()})
    days = [date(2024, 3, 6) + timedelta(days=n) for n in range(4)]
    names = [f"/tv/The.Late.Hour.{d:%Y.%m.%d}.mkv" for d in days]
    results = await Matcher(fake_registry([p])).match_many([parse(n) for n in names])
    assert all(r.best is not None and "episode_conflict" not in r.warnings for r in results)
    assert len({path_of(n, r.best) for n, r in zip(names, results, strict=True)}) == 4


async def test_picked_show_keeps_the_number_of_the_file() -> None:
    """A person picks the show, but it doesn't list S09E09: the name lost its number altogether."""
    name = "The.Late.Hour.S09E09.Mara.Quinn.mkv"
    p = named("fake", series=[late_hour()], episodes={"1": nightly()})
    m = Matcher(fake_registry([p]))
    assert (await m.match(parse(name))).best is None  # never on its own
    picked = await m.resolve(parse(name), ProviderRef(provider="fake", id="1"), MediaKind.SERIES)
    assert path_of(name, picked) == "The Late Hour (2019)/Season 09/The Late Hour - S09E09 - Mara Quinn.mkv"


@pytest.mark.parametrize("preset", [p for p in PRESETS if p.kind == MediaKind.SERIES], ids=lambda p: p.id)
def test_every_preset_names_an_unnumbered_episode_by_date(preset) -> None:
    series = late_hour("tmdb", "5")
    episode = EpisodeInfo(series_ref=series.ref, air_date=date(2024, 3, 6), title="Mara Quinn")
    best = Candidate(id="tmdb:series:5", kind=MediaKind.SERIES, provider="tmdb", title=series.title, year=2019,
                     score=1.0, series=series, episodes=[episode])  # fmt: skip
    path = path_of("The.Late.Hour.2024.03.06.mkv", best, preset.expression)
    assert path is not None and path.endswith(" - 2024-03-06 - Mara Quinn.mkv")
